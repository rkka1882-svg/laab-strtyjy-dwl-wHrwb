import { tr } from './i18n';
import { UNITS, isNavalUnit } from './data/units';
import { WEEKS_PER_YEAR } from './calendar';
import {
  addUnits,
  cloneWorld,
  logEvent,
  nationGdp,
  nationHasCoast,
  nationPopulation,
} from './world';
import type { ActionResult, Nation, ProductionOrder, UnitId, World } from './types';

const PER_MILLION_PEOPLE: Partial<Record<UnitId, number>> = {
  infantry: 120,
  heavyInfantry: 40,
  commando: 6,
};
/**
 * Overtime: a line can run at ×2 or ×4 its output (more shifts, subcontractors, emergency
 * imports of parts); every unit it delivers then costs this share on top of its price.
 */
export const PACE_PREMIUM: Record<number, number> = { 1: 0, 2: 0.5, 4: 1.5 };
export const PACES = [1, 2, 4] as const;

export function paceOf(nation: Nation, unitId: UnitId): number {
  return nation.pace?.[unitId] ?? 1;
}

/**
 * Factories work round the clock: every line delivers this many times its nominal annual
 * capacity over a year, so ordered weapons reach the army sooner.
 */
export const PRODUCTION_TEMPO = 1.5;

/** Units a line delivers in one week at its current pace. */
export function weeklyOutput(world: World, nation: Nation, unitId: UnitId): number {
  return (annualCapacity(world, nation, unitId) * PRODUCTION_TEMPO * paceOf(nation, unitId)) / WEEKS_PER_YEAR;
}

/** Peacetime armies cannot exceed this share of the population under arms. */
const MAX_PERSONNEL_SHARE = 0.005;

function personnel(nation: Nation): number {
  let total = 0;
  for (const order of nation.orders) {
    if (UNITS[order.unitId].source === 'population') total += order.remaining;
  }
  for (const [unitId, count] of Object.entries(nation.inventory) as [UnitId, number][]) {
    if (UNITS[unitId].source === 'population') total += count;
  }
  return total;
}

/** Units per year this nation can produce or recruit. */
export function annualCapacity(world: World, nation: Nation, unitId: UnitId): number {
  const def = UNITS[unitId];
  // A country with no sea coast has no shipyard and nowhere to base a fleet.
  if (isNavalUnit(unitId) && !nationHasCoast(world, nation.id)) return 0;
  if (def.source === 'population') {
    return Math.round(nationPopulation(world, nation.id) * (PER_MILLION_PEOPLE[unitId] ?? 0));
  }
  if (def.source === 'industry') {
    const gdpB = nationGdp(world, nation.id) / 1000;
    if (unitId === 'mortar') return Math.round(Math.min(3000, gdpB * 0.6));
    if (unitId === 'patrolBoat') return gdpB >= 10 ? Math.round(Math.min(40, gdpB * 0.01 + 2)) : 0;
    return gdpB >= 30 ? Math.round(Math.min(500, gdpB * 0.03)) : 0;
  }
  return nation.makers[unitId] ?? 0;
}

/** Spends treasury and queues units; deliveries arrive weekly at the production rate. */
/** The largest order `placeOrder` would accept right now: money, line bookings and manpower. */
export function orderLimit(world: World, nation: Nation, unitId: UnitId): number {
  const capacity = annualCapacity(world, nation, unitId);
  if (capacity <= 0) return 0;
  const queued = nation.orders
    .filter((order) => order.unitId === unitId)
    .reduce((sum, order) => sum + order.remaining, 0);
  let limit = Math.min(capacity * 3 - queued, Math.floor(nation.treasury / UNITS[unitId].cost));
  if (UNITS[unitId].source === 'population') {
    limit = Math.min(limit, Math.floor(nationPopulation(world, nation.id) * 1e6 * MAX_PERSONNEL_SHARE - personnel(nation)));
  }
  return Math.max(0, Math.floor(limit));
}

