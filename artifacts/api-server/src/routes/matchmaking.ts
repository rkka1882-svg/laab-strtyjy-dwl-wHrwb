import { Router, type IRouter } from "express";
import {
  CancelMatchQueueParams,
  GetMatchQueryParams,
  GetMatchQueueParams,
  GetMatchQueueResponse,
  GetMatchResponse,
  JoinMatchQueueBody,
  JoinMatchQueueResponse,
  MatchActionInput,
  SubmitMatchActionBody,
  SubmitMatchActionParams,
  SubmitMatchActionResponse,
} from "@workspace/api-zod";
import countryData from "../data/country-adjacency.json";
import countryPriceData from "../data/country-prices.json";

type Mode = "solo-pvp" | "random-alliance";
type Phase = "choosing" | "active" | "finished";
type QueueEntry = {
  playerId: string;
  displayName: string;
  mode: Mode;
  lastSeen: number;
};
type Player = {
  id: string;
  displayName: string;
  team: number;
  countryId: string | null;
  forces: number;
  eliminated: boolean;
};
type BattleAction = MatchActionInput;
type Match = {
  matchId: string;
  mode: Mode;
  phase: Phase;
  round: number;
  requiredPlayers: number;
  players: Player[];
  owners: Record<string, string>;
  garrisons: Record<string, number>;
  actions: Map<string, BattleAction>;
  events: { round: number; text: string; kind: "war" | "system" }[];
  winnerTeam: number | null;
  createdAt: number;
};
type QueueView = {
  status: "idle" | "waiting" | "matched";
  mode: Mode | null;
  playersWaiting: number;
  requiredPlayers: number;
  matchId: string | null;
  position: number;
};

const router: IRouter = Router();
const queueByMode: Record<Mode, QueueEntry[]> = {
  "solo-pvp": [],
  "random-alliance": [],
};
const queueByPlayer = new Map<string, QueueEntry>();
const matchByPlayer = new Map<string, string>();
const matches = new Map<string, Match>();
const countryRows = countryData as { id: string; neighbors: string[] }[];
const countryIds = new Set(countryRows.map((row) => row.id));
/** Generated from the mobile engine's price table (engine/data/prices.ts). */
const countryPrices = countryPriceData as {
  prices: Record<string, number>;
  order: string[];
  freePool: string[];
};
const countryNeighbors = new Map(countryRows.map((row) => [row.id, row.neighbors]));
const QUEUE_TTL = 65_000;
const MATCH_TTL = 24 * 60 * 60 * 1000;

function requiredFor(mode: Mode): number {
  return mode === "random-alliance" ? 4 : 2;
}

function emptyQueue(): QueueView {
  return {
    status: "idle",
    mode: null,
    playersWaiting: 0,
    requiredPlayers: 0,
    matchId: null,
    position: 0,
  };
}

/**
 * Event text carries Arabic and English joined by U+241F; the app shows the half matching
 * the player's language (see `say` in the game engine's i18n module).
 */
function both(ar: string, en: string): string {
  return `${ar}\u241F${en}`;
}

function addEvent(match: Match, text: string, kind: "war" | "system"): void {
  match.events.unshift({ round: match.round, text, kind });
  match.events = match.events.slice(0, 100);
}

/** A country is reserved once another player in the match has chosen it. */
function isAvailable(match: Match, playerId: string, id: string): boolean {
  return !match.players.some((candidate) => candidate.countryId === id && candidate.id !== playerId);
}

/**
 * Random entry: the strongest unreserved nation the offered points cover,
 * else a random free nation nobody holds. Mirrors assignCountry in the mobile engine.
 */
function autoAssign(match: Match, playerId: string, budget: number): string | null {
  const available = (id: string) => countryIds.has(id) && isAvailable(match, playerId, id);
  if (budget > 0) {
    const best = countryPrices.order.find(
      (id) => (countryPrices.prices[id] ?? 0) <= budget && available(id),
    );
    if (best) return best;
  }
  const free = countryPrices.freePool.filter(available);
  return free.length ? free[Math.floor(Math.random() * free.length)] : null;
}

function findCountryNeighbors(id: string): string[] {
  return countryNeighbors.get(id) ?? [];
}

