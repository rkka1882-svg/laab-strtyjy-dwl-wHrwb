import { UNITS } from './data/units';
import { militaryPower } from './power';
import { chance } from './rng';
import { peaceReparations, settlePeaceReparations } from './repairs';
import {
  adjustRelation,
  alliesOf,
  areAllied,
  cloneWorld,
  enemiesOf,
  getRelation,
  isAtWar,
  logEvent,
  nationGdp,
  nationName,
  newId,
} from './world';
import type { ActionResult, UnitId, World } from './types';

const MAX_INTEL_PARTNERS = 3;
/** Strategic systems no nation will license for foreign production. */
const NO_LICENSE = new Set<UnitId>(['f35', 'b2', 'kaan', 'su57', 'j20', 'patriot', 'merkava']);

function sharedRivals(world: World, a: string, b: string): number {
  let count = 0;
  for (const nation of Object.values(world.nations)) {
    if (!nation.alive || nation.id === a || nation.id === b) continue;
    if (getRelation(world, a, nation.id) <= -40 && getRelation(world, b, nation.id) <= -40) count += 1;
  }
  return count;
}

/** How willing `toId` is to bind itself to `fromId` in a defence pact. */
export function allianceScore(world: World, fromId: string, toId: string): number {
  let score = getRelation(world, fromId, toId) + Math.min(3, sharedRivals(world, fromId, toId)) * 15;
  if (militaryPower(world, fromId) > militaryPower(world, toId) * 0.5) score += 10;
  for (const allyId of alliesOf(world, toId)) {
    if (isAtWar(world, fromId, allyId) || getRelation(world, fromId, allyId) <= -40) score -= 40;
  }
  if (enemiesOf(world, fromId).length) score -= 15;
  return score;
}

export function formPact(world: World, a: string, b: string): void {
  world.alliances.push({
    id: newId(world, 'pact'),
    name: `تحالف ${nationName(world, a)} و${nationName(world, b)}`,
    kind: 'pact',
    members: [a, b],
  });
  adjustRelation(world, a, b, 15);
  logEvent(world, 'diplomacy', `وقّعت ${nationName(world, a)} و${nationName(world, b)} معاهدة دفاع مشترك.`, [a, b]);
}

export function proposeAlliance(world: World, fromId: string, toId: string): ActionResult {
  if (areAllied(world, fromId, toId)) return { world, ok: false, message: 'أنتما حليفان بالفعل.' };
  if (isAtWar(world, fromId, toId)) return { world, ok: false, message: 'لا تحالف مع دولة تحاربها.' };
  const score = allianceScore(world, fromId, toId);
  const next = cloneWorld(world);
  if (score < 40) {
    adjustRelation(next, fromId, toId, -2);
    return {
      world: next,
      ok: false,
      message: `${nationName(world, toId)} رفضت التحالف (درجة القبول ${Math.round(score)} من 40 المطلوبة).`,
    };
  }
  formPact(next, fromId, toId);
  return { world: next, ok: true, message: `قبلت ${nationName(world, toId)} معاهدة الدفاع المشترك.` };
}

export function joinBloc(world: World, nationId: string, allianceId: string): ActionResult {
  const alliance = world.alliances.find((a) => a.id === allianceId);
  if (!alliance) return { world, ok: false, message: 'التحالف غير موجود.' };
  if (alliance.members.includes(nationId)) return { world, ok: false, message: 'أنت عضو بالفعل.' };
  if (alliance.members.some((member) => isAtWar(world, nationId, member))) {
    return { world, ok: false, message: 'أنت في حرب مع أحد الأعضاء.' };
  }
  const average =
    alliance.members.reduce((sum, member) => sum + getRelation(world, nationId, member), 0) /
    alliance.members.length;
  if (average < 35) {
    return { world, ok: false, message: `رفض الأعضاء طلبك (متوسط العلاقات ${Math.round(average)} من 35).` };
  }
  const next = cloneWorld(world);
  next.alliances.find((a) => a.id === allianceId)!.members.push(nationId);
  logEvent(next, 'diplomacy', `انضمت ${nationName(next, nationId)} إلى ${alliance.name}.`, [nationId]);
  return { world: next, ok: true, message: `أصبحت عضواً في ${alliance.name}.` };
}

