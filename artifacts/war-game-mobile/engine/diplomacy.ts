import { bi, say, tr } from './i18n';
import { UNITS, isNavalUnit } from './data/units';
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
  truceWeeks,
  nationHasCoast,
} from './world';
import { heldShare } from './holds';
import { cedeOccupiedLand } from './combat';
import type { ActionResult, Proposal, UnitId, World } from './types';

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
    name: bi(() => tr(`تحالف ${nationName(world, a)} و${nationName(world, b)}`, `${nationName(world, a)}–${nationName(world, b)} Pact`)),
    kind: 'pact',
    members: [a, b],
  });
  adjustRelation(world, a, b, 15);
  logEvent(world, 'diplomacy', () => tr(`وقّعت ${nationName(world, a)} و${nationName(world, b)} معاهدة دفاع مشترك، وفتحتا أسواقهما للتجارة.`, `${nationName(world, a)} and ${nationName(world, b)} signed a mutual defence treaty and opened their markets to each other.`), [a, b]);
}

const PROPOSAL_LABELS: Record<Proposal['kind'], () => string> = {
  peace: () => tr('السلام', 'peace'),
  truce: () => tr('هدنة', 'a truce'),
  alliance: () => tr('تحالفاً', 'an alliance'),
};

/**
 * Online matches: an offer to another human waits in their inbox for them to decide,
 * instead of the AI answering for them at once. Returns null when the other side is AI.
 */
function askHuman(world: World, kind: Proposal['kind'], fromId: string, toId: string): ActionResult | null {
  if (toId === fromId || !world.humans?.includes(toId)) return null;
  if (world.proposals.some((p) => p.kind === kind && p.fromId === fromId && p.toId === toId)) {
    return { world, ok: false, message: tr('عرضك السابق ما زال بانتظار الرد.', 'Your previous offer still awaits an answer.') };
  }
  const next = cloneWorld(world);
  next.proposals.push({ id: newId(next, kind), kind, fromId, toId, createdTick: next.tick });
  logEvent(next, 'diplomacy', () => tr(
    `${nationName(next, fromId)} تعرض ${PROPOSAL_LABELS[kind]()} على ${nationName(next, toId)}.`,
    `${nationName(next, fromId)} offers ${nationName(next, toId)} ${PROPOSAL_LABELS[kind]()}.`,
  ), [fromId, toId]);
  return { world: next, ok: true, message: tr(`أُرسل العرض إلى ${nationName(world, toId)}، والقرار لقائدها.`, `Offer sent to ${nationName(world, toId)}; its commander decides.`) };
}

export function proposeAlliance(world: World, fromId: string, toId: string): ActionResult {
  if (areAllied(world, fromId, toId)) return { world, ok: false, message: tr('أنتما حليفان بالفعل.', 'You are already allies.') };
  if (isAtWar(world, fromId, toId)) return { world, ok: false, message: tr('لا تحالف مع دولة تحاربها.', 'No alliance with a nation you are fighting.') };
  const asked = askHuman(world, 'alliance', fromId, toId);
  if (asked) return asked;
  const score = allianceScore(world, fromId, toId);
  const next = cloneWorld(world);
  if (score < 40) {
    adjustRelation(next, fromId, toId, -2);
    return {
      world: next,
      ok: false,
      message: tr(`${nationName(world, toId)} رفضت التحالف (درجة القبول ${Math.round(score)} من 40 المطلوبة).`, `${nationName(world, toId)} declined the alliance (score ${Math.round(score)} of the 40 needed).`),
    };
  }
  formPact(next, fromId, toId);
  return { world: next, ok: true, message: tr(`قبلت ${nationName(world, toId)} معاهدة الدفاع المشترك. التجارة بينكما ترفع دخل البلدين ونموهما.`, `${nationName(world, toId)} accepted the mutual defence treaty. Trade now lifts both economies.`) };
}

