import { bi, tr } from './i18n';
import { UNITS, isNavalUnit } from './data/units';
import { annualCapacity } from './production';
import {
  addUnits,
  adjustRelation,
  alliesOf,
  areAllied,
  cloneWorld,
  getRelation,
  isAtWar,
  isHuman,
  logEvent,
  nationHasCoast,
  nationName,
  newId,
} from './world';
import type { ActionResult, ArmsOffer, UnitId, World } from './types';

/**
 * A nation-run seller has this many weeks to answer before the buyer is refunded automatically:
 * about five minutes at normal speed, so orders wait in the inbox until the player needs cash.
 */
export const PLAYER_RESPONSE_WEEKS = 50;
/** At most this many orders wait on the player at once; buyers look elsewhere beyond that. */
export const MAX_PLAYER_ORDERS = 6;

/** Orders other nations placed with the player that still await an answer. */
export function pendingOrdersFor(world: World, sellerId: string): ArmsOffer[] {
  return world.offers.filter((offer) => offer.sellerId === sellerId && offer.status === 'pending');
}

/** Whether an AI buyer may queue another order with a human seller without flooding their inbox. */
export function playerTakesOrders(world: World, buyerId: string, sellerId = world.playerId ?? ''): boolean {
  const waiting = pendingOrdersFor(world, sellerId);
  return waiting.length < MAX_PLAYER_ORDERS && !waiting.some((offer) => offer.buyerId === buyerId);
}
const MIN_PRICE_RATIO = 0.9;
const PREMIUM_PRICE_RATIO = 1.15;

export type Seller = { nationId: string; capacity: number; relation: number };

export function sellersOf(world: World, unitId: UnitId, buyerId: string): Seller[] {
  if (UNITS[unitId].export === 'never') return [];
  if (isNavalUnit(unitId) && !nationHasCoast(world, buyerId)) return [];
  return Object.values(world.nations)
    .filter((nation) => nation.alive && nation.id !== buyerId)
    .map((nation) => ({
      nationId: nation.id,
      capacity: UNITS[unitId].source === 'population' ? 0 : annualCapacity(world, nation, unitId),
      relation: getRelation(world, nation.id, buyerId),
    }))
    .filter((seller) => seller.capacity > 0)
    .sort((a, b) => b.relation - a.relation);
}

/** The seller's verdict on an export request, with the reason a refused buyer is given. */
export function exportDecision(
  world: World,
  offer: Pick<ArmsOffer, 'buyerId' | 'sellerId' | 'unitId' | 'quantity' | 'total'>,
): { accept: boolean; reason: string } {
  const { buyerId, sellerId, unitId, quantity, total } = offer;
  const def = UNITS[unitId];
  const seller = world.nations[sellerId];
  if (!seller?.alive || !world.nations[buyerId]?.alive) {
    return { accept: false, reason: bi(() => tr('أحد طرفي الصفقة لم يعد قائماً.', 'One side of the deal no longer exists.')) };
  }
  if (isAtWar(world, sellerId, buyerId)) return { accept: false, reason: bi(() => tr('الدولتان في حالة حرب.', 'The two nations are at war.')) };
  const allyAtWar = alliesOf(world, sellerId).find((allyId) => isAtWar(world, allyId, buyerId));
  if (allyAtWar) {
    return { accept: false, reason: bi(() => tr(`المشتري في حرب مع ${nationName(world, allyAtWar)} حليفة البائع.`, `The buyer is at war with ${nationName(world, allyAtWar)}, the seller's ally.`)) };
  }
  if (def.export === 'never') return { accept: false, reason: bi(() => tr('سلاح استراتيجي لا يُصدَّر.', 'A strategic weapon that is never exported.')) };
  const embargo = (world.embargoes ?? []).some((e) => e.by === sellerId && e.on === buyerId && e.untilTick > world.tick);
  if (embargo || (world.nations[buyerId].sanctions && world.nations[buyerId].sanctionedBy?.includes(sellerId))) {
    return { accept: false, reason: bi(() => tr('البائع يفرض عقوبات وحظر سلاح على المشتري.', 'The seller has sanctions and an arms embargo on the buyer.')) };
  }
  if (isNavalUnit(unitId) && !nationHasCoast(world, buyerId)) {
    return { accept: false, reason: bi(() => tr('المشتري بلا ساحل بحري ولا يستطيع تشغيل السفن.', 'The buyer has no sea coast to operate ships from.')) };
  }
  const unitPrice = total / quantity;
  if (unitPrice < def.cost * MIN_PRICE_RATIO) {
    return { accept: false, reason: bi(() => tr('السعر المعروض أقل من سعر التصدير.', 'The offered price is below the export price.')) };
  }
  const premium = unitPrice >= def.cost * PREMIUM_PRICE_RATIO ? 15 : 0;
  const relation = getRelation(world, sellerId, buyerId) + premium;
  if (def.export === 'allies' && !areAllied(world, sellerId, buyerId) && relation < 50) {
    return { accept: false, reason: bi(() => tr('يُباع لحلفاء البائع والمقربين منه فقط.', 'Sold only to the seller\'s allies and close partners.')) };
  }
  if (relation < -10) return { accept: false, reason: bi(() => tr('العلاقات متوترة إلى حد رفض الصفقة.', 'Relations are too strained for this deal.')) };
  return { accept: true, reason: '' };
}

