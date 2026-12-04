import {
  assignCountry,
  countryPrice,
  createWorld,
  isCommandName,
  isPlayable,
  militaryPower,
  nationGdp,
  nationName,
  placeName,
  powerStandings,
  runCommand,
  setLang,
  stepWeek,
  tr,
  type CommandName,
  type CountryInput,
  type Lang,
  type World,
} from "../../../war-game-mobile/engine";
import mapData from "../../../war-game-mobile/data/world-map.json";
import { getStore } from "./store";
import { GameError } from "./errors";
import { publicIdOf, readAccount, settleMatch, withAccount } from "./accounts";
import { sendPush, type PushMessage } from "./push";
import { logger } from "../lib/logger";

/**
 * Online matches run the very same world simulation as the game against the computer:
 * the server holds one `World`, every human commands one nation in it, and the AI runs the
 * rest. Orders are engine commands (engine/commands.ts) carried out for the sender's nation.
 */
export type Mode = "solo-pvp" | "royale" | "private";

/** Real time per in-game week, the single-player "normal" speed. */
export const WEEK_MS = 6_000;
/** The royale lobby counts down this long from its first player, then starts with whoever came. */
export const LOBBY_MS = 3 * 60_000;
export const LOBBY_CAPACITY = 100;
const CHOOSE_MS: Record<Mode, number> = { "solo-pvp": 45_000, private: 45_000, royale: 60_000 };
/** A waiting player who stops polling this long leaves the queue. */
const QUEUE_TTL = 30_000;
const ROOM_TTL = 15 * 60_000;
/** A commander unseen this long hands the nation to the AI until they come back. */
const AWAY_MS = 2 * 60_000;
/** Weeks caught up in one request; a match nobody watched for longer simply waited. */
const MAX_CATCH_UP = 10;
const SEEN_WRITE_MS = 15_000;
/** Online wars end on the clock: then the commander with the largest share of world power wins. */
export const MATCH_MS: Record<Mode, number> = { "solo-pvp": 45 * 60_000, private: 45 * 60_000, royale: 60 * 60_000 };
/** Unseen this long counts as out of the app, so an attack is worth a push notification. */
const PUSH_AWAY_MS = 45_000;
const PUSH_GAP_MS = 3 * 60_000;
const CHAT_LIMIT = 40;
const CHAT_GAP_MS = 1_500;
/** Royale: the weakest human nations are scaled up towards this share of the median human army. */
const ROYALE_FLOOR = 0.35;
const ROYALE_MAX_BOOST = 6;
const PRESENCE_MS = 90_000;

const COUNTRIES: CountryInput[] = (mapData as CountryInput[]).map(({ id, name, nameEn, neighbors }) => ({
  id,
  name,
  nameEn,
  neighbors,
}));

/** Every nation a player could lead, richest first; big lobbies run past the playable list. */
const NATION_IDS: string[] = (() => {
  const world = createWorld(COUNTRIES, { seed: 1, now: 0 });
  return Object.keys(world.nations).sort((a, b) => nationGdp(world, b) - nationGdp(world, a));
})();
const NATION_SET = new Set(NATION_IDS);

type Waiting = { playerId: string; displayName: string; lastSeen: number };
type QueueDoc = { waiting: Waiting[] };
type LobbyDoc = { players: Waiting[]; startsAt: number };
type RoomDoc = { code: string; players: Waiting[]; createdAt: number };
type Assignment = { matchId: string; mode: Mode };
type Seat = { playerId: string; mode: Mode; roomCode?: string };

export type PlayerDoc = {
  id: string;
  displayName: string;
  team: number;
  countryId: string | null;
  forfeited: boolean;
};

/** Quick phrases travel as keys so each reader sees them in their own language. */
export type ChatMessage = {
  id: number;
  from: string;
  fromName: string;
  /** Public id of the only reader besides the sender; absent for everyone. */
  to?: string;
  text?: string;
  phrase?: string;
  at: number;
};
type ChatDoc = { messages: ChatMessage[]; nextId: number; lastAt: Record<string, number> };

export type MatchDoc = {
  id: string;
  mode: Mode;
  phase: "choosing" | "active" | "finished";
  createdAt: number;
  choosingEndsAt: number;
  players: PlayerDoc[];
  world: World | null;
  lastTickAt: number;
  winnerTeam: number | null;
  seed: number;
  /** Epoch ms when the war is decided on points; set when the draft closes. */
  endsAt?: number | null;
  /** Rewards and ratings were paid out. */
  settled?: boolean;
  /** Last push sent to each player, to space them out. */
  pushedAt?: Record<string, number>;
};