export function joinBloc(world: World, nationId: string, allianceId: string): ActionResult {
  const alliance = world.alliances.find((a) => a.id === allianceId);
  if (!alliance) return { world, ok: false, message: tr('التحالف غير موجود.', 'Alliance not found.') };
  if (alliance.members.includes(nationId)) return { world, ok: false, message: tr('أنت عضو بالفعل.', 'You are already a member.') };
  if (alliance.members.some((member) => isAtWar(world, nationId, member))) {
    return { world, ok: false, message: tr('أنت في حرب مع أحد الأعضاء.', 'You are at war with a member.') };
  }
  const average =
    alliance.members.reduce((sum, member) => sum + getRelation(world, nationId, member), 0) /
    alliance.members.length;
  if (average < 35) {
    return { world, ok: false, message: tr(`رفض الأعضاء طلبك (متوسط العلاقات ${Math.round(average)} من 35).`, `Members refused (average relations ${Math.round(average)} of 35).`) };
  }
  const next = cloneWorld(world);
  next.alliances.find((a) => a.id === allianceId)!.members.push(nationId);
  logEvent(next, 'diplomacy', () => tr(`انضمت ${nationName(next, nationId)} إلى ${say(alliance.name)}.`, `${nationName(next, nationId)} joined ${say(alliance.name)}.`), [nationId]);
  return { world: next, ok: true, message: tr(`أصبحت عضواً في ${say(alliance.name)}.`, `You joined ${say(alliance.name)}.`) };
}

export function leaveAlliance(world: World, nationId: string, allianceId: string): ActionResult {
  const next = cloneWorld(world);
  const alliance = next.alliances.find((a) => a.id === allianceId);
  if (!alliance?.members.includes(nationId)) return { world, ok: false, message: tr('لست عضواً في هذا التحالف.', 'You are not a member of this alliance.') };
  alliance.members = alliance.members.filter((id) => id !== nationId);
  for (const member of alliance.members) adjustRelation(next, nationId, member, -20);
  next.alliances = next.alliances.filter((a) => a.members.length > 1);
  logEvent(next, 'diplomacy', () => tr(`انسحبت ${nationName(next, nationId)} من ${say(alliance.name)}.`, `${nationName(next, nationId)} left ${say(alliance.name)}.`), [nationId]);
  return { world: next, ok: true, message: tr(`انسحبت من ${say(alliance.name)}.`, `You left ${say(alliance.name)}.`) };
}

export function diplomacyCost(world: World, nationId: string): number {
  return Math.max(50, Math.round(nationGdp(world, nationId) * 0.00002));
}

export function improveRelations(world: World, fromId: string, toId: string): ActionResult {
  const cost = diplomacyCost(world, fromId);
  if (world.nations[fromId].treasury < cost) return { world, ok: false, message: tr('الخزينة لا تكفي للبعثة.', 'Not enough treasury for the mission.') };
  if (isAtWar(world, fromId, toId)) return { world, ok: false, message: tr('لا بعثات أثناء الحرب. اعرض السلام أولاً.', 'No missions during war. Offer peace first.') };
  const next = cloneWorld(world);
  next.nations[fromId].treasury -= cost;
  const before = getRelation(next, fromId, toId);
  adjustRelation(next, fromId, toId, 8 * (1 - Math.max(0, before) / 100));
  const after = getRelation(next, fromId, toId);
  return {
    world: next,
    ok: true,
    message: tr(`بعثة دبلوماسية إلى ${nationName(next, toId)}: العلاقات ${Math.round(before)} ← ${Math.round(after)}.`, `Diplomatic mission to ${nationName(next, toId)}: relations ${Math.round(before)} → ${Math.round(after)}.`),
  };
}

export function signIntelPact(world: World, a: string, b: string): ActionResult {
  const nationA = world.nations[a];
  const nationB = world.nations[b];
  if (nationA.intelPartners.includes(b)) return { world, ok: false, message: tr('بينكما اتفاق استخباراتي قائم.', 'You already share intelligence.') };
  if (nationA.intelPartners.length >= MAX_INTEL_PARTNERS || nationB.intelPartners.length >= MAX_INTEL_PARTNERS) {
    return { world, ok: false, message: tr('بلغ أحد الطرفين الحد الأقصى من الشراكات الاستخباراتية.', 'One side already has the maximum intelligence partners.') };
  }
  if (!areAllied(world, a, b) && getRelation(world, a, b) < 40) {
    return { world, ok: false, message: tr(`${nationName(world, b)} لا تثق بك بما يكفي لتبادل المعلومات.`, `${nationName(world, b)} does not trust you enough to share intelligence.`) };
  }
  const next = cloneWorld(world);
  next.nations[a].intelPartners.push(b);
  next.nations[b].intelPartners.push(a);
  logEvent(next, 'diplomacy', () => tr(`اتفاق تبادل معلومات عسكرية بين ${nationName(next, a)} و${nationName(next, b)}.`, `Military intelligence-sharing pact between ${nationName(next, a)} and ${nationName(next, b)}.`), [a, b]);
  return { world: next, ok: true, message: tr('تم الاتفاق: +5٪ فعالية قتالية لكل طرف.', 'Agreed: +5% combat effectiveness for both sides.') };
}