/** Escrows the buyer's money; it is refunded in full if the seller declines. */
export function submitOffer(
  world: World,
  buyerId: string,
  sellerId: string,
  unitId: UnitId,
  quantity: number,
  unitPrice: number,
): ArmsOffer | string {
  const buyer = world.nations[buyerId];
  if (!world.nations[sellerId]?.alive) return tr('البائع غير متاح.', 'Seller unavailable.');
  if (quantity <= 0) return tr('حدّد كمية أكبر من صفر.', 'Choose a quantity above zero.');
  if (isNavalUnit(unitId) && !nationHasCoast(world, buyerId)) {
    return tr('دولتك بلا ساحل بحري: لا يمكنها شراء السفن الحربية.', 'Your country has no sea coast: it cannot buy warships.');
  }
  const total = Math.round(quantity * unitPrice * 100) / 100;
  if (total > buyer.treasury) return tr('الخزينة لا تكفي لتغطية الصفقة.', 'Not enough treasury to cover the deal.');
  buyer.treasury -= total;
  const offer: ArmsOffer = {
    id: newId(world, 'deal'),
    buyerId,
    sellerId,
    unitId,
    quantity,
    total,
    status: 'pending',
    createdTick: world.tick,
  };
  world.offers.unshift(offer);
  // Trim old history, never a pending deal: its escrow would vanish with it.
  // Shipments still on their way stay too.
  const open = (row: ArmsOffer) => row.status === 'pending' || (row.remaining ?? 0) > 0;
  const pending = world.offers.filter(open);
  world.offers = [...pending, ...world.offers.filter((row) => !open(row)).slice(0, Math.max(0, 60 - pending.length))]
    .sort((a, b) => b.createdTick - a.createdTick);
  // Orders to the player wait quietly in the market inbox instead of filling the chronicle.
  if (!involvesPlayer(world, offer) || isHuman(world, sellerId)) return offer;
  logEvent(
    world,
    'market',
    () => tr(
      `${nationName(world, buyerId)} طلبت ${quantity} × ${UNITS[unitId].name} من ${nationName(world, sellerId)} وأودعت المبلغ.`,
      `${nationName(world, buyerId)} ordered ${quantity} × ${UNITS[unitId].name} from ${nationName(world, sellerId)} and paid into escrow.`,
    ),
    [buyerId, sellerId],
  );
  return offer;
}