/** Work a match update leaves for after its lock is released. */
type Effects = { settle: boolean; pushes: { playerId: string; build: () => { title: string; body: string } }[] };
const noEffects = (): Effects => ({ settle: false, pushes: [] });

export type QueueView = {
  status: "idle" | "waiting" | "matched";
  mode: Mode | null;
  playersWaiting: number;
  requiredPlayers: number;
  matchId: string | null;
  position: number;
  startsAt: number | null;
  serverNow: number;
  roomCode: string | null;
};


const keys = {
  queue: "queue:solo-pvp",
  lobby: "lobby:royale",
  room: (code: string) => `room:${code}`,
  match: (id: string) => `match:${id}`,
  seen: (id: string) => `seen:${id}`,
  chat: (id: string) => `chat:${id}`,
  presence: "presence",
  playing: "presence:playing",
  assignment: (playerId: string) => `player:${playerId}`,
  seat: (playerId: string) => `seat:${playerId}`,
};

/**
 * Players heard from recently, for the "N online" and "N playing" counters; each list is written
 * at most twice a minute per player.
 */
const presenceWritten = new Map<string, number>();

async function stamp(key: string, playerId: string): Promise<void> {
  const now = Date.now();
  const memo = `${key}|${playerId}`;
  if (now - (presenceWritten.get(memo) ?? 0) < 30_000) return;
  presenceWritten.set(memo, now);
  const store = await getStore();
  await store.update<Record<string, number>, void>(key, (row) => {
    const next: Record<string, number> = {};
    for (const [id, at] of Object.entries(row?.value ?? {})) if (now - at <= PRESENCE_MS) next[id] = at;
    next[playerId] = now;
    return { next, result: undefined };
  });
}

export async function touchPresence(playerId: string, inMatch = false): Promise<void> {
  await stamp(keys.presence, playerId);
  if (inMatch) await stamp(keys.playing, playerId);
}

/** Live counts for the menus; the asking player, if named, is counted as online while browsing. */
export async function onlineStats(playerId?: string) {
  if (playerId) await touchPresence(playerId).catch(() => undefined);
  const store = await getStore();
  const now = Date.now();
  const [presence, playing, queue, lobby] = await Promise.all([
    store.read<Record<string, number>>(keys.presence),
    store.read<Record<string, number>>(keys.playing),
    store.read<QueueDoc>(keys.queue),
    store.read<LobbyDoc>(keys.lobby),
  ]);
  const live = lobby && lobby.value.startsAt > now ? fresh(lobby.value.players, now) : [];
  const recent = (row: Record<string, number> | undefined) => Object.values(row ?? {}).filter((at) => now - at <= PRESENCE_MS).length;
  return {
    online: recent(presence?.value),
    playing: recent(playing?.value),
    waiting: fresh(queue?.value.waiting ?? [], now).length,
    lobbyPlayers: live.length,
    lobbyStartsAt: live.length ? lobby!.value.startsAt : null,
    serverNow: now,
  };
}

function view(partial: Partial<QueueView>): QueueView {
  return {
    status: "idle",
    mode: null,
    playersWaiting: 0,
    requiredPlayers: 0,
    matchId: null,
    position: 0,
    startsAt: null,
    serverNow: Date.now(),
    roomCode: null,
    ...partial,
  };
}

function fresh(list: Waiting[], now: number): Waiting[] {
  return list.filter((entry) => now - entry.lastSeen <= QUEUE_TTL);
}

function touch(list: Waiting[], playerId: string, now: number): Waiting[] {
  return list.map((entry) => (entry.playerId === playerId ? { ...entry, lastSeen: now } : entry));
}

async function activeAssignment(playerId: string): Promise<Assignment | null> {
  const store = await getStore();
  const assignment = await store.read<Assignment>(keys.assignment(playerId));
  if (!assignment) return null;
  const match = await store.read<MatchDoc>(keys.match(assignment.value.matchId));
  if (!match || match.value.phase === "finished") return null;
  const me = match.value.players.find((player) => player.id === playerId);
  return me && !me.forfeited ? assignment.value : null;
}