export function licenseFee(unitId: UnitId): number {
  return Math.round(UNITS[unitId].cost * 25);
}

/** Buys the right to build a foreign design at home (technology transfer). */
export function requestLicense(world: World, buyerId: string, sellerId: string, unitId: UnitId): ActionResult {
  const seller = world.nations[sellerId];
  const capacity = seller.makers[unitId] ?? 0;
  const fee = licenseFee(unitId);
  if (!capacity) return { world, ok: false, message: tr(`${nationName(world, sellerId)} لا تصنع هذه الوحدة.`, `${nationName(world, sellerId)} does not make this unit.`) };
  if (NO_LICENSE.has(unitId) || UNITS[unitId].export === 'never') {
    return { world, ok: false, message: tr('تقنية استراتيجية لا تُرخَّص للإنتاج الأجنبي.', 'Strategic technology is never licensed abroad.') };
  }
  if (isNavalUnit(unitId) && !nationHasCoast(world, buyerId)) {
    return { world, ok: false, message: tr('لا يمكن بناء السفن في دولة بلا بحر.', 'Ships cannot be built in a country without a coast.') };
  }
  if (world.nations[buyerId].makers[unitId]) return { world, ok: false, message: tr('تملك خط إنتاج لهذه الوحدة.', 'You already have a production line for this unit.') };
  if (world.nations[buyerId].treasury < fee) return { world, ok: false, message: tr('الخزينة لا تكفي لرسوم الترخيص.', 'Not enough treasury for the licence fee.') };
  if (!areAllied(world, buyerId, sellerId) && getRelation(world, buyerId, sellerId) < 70) {
    return { world, ok: false, message: tr(`${nationName(world, sellerId)} تشترط تحالفاً أو علاقات ممتازة لنقل التقنية.`, `${nationName(world, sellerId)} requires an alliance or excellent relations to transfer technology.`) };
  }
  const next = cloneWorld(world);
  next.nations[buyerId].treasury -= fee;
  next.nations[sellerId].treasury += fee;
  next.nations[buyerId].makers[unitId] = Math.max(1, Math.round(capacity * 0.3));
  logEvent(next, 'research', () => tr(`نقلت ${nationName(next, sellerId)} تقنية ${UNITS[unitId].name} إلى ${nationName(next, buyerId)}.`, `${nationName(next, sellerId)} transferred ${UNITS[unitId].name} technology to ${nationName(next, buyerId)}.`), [buyerId, sellerId]);
  return { world: next, ok: true, message: tr(`حصلت على ترخيص إنتاج ${UNITS[unitId].name}.`, `You obtained a ${UNITS[unitId].name} production licence.`) };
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
  logEvent(world, 'diplomacy', () => tr(`انتهت الحرب بين ${nationName(world, a)} و${nationName(world, b)} باتفاق سلام.`, `The war between ${nationName(world, a)} and ${nationName(world, b)} ended in a peace agreement.`), [a, b]);
  return true;
}

/** Weeks a refused ceasefire stays refused unless the balance of power shifts. */
const PEACE_COOLDOWN_WEEKS = 4;

/**
 * AI side of a ceasefire request, with the reason it gives. Accepts at once when clearly
 * losing, or when it was attacked and is not clearly winning (the aggressor pays reparations);
 * otherwise war weariness slowly opens it to peace in a stalemate.
 */