export function placeOrder(
  world: World,
  nation: Nation,
  unitId: UnitId,
  quantity: number,
): string | null {
  if (quantity <= 0) return tr('حدّد كمية أكبر من صفر.', 'Choose a quantity above zero.');
  if (isNavalUnit(unitId) && !nationHasCoast(world, nation.id)) {
    return tr('دولتك بلا ساحل بحري: لا يمكنها بناء السفن الحربية أو امتلاكها.', 'Your country has no sea coast: it cannot build or keep warships.');
  }
  const capacity = annualCapacity(world, nation, unitId);
  if (capacity <= 0) return tr('لا تملك خط إنتاج لهذه الوحدة. اشترها من السوق أو طوّرها بالبحث.', 'No production line for this unit. Buy it on the market or develop it through research.');
  const queued = nation.orders
    .filter((order) => order.unitId === unitId)
    .reduce((sum, order) => sum + order.remaining, 0);
  if (queued + quantity > capacity * 3) {
    return tr('خط الإنتاج محجوز لثلاث سنوات قادمة.', 'The production line is booked for the next three years.');
  }
  if (UNITS[unitId].source === 'population') {
    const cap = nationPopulation(world, nation.id) * 1e6 * MAX_PERSONNEL_SHARE;
    if (personnel(nation) + quantity > cap) return tr('بلغ عدد المجندين الحد الذي يحتمله السكان.', 'Recruitment has reached what the population can bear.');
  }
  const cost = quantity * UNITS[unitId].cost;
  if (cost > nation.treasury) return tr('الخزينة لا تكفي لهذا الطلب.', 'Not enough treasury for this order.');
  nation.treasury -= cost;
  // A sustained-rate order ignores `remaining`, so prepaid units must go to their own order.
  const existing = nation.orders.find((order) => order.unitId === unitId && !order.rate);
  if (existing) {
    existing.ordered = (existing.ordered ?? existing.remaining) + quantity;
    existing.remaining += quantity;
  } else nation.orders.push({ unitId, remaining: quantity, partial: 0, ordered: quantity });
  return null;
}

export function queueProduction(
  world: World,
  nationId: string,
  unitId: UnitId,
  quantity: number,
): ActionResult {
  const next = cloneWorld(world);
  const nation = next.nations[nationId];
  const error = placeOrder(next, nation, unitId, quantity);
  if (error) return { world, ok: false, message: error };
  const weeks = Math.ceil(quantity / Math.max(1 / WEEKS_PER_YEAR, weeklyOutput(next, nation, unitId)));
  const message = () => tr(
    `أُدرج ${quantity.toLocaleString('en-US')} × ${UNITS[unitId].name} في خطوط الإنتاج (~${weeks} أسبوع).`,
    `${quantity.toLocaleString('en-US')} × ${UNITS[unitId].name} added to production (~${weeks} weeks).`,
  );
  logEvent(next, 'economy', message, [nationId]);
  return { world: next, ok: true, message: message() };
}

export function deliverProduction(world: World, nation: Nation): void {
  const budget: Partial<Record<UnitId, number>> = {};
  for (const order of nation.orders) {
    if (order.rate) {
      deliverAtRate(world, nation, order);
      continue;
    }
    const base = (annualCapacity(world, nation, order.unitId) * PRODUCTION_TEMPO) / WEEKS_PER_YEAR;
    const pace = paceOf(nation, order.unitId);
    budget[order.unitId] ??= base * pace;
    const room = order.remaining - order.partial;
    let used = Math.min(room, budget[order.unitId] ?? 0);
    // Batches were prepaid at list price; overtime is billed weekly on what it delivers, and a
    // week the treasury cannot pay for it the line runs at its normal pace.
    const premium = PACE_PREMIUM[pace] ?? 0;
    if (premium > 0 && used > 0) {
      const charge = used * UNITS[order.unitId].cost * premium;
      if (charge <= nation.treasury) nation.treasury -= charge;
      else used = Math.min(used, base);
    }
    budget[order.unitId] = (budget[order.unitId] ?? 0) - used;
    order.partial += used;
    const done = Math.floor(order.partial + 1e-9);
    if (done > 0) {
      addUnits(nation.inventory, order.unitId, done);
      order.partial -= done;
      order.remaining -= done;
    }
  }
  nation.orders = nation.orders.filter((order) => order.rate || order.remaining > 0);
}

