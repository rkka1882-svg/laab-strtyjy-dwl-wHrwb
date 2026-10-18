import { createHash } from "node:crypto";
import { getStore } from "./store";
import { GameError } from "./errors";

/**
 * Commander accounts: points, record and 1 v 1 rating live on the server, so they survive a
 * reinstall of the match screen and online prices cannot be faked. The device's random player id
 * is the secret that owns the account; other players only ever see `publicId`.
 */
export const STARTING_POINTS = 100;
export const VICTORY_REWARD = 50;
const START_RATING = 1000;
const ELO_K = 32;
/** Points a device may bring from its old local wallet on first sync. */
const MAX_IMPORTED_POINTS = 2000;
const LEADERBOARD_SIZE = 20;

export type Account = {
  id: string;
  publicId: string;
  name: string;
  points: number;
  wins: number;
  losses: number;
  /** Rated 1 v 1 games only. */
  rating: number;
  ratedGames: number;
  /** Single-player campaigns already rewarded, so a victory pays once. */
  rewarded: string[];
  pushToken?: string;
  /** Language for push notifications. */
  lang?: "ar" | "en";
  createdAt: number;
};

export type AccountView = Omit<Account, "id" | "rewarded" | "pushToken" | "createdAt" | "lang">;
type LeaderRow = { publicId: string; name: string; rating: number; wins: number; losses: number };

export function publicIdOf(playerId: string): string {
  return createHash("sha256").update(`apex:${playerId}`).digest("hex").slice(0, 16);
}

const key = (playerId: string) => `account:${playerId}`;
const LEADERBOARD = "leaderboard:solo-pvp";

export function accountView(account: Account): AccountView {
  const { id: _id, rewarded: _rewarded, pushToken: _push, createdAt: _created, lang: _lang, ...view } = account;
  return view;
}

function blank(playerId: string, name: string, points = STARTING_POINTS): Account {
  return {
    id: playerId,
    publicId: publicIdOf(playerId),
    name,
    points,
    wins: 0,
    losses: 0,
    rating: START_RATING,
    ratedGames: 0,
    rewarded: [],
    createdAt: Date.now(),
  };
}

/** Changes one account under its lock; creates it with the starting balance if it is new. */
export async function withAccount<R>(
  playerId: string,
  fn: (account: Account) => R,
  name = "Commander",
): Promise<{ account: Account; result: R }> {
  const store = await getStore();
  return store.update<Account, { account: Account; result: R }>(key(playerId), (row) => {
    const account = row?.value ?? blank(playerId, name);
    const result = fn(account);
    return { next: account, result: { account, result } };
  });
}

/**
 * First contact from a device creates its account, carrying over the points of its old local
 * wallet (capped); later calls refresh the name and the push token.
 */
export async function syncAccount(input: {
  playerId: string;
  displayName?: string;
  localPoints?: number;
  pushToken?: string;
  lang?: "ar" | "en";
}): Promise<AccountView> {
  const store = await getStore();
  const account = await store.update<Account, Account>(key(input.playerId), (row) => {
    const account =
      row?.value ??
      blank(
        input.playerId,
        input.displayName ?? "Commander",
        Math.max(STARTING_POINTS, Math.min(MAX_IMPORTED_POINTS, Math.floor(input.localPoints ?? STARTING_POINTS))),
      );
    if (input.displayName) account.name = input.displayName;
    if (input.pushToken !== undefined) account.pushToken = input.pushToken || undefined;
    if (input.lang) account.lang = input.lang;
    return { next: account, result: account };
  });
  return accountView(account);
}

export async function spendPoints(playerId: string, amount: number): Promise<AccountView> {
  const { account, result } = await withAccount(playerId, (account) => {
    if (amount <= 0) return true;
    if (account.points < amount) return false;
    account.points -= amount;
    return true;
  });
  if (!result) throw new GameError(402, "Not enough points");
  return accountView(account);
}

/** A single-player victory, paid once per campaign. */
export async function rewardCampaign(playerId: string, campaignId: string): Promise<AccountView> {
  const { account } = await withAccount(playerId, (account) => {
    if (account.rewarded.includes(campaignId)) return;
    account.points += VICTORY_REWARD;
    account.rewarded = [...account.rewarded, campaignId].slice(-200);
  });
  return accountView(account);
}

export async function readAccount(playerId: string): Promise<Account | null> {
  const store = await getStore();
  return (await store.read<Account>(key(playerId)))?.value ?? null;
}

export async function leaderboard(): Promise<LeaderRow[]> {
  const store = await getStore();
  return (await store.read<LeaderRow[]>(LEADERBOARD))?.value ?? [];
}

async function updateLeaderboard(rows: Account[]): Promise<void> {
  const store = await getStore();
  await store.update<LeaderRow[], void>(LEADERBOARD, (row) => {
    const board = new Map((row?.value ?? []).map((entry) => [entry.publicId, entry]));
    for (const account of rows) {
      board.set(account.publicId, {
        publicId: account.publicId,
        name: account.name,
        rating: account.rating,
        wins: account.wins,
        losses: account.losses,
      });
    }
    const next = [...board.values()].sort((a, b) => b.rating - a.rating).slice(0, LEADERBOARD_SIZE);
    return { next, result: undefined };
  });
}

/**
 * Settles a finished match once: +50 points and a win for the winners, a loss for everyone else,
 * and an Elo update when it was a rated 1 v 1.
 */
export async function settleMatch(players: { id: string; team: number }[], winnerTeam: number | null, rated: boolean): Promise<void> {
  const winners = players.filter((player) => winnerTeam !== null && winnerTeam >= 0 && player.team === winnerTeam);
  const losers = players.filter((player) => !winners.includes(player));
  let delta = 0;
  if (rated && winners.length === 1 && losers.length === 1) {
    const [a, b] = await Promise.all([readAccount(winners[0].id), readAccount(losers[0].id)]);
    const ra = a?.rating ?? START_RATING;
    const rb = b?.rating ?? START_RATING;
    const expected = 1 / (1 + 10 ** ((rb - ra) / 400));
    delta = Math.round(ELO_K * (1 - expected));
  }
  const touched: Account[] = [];
  for (const player of winners) {
    const { account } = await withAccount(player.id, (account) => {
      account.points += VICTORY_REWARD;
      account.wins += 1;
      if (delta) {
        account.rating += delta;
        account.ratedGames += 1;
      }
    });
    touched.push(account);
  }
  for (const player of losers) {
    const { account } = await withAccount(player.id, (account) => {
      account.losses += 1;
      if (delta) {
        account.rating = Math.max(100, account.rating - delta);
        account.ratedGames += 1;
      }
    });
    touched.push(account);
  }
  if (delta) await updateLeaderboard(touched);
}