export function peaceDecision(world: World, aiId: string, otherId: string): { accept: boolean; reason: string } {
  const war = world.wars.find(
    (w) => (w.a === aiId && w.b === otherId) || (w.a === otherId && w.b === aiId),
  );
  if (!war) return { accept: false, reason: tr('لا حرب بينكما.', 'You are not at war.') };
  const weeks = world.tick - war.startTick;
  const myPower = militaryPower(world, aiId);
  const theirPower = Math.max(1, militaryPower(world, otherId));
  const ratio = myPower / theirPower;
  const attacked = (war.initiatorId ?? war.a) !== aiId;
  // ينهزم بوضوح: يقبل فوراً لإنقاذ ما تبقى من جيشه.
  if (ratio < 0.6) return { accept: true, reason: tr('جيشها ينهار', 'its army is collapsing') };
  // الطرف المعتدى عليه يقبل وقف القتال ما دام لا يتفوق بوضوح، فالمعتدي يدفع التعويضات.
  if (attacked && ratio < 1.3 && weeks >= 1) return { accept: true, reason: tr('لم تبدأ الحرب وتريد إنهاءها', 'it did not start the war and wants it over') };
  if (ratio >= 1.6) return { accept: false, reason: tr('تتفوق عسكرياً وتريد حسم الحرب', 'it has the upper hand and wants a decisive win') };
  if (weeks < 8) return { accept: false, reason: tr('الحرب ما زالت في بدايتها', 'the war has barely begun') };
  const key = `${aiId}|${otherId}`;
  if ((world.peaceCooldowns?.[key] ?? -1) > world.tick) {
    return { accept: false, reason: tr(`رفضت مؤخراً؛ أعد العرض بعد ${world.peaceCooldowns![key] - world.tick} أسبوع`, `refused recently; try again in ${world.peaceCooldowns![key] - world.tick} weeks`) };
  }
  // استنزاف: يتصاعد الإرهاق مع طول الحرب، ويقل كلما زاد تفوقها.
  const weariness = Math.min(0.85, 0.15 + weeks / 80) * (ratio < 1.15 ? 1 : 0.5);
  if (chance(world, weariness)) return { accept: true, reason: tr('أنهكتها حرب الاستنزاف', 'worn down by attrition') };
  world.peaceCooldowns = { ...(world.peaceCooldowns ?? {}), [key]: world.tick + PEACE_COOLDOWN_WEEKS };
  return { accept: false, reason: tr('ما زالت تراهن على الصمود', 'it still bets on holding out') };
}

export function peaceAcceptable(world: World, aiId: string, otherId: string): boolean {
  return peaceDecision(world, aiId, otherId).accept;
}

/**
 * Unconditional surrender: the loser pays what its treasury allows, every outstanding
 * claim between the two is written off, and the war ends at once.
 */
export function capitulate(world: World, loserId: string, winnerId: string): void {
  const loser = world.nations[loserId];
  const winner = world.nations[winnerId];
  if (!loser?.alive || !winner?.alive) return;
  if (!isAtWar(world, loserId, winnerId)) return;
  const tribute = Math.max(0, Math.round(loser.treasury * 0.5));
  loser.treasury -= tribute;
  winner.treasury += tribute;
  // The land the winner already holds is ceded with the surrender, not handed back.
  cedeOccupiedLand(world, loserId, winnerId);
  if (!loser.alive) return;
  for (const claim of world.repairClaims) {
    if (claim.status !== 'pending') continue;
    if (
      (claim.payerId === loserId && claim.recipientId === winnerId) ||
      (claim.payerId === winnerId && claim.recipientId === loserId)
    ) {
      claim.status = 'rejected';
      claim.resolvedTick = world.tick;
    }
  }
  world.wars = world.wars.filter(
    (war) => !((war.a === loserId && war.b === winnerId) || (war.a === winnerId && war.b === loserId)),
  );
  world.proposals = world.proposals.filter(
    (p) => !((p.fromId === loserId && p.toId === winnerId) || (p.fromId === winnerId && p.toId === loserId)),
  );
  adjustRelation(world, loserId, winnerId, 30);
  logEvent(
    world,
    'war',
    () => tr(
      `استسلمت ${nationName(world, loserId)} رسمياً أمام ${nationName(world, winnerId)} ووقّعت اتفاق استسلام دفعت بموجبه ${tribute.toLocaleString('en-US')} مليون $ غنيمة حرب.`,
      `${nationName(world, loserId)} formally surrendered to ${nationName(world, winnerId)}, paying $${tribute.toLocaleString('en-US')}M in war spoils.`,
    ),
    [loserId, winnerId],
  );
}

/** Player action: unconditional surrender in a specific war (50% treasury spoils, claims written off). */
export function surrender(world: World, loserId: string, winnerId: string): ActionResult {
  if (!isAtWar(world, loserId, winnerId)) return { world, ok: false, message: tr('لا حرب قائمة بينكما.', 'You are not at war.') };
  const next = cloneWorld(world);
  capitulate(next, loserId, winnerId);
  return { world: next, ok: true, message: next.events[0]?.text ?? '' };
}

