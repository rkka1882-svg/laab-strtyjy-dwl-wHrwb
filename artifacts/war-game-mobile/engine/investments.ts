import { labels, tr } from './i18n';
import { CHOKEPOINTS, HUBS, LANDLOCKED } from './data/assets';
import { miningBase } from './data/resources';
import { chance, between, pick } from './rng';
import {
  cloneWorld,
  enemiesOf,
  invalidateAggregates,
  logEvent,
  placeName,
  territoriesOf,
} from './world';
import type { ActionResult, Territory, World } from './types';

export type InvestmentKind = 'airport' | 'port' | 'extraction' | 'mining';

export const MAX_LEVEL = 8;
/** Share of an extra barrel's value that reaches the war chest after costs and the civil budget. */
const OIL_TO_CHEST = 0.1;
/** Extra output per extraction level. */
const EXTRACTION_STEP = 0.15;
const COST_BASE: Record<InvestmentKind, number> = { airport: 400, port: 600, extraction: 1500, mining: 800 };
const COST_GROWTH: Record<InvestmentKind, number> = { airport: 1.7, port: 1.7, extraction: 1.8, mining: 1.7 };
/** Producers whose wars move the oil market. */
const MAJOR_PRODUCERS = ['682', '643', '840', '368', '364', '784', '414', '124'];

export const INVESTMENT_LABELS: Record<InvestmentKind, string> = labels({
  airport: ['المطارات', 'Airports'],
  port: ['الموانئ والممرات المائية', 'Ports & waterways'],
  extraction: ['استخراج النفط', 'Oil extraction'],
  mining: ['المناجم (ذهب ومعادن)', 'Mines (gold & minerals)'],
});

export function investmentCost(territory: Territory, kind: InvestmentKind): number {
  const level = territory[kind];
  const chokepoint = kind === 'port' && CHOKEPOINTS[territory.id] ? 1.5 : 1;
  return Math.round(COST_BASE[kind] * COST_GROWTH[kind] ** level * chokepoint);
}

export function investmentBlocker(territory: Territory, kind: InvestmentKind): string | null {
  if (territory[kind] >= MAX_LEVEL) return tr('بلغ أعلى مستوى.', 'Maximum level reached.');
  if (kind === 'port' && LANDLOCKED.has(territory.id)) return tr('دولة حبيسة بلا سواحل.', 'Landlocked: no coastline.');
  if (kind === 'extraction' && territory.reserves <= 0) return tr('لا احتياطيات نفطية هنا.', 'No oil reserves here.');
  if (kind === 'mining' && miningBase(territory.id) <= 0) return tr('لا مناجم ذهب أو معادن هنا.', 'No gold or mineral mines here.');
  return null;
}

export function oilOutput(territory: Territory): number {
  if (territory.reserves <= 0 || (territory.outage ?? 0) > 0) return 0;
  return territory.output * (1 + EXTRACTION_STEP * territory.extraction);
}

/** Weekly war-chest income from a territory's assets, millions of USD. */
export function assetIncome(world: World, territory: Territory) {
  const gdpB = territory.gdp / 1000;
  // An enemy blockade closes the ports and strands most crude exports.
  const blockade = world.nations[territory.ownerId]?.blockade ?? 0;
  const oil = oilOutput(territory) * 7 * world.oilPrice * OIL_TO_CHEST * (1 - 0.7 * blockade);
  const airport = territory.airport * 3 * (HUBS[territory.id] ?? 1) * (1 + gdpB / 1500);
  const chokepoint = CHOKEPOINTS[territory.id];
  const port = (chokepoint
    ? chokepoint.base * 0.35 * (1 + 0.3 * territory.port)
    : territory.port * 1.5 * (1 + gdpB / 2000)) * (1 - blockade);
  const mining = miningBase(territory.id) * (1 + 0.3 * territory.mining);
  return { oil, airport, port, mining, total: oil + airport + port + mining };
}

