import { UNITS, isOccupyingUnit } from './data/units';
import { categoryFit, previewBattle, type BattlePreview } from './combat';
import { inventoryPower } from './power';
import type { AttackPlan, Inventory, UnitCategory, UnitId, World } from './types';

/**
 * The commander's three suggested forces for one attack, from the smallest that should win to
 * one that ends it quickly. Each is the least of the army that reaches its strength ratio.
 */
export type ForcePlanKey = 'lean' | 'decisive' | 'overwhelming';
export const FORCE_PLAN_ORDER: ForcePlanKey[] = ['lean', 'decisive', 'overwhelming'];

/** Strength ratio each plan aims for: ~94% to win, a steady advance, a quick collapse. */
export const FORCE_PLAN_RATIO: Record<ForcePlanKey, number> = { lean: 1.3, decisive: 3, overwhelming: 6 };

/** No plan strips a weapon family below this share at home: the rest defends the homeland. */
export const FORCE_PLAN_CAP = 0.85;

export type ForcePlan = {
  key: ForcePlanKey;
  force: Inventory;
  /** Share of the free army's power the plan sends, 0–1. */
  share: number;
  ratio: number;
  winChance: number;
  /** Weeks until the territory falls at the forecast pace; null when the front would not move. */
  weeks: number | null;
  /** Expected losses in one week, as a share of the power sent. */
  weeklyLoss: number;
  /** False when even the capped army falls short of the plan's ratio (the force shown is the cap). */
  reached: boolean;
};

/**
 * Weight of each weapon family on this ground: squared so the best-suited families go in first
 * (commandos before tanks in the mountains, tanks first on the plains), scaled so the best is 1.
 */
export function familyWeights(
  world: World, attackerId: string, territoryId: string, strategy: AttackPlan['strategy'], categories: Iterable<UnitCategory>,
): Map<UnitCategory, number> {
  const raw = new Map<UnitCategory, number>();
  for (const category of categories) {
    raw.set(category, categoryFit(world, attackerId, territoryId, strategy ?? 'standard', category) ** 2);
  }
  const best = Math.max(0, ...raw.values());
  return new Map([...raw].map(([category, w]) => [category, best > 0 ? w / best : 1]));
}

/**
 * Builds the three plans from the units free to reach this territory (`pool`, unit → count).
 * `shape` trims a force to what can actually go (e.g. what the ships can carry overseas).
 * Returns null when nothing can be sent.
 */
export function planForces(
  world: World,
  attackerId: string,
  territoryId: string,
  pool: [UnitId, number][],
  plan: AttackPlan,
  shape: (force: Inventory) => Inventory = (force) => force,
): Record<ForcePlanKey, ForcePlan> | null {
  const units = pool.filter(([, n]) => n > 0);
  if (!units.length) return null;
  const weights = familyWeights(world, attackerId, territoryId, plan.strategy, units.map(([id]) => UNITS[id].category));
  const lightest = Math.min(...weights.values());
  // At `top` every family is at the cap, however poorly it suits the ground.
  const top = FORCE_PLAN_CAP / Math.max(lightest, 0.05);
  const needsOccupier = units.some(([id]) => isOccupyingUnit(id));
  const poolPower = inventoryPower(Object.fromEntries(units) as Inventory) || 1;

  const mix = (scale: number): Inventory => {
    const force: Inventory = {};
    for (const [unitId, free] of units) {
      const share = Math.min(FORCE_PLAN_CAP, scale * (weights.get(UNITS[unitId].category) ?? 1));
      const n = Math.floor(free * share);
      if (n > 0) force[unitId] = n;
    }
    return shape(force);
  };
  const seen = new Map<number, { force: Inventory; preview: BattlePreview }>();
  const at = (scale: number) => {
    let hit = seen.get(scale);
    if (!hit) {
      const force = mix(scale);
      hit = { force, preview: previewBattle(world, attackerId, territoryId, force, plan) };
      seen.set(scale, hit);
    }
    return hit;
  };
  const meets = (scale: number, ratio: number) => {
    const { force, preview } = at(scale);
    if (!Object.keys(force).length) return false;
    // Without soldiers or tanks the front cannot be taken, only struck.
    if (needsOccupier && !Object.keys(force).some((id) => isOccupyingUnit(id as UnitId))) return false;
    return preview.ratio >= ratio;
  };

  const build = (key: ForcePlanKey): ForcePlan => {
    const target = FORCE_PLAN_RATIO[key];
    let scale = top;
    const reached = meets(top, target);
    if (reached) {
      // Least scale that still reaches the ratio; strength only grows with the scale.
      let low = 0;
      let high = top;
      for (let i = 0; i < 9; i++) {
        const mid = (low + high) / 2;
        if (meets(mid, target)) high = mid;
        else low = mid;
      }
      scale = high;
    }
    const { force, preview } = at(scale);
    const sent = inventoryPower(force);
    const control = world.territories[territoryId]?.control ?? 100;
    const pace = preview.forecast.progress;
    return {
      key,
      force,
      share: sent / poolPower,
      ratio: preview.ratio,
      winChance: preview.winChance,
      weeks: pace > 0 && needsOccupier ? Math.max(1, Math.ceil(control / pace)) : null,
      weeklyLoss: sent ? inventoryPower(preview.forecast.attackerLosses) / sent : 0,
      reached,
    };
  };

  return { lean: build('lean'), decisive: build('decisive'), overwhelming: build('overwhelming') };
}