export function proposePeace(world: World, fromId: string, toId: string): ActionResult {
  if (!isAtWar(world, fromId, toId)) return { world, ok: false, message: tr('لا حرب بينكما.', 'You are not at war.') };
  const asked = askHuman(world, 'peace', fromId, toId);
  if (asked) return asked;
  const next = cloneWorld(world);
  const decision = peaceDecision(next, toId, fromId);
  if (!decision.accept) {
    return { world: next, ok: false, message: tr(`${nationName(world, toId)} رفضت عرض السلام: ${decision.reason}.`, `${nationName(world, toId)} rejected peace: ${decision.reason}.`) };
  }
  if (!endWar(next, fromId, toId)) {
    const amount = peaceReparations(world, fromId, toId);
    return {
      world,
      ok: false,
      message: tr(`لا يمكن توقيع السلام قبل دفع التعويضات المستحقة (${amount.toLocaleString('en-US')} مليون $).`, `Peace cannot be signed before the compensation owed is paid ($${amount.toLocaleString('en-US')}M).`),
    };
  }
  return { world: next, ok: true, message: tr(`قبلت ${nationName(world, toId)} السلام (${decision.reason}). انتهت الحرب.`, `${nationName(world, toId)} accepted peace (${decision.reason}). The war is over.`) };
}

export const TRUCE_WEEKS = 12;

/**
 * AI side of a temporary ceasefire: easier to get than peace. Anyone not clearly winning
 * welcomes a pause; a winner refuses unless it is losing ground somewhere itself.
 */
export function truceDecision(world: World, aiId: string, otherId: string): { accept: boolean; reason: string } {
  const peace = peaceDecision(world, aiId, otherId);
  if (peace.accept) return { accept: true, reason: peace.reason };
  const ratio = militaryPower(world, aiId) / Math.max(1, militaryPower(world, otherId));
  if (ratio < 1.6) return { accept: true, reason: tr('تحتاج وقتاً لإعادة تنظيم قواتها', 'it needs time to regroup') };
  const losingGround = Object.values(world.territories).some((t) => t.ownerId === aiId && heldShare(t, otherId) > 0);
  if (losingGround && ratio < 2.5) return { accept: true, reason: tr('تريد وقف نزيف جبهتها', 'it wants to stop the bleeding at its front') };
  return { accept: false, reason: tr('تتفوق عسكرياً وتريد مواصلة التقدم', 'it has the upper hand and wants to keep advancing') };
}

export function proposeTruce(world: World, fromId: string, toId: string): ActionResult {
  if (!isAtWar(world, fromId, toId)) return { world, ok: false, message: tr('لا حرب بينكما.', 'You are not at war.') };
  if (truceWeeks(world, fromId, toId) > 0) return { world, ok: false, message: tr(`هدنة سارية بالفعل (${truceWeeks(world, fromId, toId)} أسبوع).`, `A truce is already in force (${truceWeeks(world, fromId, toId)} weeks).`) };
  const asked = askHuman(world, 'truce', fromId, toId);
  if (asked) return asked;
  const next = cloneWorld(world);
  const decision = truceDecision(next, toId, fromId);
  if (!decision.accept) {
    return { world: next, ok: false, message: tr(`${nationName(world, toId)} رفضت الهدنة: ${decision.reason}.`, `${nationName(world, toId)} rejected the truce: ${decision.reason}.`) };
  }
  signTruce(next, fromId, toId);
  return { world: next, ok: true, message: tr(`قبلت ${nationName(world, toId)} الهدنة (${decision.reason}). الجبهات متجمدة ${TRUCE_WEEKS} أسبوعاً.`, `${nationName(world, toId)} accepted the truce (${decision.reason}). Fronts frozen for ${TRUCE_WEEKS} weeks.`) };
}

function signTruce(world: World, a: string, b: string): void {
  world.truces = [...(world.truces ?? []), { a, b, untilTick: world.tick + TRUCE_WEEKS }];
  adjustRelation(world, a, b, 5);
  logEvent(world, 'diplomacy', () => tr(`هدنة ${TRUCE_WEEKS} أسبوعاً بين ${nationName(world, a)} و${nationName(world, b)}؛ الجبهات تتجمد على خطوطها.`, `${TRUCE_WEEKS}-week truce between ${nationName(world, a)} and ${nationName(world, b)}; the fronts freeze in place.`), [a, b]);
}

