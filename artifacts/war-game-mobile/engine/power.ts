import { UNITS } from './data/units';
import { UNMAINTAINED_MAX_PENALTY, UNMAINTAINED_WEEKLY_PENALTY } from './economy';
import { nationGdp } from './world';
import type { Inventory, Nation, UnitDef, UnitId, World } from './types';

/** A nation wins once it holds this share of the world's combined economic and military power. */
export const VICTORY_SHARE = 0.6;

export function unitPower(def: UnitDef): number {
  return def.ground + def.defense * 0.5 + def.air + def.antiAir * 0.3 + def.naval * 0.5;
}

export function combatMultiplier(nation: Nation): number {
  const intel = Math.min(0.15, nation.intelPartners.length * 0.05);
  const unmaintained = Math.min(
    UNMAINTAINED_MAX_PENALTY,
    (nation.unmaintainedWeeks ?? 0) * UNMAINTAINED_WEEKLY_PENALTY,
  );
  return 1 + (nation.techLevel - 1) * 0.05 + intel - unmaintained;
}

export function inventoryPower(inventory: Inventory): number {
  let total = 0;
  for (const [unitId, count] of Object.entries(inventory) as [UnitId, number][]) {
    total += unitPower(UNITS[unitId]) * count;
  }
  return total;
}

export function militaryPower(world: World, nationId: string): number {
  const nation = world.nations[nationId];
  if (!nation?.alive) return 0;
  return inventoryPower(nation.inventory) * combatMultiplier(nation);
}

export type Standing = {
  id: string;
  gdp: number;
  military: number;
  gdpShare: number;
  militaryShare: number;
  share: number;
};

export function powerStandings(world: World): Standing[] {
  const rows = Object.values(world.nations)
    .filter((nation) => nation.alive)
    .map((nation) => ({
      id: nation.id,
      gdp: nationGdp(world, nation.id),
      military: militaryPower(world, nation.id),
    }));
  const totalGdp = rows.reduce((sum, row) => sum + row.gdp, 0) || 1;
  const totalMilitary = rows.reduce((sum, row) => sum + row.military, 0) || 1;
  return rows
    .map((row) => {
      const gdpShare = row.gdp / totalGdp;
      const militaryShare = row.military / totalMilitary;
      return { ...row, gdpShare, militaryShare, share: (gdpShare + militaryShare) / 2 };
    })
    .sort((a, b) => b.share - a.share);
}