async function createMatch(mode: Mode, group: Waiting[]): Promise<MatchDoc> {
  const store = await getStore();
  const now = Date.now();
  const match: MatchDoc = {
    id: `m_${now.toString(36)}_${Math.random().toString(36).slice(2, 8)}`,
    mode,
    phase: "choosing",
    createdAt: now,
    choosingEndsAt: now + CHOOSE_MS[mode],
    players: group.map((entry, index) => ({
      id: entry.playerId,
      displayName: entry.displayName,
      // 1 v 1 and private rooms are two sides; the royale is every commander for themselves.
      team: index,
      countryId: null,
      forfeited: false,
    })),
    world: null,
    lastTickAt: now,
    winnerTeam: null,
    seed: Math.floor(Math.random() * 2 ** 31),
  };
  await store.update<MatchDoc, void>(keys.match(match.id), () => ({ next: match, result: undefined }));
  await store.update<Record<string, number>, void>(keys.seen(match.id), () => ({
    next: Object.fromEntries(group.map((entry) => [entry.playerId, now])),
    result: undefined,
  }));
  for (const entry of group) {
    await store.update<Assignment, void>(keys.assignment(entry.playerId), () => ({
      next: { matchId: match.id, mode },
      result: undefined,
    }));
    await store.update<Seat, void>(keys.seat(entry.playerId), () => ({ next: null, result: undefined }));
  }
  return match;
}

function matchedView(assignment: Assignment, players: number): QueueView {
  return view({
    status: "matched",
    mode: assignment.mode,
    matchId: assignment.matchId,
    playersWaiting: players,
    requiredPlayers: assignment.mode === "royale" ? LOBBY_CAPACITY : 2,
  });
}

function newRoomCode(): string {
  return String(Math.floor(100_000 + Math.random() * 900_000));
}

export async function joinQueue(input: {
  playerId: string;
  displayName: string;
  mode: Mode;
  roomCode?: string;
}): Promise<QueueView> {
  const store = await getStore();
  const { playerId, displayName, mode } = input;
  void touchPresence(playerId);
  const current = await activeAssignment(playerId);
  if (current) return matchedView(current, 0);
  await leaveQueue(playerId);
  const now = Date.now();
  const me: Waiting = { playerId, displayName, lastSeen: now };

  if (mode === "solo-pvp") {
    const group = await store.update<QueueDoc, Waiting[] | null>(keys.queue, (row) => {
      const waiting = [...fresh(row?.value.waiting ?? [], now), me];
      if (waiting.length >= 2) return { next: { waiting: waiting.slice(2) }, result: waiting.slice(0, 2) };
      return { next: { waiting }, result: null };
    });
    if (group) {
      const match = await createMatch("solo-pvp", group);
      return matchedView({ matchId: match.id, mode }, 2);
    }
    await store.update<Seat, void>(keys.seat(playerId), () => ({ next: { playerId, mode }, result: undefined }));
    return queueStatus(playerId);
  }

  if (mode === "royale") {
    const { due, full } = await store.update<LobbyDoc, { due: Waiting[] | null; full: Waiting[] | null }>(keys.lobby, (row) => {
      const live = row ? fresh(row.value.players, now) : [];
      // A countdown that ran out before anyone polled still starts for those who waited.
      if (row && now >= row.value.startsAt) {
        return { next: { players: [me], startsAt: now + LOBBY_MS }, result: { due: live.length ? live : null, full: null } };
      }
      const players = [...live, me];
      if (players.length >= LOBBY_CAPACITY) return { next: null, result: { due: null, full: players } };
      return { next: { players, startsAt: live.length ? row!.value.startsAt : now + LOBBY_MS }, result: { due: null, full: null } };
    });
    if (due) await createMatch("royale", due);
    if (full) {
      const match = await createMatch("royale", full);
      return matchedView({ matchId: match.id, mode }, full.length);
    }
    await store.update<Seat, void>(keys.seat(playerId), () => ({ next: { playerId, mode }, result: undefined }));
    return queueStatus(playerId);
  }

  // Private room: no code opens a new one; a friend's code joins it and starts the 1 v 1.
  if (!input.roomCode) {
    let code = newRoomCode();
    for (let tries = 0; tries < 5 && (await store.read<RoomDoc>(keys.room(code))); tries += 1) code = newRoomCode();
    await store.update<RoomDoc, void>(keys.room(code), () => ({
      next: { code, players: [me], createdAt: now },
      result: undefined,
    }));
    await store.update<Seat, void>(keys.seat(playerId), () => ({ next: { playerId, mode, roomCode: code }, result: undefined }));
    return queueStatus(playerId);
  }
  const code = input.roomCode;
  const group = await store.update<RoomDoc, Waiting[]>(keys.room(code), (row) => {
    if (!row || now - row.value.createdAt > ROOM_TTL) {
      throw new GameError(404, "Room not found");
    }
    const host = fresh(row.value.players, now).filter((entry) => entry.playerId !== playerId);
    if (!host.length) throw new GameError(404, "Room not found");
    return { next: null, result: [host[0], me] };
  });
  const match = await createMatch("private", group);
  return matchedView({ matchId: match.id, mode }, 2);
}