/** Weekly units/week a sustained rate may target: the line running flat out at nominal capacity. */
export function productionRateCap(world: World, nation: Nation, unitId: UnitId): number {
  return weeklyOutput(world, nation, unitId);
}

/** Price of one unit off this nation's line at its current pace. */
export function paceUnitCost(nation: Nation, unitId: UnitId): number {
  return UNITS[unitId].cost * (1 + (PACE_PREMIUM[paceOf(nation, unitId)] ?? 0));
}

/** Runs a line at normal pace (1) or overtime (2 or 4), for every batch and weekly order on it. */
export function setProductionPace(world: World, nationId: string, unitId: UnitId, pace: number): ActionResult {
  const nation = world.nations[nationId];
  if (!PACES.includes(pace as (typeof PACES)[number])) return { world, ok: false, message: tr('سرعة غير متاحة.', 'Unavailable pace.') };
  if (annualCapacity(world, nation, unitId) <= 0) {
    return { world, ok: false, message: tr('لا تملك خط إنتاج لهذه الوحدة.', 'No production line for this unit.') };
  }
  const next = cloneWorld(world);
  const target = next.nations[nationId];
  target.pace ??= {};
  if (pace === 1) delete target.pace[unitId];
  else target.pace[unitId] = pace;
  // A weekly line keeps its share of the line's output when the pace changes.
  const order = target.orders.find((row) => row.unitId === unitId && row.rate);
  if (order) order.rate = Math.min(order.rate! * pace / paceOf(nation, unitId), productionRateCap(next, target, unitId));
  return {
    world: next,
    ok: true,
    message: pace === 1
      ? tr(`عاد خط ${UNITS[unitId].name} إلى السرعة العادية.`, `${UNITS[unitId].name} line back to normal pace.`)
      : tr(
        `خط ${UNITS[unitId].name} يعمل الآن ×${pace}: تصل القوات أسرع، وكل وحدة تكلف +${Math.round(PACE_PREMIUM[pace] * 100)}٪.`,
        `${UNITS[unitId].name} line now runs ×${pace}: troops arrive faster, each unit costs +${Math.round(PACE_PREMIUM[pace] * 100)}%.`,
      ),
  };
}

/**
 * Sets (or with `weeklyRate` 0, cancels) a sustained weekly output on an existing line. Units are
 * paid one at a time on delivery; a week the treasury cannot cover a unit is skipped and the line
 * flags itself paused until it can pay again.
 */
export function setProductionRate(
  world: World,
  nationId: string,
  unitId: UnitId,
  weeklyRate: number,
): ActionResult {
  const nation = world.nations[nationId];
  const cap = productionRateCap(world, nation, unitId);
  if (cap <= 0) {
    return { world, ok: false, message: tr('لا تملك خط إنتاج لهذه الوحدة.', 'No production line for this unit.') };
  }
  if (weeklyRate < 0 || weeklyRate > cap + 1e-9) {
    return {
      world,
      ok: false,
      message: tr(
        `المعدل الأقصى لهذا الخط ${cap >= 1 ? Math.floor(cap) : cap.toFixed(2)} وحدة أسبوعياً.`,
        `This line supports at most ${cap >= 1 ? Math.floor(cap) : cap.toFixed(2)} units a week.`,
      ),
    };
  }
  const next = cloneWorld(world);
  const target = next.nations[nationId];
  const existing = target.orders.find((order) => order.unitId === unitId && order.rate);
  if (weeklyRate <= 0) {
    if (!existing) return { world, ok: false, message: tr('لا يوجد إنتاج مستمر لهذه الوحدة.', 'No sustained output for this unit.') };
    target.orders = target.orders.filter((order) => order !== existing);
    const message = () => tr(`أُلغي الإنتاج المستمر لـ${UNITS[unitId].name}.`, `Sustained ${UNITS[unitId].name} output cancelled.`);
    logEvent(next, 'economy', message, [nationId]);
    return { world: next, ok: true, message: message() };
  }
  if (existing) {
    existing.rate = weeklyRate;
    existing.paused = false;
  } else {
    target.orders.push({ unitId, remaining: 0, partial: 0, rate: weeklyRate, delivered: 0 });
  }
  const message = () => tr(
    `أُعدّ خط ${UNITS[unitId].name} لإنتاج ${weeklyRate >= 1 ? weeklyRate : weeklyRate.toFixed(2)} وحدة أسبوعياً.`,
    `${UNITS[unitId].name} line set to ${weeklyRate >= 1 ? weeklyRate : weeklyRate.toFixed(2)} units a week.`,
  );
  logEvent(next, 'economy', message, [nationId]);
  return { world: next, ok: true, message: message() };
}

