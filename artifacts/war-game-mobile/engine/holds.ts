import type { Hold, MapPoint, Territory, World } from './types';

/**
 * Ground held inside a territory, per nation. Each invader pushes its own share from its own
 * border, so two allies fighting the same enemy each keep what they took. When the territory
 * falls it goes to the largest holder; friendly partners keep their share as a settled zone
 * (with that share of the land's economy) instead of the strongest ally sweeping everything.
 */

export function heldShare(territory: Territory | undefined, nationId: string): number {
  return territory?.holds?.[nationId]?.share ?? 0;
}

export function totalHeld(territory: Territory): number {
  return Object.values(territory.holds ?? {}).reduce((sum, hold) => sum + hold.share, 0);
}

export function zoneShare(territory: Territory, nationId: string): number {
  return territory.zones?.[nationId]?.share ?? 0;
}

export function totalZones(territory: Territory): number {
  return Object.values(territory.zones ?? {}).reduce((sum, zone) => sum + zone.share, 0);
}

/** Keeps the legacy single-front fields pointing at the largest holder. */
export function syncFront(territory: Territory): void {
  const lead = Object.entries(territory.holds ?? {}).sort(([, a], [, b]) => b.share - a.share)[0];
  territory.contestedBy = lead?.[0] ?? null;
  territory.frontFrom = lead?.[1].from ?? null;
  territory.frontPin = lead?.[1].pin ?? null;
  if (territory.holds && !lead) delete territory.holds;
}

/** One engagement's ground: positive progress widens the attacker's share, negative gives it back. */
export function advanceHold(
  territory: Territory,
  attackerId: string,
  progress: number,
  fromId: string | null,
  pin: MapPoint | null,
): void {
  const holds = (territory.holds ??= {});
  const current = holds[attackerId];
  const room = Math.max(0, 100 - totalHeld(territory));
  const share = Math.max(0, (current?.share ?? 0) + Math.min(progress, room));
  if (share <= 0.01) delete holds[attackerId];
  else holds[attackerId] = { share, from: progress > 0 ? fromId : current?.from ?? fromId, pin: progress > 0 ? pin : current?.pin ?? pin };
  territory.control = Math.min(territory.control, 100 - totalHeld(territory));
  syncFront(territory);
}

/**
 * The territory has fallen: it goes to the largest holder (the final attacker wins ties), the
 * new owner's friends keep their ground as settled zones, and anyone still at war with the new
 * owner keeps fighting for its share.
 */
export function partitionOnCapture(world: World, territory: Territory, attackerId: string, at: (a: string, b: string) => boolean): string {
  const holders = Object.entries(territory.holds ?? {})
    .filter(([id, hold]) => world.nations[id]?.alive && hold.share > 0 && at(id, territory.ownerId));
  const winnerId = holders
    .reduce<[string, number]>((best, [id, hold]) => (hold.share > best[1] ? [id, hold.share] : best), [attackerId, heldShare(territory, attackerId)])[0];
  const zones: Record<string, Hold> = {};
  const holds: Record<string, Hold> = {};
  for (const [id, hold] of holders) {
    if (id === winnerId) continue;
    if (at(id, winnerId)) holds[id] = hold;
    else zones[id] = hold;
  }
  for (const [id, zone] of Object.entries(territory.zones ?? {})) {
    if (id !== winnerId && world.nations[id]?.alive) zones[id] = { ...zone, share: zone.share + (zones[id]?.share ?? 0) };
  }
  territory.zones = Object.keys(zones).length ? zones : undefined;
  territory.holds = Object.keys(holds).length ? holds : undefined;
  syncFront(territory);
  return winnerId;
}

/**
 * Weekly upkeep: holders without an assault of their own lose ground to the owner's recovery,
 * peace or death ends a hold, and a zone whose holder goes to war with the owner becomes a front.
 */
export function settleHolds(world: World, territory: Territory, recovery: number, atWar: (a: string, b: string) => boolean): void {
  for (const [id, zone] of Object.entries(territory.zones ?? {})) {
    if (!world.nations[id]?.alive || id === territory.ownerId) delete territory.zones![id];
    else if (atWar(id, territory.ownerId)) {
      delete territory.zones![id];
      (territory.holds ??= {})[id] = zone;
    }
  }
  if (territory.zones && !Object.keys(territory.zones).length) delete territory.zones;
  for (const [id, hold] of Object.entries(territory.holds ?? {})) {
    const assaulting = world.operations?.some((op) => op.status === 'active' && op.territoryId === territory.id && op.attackerId === id);
    if (!world.nations[id]?.alive || id === territory.ownerId || !atWar(id, territory.ownerId)) delete territory.holds![id];
    else if (!assaulting) {
      hold.share -= recovery;
      if (hold.share <= 0.01) delete territory.holds![id];
    }
  }
  territory.control = Math.min(territory.control, 100 - totalHeld(territory));
  syncFront(territory);
}