export function leaveAlliance(world: World, nationId: string, allianceId: string): ActionResult {
  const next = cloneWorld(world);
  const alliance = next.alliances.find((a) => a.id === allianceId);
  if (!alliance?.members.includes(nationId)) return { world, ok: false, message: 'لست عضواً في هذا التحالف.' };
  alliance.members = alliance.members.filter((id) => id !== nationId);
  for (const member of alliance.members) adjustRelation(next, nationId, member, -20);
  next.alliances = next.alliances.filter((a) => a.members.length > 1);
  logEvent(next, 'diplomacy', `انسحبت ${nationName(next, nationId)} من ${alliance.name}.`, [nationId]);
  return { world: next, ok: true, message: `انسحبت من ${alliance.name}.` };
}

export function diplomacyCost(world: World, nationId: string): number {
  return Math.max(50, Math.round(nationGdp(world, nationId) * 0.00002));
}

export function improveRelations(world: World, fromId: string, toId: string): ActionResult {
  const cost = diplomacyCost(world, fromId);
  if (world.nations[fromId].treasury < cost) return { world, ok: false, message: 'الخزينة لا تكفي للبعثة.' };
  if (isAtWar(world, fromId, toId)) return { world, ok: false, message: 'لا بعثات أثناء الحرب. اعرض السلام أولاً.' };
  const next = cloneWorld(world);
  next.nations[fromId].treasury -= cost;
  const before = getRelation(next, fromId, toId);
  adjustRelation(next, fromId, toId, 8 * (1 - Math.max(0, before) / 100));
  const after = getRelation(next, fromId, toId);
  return {
    world: next,
    ok: true,
    message: `بعثة دبلوماسية إلى ${nationName(next, toId)}: العلاقات ${Math.round(before)} ← ${Math.round(after)}.`,
  };
}

export function signIntelPact(world: World, a: string, b: string): ActionResult {
  const nationA = world.nations[a];
  const nationB = world.nations[b];
  if (nationA.intelPartners.includes(b)) return { world, ok: false, message: 'بينكما اتفاق استخباراتي قائم.' };
  if (nationA.intelPartners.length >= MAX_INTEL_PARTNERS || nationB.intelPartners.length >= MAX_INTEL_PARTNERS) {
    return { world, ok: false, message: 'بلغ أحد الطرفين الحد الأقصى من الشراكات الاستخباراتية.' };
  }
  if (!areAllied(world, a, b) && getRelation(world, a, b) < 40) {
    return { world, ok: false, message: `${nationB.name} لا تثق بك بما يكفي لتبادل المعلومات.` };
  }
  const next = cloneWorld(world);
  next.nations[a].intelPartners.push(b);
  next.nations[b].intelPartners.push(a);
  logEvent(next, 'diplomacy', `اتفاق تبادل معلومات عسكرية بين ${nationA.name} و${nationB.name}.`, [a, b]);
  return { world: next, ok: true, message: 'تم الاتفاق: +5٪ فعالية قتالية لكل طرف.' };
}

export function licenseFee(unitId: UnitId): number {
  return Math.round(UNITS[unitId].cost * 25);
}

/** Buys the right to build a foreign design at home (technology transfer). */
export function requestLicense(world: World, buyerId: string, sellerId: string, unitId: UnitId): ActionResult {
  const seller = world.nations[sellerId];
  const capacity = seller.makers[unitId] ?? 0;
  const fee = licenseFee(unitId);
  if (!capacity) return { world, ok: false, message: `${seller.name} لا تصنع هذه الوحدة.` };
  if (NO_LICENSE.has(unitId) || UNITS[unitId].export === 'never') {
    return { world, ok: false, message: 'تقنية استراتيجية لا تُرخَّص للإنتاج الأجنبي.' };
  }
  if (world.nations[buyerId].makers[unitId]) return { world, ok: false, message: 'تملك خط إنتاج لهذه الوحدة.' };
  if (world.nations[buyerId].treasury < fee) return { world, ok: false, message: 'الخزينة لا تكفي لرسوم الترخيص.' };
  if (!areAllied(world, buyerId, sellerId) && getRelation(world, buyerId, sellerId) < 70) {
    return { world, ok: false, message: `${seller.name} تشترط تحالفاً أو علاقات ممتازة لنقل التقنية.` };
  }
  const next = cloneWorld(world);
  next.nations[buyerId].treasury -= fee;
  next.nations[sellerId].treasury += fee;
  next.nations[buyerId].makers[unitId] = Math.max(1, Math.round(capacity * 0.3));
  logEvent(next, 'research', `نقلت ${seller.name} تقنية ${UNITS[unitId].name} إلى ${nationName(next, buyerId)}.`, [buyerId, sellerId]);
  return { world: next, ok: true, message: `حصلت على ترخيص إنتاج ${UNITS[unitId].name}.` };
}