export function nationAssetIncome(world: World, nationId: string) {
  const sum = { oil: 0, airport: 0, port: 0, mining: 0, total: 0 };
  for (const territory of territoriesOf(world, nationId)) {
    const income = assetIncome(world, territory);
    sum.oil += income.oil;
    sum.airport += income.airport;
    sum.port += income.port;
    sum.mining += income.mining;
    sum.total += income.total;
  }
  return sum;
}

function applyInvestment(world: World, nationId: string, territory: Territory, kind: InvestmentKind): string | null {
  const nation = world.nations[nationId];
  const blocker = investmentBlocker(territory, kind);
  if (blocker) return blocker;
  if (territory.ownerId !== nationId) return tr('الإقليم ليس تحت سيطرتك.', 'This territory is not under your control.');
  const cost = investmentCost(territory, kind);
  if (nation.treasury < cost) return tr('الخزينة لا تكفي لهذا الاستثمار.', 'Not enough treasury for this investment.');
  nation.treasury -= cost;
  territory[kind] += 1;
  territory.gdp += cost * 0.5;
  invalidateAggregates(world);
  return null;
}

export function invest(world: World, nationId: string, territoryId: string, kind: InvestmentKind): ActionResult {
  const next = cloneWorld(world);
  const territory = next.territories[territoryId];
  const error = applyInvestment(next, nationId, territory, kind);
  if (error) return { world, ok: false, message: error };
  const message = () => tr(
    `${INVESTMENT_LABELS[kind]} في ${placeName(next, territory.id)} ارتفعت إلى المستوى ${territory[kind]}.`,
    `${INVESTMENT_LABELS[kind]} in ${placeName(next, territory.id)} raised to level ${territory[kind]}.`,
  );
  logEvent(next, 'economy', message, [nationId]);
  return { world: next, ok: true, message: message() };
}

function updateOilPrice(world: World): void {
  const covid = world.tick >= 10 && world.tick < 22;
  const producersAtWar = MAJOR_PRODUCERS.some((id) => enemiesOf(world, id).length > 0);
  const target = covid ? 25 : 65 + (producersAtWar ? 25 : 0);
  const next = world.oilPrice + (target - world.oilPrice) * 0.08 + between(world, -3, 3);
  world.oilPrice = Math.round(Math.max(18, Math.min(150, next)) * 10) / 10;
}

/** Collects asset income, draws down oil reserves and moves the oil price. */
export function assetsTick(world: World): void {
  updateOilPrice(world);
  for (const territory of Object.values(world.territories)) {
    const owner = world.nations[territory.ownerId];
    if (!owner?.alive) continue;
    owner.treasury += assetIncome(world, territory).total;
    if (territory.reserves > 0) {
      const before = territory.reserves;
      territory.reserves = Math.max(0, territory.reserves - (oilOutput(territory) * 7) / 1000);
      if (before > 0 && territory.reserves === 0) {
        logEvent(world, 'economy', () => tr(`نضبت احتياطيات النفط في ${placeName(world, territory.id)}.`, `Oil reserves in ${placeName(world, territory.id)} have run dry.`), [owner.id]);
      }
    }
  }
}

/** AI governments occasionally put spare money into their best-paying asset. */
export function aiInvest(world: World, nationId: string): void {
  const nation = world.nations[nationId];
  if (!chance(world, 0.02)) return;
  const options = territoriesOf(world, nationId).flatMap((territory) =>
    (['extraction', 'airport', 'port', 'mining'] as InvestmentKind[])
      .filter((kind) => !investmentBlocker(territory, kind))
      .filter((kind) => kind !== 'airport' || (HUBS[territory.id] ?? 0) > 1)
      .filter((kind) => kind !== 'port' || !!CHOKEPOINTS[territory.id])
      .map((kind) => ({ territory, kind })),
  );
  const choice = pick(world, options);
  if (!choice || nation.treasury < investmentCost(choice.territory, choice.kind) * 3) return;
  applyInvestment(world, nationId, choice.territory, choice.kind);
}
