import { UNITS, isNavalUnit } from './data/units';
import { WEEKS_PER_YEAR } from './calendar';
import { MOBILIZATION_DRAG, isMobilized } from './mobilization';
import { labels } from './i18n';
import { between } from './rng';
import { settleHolds } from './holds';
import {
  BASE_INFLATION,
  inflationOf,
  oilDependence,
  rebuildRate,
  warEconomyTick,
  weeksAtWar,
} from './wareconomy';
import {
  PROCUREMENT_SHARE,
  integration,
  addUnits,
  alliesOf,
  enemiesOf,
  invalidateAggregates,
  isAtWar,
  nationGdp,
  recordGdp,
  territoriesOf,
} from './world';
import type { Inventory, Nation, UnitId, World } from './types';

/** Weekly maintenance as a share of equipment value; personnel pay sits outside procurement. */
const UPKEEP_RATE = 0.0007;
/** Hulls serve for decades, so a fleet costs less per dollar of value to keep than aircraft or tanks. */
const NAVAL_UPKEEP_FACTOR = 0.4;
/** Standing command/upkeep of the armed forces as a share of GDP, charged every week (3% a year). */
export const COMMAND_GDP_SHARE = 0.03;
/**
 * Commands are funded from the defence budget, not on top of it: the weekly budget is
 * GDP × milShare × PROCUREMENT_SHARE, so a flat 3% of GDP would bankrupt every nation.
 * The GDP-share component therefore scales with the defence allocation up to the 3% cap.
 */
export const COMMAND_BUDGET_FACTOR = 0.2;
/** Each full bracket of this many units under arms raises the per-unit upkeep price by 1×. */
const UPKEEP_BRACKET = 1000;
/** Per-unit upkeep stops escalating at this multiple of the base price, however large the arsenal. */
const UPKEEP_MAX_MULTIPLIER = 5;
/** Consecutive weeks of upkeep shortfall erase this much combat effectiveness, up to 30%. */
export const UNMAINTAINED_WEEKLY_PENALTY = 0.1;
/** The readiness penalty never exceeds this, so unmaintained forces still fight. */
export const UNMAINTAINED_MAX_PENALTY = 0.3;
/** Share of weekly defence income each active war burns on operations, fuel and munitions. */
const WAR_CHEST_DRAIN = 0.15;
/** Weeks without upkeep before a broke military starts retiring its costliest equipment. */
const MOTHBALL_AFTER_WEEKS = 12;
/** Control points a territory regains each week. */
const CONTROL_RECOVERY = 2;

/** Global shocks layered on top of each nation's trend, as annualised growth. */
export function globalShock(tick: number): number {
  if (tick >= 10 && tick < 36) return -0.12;
  if (tick >= 52 && tick < 78) return 0.04;
  return 0;
}

/** Each ally's market adds this much annual growth (scaled by the partner's relative size). */
const TRADE_GROWTH_PER_ALLY = 0.004;
const TRADE_GROWTH_CAP = 0.012;
/** Each ally pays into the budget this share of your weekly defence income (scaled the same way). */
const TRADE_DIVIDEND_PER_ALLY = 0.04;
const TRADE_DIVIDEND_CAP = 0.15;

export type AllianceTrade = {
  /** Extra annual growth from open markets with allies. */
  growth: number;
  /** Extra weekly budget, millions of USD. */
  weekly: number;
  partners: { id: string; weekly: number }[];
};

/**
 * Trade inside an alliance works both ways: every member gains. A small partner adds little to a
 * giant's economy, while the giant's market lifts the small partner a lot, as with real blocs.
 */
export function allianceTrade(world: World, nationId: string): AllianceTrade {
  const nation = world.nations[nationId];
  const own = Math.max(1, nationGdp(world, nationId));
  const base = nation ? weeklyIncome(world, nation) : 0;
  const allies = alliesOf(world, nationId).filter((id) => !enemiesOf(world, id).includes(nationId) && nationGdp(world, id) > 0);
  const partners = allies.map((id) => {
    const weight = Math.min(1, Math.sqrt(nationGdp(world, id) / own));
    return { id, weight, weekly: base * TRADE_DIVIDEND_PER_ALLY * weight };
  });
  const totalWeight = partners.reduce((sum, row) => sum + row.weight, 0);
  const dividendScale = totalWeight * TRADE_DIVIDEND_PER_ALLY > TRADE_DIVIDEND_CAP
    ? TRADE_DIVIDEND_CAP / (totalWeight * TRADE_DIVIDEND_PER_ALLY)
    : 1;
  return {
    growth: Math.min(TRADE_GROWTH_CAP, totalWeight * TRADE_GROWTH_PER_ALLY),
    weekly: partners.reduce((sum, row) => sum + row.weekly, 0) * dividendScale,
    partners: partners
      .map((row) => ({ id: row.id, weekly: row.weekly * dividendScale }))
      .sort((a, b) => b.weekly - a.weekly),
  };
}