export async function queueStatus(playerId: string): Promise<QueueView> {
  const store = await getStore();
  void touchPresence(playerId);
  const assignment = await activeAssignment(playerId);
  if (assignment) return matchedView(assignment, 0);
  const seat = await store.read<Seat>(keys.seat(playerId));
  if (!seat) return view({});
  const now = Date.now();
  const { mode, roomCode } = seat.value;

  if (mode === "solo-pvp") {
    const waiting = await store.update<QueueDoc, Waiting[] | null>(keys.queue, (row) => {
      const list = fresh(touch(row?.value.waiting ?? [], playerId, now), now);
      return { next: { waiting: list }, result: list.some((entry) => entry.playerId === playerId) ? list : null };
    });
    if (!waiting) return view({});
    return view({
      status: "waiting",
      mode,
      playersWaiting: waiting.length,
      requiredPlayers: 2,
      position: waiting.findIndex((entry) => entry.playerId === playerId) + 1,
    });
  }

  if (mode === "royale") {
    const { lobby, started } = await store.update<LobbyDoc, { lobby: LobbyDoc | null; started: Waiting[] | null }>(keys.lobby, (row) => {
      if (!row) return { result: { lobby: null, started: null } };
      const players = fresh(touch(row.value.players, playerId, now), now);
      if (!players.some((entry) => entry.playerId === playerId)) return { next: { ...row.value, players }, result: { lobby: null, started: null } };
      if (now >= row.value.startsAt) return { next: null, result: { lobby: null, started: players } };
      return { next: { ...row.value, players }, result: { lobby: { ...row.value, players }, started: null } };
    });
    if (started) {
      const match = await createMatch("royale", started);
      return matchedView({ matchId: match.id, mode }, started.length);
    }
    if (!lobby) return view({});
    return view({
      status: "waiting",
      mode,
      playersWaiting: lobby.players.length,
      requiredPlayers: LOBBY_CAPACITY,
      position: lobby.players.findIndex((entry) => entry.playerId === playerId) + 1,
      startsAt: lobby.startsAt,
    });
  }

  const room = await store.update<RoomDoc, RoomDoc | null>(keys.room(roomCode ?? ""), (row) => {
    if (!row || now - row.value.createdAt > ROOM_TTL) return { next: null, result: null };
    const players = touch(row.value.players, playerId, now);
    return { next: { ...row.value, players }, result: { ...row.value, players } };
  });
  if (!room) return view({});
  return view({ status: "waiting", mode, playersWaiting: room.players.length, requiredPlayers: 2, position: 1, roomCode: room.code });
}

export async function leaveQueue(playerId: string): Promise<void> {
  const store = await getStore();
  const seat = await store.read<Seat>(keys.seat(playerId));
  if (!seat) return;
  const drop = (list: Waiting[]) => list.filter((entry) => entry.playerId !== playerId);
  if (seat.value.mode === "solo-pvp") {
    await store.update<QueueDoc, void>(keys.queue, (row) => ({ next: row ? { waiting: drop(row.value.waiting) } : undefined, result: undefined }));
  } else if (seat.value.mode === "royale") {
    await store.update<LobbyDoc, void>(keys.lobby, (row) => {
      if (!row) return { result: undefined };
      const players = drop(row.value.players);
      return { next: players.length ? { ...row.value, players } : null, result: undefined };
    });
  } else if (seat.value.roomCode) {
    await store.update<RoomDoc, void>(keys.room(seat.value.roomCode), () => ({ next: null, result: undefined }));
  }
  await store.update<Seat, void>(keys.seat(playerId), () => ({ next: null, result: undefined }));
}

// ---------------------------------------------------------------------------------------
// Matches

function taken(match: MatchDoc, except: string): Set<string> {
  return new Set(match.players.filter((player) => player.id !== except && player.countryId).map((player) => player.countryId!));
}

