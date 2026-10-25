import { tr } from './i18n';
import { aiTickSteps } from './ai';
import { pruneHistory } from './housekeeping';
import { advanceOperations } from './operations';
import { MAX_CATCH_UP_TICKS, REAL_MS_PER_TICK, tickYear } from './calendar';
import { relationsTick, trucesTick } from './diplomacy';
import { economyTick } from './economy';
import { assetsTick } from './investments';
import { resolveOffers } from './market';
import { VICTORY_SHARE, powerStandings } from './power';
import { deliverProduction } from './production';
import { trainConscripts } from './mobilization';
import { resolveAiRepairClaims } from './repairs';
import { supportTick } from './support';
import { backlashTick } from './backlash';
import { corpsTick } from './corps';
import { advanceResearch } from './research';
import { cloneWorld, logEvent, nationName } from './world';
import type { ClockMode, World } from './types';

/** Advances the world by one week, mutating it. */
export function stepWeek(world: World): void {
  for (const _ of weekSteps(world)) { /* the whole week at once */ }
}

/**
 * One week as a sequence of steps, mutating the world. The app yields to the screen between
 * steps so a week never freezes touches and scrolling; the result is the same as `stepWeek`.
 */
export function* weekSteps(world: World): Generator<void, void, void> {
  if (world.winnerId) return;
  world.tick += 1;
  economyTick(world);
  yield;
  assetsTick(world);
  for (const nation of Object.values(world.nations)) {
    if (!nation.alive) continue;
    deliverProduction(world, nation);
    trainConscripts(nation);
    advanceResearch(world, nation);
  }
  yield;
  resolveOffers(world);
  relationsTick(world);
  trucesTick(world);
  yield;
  advanceOperations(world);
  yield;
  supportTick(world);
  backlashTick(world);
  corpsTick(world);
  yield;
  yield* aiTickSteps(world);
  resolveAiRepairClaims(world);
  // No treasury ends a week in the red: shortfalls cut income and readiness instead.
  for (const nation of Object.values(world.nations)) nation.treasury = Math.max(0, nation.treasury);
  pruneHistory(world);
  if (tickYear(world.tick) !== tickYear(world.tick - 1)) {
    logEvent(world, 'system', () => tr(`بدأ عام ${tickYear(world.tick)}.`, `The year ${tickYear(world.tick)} begins.`), []);
  }
  checkVictory(world);
}

function checkVictory(world: World): void {
  const [leader] = powerStandings(world);
  if (leader && leader.share >= VICTORY_SHARE) {
    world.winnerId = leader.id;
    logEvent(
      world,
      'system',
      () => tr(
        `${nationName(world, leader.id)} أصبحت القوة العظمى المهيمنة بـ ${Math.round(leader.share * 100)}٪ من قوة العالم. انتهت الجولة.`,
        `${nationName(world, leader.id)} is now the dominant superpower with ${Math.round(leader.share * 100)}% of world power. The round is over.`,
      ),
      [leader.id],
    );
  }
}

export function advanceWeeks(world: World, weeks: number, now = Date.now()): World {
  const next = cloneWorld(world);
  for (let i = 0; i < weeks && !next.winnerId; i += 1) stepWeek(next);
  next.lastTickAt = now;
  return next;
}

export function dueTicks(world: World, now: number): number {
  if (world.clock !== 'realtime' || !world.playerId || world.winnerId) return 0;
  const due = Math.floor((now - world.lastTickAt) / REAL_MS_PER_TICK);
  return Math.max(0, Math.min(due, MAX_CATCH_UP_TICKS));
}

/**
 * Runs the weeks that passed in real time since the last tick, at most one real day's worth;
 * `limit` lets callers spread a long catch-up over several frames.
 */
export function catchUp(
  world: World,
  now: number,
  limit = MAX_CATCH_UP_TICKS,
): { world: World; ticks: number } {
  const due = dueTicks(world, now);
  if (!due) return { world, ticks: 0 };
  const base = Math.max(world.lastTickAt, now - (due + 1) * REAL_MS_PER_TICK + 1);
  const ticks = Math.min(due, limit);
  const next = cloneWorld(world);
  for (let i = 0; i < ticks && !next.winnerId; i += 1) stepWeek(next);
  next.lastTickAt = base + ticks * REAL_MS_PER_TICK;
  return { world: next, ticks };
}

export function setClock(world: World, clock: ClockMode, now = Date.now()): World {
  return { ...world, clock, lastTickAt: now };
}

export function playerDefeated(world: World): boolean {
  return !!world.playerId && !world.nations[world.playerId]?.alive;
}