export function placeArmsOffer(
  world: World,
  buyerId: string,
  sellerId: string,
  unitId: UnitId,
  quantity: number,
  unitPrice: number,
): ActionResult<ArmsOffer> {
  const next = cloneWorld(world);
  const offer = submitOffer(next, buyerId, sellerId, unitId, quantity, unitPrice);
  if (typeof offer === 'string') return { world, ok: false, message: offer };
  return {
    world: next,
    ok: true,
    message: tr(
      `أُرسل العرض إلى ${nationName(next, sellerId)} وحُجز المبلغ. يصل الرد مع الأسبوع القادم.`,
      `Offer sent to ${nationName(next, sellerId)}; the money is held. The answer comes next week.`,
    ),
    data: offer,
  };
}

/** AI-to-AI deals are frequent; only trades the player is part of reach the chronicle. */
function involvesPlayer(world: World, offer: Pick<ArmsOffer, 'buyerId' | 'sellerId'>): boolean {
  return isHuman(world, offer.buyerId) || isHuman(world, offer.sellerId);
}

function settle(world: World, offer: ArmsOffer, accept: boolean, reason: string, quiet = false): void {
  offer.status = accept ? 'accepted' : 'rejected';
  offer.resolvedTick = world.tick;
  offer.reason = reason || undefined;
  const buyer = world.nations[offer.buyerId];
  const seller = world.nations[offer.sellerId];
  const label = () => `${offer.quantity} × ${UNITS[offer.unitId].name}`;
  const visible = involvesPlayer(world, offer) && !quiet;
  if (accept) {
    // A year of the seller's exports ships at once; a bigger order follows in weekly shipments.
    const first = Math.min(offer.quantity, Math.max(1, annualCapacity(world, seller, offer.unitId)));
    addUnits(buyer.inventory, offer.unitId, first);
    if (offer.quantity > first) offer.remaining = offer.quantity - first;
    seller.treasury += offer.total;
    adjustRelation(world, offer.buyerId, offer.sellerId, 5);
    const shipped = () => `${first} × ${UNITS[offer.unitId].name}`;
    if (visible) logEvent(world, 'market', () => offer.remaining
      ? tr(
        `${nationName(world, seller.id)} سلّمت ${shipped()} إلى ${nationName(world, buyer.id)}، والباقي (${offer.remaining}) يصل بشحنات أسبوعية خلال ~${shipmentWeeks(world, offer)} أسبوع.`,
        `${nationName(world, seller.id)} delivered ${shipped()} to ${nationName(world, buyer.id)}; the other ${offer.remaining} follow in weekly shipments over ~${shipmentWeeks(world, offer)} weeks.`,
      )
      : tr(`${nationName(world, seller.id)} سلّمت ${label()} إلى ${nationName(world, buyer.id)}.`, `${nationName(world, seller.id)} delivered ${label()} to ${nationName(world, buyer.id)}.`), [buyer.id, seller.id]);
  } else {
    if (buyer.alive) buyer.treasury += offer.total;
    if (visible) logEvent(
      world,
      'market',
      () => tr(
        `${nationName(world, seller.id)} رفضت بيع ${label()} إلى ${nationName(world, buyer.id)}، وأُعيد المبلغ كاملاً.`,
        `${nationName(world, seller.id)} refused to sell ${label()} to ${nationName(world, buyer.id)}; the money was refunded in full.`,
      ),
      [buyer.id, seller.id],
    );
  }
}

/** The human player answers an incoming request to buy from them. */
/** Sells every waiting order the player can fill, for a quick cash boost; returns how much came in. */
export function sellAllOrders(world: World, sellerId: string): ActionResult {
  // One copy of the world for the whole batch: copying it per order stalls a phone.
  const next = cloneWorld(world);
  let sold = 0;
  let income = 0;
  for (const offer of pendingOrdersFor(next, sellerId)) {
    if (isAtWar(next, offer.sellerId, offer.buyerId)) continue;
    settle(next, offer, true, '');
    sold += 1;
    income += offer.total;
  }
  if (!sold) return { world, ok: false, message: tr('لا طلبات تستطيع تلبيتها الآن.', 'No orders you can fill right now.') };
  return {
    world: next,
    ok: true,
    message: tr(`بِعت ${sold} صفقة واستلمت ${Math.round(income).toLocaleString('en-US')} مليون $.`, `Sold ${sold} deals for $${Math.round(income).toLocaleString('en-US')}M.`),
  };
}