export function endWar(world: World, a: string, b: string): boolean {
  const reparations = peaceReparations(world, a, b);
  const war = world.wars.find(
    (item) => (item.a === a && item.b === b) || (item.a === b && item.b === a),
  );
  const payerId = war?.initiatorId ?? war?.a;
  if (reparations > 0 && payerId && (world.nations[payerId]?.treasury ?? 0) < reparations) return false;
  settlePeaceReparations(world, a, b);
  world.wars = world.wars.filter(
    (war) => !((war.a === a && war.b === b) || (war.a === b && war.b === a)),
  );
  world.proposals = world.proposals.filter(
    (p) => !((p.fromId === a && p.toId === b) || (p.fromId === b && p.toId === a)),
  );
  adjustRelation(world, a, b, reparations > 0 ? 60 : 15);
  logEvent(world, 'diplomacy', `انتهت الحرب بين ${nationName(world, a)} و${nationName(world, b)} باتفاق سلام.`, [a, b]);
  return true;
}

/** AI side of a ceasefire request: accepts when the war is going badly or dragging on. */
export function peaceAcceptable(world: World, aiId: string, otherId: string): boolean {
  const war = world.wars.find(
    (w) => (w.a === aiId && w.b === otherId) || (w.a === otherId && w.b === aiId),
  );
  if (!war) return false;
  const weeks = world.tick - war.startTick;
  if (militaryPower(world, aiId) < militaryPower(world, otherId) * 1.1) return true;
  return weeks >= 26 && chance(world, 0.35);
}

export function proposePeace(world: World, fromId: string, toId: string): ActionResult {
  if (!isAtWar(world, fromId, toId)) return { world, ok: false, message: 'لا حرب بينكما.' };
  const next = cloneWorld(world);
  if (!peaceAcceptable(next, toId, fromId)) {
    return { world: next, ok: false, message: `${nationName(world, toId)} رفضت عرض السلام وتواصل القتال.` };
  }
  if (!endWar(next, fromId, toId)) {
    const amount = peaceReparations(world, fromId, toId);
    return {
      world,
      ok: false,
      message: `لا يمكن توقيع السلام قبل دفع التعويضات المستحقة (${amount.toLocaleString('en-US')} مليون $).`,
    };
  }
  return { world: next, ok: true, message: `قبلت ${nationName(world, toId)} السلام.` };
}

export function answerPeace(world: World, proposalId: string, accept: boolean): ActionResult {
  const proposal = world.proposals.find((p) => p.id === proposalId);
  if (!proposal) return { world, ok: false, message: 'العرض لم يعد قائماً.' };
  const next = cloneWorld(world);
  if (accept) {
    if (!endWar(next, proposal.fromId, proposal.toId)) {
      const amount = peaceReparations(world, proposal.fromId, proposal.toId);
      return {
        world,
        ok: false,
        message: `لا يمكن توقيع السلام قبل دفع التعويضات المستحقة (${amount.toLocaleString('en-US')} مليون $).`,
      };
    }
    return { world: next, ok: true, message: 'وُقّع اتفاق السلام.' };
  }
  next.proposals = next.proposals.filter((p) => p.id !== proposalId);
  adjustRelation(next, proposal.fromId, proposal.toId, -5);
  return { world: next, ok: true, message: 'رُفض عرض السلام. الحرب مستمرة.' };
}

export function setMilitarySpending(world: World, nationId: string, share: number): ActionResult {
  const next = cloneWorld(world);
  next.nations[nationId].milShare = Math.max(0.005, Math.min(0.15, share));
  return { world: next, ok: true, message: `الإنفاق العسكري ${(share * 100).toFixed(1)}٪ من الناتج.` };
}

export function relationsTick(world: World): void {
  for (const key of Object.keys(world.relations)) {
    const [a, b] = key.split('|');
    const target = isAtWar(world, a, b) ? -80 : areAllied(world, a, b) ? 50 : 0;
    const value = world.relations[key];
    adjustRelation(world, a, b, (target - value) * 0.003);
  }
}