export function weeklyIncome(world: World, nation: Nation): number {
  return (nationGdp(world, nation.id) * nation.milShare * PROCUREMENT_SHARE) / WEEKS_PER_YEAR;
}

/** What the nation's wars take off its weekly income (up to three wars count); never more than it earns. */
export function weeklyWarCost(world: World, nation: Nation): number {
  return weeklyIncome(world, nation) * WAR_CHEST_DRAIN * Math.min(3, enemiesOf(world, nation.id).length);
}

/** How hard a standing army is on the treasury: the more units in the inventory, the pricier each one. */
export function upkeepEscalation(inventory: Inventory): number {
  let total = 0;
  for (const count of Object.values(inventory)) total += count;
  return 1 + Math.min(UPKEEP_MAX_MULTIPLIER - 1, Math.floor(total / UPKEEP_BRACKET));
}

export type CommandUpkeep = {
  /** GDP-share component, millions of USD a week (defence-budget share, capped at 3% of GDP a year). */
  gdp: number;
  /** Per-unit component in millions of USD a week, escalated by the size of the inventory. */
  units: number;
  total: number;
};

/**
 * Weekly command costs (تكاليف القيادة): a share of GDP funded from the defence budget (up to
 * COMMAND_GDP_SHARE a year) plus a per-unit price that climbs one step for every full bracket of
 * units under arms. Deterministic and shared by every nation.
 */
export function weeklyUpkeep(world: World, nation: Nation): CommandUpkeep {
  const share = Math.min(COMMAND_GDP_SHARE, nation.milShare * COMMAND_BUDGET_FACTOR);
  const gdp = (nationGdp(world, nation.id) * share) / WEEKS_PER_YEAR;
  let units = 0;
  for (const [unitId, count] of Object.entries(nation.inventory) as [UnitId, number][]) {
    if (!UNITS[unitId].source || UNITS[unitId].source === 'industry') {
      units += UNITS[unitId].cost * count * UPKEEP_RATE * (isNavalUnit(unitId) ? NAVAL_UPKEEP_FACTOR : 1);
    }
  }
  // Inflation makes spare parts, fuel and contractors dearer.
  units *= upkeepEscalation(nation.inventory) * (1 + Math.max(0, inflationOf(nation) - BASE_INFLATION));
  return { gdp, units, total: gdp + units };
}

export type GrowthFactorKey =
  | 'base' | 'global' | 'trade' | 'oil' | 'wars' | 'weariness' | 'defence' | 'debt'
  | 'mobilization' | 'sanctions' | 'blockade' | 'inflation' | 'reconstruction';

export const GROWTH_FACTOR_LABELS: Record<GrowthFactorKey, string> = labels({
  base: ['النمو الطبيعي', 'Underlying growth'],
  global: ['الاقتصاد العالمي', 'World economy'],
  trade: ['تجارة الحلفاء', 'Ally trade'],
  oil: ['أسعار النفط', 'Oil prices'],
  wars: ['الحروب', 'Wars'],
  weariness: ['إنهاك الحرب الطويلة', 'War weariness'],
  defence: ['عبء الإنفاق العسكري', 'Defence burden'],
  debt: ['عجز الخزينة', 'Treasury deficit'],
  mobilization: ['التعبئة العامة', 'Mobilization'],
  sanctions: ['العقوبات', 'Sanctions'],
  blockade: ['الحصار البحري', 'Naval blockade'],
  inflation: ['التضخم', 'Inflation'],
  reconstruction: ['إعادة الإعمار', 'Reconstruction'],
});

export type GrowthFactor = { key: GrowthFactorKey; value: number };

/**
 * Everything moving a nation's annual growth, signed. Reconstruction is listed for the outlook but
 * applied as rebuilt GDP rather than as a growth rate (see `warEconomyTick`).
 */
