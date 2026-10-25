import type { World } from './types';

/** Finished deals, operations, paid claims and ended support drop off this many weeks after they close. */
export const CLOSED_RECORD_WEEKS = 6;
/** Battle reports older than this are gone; the front itself lives on the territories. */
export const BATTLE_RECORD_WEEKS = 12;
/** Chronicle entries older than this are dropped. */
export const EVENT_RECORD_WEEKS = 26;

/**
 * Drops records nothing needs any more, so the save stays small and lists stay short.
 * Anything still open is kept: pending or shipping deals (their escrow lives on them), active
 * operations and support, and repair claims still owed (a rejected claim is due at peace).
 */
export function pruneHistory(world: World): void {
  const closedBefore = world.tick - CLOSED_RECORD_WEEKS;
  world.offers = world.offers.filter((offer) =>
    offer.status === 'pending' || (offer.remaining ?? 0) > 0 || (offer.resolvedTick ?? offer.createdTick) > closedBefore);
  world.operations = world.operations.filter((op) =>
    op.status === 'active' || (op.finishedTick ?? op.startedTick) > closedBefore);
  world.repairClaims = world.repairClaims.filter((claim) =>
    claim.status !== 'paid' || (claim.resolvedTick ?? claim.createdTick) > closedBefore);
  if (world.supports) {
    world.supports = world.supports.filter((support) =>
      support.status === 'active' || (support.endedTick ?? support.untilTick) > closedBefore);
  }
  world.battles = world.battles.filter((battle) => battle.tick > world.tick - BATTLE_RECORD_WEEKS);
  world.events = world.events.filter((event) => event.tick > world.tick - EVENT_RECORD_WEEKS);
}