/** Drops expired truces (fronts thaw) and truces whose war has ended. */
export function trucesTick(world: World): void {
  if (!world.truces?.length) return;
  world.truces = world.truces.filter((truce) => {
    if (!isAtWar(world, truce.a, truce.b)) return false;
    if (truce.untilTick > world.tick) return true;
    logEvent(world, 'war', () => tr(`انتهت الهدنة بين ${nationName(world, truce.a)} و${nationName(world, truce.b)}؛ الجبهات تشتعل من جديد.`, `The truce between ${nationName(world, truce.a)} and ${nationName(world, truce.b)} has ended; the fronts flare up again.`), [truce.a, truce.b]);
    return false;
  });
}

export function answerPeace(world: World, proposalId: string, accept: boolean): ActionResult {
  const proposal = world.proposals.find((p) => p.id === proposalId);
  if (!proposal) return { world, ok: false, message: tr('العرض لم يعد قائماً.', 'The offer no longer stands.') };
  if (world.playerId && proposal.toId !== world.playerId) return { world, ok: false, message: tr('هذا العرض ليس موجهاً إليك.', 'This offer is not addressed to you.') };
  const next = cloneWorld(world);
  if (proposal.kind !== 'peace') {
    next.proposals = next.proposals.filter((p) => p.id !== proposalId);
    if (!accept) {
      adjustRelation(next, proposal.fromId, proposal.toId, -3);
      return { world: next, ok: true, message: tr('رُفض العرض.', 'Offer declined.') };
    }
    if (proposal.kind === 'alliance') {
      if (isAtWar(next, proposal.fromId, proposal.toId)) return { world, ok: false, message: tr('لا تحالف مع دولة تحاربها.', 'No alliance with a nation you are fighting.') };
      if (!areAllied(next, proposal.fromId, proposal.toId)) formPact(next, proposal.fromId, proposal.toId);
      return { world: next, ok: true, message: tr(`أصبحت حليفاً لـ${nationName(next, proposal.fromId)}.`, `You are now allied with ${nationName(next, proposal.fromId)}.`) };
    }
    if (!isAtWar(next, proposal.fromId, proposal.toId) || truceWeeks(next, proposal.fromId, proposal.toId) > 0) {
      return { world: next, ok: false, message: tr('لم تعد الهدنة ممكنة.', 'A truce is no longer possible.') };
    }
    signTruce(next, proposal.fromId, proposal.toId);
    return { world: next, ok: true, message: tr(`قبلت الهدنة؛ الجبهات متجمدة ${TRUCE_WEEKS} أسبوعاً.`, `Truce accepted; fronts frozen for ${TRUCE_WEEKS} weeks.`) };
  }
  if (accept) {
    if (!endWar(next, proposal.fromId, proposal.toId)) {
      const amount = peaceReparations(world, proposal.fromId, proposal.toId);
      return {
        world,
        ok: false,
        message: tr(`لا يمكن توقيع السلام قبل دفع التعويضات المستحقة (${amount.toLocaleString('en-US')} مليون $).`, `Peace cannot be signed before the compensation owed is paid ($${amount.toLocaleString('en-US')}M).`),
      };
    }
    return { world: next, ok: true, message: tr('وُقّع اتفاق السلام.', 'Peace agreement signed.') };
  }
  next.proposals = next.proposals.filter((p) => p.id !== proposalId);
  adjustRelation(next, proposal.fromId, proposal.toId, -5);
  return { world: next, ok: true, message: tr('رُفض عرض السلام. الحرب مستمرة.', 'Peace offer rejected. The war goes on.') };
}

export function setMilitarySpending(world: World, nationId: string, share: number): ActionResult {
  const next = cloneWorld(world);
  next.nations[nationId].milShare = Math.max(0.005, Math.min(0.15, share));
  return { world: next, ok: true, message: tr(`الإنفاق العسكري ${(share * 100).toFixed(1)}٪ من الناتج.`, `Military spending ${(share * 100).toFixed(1)}% of GDP.`) };
}

export function relationsTick(world: World): void {
  for (const key of Object.keys(world.relations)) {
    const [a, b] = key.split('|');
    const target = isAtWar(world, a, b) ? -80 : areAllied(world, a, b) ? 50 : 0;
    const value = world.relations[key];
    adjustRelation(world, a, b, (target - value) * 0.003);
  }
}