function autoPick(match: MatchDoc, playerId: string, budget: number): string | null {
  const used = taken(match, playerId);
  const picked = assignCountry(budget, (id) => NATION_SET.has(id) && !used.has(id), Math.random);
  if (picked) return picked.id;
  // More commanders than playable nations: hand out the richest nation still free.
  return NATION_IDS.find((id) => !used.has(id)) ?? null;
}

function isEliminated(match: MatchDoc, player: PlayerDoc): boolean {
  if (player.forfeited) return true;
  if (!match.world || !player.countryId) return false;
  return !match.world.nations[player.countryId]?.alive;
}

function startWorld(match: MatchDoc, seen: Record<string, number>, now: number): void {
  for (const player of match.players) {
    if (!player.countryId) player.countryId = autoPick(match, player.id, 0);
  }
  const world = createWorld(COUNTRIES, { seed: match.seed, now, difficulty: "normal" });
  const humans = match.players.map((player) => player.countryId).filter((id): id is string => !!id);
  if (match.mode !== "royale" && humans.length === 2) {
    // A head-to-head starts with the two sides outside any shared bloc or intelligence pact.
    const [, second] = humans;
    for (const alliance of world.alliances) {
      if (humans.every((id) => alliance.members.includes(id))) {
        alliance.members = alliance.members.filter((id) => id !== second);
      }
    }
    world.alliances = world.alliances.filter((alliance) => alliance.members.length > 1);
    for (const id of humans) {
      world.nations[id].intelPartners = world.nations[id].intelPartners.filter((other) => !humans.includes(other));
    }
  }
  if (match.mode === "royale" && humans.length > 1) reinforceSmallNations(world, humans);
  world.humans = humans;
  match.world = world;
  match.phase = "active";
  match.lastTickAt = now;
  match.endsAt = now + MATCH_MS[match.mode];
  refreshHumans(match, seen, now);
}

/**
 * A hundred commanders outnumber the strong nations, so in the royale the weakest human nations
 * get extra troops and money up to a floor; the strong ones are left as they are.
 */
function reinforceSmallNations(world: World, humans: string[]): void {
  const median = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)] ?? 0;
  const powerFloor = median(humans.map((id) => militaryPower(world, id))) * ROYALE_FLOOR;
  for (const id of humans) {
    const nation = world.nations[id];
    const power = militaryPower(world, id);
    if (power <= 0 || power >= powerFloor) continue;
    // Army and war chest grow together, so the nation is a bigger version of itself.
    const factor = Math.min(ROYALE_MAX_BOOST, powerFloor / power);
    for (const unit of Object.keys(nation.inventory) as (keyof typeof nation.inventory)[]) {
      nation.inventory[unit] = Math.round((nation.inventory[unit] ?? 0) * factor);
    }
    nation.treasury *= factor;
  }
}

/** Commanders who left or went quiet are flown by the AI; they take over again on return. */
function refreshHumans(match: MatchDoc, seen: Record<string, number>, now: number): void {
  if (!match.world) return;
  match.world.humans = match.players
    .filter((player) => player.countryId && !player.forfeited && now - (seen[player.id] ?? 0) <= AWAY_MS)
    .map((player) => player.countryId!);
}

function finish(match: MatchDoc, winnerTeam: number, effects: Effects): void {
  match.winnerTeam = winnerTeam;
  match.phase = "finished";
  if (!match.settled) {
    match.settled = true;
    effects.settle = true;
  }
}

function checkFinished(match: MatchDoc, now: number, effects: Effects): void {
  if (!match.world || match.phase !== "active") return;
  if (match.world.winnerId) {
    const winner = match.players.find((player) => player.countryId === match.world!.winnerId && !player.forfeited);
    finish(match, winner ? winner.team : -1, effects);
    return;
  }
  const standing = match.players.filter((player) => !isEliminated(match, player));
  if (match.players.length >= 2) {
    const teams = new Set(standing.map((player) => player.team));
    if (teams.size <= 1) {
      finish(match, teams.size ? [...teams][0] : -1, effects);
      return;
    }
  }
  if (match.endsAt && now >= match.endsAt) {
    // Time is up: the largest share of world power among the commanders still in wins.
    const shares = new Map(powerStandings(match.world).map((row) => [row.id, row.share]));
    const best = standing.sort((a, b) => (shares.get(b.countryId ?? "") ?? 0) - (shares.get(a.countryId ?? "") ?? 0))[0];
    finish(match, best ? best.team : -1, effects);
  }
}