/** Delivers one week of a sustained order: charge per unit, skip and flag the week the treasury falls short. */
function deliverAtRate(world: World, nation: Nation, order: ProductionOrder): void {
  const def = UNITS[order.unitId];
  const unitCost = paceUnitCost(nation, order.unitId);
  order.partial += Math.min(order.rate ?? 0, productionRateCap(world, nation, order.unitId));
  let due = Math.floor(order.partial + 1e-9);
  order.partial -= due;
  if (def.source === 'population') {
    const room = nationPopulation(world, nation.id) * 1e6 * MAX_PERSONNEL_SHARE - personnel(nation);
    due = Math.max(0, Math.min(due, Math.floor(room)));
  }
  let delivered = 0;
  while (delivered < due && nation.treasury >= unitCost) {
    nation.treasury -= unitCost;
    delivered += 1;
  }
  if (delivered > 0) {
    addUnits(nation.inventory, order.unitId, delivered);
    order.delivered = (order.delivered ?? 0) + delivered;
  }
  const paused = delivered < due;
  if (paused && !order.paused) {
    logEvent(
      world,
      'economy',
      () => tr(
        `توقف إنتاج ${def.name} مؤقتاً: الخزينة لا تغطي ثمن الوحدة.`,
        `${def.name} production paused: the treasury cannot cover the unit price.`,
      ),
      [nation.id],
    );
  }
  order.paused = paused;
}

/** One-off cost to set up a domestic line for a weapon the nation does not yet build. */
export function lineFee(unitId: UnitId): number {
  return Math.max(300, Math.round(UNITS[unitId].cost * 40));
}

/** Annual output of a newly opened line: a fraction of the leading maker's, at least two units. */
export function newLineCapacity(unitId: UnitId): number {
  const best = Math.max(0, ...Object.values(UNITS[unitId].makers));
  return Math.max(2, Math.round(best * 0.25));
}

export function openProductionLine(world: World, nationId: string, unitId: UnitId): ActionResult {
  const nation = world.nations[nationId];
  if (UNITS[unitId].source) return { world, ok: false, message: tr('هذه الوحدة متاحة دائماً.', 'This unit is always available.') };
  if (isNavalUnit(unitId) && !nationHasCoast(world, nationId)) {
    return { world, ok: false, message: tr('لا يمكن بناء أحواض سفن في دولة بلا بحر.', 'A country without a coast cannot build shipyards.') };
  }
  if (annualCapacity(world, nation, unitId) > 0) return { world, ok: false, message: tr('تملك خط إنتاج لهذه الوحدة.', 'You already have a production line for this unit.') };
  const fee = lineFee(unitId);
  if (nation.treasury < fee) return { world, ok: false, message: tr(`فتح الخط يحتاج ${Math.round(fee)} مليون $.`, `Opening the line costs $${Math.round(fee)}M.`) };
  const next = cloneWorld(world);
  next.nations[nationId].treasury -= fee;
  next.nations[nationId].makers[unitId] = newLineCapacity(unitId);
  const message = () => tr(
    `افتُتح خط إنتاج ${UNITS[unitId].name} (${newLineCapacity(unitId)} سنوياً).`,
    `${UNITS[unitId].name} production line opened (${newLineCapacity(unitId)} a year).`,
  );
  logEvent(next, 'economy', message, [nationId]);
  return { world: next, ok: true, message: message() };
}