function defensePercent(id: string): number {
  if (["004", "364", "887", "586", "792", "400", "512"].includes(id)) return 28;
  if (["682", "434", "818", "860"].includes(id)) return 20;
  if (["076", "180", "140", "120", "116"].includes(id)) return 24;
  if (["643", "124", "704", "276"].includes(id)) return 15;
  return 10;
}

function freshGarrison(id: string): number {
  const parsed = Number.parseInt(id, 10);
  const numericId = Number.isFinite(parsed)
    ? parsed
    : [...id].reduce((hash, character) => hash * 31 + character.charCodeAt(0), 0);
  return 18_000 + ((Math.abs(numericId) * 7919) % 26_000);
}

function stateFor(match: Match, playerId: string) {
  return GetMatchResponse.parse({
    matchId: match.matchId,
    mode: match.mode,
    phase: match.phase,
    round: match.round,
    requiredPlayers: match.requiredPlayers,
    playerId,
    players: match.players.map((player) => ({
      ...player,
      submitted: match.actions.has(player.id),
    })),
    owners: match.owners,
    events: match.events,
    winnerTeam: match.winnerTeam,
  });
}

function queueState(playerId: string): QueueView {
  const matchId = matchByPlayer.get(playerId);
  if (matchId && matches.has(matchId)) {
    const match = matches.get(matchId)!;
    return {
      status: "matched",
      mode: match.mode,
      playersWaiting: match.players.length,
      requiredPlayers: match.requiredPlayers,
      matchId,
      position: 0,
    };
  }

  const entry = queueByPlayer.get(playerId);
  if (!entry) return emptyQueue();
  const waiting = queueByMode[entry.mode];
  const position = waiting.findIndex((item) => item.playerId === playerId) + 1;
  return {
    status: "waiting",
    mode: entry.mode,
    playersWaiting: waiting.length,
    requiredPlayers: requiredFor(entry.mode),
    matchId: null,
    position: Math.max(0, position),
  };
}

function prune(): void {
  const now = Date.now();
  for (const entry of [...queueByPlayer.values()]) {
    if (now - entry.lastSeen > QUEUE_TTL) {
      queueByPlayer.delete(entry.playerId);
      const queue = queueByMode[entry.mode];
      const index = queue.findIndex((item) => item.playerId === entry.playerId);
      if (index >= 0) queue.splice(index, 1);
    }
  }
  for (const [id, match] of matches) {
    if (now - match.createdAt > MATCH_TTL) {
      matches.delete(id);
      for (const player of match.players) matchByPlayer.delete(player.id);
    }
  }
}