export function growthFactors(world: World, nation: Nation): GrowthFactor[] {
  const wars = Math.min(3, enemiesOf(world, nation.id).length);
  const priceShift = Math.max(-0.7, Math.min(1.3, (world.oilPrice - 65) / 65));
  const dependence = oilDependence(world, nation.id);
  // Exporters ride high prices; importers pay for them.
  const oil = Math.max(-0.05, Math.min(0.05, dependence * priceShift * 0.25 - (dependence < 0.05 ? 0.012 * priceShift : 0)));
  const gdp = nationGdp(world, nation.id);
  const rebuild = gdp > 0
    ? territoriesOf(world, nation.id).reduce((sum, t) => sum + (t.warDamage ?? 0) * rebuildRate(world, t.id), 0) * WEEKS_PER_YEAR / gdp
    : 0;
  const rows: GrowthFactor[] = [
    { key: 'base', value: nation.growth },
    { key: 'global', value: globalShock(world.tick) },
    { key: 'trade', value: allianceTrade(world, nation.id).growth },
    { key: 'oil', value: oil },
    /** Each war costs about 4% of annual growth through disrupted trade, investment and labour. */
    { key: 'wars', value: -wars * 0.04 },
    { key: 'weariness', value: wars ? -Math.min(0.04, (weeksAtWar(world, nation.id) / WEEKS_PER_YEAR) * 0.015) : 0 },
    { key: 'defence', value: -Math.max(0, nation.milShare - 0.03) * 0.4 },
    { key: 'debt', value: (nation.unmaintainedWeeks ?? 0) > 0 ? -0.02 : 0 },
    { key: 'mobilization', value: isMobilized(world, nation) ? -MOBILIZATION_DRAG : 0 },
    { key: 'sanctions', value: -Math.min(0.1, (nation.sanctions ?? 0) * 0.18) },
    { key: 'blockade', value: -0.07 * (nation.blockade ?? 0) },
    { key: 'inflation', value: -Math.min(0.06, Math.max(0, inflationOf(nation) - 0.03) * 0.35) },
    { key: 'reconstruction', value: Math.min(0.15, rebuild) },
  ];
  return rows;
}

export function annualGrowth(world: World, nation: Nation): number {
  return growthFactors(world, nation)
    .filter((row) => row.key !== 'reconstruction')
    .reduce((sum, row) => sum + row.value, 0);
}


export type GdpTrend = {
  gdp: number;
  /** Real change over the last week, quarter (13 weeks) and year (52 weeks); null until enough weeks are recorded. */
  weekly: number | null;
  quarter: number | null;
  year: number | null;
  /** Annual growth the economy is heading for right now, rebuilding included (wars, alliances, mobilization, shocks). */
  outlook: number;
  /** Weekly GDP readings, oldest first. */
  history: number[];
};

/** Is the economy rising or falling: recorded change plus the growth it is on course for. */
export function gdpTrend(world: World, nationId: string): GdpTrend {
  const nation = world.nations[nationId];
  const history = nation?.gdpHistory ?? [];
  const gdp = nationGdp(world, nationId);
  const change = (weeks: number) => {
    const past = history[history.length - 1 - weeks];
    return history.length > weeks && past > 0 ? gdp / past - 1 : null;
  };
  return {
    gdp,
    weekly: change(1),
    quarter: change(13),
    year: change(52),
    outlook: nation?.alive ? growthFactors(world, nation).reduce((sum, row) => sum + row.value, 0) : 0,
    history,
  };
}

export function economyTick(world: World): void {
  warEconomyTick(world);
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
    // Each invader without its own assault here gives ground back; peace ends a hold.
    settleHolds(world, territory, CONTROL_RECOVERY, (a, b) => isAtWar(world, a, b));
  }
  invalidateAggregates(world);
  recordGdp(world);
  for (const nation of Object.values(world.nations)) {
    if (!nation.alive) continue;
    // War trims the week's earnings; the treasury itself never goes below zero.
    const trade = allianceTrade(world, nation.id).weekly;
    const upkeep = weeklyUpkeep(world, nation);
    const balance = Math.max(0, nation.treasury) + weeklyIncome(world, nation) + trade - weeklyWarCost(world, nation);
    if (balance >= upkeep.total) {
      nation.treasury = balance - upkeep.total;
      nation.unmaintainedWeeks = 0;
    } else {
      // تكاليف القيادة لا تُدين الخزينة: يُدفع ما يتاح ويبقى الجيش دون صيانة حتى تتحسن الحال.
      nation.treasury = Math.max(0, balance);
      nation.unmaintainedWeeks = (nation.unmaintainedWeeks ?? 0) + 1;
    }
    if ((nation.unmaintainedWeeks ?? 0) > MOTHBALL_AFTER_WEEKS) mothball(nation);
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