/** New battles against a commander who is out of the app become a push notification. */
function notifyAttacks(match: MatchDoc, seen: Record<string, number>, fromTick: number, now: number, effects: Effects): void {
  const world = match.world;
  if (!world) return;
  for (const player of match.players) {
    if (!player.countryId || player.forfeited || now - (seen[player.id] ?? 0) < PUSH_AWAY_MS) continue;
    if (now - (match.pushedAt?.[player.id] ?? 0) < PUSH_GAP_MS) continue;
    const battle = world.battles.find((row) => row.tick > fromTick && row.defenderId === player.countryId);
    if (!battle) continue;
    match.pushedAt = { ...(match.pushedAt ?? {}), [player.id]: now };
    const snapshot = { attacker: battle.attackerId, territory: battle.territoryId, captured: !!battle.captured };
    effects.pushes.push({
      playerId: player.id,
      build: () => ({
        title: snapshot.captured ? tr("سقطت أرض من دولتك!", "You lost ground!") : tr("دولتك تحت الهجوم!", "Your nation is under attack!"),
        body: snapshot.captured
          ? tr(`${nationName(world, snapshot.attacker)} استولت على ${placeName(world, snapshot.territory)}.`, `${nationName(world, snapshot.attacker)} took ${placeName(world, snapshot.territory)}.`)
          : tr(`${nationName(world, snapshot.attacker)} تهاجم ${placeName(world, snapshot.territory)}. ارجع وقُد الدفاع.`, `${nationName(world, snapshot.attacker)} is attacking ${placeName(world, snapshot.territory)}. Come back and lead the defence.`),
      }),
    });
  }
}

/** Moves a match along: closes the nation draft when time is up and runs the weeks that are due. */
function progress(match: MatchDoc, seen: Record<string, number>, now: number, effects: Effects): boolean {
  let changed = false;
  if (match.phase === "choosing" && (now >= match.choosingEndsAt || match.players.every((player) => player.countryId))) {
    startWorld(match, seen, now);
    changed = true;
  }
  if (match.phase !== "active" || !match.world) return changed;
  const due = Math.floor((now - match.lastTickAt) / WEEK_MS);
  if (due <= 0) {
    if (match.endsAt && now >= match.endsAt) {
      checkFinished(match, now, effects);
      return true;
    }
    return changed;
  }
  refreshHumans(match, seen, now);
  const weeks = Math.min(due, MAX_CATCH_UP);
  const fromTick = match.world.tick;
  for (let i = 0; i < weeks && !match.world.winnerId; i += 1) stepWeek(match.world);
  match.lastTickAt = due > MAX_CATCH_UP ? now : match.lastTickAt + weeks * WEEK_MS;
  match.world.lastTickAt = now;
  notifyAttacks(match, seen, fromTick, now, effects);
  checkFinished(match, now, effects);
  return true;
}

export type MatchView = {
  matchId: string;
  mode: Mode;
  phase: MatchDoc["phase"];
  /** The caller's public id; compare it with `players[].id`. */
  playerId: string;
  players: { id: string; displayName: string; team: number; countryId: string | null; eliminated: boolean; away: boolean }[];
  choosingEndsAt: number;
  endsAt: number | null;
  serverNow: number;
  weekMs: number;
  winnerTeam: number | null;
  version: number;
  world: World | null;
  messages: ChatMessage[];
  outcome?: { ok: boolean; message: string };
};

function matchView(
  match: MatchDoc,
  version: number,
  playerId: string,
  seen: Record<string, number>,
  chat: ChatDoc | null,
  since?: number,
): MatchView {
  const now = Date.now();
  const me = match.players.find((player) => player.id === playerId);
  const myPublic = publicIdOf(playerId);
  return {
    matchId: match.id,
    mode: match.mode,
    phase: match.phase,
    playerId: myPublic,
    // Real player ids are the secret that acts for a player; others only see a public id.
    players: match.players.map((player) => ({
      id: publicIdOf(player.id),
      displayName: player.displayName,
      team: player.team,
      countryId: player.countryId,
      eliminated: isEliminated(match, player),
      away: now - (seen[player.id] ?? 0) > AWAY_MS,
    })),
    choosingEndsAt: match.choosingEndsAt,
    endsAt: match.endsAt ?? null,
    serverNow: now,
    weekMs: WEEK_MS,
    winnerTeam: match.winnerTeam,
    version,
    // Each client sees the shared world from its own nation.
    world: match.world && since !== version ? { ...match.world, playerId: me?.countryId ?? null } : null,
    messages: (chat?.messages ?? []).filter((message) => !message.to || message.to === myPublic || message.from === myPublic),
  };
}