function makeMatch(mode: Mode, group: QueueEntry[]): Match {
  const now = Date.now();
  const matchId = `match_${now.toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  const players = group.map((entry, index) => ({
    id: entry.playerId,
    displayName: entry.displayName,
    team: mode === "random-alliance" ? index % 2 : index,
    countryId: null,
    forces: 85_000,
    eliminated: false,
  }));
  const match: Match = {
    matchId,
    mode,
    phase: "choosing",
    round: 1,
    requiredPlayers: requiredFor(mode),
    players,
    owners: {},
    garrisons: {},
    actions: new Map(),
    events: [
      {
        round: 1,
        text:
          mode === "random-alliance"
            ? both("اكتمل فريقان عشوائيان. اختروا دولكم لبدء المباراة.", "Two random teams are ready. Choose your nations to start.")
            : both("اكتملت مباراة 1 ضد 1. اختر دولتك.", "Your 1 v 1 match is ready. Choose your nation."),
        kind: "system",
      },
    ],
    winnerTeam: null,
    createdAt: now,
  };
  matches.set(matchId, match);
  for (const player of players) {
    matchByPlayer.set(player.id, matchId);
    queueByPlayer.delete(player.id);
  }
  return match;
}

function resolveRound(match: Match): void {
  for (const player of match.players) {
    const action = match.actions.get(player.id);
    if (!action || action.kind !== "attack" || !action.countryId) continue;

    const origin = Object.entries(match.owners).find(
      ([countryId, owner]) =>
        owner === player.id && findCountryNeighbors(countryId).includes(action.countryId!),
    )?.[0];
    if (!origin) {
      addEvent(match, both(`${player.displayName}: تعذر تنفيذ الهجوم لغياب حدود مشتركة.`, `${player.displayName}: attack failed, no shared border.`), "system");
      continue;
    }

    const defenderId = match.owners[action.countryId];
    const defendingPlayer = defenderId
      ? match.players.find((candidate) => candidate.id === defenderId)
      : undefined;
    if (
      defenderId &&
      match.players.find((candidate) => candidate.id === player.id)?.team ===
        defendingPlayer?.team
    ) {
      addEvent(match, both(`${player.displayName}: ألغي الهجوم على أرض حليف.`, `${player.displayName}: attack on allied land cancelled.`), "system");
      continue;
    }
    const defense = match.garrisons[action.countryId] ?? freshGarrison(action.countryId);
    const terrain = defensePercent(action.countryId);
    const submitted = Math.min(action.units ?? 0, player.forces);
    if (submitted < 1000) continue;
    const won = submitted >= defense * (1 + terrain / 100);
    const lossRate = (won ? 0.16 : 0.38) + terrain / 500;
    const attackerLosses = Math.min(player.forces, Math.ceil(submitted * lossRate));
    const defenderLosses = Math.ceil(defense * (won ? 0.68 : 0.32));
    player.forces -= attackerLosses;
    if (won) {
      match.owners[action.countryId] = player.id;
      match.garrisons[action.countryId] = Math.max(
        2500,
        defense - defenderLosses,
      );
      addEvent(
        match,
        both(
          `${player.displayName} سيطر على الدولة ${action.countryId}. التضاريس زادت الدفاع ${terrain}٪.`,
          `${player.displayName} took country ${action.countryId}. Terrain added ${terrain}% to the defence.`,
        ),
        "war",
      );
    } else {
      match.garrisons[action.countryId] = Math.max(2000, defense - defenderLosses);
      addEvent(
        match,
        both(
          `صُدّ هجوم ${player.displayName} على ${action.countryId}. خسائر المهاجم ${Math.round(attackerLosses / 1000)}أ.`,
          `${player.displayName}'s attack on ${action.countryId} was repelled. Attacker losses ${Math.round(attackerLosses / 1000)}K.`,
        ),
        "war",
      );
    }
  }

  const counts = new Map<number, number>();
  for (const owner of Object.values(match.owners)) {
    const player = match.players.find((candidate) => candidate.id === owner);
    if (player) counts.set(player.team, (counts.get(player.team) ?? 0) + 1);
  }
  const winner = [...counts.entries()].find(([, territories]) => territories >= 20);
  if (winner) {
    match.winnerTeam = winner[0];
    match.phase = "finished";
    addEvent(match, both(`انتهت المباراة بفوز الفريق ${winner[0] + 1}.`, `Match over: team ${winner[0] + 1} wins.`), "system");
    return;
  }

  match.round += 1;
  match.actions.clear();
  addEvent(match, both(`بدأ الدور ${match.round}.`, `Round ${match.round} begins.`), "system");
}

router.post("/matchmaking/queue", (req, res) => {
  const parsed = JoinMatchQueueBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  prune();
  const { playerId, displayName, mode } = parsed.data;
  const existingMatch = matchByPlayer.get(playerId);
  if (existingMatch && matches.has(existingMatch)) {
    res.json(
      JoinMatchQueueResponse.parse({
        ...queueState(playerId),
      }),
    );
    return;
  }

  const existing = queueByPlayer.get(playerId);
  if (existing) {
    if (existing.mode !== mode) {
      const oldQueue = queueByMode[existing.mode];
      const oldIndex = oldQueue.findIndex((item) => item.playerId === playerId);
      if (oldIndex >= 0) oldQueue.splice(oldIndex, 1);
    } else {
      existing.lastSeen = Date.now();
      res.json(JoinMatchQueueResponse.parse(queueState(playerId)));
      return;
    }
  }

  const entry: QueueEntry = {
    playerId,
    displayName,
    mode,
    lastSeen: Date.now(),
  };
  queueByPlayer.set(playerId, entry);
  const waiting = queueByMode[mode];
  waiting.push(entry);
  const required = requiredFor(mode);

  if (waiting.length >= required) {
    const group = waiting.splice(0, required);
    const match = makeMatch(mode, group);
    req.log.info({ matchId: match.matchId, mode, players: group.length }, "Online match created");
  }
  res.json(JoinMatchQueueResponse.parse(queueState(playerId)));
});

