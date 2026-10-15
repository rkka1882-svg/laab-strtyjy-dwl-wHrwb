import { tr } from './i18n';
import { UNITS } from './data/units';
import { WEEKS_PER_YEAR } from './calendar';
import {
  addUnits,
  cloneWorld,
  logEvent,
  nationGdp,
  nationPopulation,
} from './world';
import type { ActionResult, Nation, UnitId, World } from './types';

const PER_MILLION_PEOPLE: Partial<Record<UnitId, number>> = {
  infantry: 120,
  heavyInfantry: 40,
  commando: 6,
};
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
  if (def.source === 'population') {
    return Math.round(nationPopulation(world, nation.id) * (PER_MILLION_PEOPLE[unitId] ?? 0));
  }
  if (def.source === 'industry') {
    const gdpB = nationGdp(world, nation.id) / 1000;
    if (unitId === 'mortar') return Math.round(Math.min(3000, gdpB * 0.6));
    return gdpB >= 30 ? Math.round(Math.min(500, gdpB * 0.03)) : 0;
  }
  return nation.makers[unitId] ?? 0;
}

/** Spends treasury and queues units; deliveries arrive weekly at the production rate. */
export function placeOrder(
  world: World,
  nation: Nation,
  unitId: UnitId,
  quantity: number,
): string | null {
  if (quantity <= 0) return tr('حدّد كمية أكبر من صفر.', 'Choose a quantity above zero.');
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
  const existing = nation.orders.find((order) => order.unitId === unitId);
  if (existing) existing.remaining += quantity;
  else nation.orders.push({ unitId, remaining: quantity, partial: 0 });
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
  const weeks = Math.ceil(
    (quantity / Math.max(1, annualCapacity(next, nation, unitId))) * WEEKS_PER_YEAR,
  );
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
    budget[order.unitId] ??= annualCapacity(world, nation, order.unitId) / WEEKS_PER_YEAR;
    const room = order.remaining - order.partial;
    const used = Math.min(room, budget[order.unitId] ?? 0);
    budget[order.unitId] = (budget[order.unitId] ?? 0) - used;
    order.partial += used;
    const done = Math.floor(order.partial + 1e-9);
    if (done > 0) {
      addUnits(nation.inventory, order.unitId, done);
      order.partial -= done;
      order.remaining -= done;
    }
  }
  nation.orders = nation.orders.filter((order) => order.remaining > 0);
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