export function respondToOffer(world: World, offerId: string, accept: boolean): ActionResult {
  const next = cloneWorld(world);
  const offer = next.offers.find((o) => o.id === offerId);
  if (!offer || offer.status !== 'pending') return { world, ok: false, message: tr('العرض لم يعد قائماً.', 'The offer no longer stands.') };
  if (accept) {
    if (isAtWar(next, offer.sellerId, offer.buyerId)) {
      return { world, ok: false, message: tr('لا تبيع السلاح لدولة في حرب معك.', 'You cannot sell weapons to a nation at war with you.') };
    }
  }
  settle(next, offer, accept, accept ? '' : bi(() => tr('رفض البائع العرض.', 'The seller declined.')));
  return {
    world: next,
    ok: true,
    message: accept ? tr('تمت الصفقة واستلمت المبلغ.', 'Deal done; payment received.') : tr('رُفض العرض وأعيد المبلغ للمشتري.', 'Offer declined; the buyer was refunded.'),
  };
}

/** Units of an accepted order the seller ships each following week: a quarter of a year's exports. */
export function weeklyShipment(world: World, offer: Pick<ArmsOffer, 'sellerId' | 'unitId'>): number {
  const seller = world.nations[offer.sellerId];
  return Math.max(1, Math.ceil((seller ? annualCapacity(world, seller, offer.unitId) : 0) / 4));
}

export function shipmentWeeks(world: World, offer: ArmsOffer): number {
  return Math.ceil((offer.remaining ?? 0) / weeklyShipment(world, offer));
}

/** Weekly shipments of big orders; a war or a fallen seller stops them and refunds the rest. */
function shipRemaining(world: World, offer: ArmsOffer): void {
  const buyer = world.nations[offer.buyerId];
  const seller = world.nations[offer.sellerId];
  const left = offer.remaining ?? 0;
  if (!buyer?.alive) { offer.remaining = undefined; return; }
  if (!seller?.alive || isAtWar(world, offer.sellerId, offer.buyerId)) {
    const refund = (offer.total * left) / offer.quantity;
    buyer.treasury += refund;
    if (seller?.alive) seller.treasury = Math.max(0, seller.treasury - refund);
    offer.remaining = undefined;
    if (involvesPlayer(world, offer)) logEvent(world, 'market', () => tr(
      `توقفت شحنات ${UNITS[offer.unitId].name} من ${nationName(world, offer.sellerId)}؛ أُعيد ثمن ${left} وحدة لم تصل.`,
      `${UNITS[offer.unitId].name} shipments from ${nationName(world, offer.sellerId)} stopped; ${left} undelivered units refunded.`,
    ), [offer.buyerId, offer.sellerId]);
    return;
  }
  const shipped = Math.min(left, weeklyShipment(world, offer));
  addUnits(buyer.inventory, offer.unitId, shipped);
  offer.remaining = left - shipped || undefined;
}

export function resolveOffers(world: World): void {
  for (const offer of world.offers) {
    if (offer.status === 'accepted' && offer.remaining) {
      if (offer.resolvedTick !== world.tick) shipRemaining(world, offer);
      continue;
    }
    if (offer.status !== 'pending' || offer.createdTick >= world.tick) continue;
    if (isHuman(world, offer.sellerId)) {
      if (world.tick - offer.createdTick >= PLAYER_RESPONSE_WEEKS) {
        settle(world, offer, false, bi(() => tr('انتهت مهلة الرد.', 'The reply deadline passed.')), true);
      }
      continue;
    }
    const decision = exportDecision(world, offer);
    settle(world, offer, decision.accept, decision.reason);
  }
}