async function loadSeen(matchId: string): Promise<Record<string, number>> {
  const store = await getStore();
  return (await store.read<Record<string, number>>(keys.seen(matchId)))?.value ?? {};
}

async function loadChat(matchId: string): Promise<ChatDoc | null> {
  const store = await getStore();
  return (await store.read<ChatDoc>(keys.chat(matchId)))?.value ?? null;
}

async function markSeen(matchId: string, playerId: string, seen: Record<string, number>): Promise<Record<string, number>> {
  const now = Date.now();
  if (now - (seen[playerId] ?? 0) < SEEN_WRITE_MS) return seen;
  const store = await getStore();
  return store.update<Record<string, number>, Record<string, number>>(keys.seen(matchId), (row) => {
    const next = { ...(row?.value ?? {}), [playerId]: now };
    return { next, result: next };
  });
}

function needsProgress(match: MatchDoc, now: number): boolean {
  if (match.phase === "choosing") return now >= match.choosingEndsAt;
  if (match.phase !== "active") return false;
  return now - match.lastTickAt >= WEEK_MS || (!!match.endsAt && now >= match.endsAt);
}

/** Pays out a finished match and sends attack alerts, once the match lock is released. */
async function runEffects(match: MatchDoc, effects: Effects): Promise<void> {
  if (effects.settle) {
    await settleMatch(match.players, match.winnerTeam, match.mode === "solo-pvp").catch((error: unknown) => {
      logger.error({ error, matchId: match.id }, "Could not settle match rewards");
    });
  }
  if (!effects.pushes.length) return;
  const messages: PushMessage[] = [];
  for (const push of effects.pushes) {
    const account = await readAccount(push.playerId);
    if (!account?.pushToken) continue;
    setLang(account.lang ?? "en");
    messages.push({ to: account.pushToken, ...push.build(), data: { matchId: match.id } });
  }
  sendPush(messages);
}

export async function getMatch(matchId: string, playerId: string, since?: number): Promise<MatchView> {
  const store = await getStore();
  void touchPresence(playerId, true);
  let row = await store.read<MatchDoc>(keys.match(matchId));
  if (!row) throw new GameError(404, "Match not found");
  if (!row.value.players.some((player) => player.id === playerId)) throw new GameError(403, "Player is not part of this match");
  let seen = await markSeen(matchId, playerId, await loadSeen(matchId));
  const now = Date.now();
  if (needsProgress(row.value, now)) {
    const effects = noEffects();
    row = await store.update<MatchDoc, typeof row>(keys.match(matchId), (current) => {
      if (!current) throw new GameError(404, "Match not found");
      const changed = progress(current.value, seen, Date.now(), effects);
      return { next: changed ? current.value : undefined, result: changed ? { value: current.value, version: current.version + 1 } : current };
    });
    void runEffects(row!.value, effects);
    seen = await loadSeen(matchId);
  }
  return matchView(row!.value, row!.version, playerId, seen, await loadChat(matchId), since);
}

export type MatchAction = {
  playerId: string;
  kind: "choose-country" | "auto-country" | "command" | "forfeit" | "chat";
  countryId?: string;
  budget?: number;
  command?: string;
  args?: unknown[];
  lang?: Lang;
  text?: string;
  phrase?: string;
  to?: string;
};

const PHRASES = new Set(["ally", "peace", "truce", "stop", "help", "trade", "next", "gg"]);

async function postChat(match: MatchDoc, playerId: string, action: MatchAction): Promise<void> {
  const me = match.players.find((player) => player.id === playerId)!;
  const text = action.text?.replace(/\s+/g, " ").trim().slice(0, 140);
  const phrase = action.phrase && PHRASES.has(action.phrase) ? action.phrase : undefined;
  if (!text && !phrase) throw new GameError(400, "Empty message");
  const to = action.to && match.players.some((player) => publicIdOf(player.id) === action.to) ? action.to : undefined;
  const store = await getStore();
  await store.update<ChatDoc, void>(keys.chat(match.id), (row) => {
    const chat = row?.value ?? { messages: [], nextId: 1, lastAt: {} };
    const now = Date.now();
    if (now - (chat.lastAt[playerId] ?? 0) < CHAT_GAP_MS) throw new GameError(429, "Slow down");
    chat.lastAt[playerId] = now;
    chat.messages = [
      ...chat.messages,
      { id: chat.nextId, from: publicIdOf(playerId), fromName: me.displayName, to, text: phrase ? undefined : text, phrase, at: now },
    ].slice(-CHAT_LIMIT);
    chat.nextId += 1;
    return { next: chat, result: undefined };
  });
}