router.get("/matchmaking/queue/:playerId", (req, res) => {
  const params = GetMatchQueueParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }
  prune();
  const queuedPlayer = queueByPlayer.get(params.data.playerId);
  if (queuedPlayer) queuedPlayer.lastSeen = Date.now();
  const view = queueState(params.data.playerId);
  res.json(GetMatchQueueResponse.parse(view));
});

router.delete("/matchmaking/queue/:playerId", (req, res) => {
  const params = CancelMatchQueueParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }
  const entry = queueByPlayer.get(params.data.playerId);
  if (entry) {
    const waiting = queueByMode[entry.mode];
    const index = waiting.findIndex((item) => item.playerId === entry.playerId);
    if (index >= 0) waiting.splice(index, 1);
    queueByPlayer.delete(entry.playerId);
  }
  res.sendStatus(204);
});

router.get("/matches", (req, res) => {
  const params = GetMatchQueryParams.safeParse(req.query);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }
  prune();
  const match = matches.get(params.data.matchId);
  if (!match) {
    res.status(404).json({ error: "Match not found" });
    return;
  }
  if (!match.players.some((player) => player.id === params.data.playerId)) {
    res.status(403).json({ error: "Player is not part of this match" });
    return;
  }
  res.json(stateFor(match, params.data.playerId));
});

router.post("/matches/:matchId/actions", (req, res) => {
  const params = SubmitMatchActionParams.safeParse(req.params);
  const parsed = SubmitMatchActionBody.safeParse(req.body);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  const match = matches.get(params.data.matchId);
  if (!match) {
    res.status(404).json({ error: "Match not found" });
    return;
  }
  const { playerId, kind, countryId, units } = parsed.data;
  const player = match.players.find((candidate) => candidate.id === playerId);
  if (!player) {
    res.status(403).json({ error: "Player is not part of this match" });
    return;
  }

  if (kind === "choose-country" || kind === "auto-country") {
    if (match.phase !== "choosing") {
      res.status(400).json({ error: "Country selection is unavailable" });
      return;
    }
    const chosen =
      kind === "auto-country" ? autoAssign(match, playerId, parsed.data.budget ?? 0) : countryId;
    if (!chosen || !countryIds.has(chosen)) {
      res.status(400).json({ error: "Country selection is unavailable" });
      return;
    }
    if (!isAvailable(match, playerId, chosen)) {
      res.status(409).json({ error: "That country has already been selected" });
      return;
    }
    if (player.countryId && player.countryId !== chosen) delete match.owners[player.countryId];
    player.countryId = chosen;
    match.owners[chosen] = playerId;
    match.garrisons[chosen] = 32_000;
    addEvent(match, both(`${player.displayName} اختار الدولة ${chosen}.`, `${player.displayName} chose country ${chosen}.`), "system");
    if (match.players.every((candidate) => candidate.countryId !== null)) {
      match.phase = "active";
      addEvent(match, both("اكتملت اختيارات الدول. بدأت المباراة.", "All nations chosen. The match begins."), "system");
    }
    res.json(SubmitMatchActionResponse.parse(stateFor(match, playerId)));
    return;
  }

  if (match.phase !== "active" || match.winnerTeam !== null) {
    res.status(400).json({ error: "The match is not accepting turn actions" });
    return;
  }
  if (match.actions.has(playerId)) {
    res.status(409).json({ error: "This player already submitted an action" });
    return;
  }
  if (kind === "attack") {
    if (!countryId || !countryIds.has(countryId) || !units) {
      res.status(400).json({ error: "Choose a valid target and force size" });
      return;
    }
    const canReach = Object.entries(match.owners).some(
      ([ownedId, owner]) =>
        owner === playerId && findCountryNeighbors(ownedId).includes(countryId),
    );
    if (!canReach) {
      res.status(400).json({ error: "Target must share a border with your territory" });
      return;
    }
    if (match.players.some(
      (ally) => match.owners[countryId] === ally.id && ally.team === player.team,
    )) {
      res.status(400).json({ error: "You cannot attack an ally" });
      return;
    }
    if (units > player.forces) {
      res.status(400).json({ error: "Not enough troops in reserve" });
      return;
    }
  }

  match.actions.set(playerId, parsed.data);
  if (match.players.every((candidate) => match.actions.has(candidate.id))) {
    resolveRound(match);
  }
  res.json(SubmitMatchActionResponse.parse(stateFor(match, playerId)));
});

export default router;
