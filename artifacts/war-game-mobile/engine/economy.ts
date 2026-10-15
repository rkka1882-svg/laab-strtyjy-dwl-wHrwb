import { UNITS } from './data/units';
import { WEEKS_PER_YEAR } from './calendar';
import { MOBILIZATION_DRAG, isMobilized } from './mobilization';
import { between } from './rng';
import {
  PROCUREMENT_SHARE,
  integration,
  addUnits,
  enemiesOf,
  invalidateAggregates,
  nationGdp,
} from './world';
import type { Inventory, Nation, UnitId, World } from './types';

/** Weekly maintenance as a share of equipment value; personnel pay sits outside procurement. */
const UPKEEP_RATE = 0.0007;
/** Share of weekly defence income each active war burns on operations, fuel and munitions. */
const WAR_CHEST_DRAIN = 0.15;
/** Control points a territory regains each week. */
const CONTROL_RECOVERY = 2;

/** Global shocks layered on top of each nation's trend, as annualised growth. */
export function globalShock(tick: number): number {
  if (tick >= 10 && tick < 36) return -0.12;
  if (tick >= 52 && tick < 78) return 0.04;
  return 0;
}

export function weeklyIncome(world: World, nation: Nation): number {
  return (nationGdp(world, nation.id) * nation.milShare * PROCUREMENT_SHARE) / WEEKS_PER_YEAR;
}

export function weeklyUpkeep(inventory: Inventory): number {
  let total = 0;
  for (const [unitId, count] of Object.entries(inventory) as [UnitId, number][]) {
    if (!UNITS[unitId].source || UNITS[unitId].source === 'industry') {
      total += UNITS[unitId].cost * count * UPKEEP_RATE;
    }
  }
  return total;
}

export function annualGrowth(world: World, nation: Nation): number {
  const wars = Math.min(3, enemiesOf(world, nation.id).length);
  /** Each war costs about 4% of annual growth through disrupted trade, investment and labour. */
  const defenceDrag = Math.max(0, nation.milShare - 0.03) * 0.4;
  const debt = nation.treasury < 0 ? 0.02 : 0;
  const mobilized = isMobilized(world, nation) ? MOBILIZATION_DRAG : 0;
  return nation.growth + globalShock(world.tick) - wars * 0.04 - defenceDrag - debt - mobilized;
}

export function economyTick(world: World): void {
  const growthByNation = new Map<string, number>();
  for (const nation of Object.values(world.nations)) {
    if (nation.alive) growthByNation.set(nation.id, annualGrowth(world, nation));
  }
  for (const territory of Object.values(world.territories)) {
    // أرض مضمومة حديثاً تنمو ببطء، ثم تلحق بنمو الدولة المسيطرة بعد اندماجها.
    const occupied = integration(territory, world.tick) < 1;
    const base = growthByNation.get(territory.ownerId) ?? 0.01;
    // خط جبهة داخل الإقليم: نزوح وتعطل مصانع بقدر ما خسر المدافع من السيطرة.
    const frontDrag = territory.contestedBy ? (1 - territory.control / 100) * 0.15 : 0;
    const annual = (occupied ? Math.min(base, 0.01) : base) - frontDrag + between(world, -0.01, 0.01);
    territory.gdp *= (1 + annual) ** (1 / WEEKS_PER_YEAR);
    territory.population *= 1.01 ** (1 / WEEKS_PER_YEAR);
    const underAttack = world.operations?.some((op) => op.status === 'active' && op.territoryId === territory.id);
    if (!underAttack) territory.control = Math.min(100, territory.control + CONTROL_RECOVERY);
    if (territory.outage) territory.outage -= 1;
    if (territory.control >= 100) {
      territory.contestedBy = null;
      territory.frontFrom = null;
      territory.frontPin = null;
    }
  }
  invalidateAggregates(world);
  for (const nation of Object.values(world.nations)) {
    if (!nation.alive) continue;
    const warCost = weeklyIncome(world, nation) * WAR_CHEST_DRAIN * Math.min(3, enemiesOf(world, nation.id).length);
    nation.treasury += weeklyIncome(world, nation) - weeklyUpkeep(nation.inventory) - warCost;
    if (nation.treasury < -weeklyIncome(world, nation) * WEEKS_PER_YEAR) mothball(nation);
  }
}

/** A bankrupt military retires its costliest equipment until it can pay upkeep again. */
function mothball(nation: Nation): void {
  let worst: UnitId | null = null;
  let worstCost = 0;
  for (const [unitId, count] of Object.entries(nation.inventory) as [UnitId, number][]) {
    const cost = UNITS[unitId].source ? 0 : UNITS[unitId].cost * count;
    if (cost > worstCost) {
      worst = unitId;
      worstCost = cost;
    }
  }
  if (!worst) return;
  const count = nation.inventory[worst] ?? 0;
  addUnits(nation.inventory, worst, -Math.max(1, Math.round(count * 0.01)));
}