export async function submitAction(matchId: string, action: MatchAction): Promise<MatchView> {
  const store = await getStore();
  void touchPresence(action.playerId, true);
  const seen = await markSeen(matchId, action.playerId, await loadSeen(matchId));
  let outcome: { ok: boolean; message: string } | undefined;
  const effects = noEffects();

  if (action.kind === "chat") {
    const current = await store.read<MatchDoc>(keys.match(matchId));
    if (!current) throw new GameError(404, "Match not found");
    if (!current.value.players.some((player) => player.id === action.playerId)) throw new GameError(403, "Player is not part of this match");
    await postChat(current.value, action.playerId, action);
    return matchView(current.value, current.version, action.playerId, seen, await loadChat(matchId), current.version);
  }

  const row = await store.update<MatchDoc, { value: MatchDoc; version: number }>(keys.match(matchId), async (current) => {
    if (!current) throw new GameError(404, "Match not found");
    const match = current.value;
    const me = match.players.find((player) => player.id === action.playerId);
    if (!me) throw new GameError(403, "Player is not part of this match");
    const now = Date.now();
    let changed = progress(match, seen, now, effects);

    if (action.kind === "forfeit") {
      if (!me.forfeited && match.phase !== "finished") {
        me.forfeited = true;
        refreshHumans(match, seen, now);
        if (match.phase === "active") checkFinished(match, now, effects);
        changed = true;
      }
    } else if (action.kind === "choose-country" || action.kind === "auto-country") {
      if (match.phase !== "choosing") throw new GameError(400, "Country selection is closed");
      if (me.countryId) throw new GameError(400, "You already chose a nation");
      // Points are held on the server: the budget can never exceed the balance.
      const account = await readAccount(me.id);
      const balance = account?.points ?? 100;
      const chosen = action.kind === "auto-country" ? autoPick(match, me.id, Math.min(action.budget ?? 0, balance)) : action.countryId;
      if (!chosen || !NATION_SET.has(chosen)) throw new GameError(400, "That nation cannot be chosen");
      if (action.kind === "choose-country" && match.mode !== "royale" && !isPlayable(chosen)) {
        throw new GameError(400, "That nation cannot be chosen");
      }
      if (taken(match, me.id).has(chosen)) throw new GameError(409, "That country has already been selected");
      const price = countryPrice(chosen);
      if (price > 0) {
        const { result: paid } = await withAccount(me.id, (wallet) => {
          if (wallet.points < price) return false;
          wallet.points -= price;
          return true;
        }, me.displayName);
        if (!paid) throw new GameError(402, "Not enough points");
      }
      me.countryId = chosen;
      progress(match, seen, now, effects);
      changed = true;
    } else {
      if (match.phase !== "active" || !match.world) throw new GameError(400, "The match is not running");
      if (isEliminated(match, me) || !me.countryId) throw new GameError(400, "Your nation is out of the match");
      if (!action.command || !isCommandName(action.command)) throw new GameError(400, "Unknown order");
      setLang(action.lang ?? "en");
      const name: CommandName = action.command;
      const result = runCommand(match.world, me.countryId, name, (action.args ?? []) as never);
      outcome = { ok: result.ok, message: result.message };
      if (result.world !== match.world) {
        match.world = { ...result.world, playerId: null };
        // Surrendering to another commander takes you out of the match.
        if (name === "surrender" && result.ok && match.players.some((player) => player.countryId === action.args?.[0])) {
          me.forfeited = true;
          refreshHumans(match, seen, now);
        }
        checkFinished(match, now, effects);
        changed = true;
      }
    }
    return {
      next: changed ? match : undefined,
      result: { value: match, version: changed ? current.version + 1 : current.version },
    };
  });
  void runEffects(row.value, effects);
  return { ...matchView(row.value, row.version, action.playerId, seen, await loadChat(matchId)), outcome };
}
