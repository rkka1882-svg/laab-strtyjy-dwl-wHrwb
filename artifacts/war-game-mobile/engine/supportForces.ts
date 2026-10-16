import type { Inventory, Support, UnitId, World } from './types';

/**
 * Troops lent through war support stay in the lender's inventory: they are reserved like units on
 * an active front, and they fight (and die) alongside the side they were sent to help.
 * Kept free of other engine imports so combat can read it without a cycle.
 */

export function activeSupports(world: World): Support[] {
  return (world.supports ?? []).filter((support) => support.status === 'active');
}

/** Units a nation has lent abroad as expeditionary troops. */
export function loanedTroops(world: World, nationId: string): Inventory {
  const out: Inventory = {};
  for (const support of activeSupports(world)) {
    if (support.kind !== 'troops' || support.supporterId !== nationId) continue;
    for (const [unitId, count] of Object.entries(support.units ?? {}) as [UnitId, number][]) {
      if (count > 0) out[unitId] = (out[unitId] ?? 0) + count;
    }
  }
  return out;
}

/** Foreign volunteers fighting for `recipientId` against `enemyId`, scaled to the share present. */
export function expeditionaryContributors(
  world: World,
  recipientId: string,
  enemyId: string,
  share: number,
): { nationId: string; force: Inventory }[] {
  const out: { nationId: string; force: Inventory }[] = [];
  for (const support of activeSupports(world)) {
    if (support.kind !== 'troops' || support.recipientId !== recipientId || support.enemyId !== enemyId) continue;
    if (!world.nations[support.supporterId]?.alive) continue;
    const force: Inventory = {};
    for (const [unitId, count] of Object.entries(support.units ?? {}) as [UnitId, number][]) {
      const scaled = Math.floor(count * share);
      if (scaled > 0) force[unitId] = scaled;
    }
    if (Object.keys(force).length) out.push({ nationId: support.supporterId, force });
  }
  return out;
}
