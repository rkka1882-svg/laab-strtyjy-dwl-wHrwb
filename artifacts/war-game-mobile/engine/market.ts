import { UNITS } from './data/units';
import { annualCapacity } from './production';
import {
  addUnits,
  adjustRelation,
  alliesOf,
  areAllied,
  cloneWorld,
  getRelation,
  isAtWar,
  logEvent,
  nationName,
  newId,
} from './world';
import type { ActionResult, ArmsOffer, UnitId, World } from './types';

/** A nation-run seller has this many weeks to answer before the buyer is refunded automatically. */
export const PLAYER_RESPONSE_WEEKS = 4;
const MIN_PRICE_RATIO = 0.9;
const PREMIUM_PRICE_RATIO = 1.15;

export type Seller = { nationId: string; capacity: number; relation: number };

export function sellersOf(world: World, unitId: UnitId, buyerId: string): Seller[] {
  if (UNITS[unitId].export === 'never') return [];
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
    return { accept: false, reason: 'أحد طرفي الصفقة لم يعد قائماً.' };
  }
  if (isAtWar(world, sellerId, buyerId)) return { accept: false, reason: 'الدولتان في حالة حرب.' };
  const allyAtWar = alliesOf(world, sellerId).find((allyId) => isAtWar(world, allyId, buyerId));
  if (allyAtWar) {
    return { accept: false, reason: `المشتري في حرب مع ${nationName(world, allyAtWar)} حليفة البائع.` };
  }
  if (def.export === 'never') return { accept: false, reason: 'سلاح استراتيجي لا يُصدَّر.' };
  const unitPrice = total / quantity;
  if (unitPrice < def.cost * MIN_PRICE_RATIO) {
    return { accept: false, reason: 'السعر المعروض أقل من سعر التصدير.' };
  }
  if (quantity > annualCapacity(world, seller, unitId)) {
    return { accept: false, reason: 'الكمية تتجاوز طاقة الإنتاج السنوية للبائع.' };
  }
  const premium = unitPrice >= def.cost * PREMIUM_PRICE_RATIO ? 15 : 0;
  const relation = getRelation(world, sellerId, buyerId) + premium;
  if (def.export === 'allies' && !areAllied(world, sellerId, buyerId) && relation < 50) {
    return { accept: false, reason: 'يُباع لحلفاء البائع والمقربين منه فقط.' };
  }
  if (relation < -10) return { accept: false, reason: 'العلاقات متوترة إلى حد رفض الصفقة.' };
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
  if (!world.nations[sellerId]?.alive) return 'البائع غير متاح.';
  if (quantity <= 0) return 'حدّد كمية أكبر من صفر.';
  const total = Math.round(quantity * unitPrice * 100) / 100;
  if (total > buyer.treasury) return 'الخزينة لا تكفي لتغطية الصفقة.';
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
  world.offers = world.offers.slice(0, 60);
  if (!involvesPlayer(world, offer)) return offer;
  logEvent(
    world,
    'market',
    `${buyer.name} طلبت ${quantity} × ${UNITS[unitId].name} من ${nationName(world, sellerId)} وأودعت المبلغ.`,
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
    message: `أُرسل العرض إلى ${nationName(next, sellerId)} وحُجز المبلغ. يصل الرد مع الأسبوع القادم.`,
    data: offer,
  };
}

/** AI-to-AI deals are frequent; only trades the player is part of reach the chronicle. */
function involvesPlayer(world: World, offer: Pick<ArmsOffer, 'buyerId' | 'sellerId'>): boolean {
  return offer.buyerId === world.playerId || offer.sellerId === world.playerId;
}

function settle(world: World, offer: ArmsOffer, accept: boolean, reason: string): void {
  offer.status = accept ? 'accepted' : 'rejected';
  offer.resolvedTick = world.tick;
  offer.reason = reason || undefined;
  const buyer = world.nations[offer.buyerId];
  const seller = world.nations[offer.sellerId];
  const label = `${offer.quantity} × ${UNITS[offer.unitId].name}`;
  const visible = involvesPlayer(world, offer);
  if (accept) {
    addUnits(buyer.inventory, offer.unitId, offer.quantity);
    seller.treasury += offer.total;
    adjustRelation(world, offer.buyerId, offer.sellerId, 5);
    if (visible) logEvent(world, 'market', `${seller.name} سلّمت ${label} إلى ${buyer.name}.`, [buyer.id, seller.id]);
  } else {
    if (buyer.alive) buyer.treasury += offer.total;
    if (visible) logEvent(
      world,
      'market',
      `${seller.name} رفضت بيع ${label} إلى ${buyer.name}، وأُعيد المبلغ كاملاً.`,
      [buyer.id, seller.id],
    );
  }
}

/** The human player answers an incoming request to buy from them. */
export function respondToOffer(world: World, offerId: string, accept: boolean): ActionResult {
  const next = cloneWorld(world);
  const offer = next.offers.find((o) => o.id === offerId);
  if (!offer || offer.status !== 'pending') return { world, ok: false, message: 'العرض لم يعد قائماً.' };
  if (accept) {
    const seller = next.nations[offer.sellerId];
    if (offer.quantity > annualCapacity(next, seller, offer.unitId)) {
      return { world, ok: false, message: 'الكمية تتجاوز طاقة إنتاجك السنوية.' };
    }
  }
  settle(next, offer, accept, accept ? '' : 'رفض البائع العرض.');
  return {
    world: next,
    ok: true,
    message: accept ? 'تمت الصفقة واستلمت المبلغ.' : 'رُفض العرض وأعيد المبلغ للمشتري.',
  };
}

export function resolveOffers(world: World): void {
  for (const offer of world.offers) {
    if (offer.status !== 'pending' || offer.createdTick >= world.tick) continue;
    if (offer.sellerId === world.playerId) {
      if (world.tick - offer.createdTick >= PLAYER_RESPONSE_WEEKS) {
        settle(world, offer, false, 'انتهت مهلة الرد.');
      }
      continue;
    }
    const decision = exportDecision(world, offer);
    settle(world, offer, decision.accept, decision.reason);
  }
}
