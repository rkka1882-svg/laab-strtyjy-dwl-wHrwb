import { labels, tr } from './i18n';
import { UNITS } from './data/units';
import { committedForce, declareWar } from './combat';
import { weeklyIncome } from './economy';
import { militaryPower } from './power';
import { chance, pick, random } from './rng';
import { activeSupports } from './supportForces';
import {
  addUnits,
  adjustRelation,
  alliesOf,
  areAllied,
  cloneWorld,
  enemiesOf,
  getRelation,
  inventoryValue,
  isAtWar,
  logEvent,
  nationGdp,
  nationName,
  newId,
} from './world';
import type { ActionResult, Inventory, Support, SupportKind, SupportResponse, UnitId, World } from './types';

/**
 * War support (دعم الحلفاء): a nation backs one side of someone else's war with money, weapons or
 * volunteer troops, openly or in secret, or joins the war outright. Secret help can be exposed,
 * and the side it was aimed at answers with a protest, sanctions, or war.
 */

/** Weeks a money programme runs, and weeks a covert arms shipment can still be traced. */
export const MONEY_WEEKS = 12;
export const ARMS_TRACE_WEEKS = 12;
/** Volunteers stay at most a year unless recalled or the war ends first. */
export const TROOP_WEEKS = 52;
/** Active programmes one nation may run at a time. */
export const MAX_SUPPORTS = 3;
/** Weeks sanctions over exposed support last. */
export const EMBARGO_WEEKS = 52;

export const SUPPORT_LABELS: Record<SupportKind, string> = labels({
  money: ['دعم مالي', 'Financial aid'],
  arms: ['شحنة أسلحة', 'Arms shipment'],
  troops: ['قوات متطوعة', 'Volunteer troops'],
});

export const RESPONSE_LABELS: Record<SupportResponse, string> = labels({
  protest: ['احتجاج دبلوماسي', 'Diplomatic protest'],
  sanctions: ['عقوبات', 'Sanctions'],
  war: ['رد عسكري', 'Military response'],
  ignored: ['تجاهل', 'Ignore'],
});

export type SupportDraft = {
  supporterId: string;
  recipientId: string;
  enemyId: string;
  kind: SupportKind;
  covert: boolean;
  /** Money per week (money). */
  weekly?: number;
  /** Units to ship (arms) or lend (troops). */
  units?: Inventory;
};

function entries(inventory: Inventory | undefined): [UnitId, number][] {
  return (Object.entries(inventory ?? {}) as [UnitId, number][]).filter(([, n]) => n > 0);
}

/** Why `supporterId` cannot back `recipientId` against `enemyId` right now, or null. */
export function supportBlocker(world: World, supporterId: string, recipientId: string, enemyId: string): string | null {
  const supporter = world.nations[supporterId];
  if (!supporter?.alive || !world.nations[recipientId]?.alive || !world.nations[enemyId]?.alive) {
    return tr('أحد الأطراف لم يعد قائماً.', 'One of the parties no longer exists.');
  }
  if (supporterId === recipientId || supporterId === enemyId) return tr('لا يمكن دعم نفسك أو دعم طرف ضدك.', 'You cannot support yourself or a side against you.');
  if (!isAtWar(world, recipientId, enemyId)) return tr('الدولتان ليستا في حرب.', 'The two nations are not at war.');
  if (isAtWar(world, supporterId, recipientId)) return tr('أنت في حرب مع هذه الدولة.', 'You are at war with this nation.');
  if (areAllied(world, supporterId, enemyId)) return tr(`لا يمكن العمل ضد حليفك ${nationName(world, enemyId)}.`, `You cannot work against your ally ${nationName(world, enemyId)}.`);
  if (activeSupports(world).filter((s) => s.supporterId === supporterId).length >= MAX_SUPPORTS) {
    return tr(`لديك ${MAX_SUPPORTS} برامج دعم قائمة؛ أنهِ أحدها أولاً.`, `You already run ${MAX_SUPPORTS} support programmes; end one first.`);
  }
  return null;
}

/** Units the supporter can spare: inventory minus fronts and troops already lent. */
export function spareUnits(world: World, nationId: string): Inventory {
  const nation = world.nations[nationId];
  const reserved = committedForce(world, nationId);
  const out: Inventory = {};
  for (const [unitId, count] of entries(nation?.inventory)) {
    const free = Math.floor(count - (reserved[unitId] ?? 0));
    if (free > 0) out[unitId] = free;
  }
  return out;
}

function supportValue(world: World, support: Pick<Support, 'kind' | 'weekly' | 'units' | 'untilTick' | 'startTick'>): number {
  if (support.kind === 'money') return (support.weekly ?? 0) * MONEY_WEEKS;
  return inventoryValue(support.units ?? {});
}

/**
 * Weekly odds that secret support is uncovered: troops are hardest to hide, money easiest;
 * big programmes and an enemy with intelligence partners and good tech find out sooner.
 */
export function exposureChance(world: World, support: Pick<Support, 'kind' | 'enemyId' | 'weekly' | 'units' | 'untilTick' | 'startTick'>): number {
  const base = support.kind === 'troops' ? 0.07 : support.kind === 'arms' ? 0.045 : 0.025;
  const size = Math.max(0.5, Math.min(2.5, supportValue(world, support) / 600));
  const enemy = world.nations[support.enemyId];
  const intel = 1 + 0.25 * (enemy?.intelPartners.length ?? 0);
  const tech = Math.max(0.6, Math.min(1.8, (enemy?.techLevel ?? 1) / 2));
  return Math.min(0.5, base * size * intel * tech);
}

/** Starts a support programme in place; returns the record or why it failed. */
export function applySupport(world: World, draft: SupportDraft): Support | string {
  const blocker = supportBlocker(world, draft.supporterId, draft.recipientId, draft.enemyId);
  if (blocker) return blocker;
  const supporter = world.nations[draft.supporterId];
  const recipient = world.nations[draft.recipientId];
  const support: Support = {
    id: newId(world, 'aid'),
    kind: draft.kind,
    supporterId: draft.supporterId,
    recipientId: draft.recipientId,
    enemyId: draft.enemyId,
    covert: draft.covert,
    startTick: world.tick,
    untilTick: world.tick + (draft.kind === 'money' ? MONEY_WEEKS : draft.kind === 'arms' ? ARMS_TRACE_WEEKS : TROOP_WEEKS),
    exposed: !draft.covert,
    exposedTick: draft.covert ? undefined : world.tick,
    status: 'active',
    delivered: 0,
  };
  if (draft.kind === 'money') {
    const weekly = Math.round((draft.weekly ?? 0) * 100) / 100;
    if (weekly <= 0) return tr('حدّد مبلغاً أسبوعياً.', 'Choose a weekly amount.');
    if (supporter.treasury < weekly) return tr('الخزينة لا تغطي الدفعة الأولى.', 'The treasury cannot cover the first payment.');
    supporter.treasury -= weekly;
    recipient.treasury += weekly;
    support.weekly = weekly;
    support.delivered = weekly;
  } else {
    const spare = spareUnits(world, draft.supporterId);
    const units: Inventory = {};
    for (const [unitId, count] of entries(draft.units)) {
      const n = Math.floor(count);
      if (n > (spare[unitId] ?? 0)) return tr(`لا تملك ${n} من ${UNITS[unitId].name} غير ملتزمة.`, `You don't have ${n} uncommitted ${UNITS[unitId].name}.`);
      if (n > 0) units[unitId] = n;
    }
    if (!entries(units).length) return tr('اختر وحدات للإرسال.', 'Choose units to send.');
    support.units = units;
    support.delivered = inventoryValue(units);
    if (draft.kind === 'arms') {
      for (const [unitId, n] of entries(units)) {
        addUnits(supporter.inventory, unitId, -n);
        addUnits(recipient.inventory, unitId, n);
      }
    }
  }
  world.supports = [support, ...(world.supports ?? [])].slice(0, 80);
  adjustRelation(world, draft.supporterId, draft.recipientId, draft.covert ? 4 : 8);
  if (!draft.covert) adjustRelation(world, draft.supporterId, draft.enemyId, -15);
  const visible = !draft.covert || draft.supporterId === world.playerId || draft.recipientId === world.playerId;
  if (visible) {
    logEvent(world, 'diplomacy', () => tr(
      `${nationName(world, support.supporterId)} ${support.covert ? 'ترسل سراً' : 'تعلن إرسال'} ${describe(support)} إلى ${nationName(world, support.recipientId)} في حربها ضد ${nationName(world, support.enemyId)}.`,
      `${nationName(world, support.supporterId)} ${support.covert ? 'secretly sends' : 'openly sends'} ${describe(support)} to ${nationName(world, support.recipientId)} in its war against ${nationName(world, support.enemyId)}.`,
    ), [support.supporterId, support.recipientId, ...(support.covert ? [] : [support.enemyId])]);
  }
  return support;
}

/** Short description of what is being sent, in the current language. */
export function describe(support: Pick<Support, 'kind' | 'weekly' | 'units'>): string {
  if (support.kind === 'money') {
    return tr(`${SUPPORT_LABELS.money} ${Math.round(support.weekly ?? 0).toLocaleString('en-US')} مليون $ أسبوعياً`, `${SUPPORT_LABELS.money} of $${Math.round(support.weekly ?? 0).toLocaleString('en-US')}M a week`);
  }
  const list = entries(support.units).map(([unitId, n]) => `${n.toLocaleString('en-US')} × ${UNITS[unitId].name}`).join(tr('، ', ', '));
  return `${SUPPORT_LABELS[support.kind]} (${list})`;
}

export function sendSupport(world: World, draft: SupportDraft): ActionResult<Support> {
  const next = cloneWorld(world);
  const support = applySupport(next, draft);
  if (typeof support === 'string') return { world, ok: false, message: support };
  return {
    world: next,
    ok: true,
    message: draft.covert
      ? tr(`بدأ الدعم السري. خطر الانكشاف ~${Math.round(exposureChance(next, support) * 100)}٪ أسبوعياً.`, `Covert support under way. Exposure risk ~${Math.round(exposureChance(next, support) * 100)}% a week.`)
      : tr('أُعلن الدعم رسمياً.', 'Support announced openly.'),
    data: support,
  };
}

/**
 * Enters the war on the recipient's side. Coming to a victim's defence is not aggression;
 * joining an aggressor's war makes you one too (and draws sanctions).
 */
export function enterWar(world: World, supporterId: string, recipientId: string, enemyId: string): string | null {
  const blocker = supportBlocker(world, supporterId, recipientId, enemyId);
  if (blocker && !blocker.includes(String(MAX_SUPPORTS))) return blocker;
  if (isAtWar(world, supporterId, enemyId)) return tr('أنت في حرب معها بالفعل.', 'You are already at war with it.');
  const war = world.wars.find((w) => (w.a === recipientId && w.b === enemyId) || (w.a === enemyId && w.b === recipientId));
  const enemyStarted = war?.initiatorId === enemyId;
  world.wars.push({ a: supporterId, b: enemyId, startTick: world.tick, initiatorId: enemyStarted ? enemyId : supporterId });
  adjustRelation(world, supporterId, enemyId, -40);
  adjustRelation(world, supporterId, recipientId, 15);
  logEvent(world, 'war', () => tr(
    `${nationName(world, supporterId)} دخلت الحرب إلى جانب ${nationName(world, recipientId)} ضد ${nationName(world, enemyId)}.`,
    `${nationName(world, supporterId)} entered the war alongside ${nationName(world, recipientId)} against ${nationName(world, enemyId)}.`,
  ), [supporterId, recipientId, enemyId]);
  return null;
}

export function joinWar(world: World, supporterId: string, recipientId: string, enemyId: string): ActionResult {
  const next = cloneWorld(world);
  const error = enterWar(next, supporterId, recipientId, enemyId);
  if (error) return { world, ok: false, message: error };
  return { world: next, ok: true, message: tr(`أنت الآن في حرب مع ${nationName(next, enemyId)}.`, `You are now at war with ${nationName(next, enemyId)}.`) };
}

function endSupport(world: World, support: Support, reason: () => string): void {
  if (support.status === 'ended') return;
  support.status = 'ended';
  support.endedTick = world.tick;
  const involved = [support.supporterId, support.recipientId, support.enemyId].includes(world.playerId ?? '');
  // A covert programme that ends unseen stays secret.
  if (involved && (support.exposed || support.supporterId === world.playerId || support.recipientId === world.playerId)) {
    logEvent(world, 'diplomacy', () => tr(
      `انتهى ${SUPPORT_LABELS[support.kind]} من ${nationName(world, support.supporterId)} إلى ${nationName(world, support.recipientId)}: ${reason()}`,
      `${SUPPORT_LABELS[support.kind]} from ${nationName(world, support.supporterId)} to ${nationName(world, support.recipientId)} ended: ${reason()}`,
    ), [support.supporterId, support.recipientId]);
  }
}

/** The supporter brings its volunteers home or stops paying. */
export function recallSupport(world: World, supportId: string, byId: string): ActionResult {
  const next = cloneWorld(world);
  const support = next.supports?.find((s) => s.id === supportId);
  if (!support || support.status !== 'active') return { world, ok: false, message: tr('البرنامج لم يعد قائماً.', 'The programme no longer runs.') };
  if (support.supporterId !== byId) return { world, ok: false, message: tr('هذا الدعم ليس لك.', 'This support is not yours.') };
  endSupport(next, support, () => tr('أُوقف بقرار من المانح.', 'stopped by the donor.'));
  return { world: next, ok: true, message: support.kind === 'troops' ? tr('عادت القوات إلى الوطن.', 'The troops are coming home.') : tr('أُوقف الدعم.', 'Support stopped.') };
}

/** Exposure: the enemy learns of the help, relations sour, and the world hears of it. */
function expose(world: World, support: Support, how: () => string): void {
  support.exposed = true;
  support.exposedTick = world.tick;
  adjustRelation(world, support.supporterId, support.enemyId, -25);
  // Getting caught looks worse than declaring it openly.
  for (const id of alliesOf(world, support.enemyId)) adjustRelation(world, support.supporterId, id, -5);
  logEvent(world, 'diplomacy', () => tr(
    `انكشف دعم سري: ${nationName(world, support.supporterId)} كانت ترسل ${describe(support)} إلى ${nationName(world, support.recipientId)} ضد ${nationName(world, support.enemyId)} (${how()}).`,
    `Covert support exposed: ${nationName(world, support.supporterId)} was sending ${describe(support)} to ${nationName(world, support.recipientId)} against ${nationName(world, support.enemyId)} (${how()}).`,
  ), [support.supporterId, support.recipientId, support.enemyId]);
}

/** Chance an AI supporter backs down when pressed: likelier against a stronger, angrier enemy. */
function backsDown(world: World, support: Support, pressure: number): boolean {
  if (support.supporterId === world.playerId) return false;
  const ratio = militaryPower(world, support.enemyId) / Math.max(1, militaryPower(world, support.supporterId));
  const odds = Math.max(0.1, Math.min(0.85, (0.25 + 0.3 * (ratio - 1)) * pressure));
  return random(world) < odds;
}

/** Carries out the enemy's answer to exposed support, for the player and the AI alike. */
export function applyResponse(world: World, support: Support, response: SupportResponse): void {
  support.response = response;
  const enemy = () => nationName(world, support.enemyId);
  const supporter = () => nationName(world, support.supporterId);
  if (response === 'ignored') return;
  if (response === 'protest') {
    adjustRelation(world, support.enemyId, support.supporterId, -5);
    logEvent(world, 'diplomacy', () => tr(`${enemy()} استدعت سفير ${supporter()} واحتجت رسمياً على دعمها لـ${nationName(world, support.recipientId)}.`, `${enemy()} summoned ${supporter()}'s ambassador in protest at its support for ${nationName(world, support.recipientId)}.`), [support.enemyId, support.supporterId]);
    if (backsDown(world, support, 1)) endSupport(world, support, () => tr('تراجع المانح أمام الضغط الدبلوماسي.', 'the donor backed down under diplomatic pressure.'));
    return;
  }
  if (response === 'sanctions') {
    world.embargoes = [
      ...(world.embargoes ?? []).filter((e) => !(e.by === support.enemyId && e.on === support.supporterId)),
      { by: support.enemyId, on: support.supporterId, untilTick: world.tick + EMBARGO_WEEKS },
    ];
    adjustRelation(world, support.enemyId, support.supporterId, -15);
    logEvent(world, 'economy', () => tr(`${enemy()} فرضت عقوبات وحظر سلاح على ${supporter()} لسنة كاملة رداً على دعمها لأعدائها.`, `${enemy()} imposed a year of sanctions and an arms embargo on ${supporter()} for backing its enemies.`), [support.enemyId, support.supporterId]);
    if (backsDown(world, support, 1.3)) endSupport(world, support, () => tr('أوقفه المانح تحت ضغط العقوبات.', 'the donor halted it under sanctions.'));
    return;
  }
  // رد عسكري: the support is a casus belli, so the supporter, not the enemy, counts as the aggressor.
  if (!isAtWar(world, support.enemyId, support.supporterId) && !areAllied(world, support.enemyId, support.supporterId)) {
    declareWar(world, support.enemyId, support.supporterId);
    const war = world.wars.find((w) => w.a === support.enemyId && w.b === support.supporterId && w.startTick === world.tick);
    if (war) war.initiatorId = support.supporterId;
    logEvent(world, 'war', () => tr(`${enemy()} ترد عسكرياً على ${supporter()} بسبب دعمها لـ${nationName(world, support.recipientId)}.`, `${enemy()} strikes back at ${supporter()} over its support for ${nationName(world, support.recipientId)}.`), [support.enemyId, support.supporterId]);
  }
}

/** The player answers support that was exposed (or announced) against them. */
export function respondToSupport(world: World, supportId: string, response: SupportResponse, byId: string): ActionResult {
  const next = cloneWorld(world);
  const support = next.supports?.find((s) => s.id === supportId);
  if (!support || !support.exposed || support.response) return { world, ok: false, message: tr('لا يوجد دعم مكشوف بانتظار الرد.', 'No exposed support awaits an answer.') };
  if (support.enemyId !== byId) return { world, ok: false, message: tr('هذا الدعم ليس موجهاً ضدك.', 'This support is not aimed at you.') };
  applyResponse(next, support, response);
  return { world: next, ok: true, message: tr(`الرد: ${RESPONSE_LABELS[response]}.`, `Response: ${RESPONSE_LABELS[response]}.`) };
}

/** Exposed support against the nation that still awaits its answer. */
export function pendingSupportResponses(world: World, nationId: string): Support[] {
  return (world.supports ?? []).filter((s) => s.enemyId === nationId && s.exposed && !s.response && s.status === 'active');
}

/** The AI weighs its answer by strength and wealth: strong and angry hits back, rich sanctions, the rest protests. */
function aiRespond(world: World, support: Support): void {
  const ratio = militaryPower(world, support.enemyId) / Math.max(1, militaryPower(world, support.supporterId));
  const hostile = getRelation(world, support.enemyId, support.supporterId) < -40;
  let response: SupportResponse = 'protest';
  if (support.kind === 'troops' && ratio > 2.5 && hostile && enemiesOf(world, support.enemyId).length < 3 && chance(world, 0.5)) response = 'war';
  else if (nationGdp(world, support.enemyId) > nationGdp(world, support.supporterId) * 0.5 && chance(world, 0.5)) response = 'sanctions';
  else if (chance(world, 0.2)) response = 'ignored';
  applyResponse(world, support, response);
}

/** AI governments back friends at war: money and arms mostly, volunteers sometimes, war when close and strong. */
function aiOfferSupport(world: World): void {
  if (!world.wars.length) return;
  for (const nation of Object.values(world.nations)) {
    if (!nation.alive || nation.id === world.playerId || !chance(world, 0.012)) continue;
    if (enemiesOf(world, nation.id).length) continue;
    if (activeSupports(world).filter((s) => s.supporterId === nation.id).length >= 2) continue;
    let best: { recipientId: string; enemyId: string; score: number } | null = null;
    for (const war of world.wars) {
      for (const [recipientId, enemyId] of [[war.a, war.b], [war.b, war.a]]) {
        if (recipientId === nation.id || enemyId === nation.id) continue;
        const friend = getRelation(world, nation.id, recipientId);
        const foe = getRelation(world, nation.id, enemyId);
        if (friend < 45 || foe >= 15 || supportBlocker(world, nation.id, recipientId, enemyId)) continue;
        const score = friend - foe;
        if (!best || score > best.score) best = { recipientId, enemyId, score };
      }
    }
    if (!best) continue;
    const { recipientId, enemyId } = best;
    const myPower = militaryPower(world, nation.id);
    const theirPower = militaryPower(world, enemyId);
    if (getRelation(world, nation.id, recipientId) >= 75 && myPower > theirPower * 0.6 && chance(world, 0.12)) {
      enterWar(world, nation.id, recipientId, enemyId);
      continue;
    }
    // Deniability matters when the enemy is strong or relations are not yet broken; open foes say it aloud.
    const covert = theirPower > myPower * 0.8 || (getRelation(world, nation.id, enemyId) > -30 && chance(world, 0.6));
    const roll = random(world);
    if (roll < 0.45) {
      const weekly = Math.min(nation.treasury * 0.01, weeklyIncome(world, nation) * 0.5);
      if (weekly >= 1) applySupport(world, { supporterId: nation.id, recipientId, enemyId, kind: 'money', covert, weekly });
      continue;
    }
    const spare = spareUnits(world, nation.id);
    const kind: SupportKind = roll < 0.85 ? 'arms' : 'troops';
    const options = entries(spare).filter(([unitId]) => (kind === 'arms'
      ? UNITS[unitId].source !== 'population' && UNITS[unitId].export !== 'never'
      : ['infantry', 'heavyInfantry', 'special', 'armor', 'artillery', 'drone'].includes(UNITS[unitId].category)));
    const choice = pick(world, options);
    if (!choice) continue;
    const [unitId, free] = choice;
    const count = Math.max(1, Math.floor(free * 0.04));
    // Token gestures are not worth the risk: ship or send something that matters.
    if (UNITS[unitId].cost * count < (kind === 'arms' ? 20 : 10)) continue;
    applySupport(world, { supporterId: nation.id, recipientId, enemyId, kind, covert, units: { [unitId]: count } });
  }
}

/** Weeks before the same friend can be asked for war support again. */
export const SUPPORT_REQUEST_WEEKS = 8;

export type SupportAnswer = 'war' | SupportKind | 'refuse';

/** Friends a nation at war may ask for help: allies, or nations on excellent terms (60+). */
export function canRequestSupport(world: World, requesterId: string, friendId: string): boolean {
  return requesterId !== friendId && !!world.nations[friendId]?.alive && !isAtWar(world, requesterId, friendId) &&
    enemiesOf(world, requesterId).length > 0 &&
    (areAllied(world, requesterId, friendId) || getRelation(world, requesterId, friendId) >= 60);
}

/** Weeks left before `friendId` can be asked again (0 = ask now). */
export function supportRequestWait(world: World, requesterId: string, friendId: string): number {
  const asked = world.nations[requesterId]?.supportAsked?.[friendId];
  return asked == null ? 0 : Math.max(0, asked + SUPPORT_REQUEST_WEEKS - world.tick);
}

/** The requester's enemy this friend is best placed to act against: the strongest one it may oppose. */
function requestTarget(world: World, friendId: string, requesterId: string): string | null {
  const options = enemiesOf(world, requesterId).filter((enemyId) => {
    const blocker = supportBlocker(world, friendId, requesterId, enemyId);
    return !blocker || blocker.includes(String(MAX_SUPPORTS));
  });
  options.sort((a, b) => militaryPower(world, b) - militaryPower(world, a));
  return options[0] ?? null;
}

/**
 * How a friend answers a call for help. Bonds, who started the war and the balance of power
 * decide: close allies facing a beatable aggressor join in, friends send what they can spare,
 * and a nation afraid of the enemy or not close enough says no and gives its reason.
 */
export function supportAnswer(world: World, friendId: string, requesterId: string, enemyId: string): { answer: SupportAnswer; reason: string } {
  const allied = areAllied(world, friendId, requesterId);
  const bond = getRelation(world, friendId, requesterId);
  const enemyBond = getRelation(world, friendId, enemyId);
  const war = world.wars.find((w) => (w.a === requesterId && w.b === enemyId) || (w.a === enemyId && w.b === requesterId));
  const defensive = war?.initiatorId === enemyId;
  const ratio = militaryPower(world, friendId) / Math.max(1, militaryPower(world, enemyId));
  const busy = enemiesOf(world, friendId).length;
  const programmes = activeSupports(world).filter((s) => s.supporterId === friendId).length;
  const will = bond + (allied ? 25 : 0) + (defensive ? 15 : -15) - Math.max(0, enemyBond) * 0.5 + Math.min(20, (ratio - 1) * 10);
  if (isAtWar(world, friendId, enemyId)) {
    return { answer: 'refuse', reason: tr('تقاتل هذا العدو إلى جانبك بالفعل.', 'It is already fighting this enemy alongside you.') };
  }
  if (allied && will >= 85 && ratio >= 0.5 && busy < 2 && chance(world, defensive ? 0.7 : 0.4)) {
    return { answer: 'war', reason: '' };
  }
  if (will < 40) {
    return {
      answer: 'refuse',
      reason: ratio < 0.6
        ? tr(`تخشى قوة ${nationName(world, enemyId)} ولا تريد استفزازها.`, `It fears ${nationName(world, enemyId)}'s strength and will not provoke it.`)
        : !defensive
          ? tr('لا تريد التورط في حرب بدأتها أنت.', 'It does not want to be dragged into a war you started.')
          : tr('العلاقة بينكما لا تكفي لهذا الالتزام.', 'Your relations are not close enough for this commitment.'),
    };
  }
  if (programmes >= MAX_SUPPORTS) {
    return { answer: 'refuse', reason: tr('تدعم جبهات أخرى بكل ما تستطيع الآن.', 'It is already backing other fronts as far as it can.') };
  }
  const spare = spareUnits(world, friendId);
  const valueOf = (kind: 'arms' | 'troops') => entries(spare)
    .filter(([unitId]) => supportUnitFits(unitId, kind))
    .reduce((sum, [unitId, n]) => sum + UNITS[unitId].cost * n, 0);
  if (will >= 70 && !busy && valueOf('troops') > 200 && chance(world, 0.35)) return { answer: 'troops', reason: '' };
  if (valueOf('arms') > 100 && chance(world, 0.6)) return { answer: 'arms', reason: '' };
  const friend = world.nations[friendId];
  if (Math.min(friend.treasury * 0.01, weeklyIncome(world, friend) * 0.5) >= 1) return { answer: 'money', reason: '' };
  if (valueOf('arms') > 0) return { answer: 'arms', reason: '' };
  return { answer: 'refuse', reason: tr('لا تملك مالاً أو سلاحاً فائضاً لترسله.', 'It has no spare money or weapons to send.') };
}

function supportUnitFits(unitId: UnitId, kind: 'arms' | 'troops'): boolean {
  return kind === 'arms'
    ? UNITS[unitId].source !== 'population' && UNITS[unitId].export !== 'never'
    : ['infantry', 'heavyInfantry', 'special', 'armor', 'artillery', 'drone'].includes(UNITS[unitId].category);
}

/** A friend's package for an answered request: a meaningful slice of what it can spare. */
function requestedDraft(world: World, friendId: string, requesterId: string, enemyId: string, kind: SupportKind): SupportDraft | null {
  const friend = world.nations[friendId];
  const covert = militaryPower(world, enemyId) > militaryPower(world, friendId) * 0.8;
  if (kind === 'money') {
    const weekly = Math.round(Math.min(friend.treasury * 0.015, weeklyIncome(world, friend) * 0.6) * 100) / 100;
    return weekly >= 1 ? { supporterId: friendId, recipientId: requesterId, enemyId, kind, covert, weekly } : null;
  }
  const units: Inventory = {};
  const options = entries(spareUnits(world, friendId))
    .filter(([unitId]) => supportUnitFits(unitId, kind))
    .sort(([a, na], [b, nb]) => UNITS[b].cost * nb - UNITS[a].cost * na)
    .slice(0, 3);
  for (const [unitId, free] of options) {
    const n = Math.max(1, Math.floor(free * (kind === 'troops' ? 0.06 : 0.08)));
    units[unitId] = n;
  }
  return entries(units).length ? { supporterId: friendId, recipientId: requesterId, enemyId, kind, covert, units } : null;
}

/** The requester (usually the player) asks a friend to back it in its war; the friend decides at once. */
export function requestSupport(world: World, requesterId: string, friendId: string): ActionResult<SupportAnswer> {
  if (!canRequestSupport(world, requesterId, friendId)) {
    return { world, ok: false, message: tr('يمكنك طلب الدعم من حليف أو دولة صديقة (علاقة 60+) وأنت في حرب.', 'You can ask an ally or a close friend (relations 60+) for help while you are at war.') };
  }
  const wait = supportRequestWait(world, requesterId, friendId);
  if (wait > 0) {
    return { world, ok: false, message: tr(`طلبت منها مؤخراً؛ أعد المحاولة بعد ${wait} أسبوع.`, `You asked recently; try again in ${wait} weeks.`) };
  }
  const next = cloneWorld(world);
  const requester = next.nations[requesterId];
  requester.supportAsked = { ...requester.supportAsked, [friendId]: next.tick };
  const enemyId = requestTarget(next, friendId, requesterId);
  const friendName = nationName(next, friendId);
  if (!enemyId) {
    return { world: next, ok: false, data: 'refuse', message: tr(`${friendName} لا تستطيع العمل ضد أي من أعدائك (حليفة لهم أو في حرب معك).`, `${friendName} cannot act against any of your enemies (it is allied to them).`) };
  }
  let { answer, reason } = supportAnswer(next, friendId, requesterId, enemyId);
  if (answer === 'war') {
    const error = enterWar(next, friendId, requesterId, enemyId);
    if (error) { answer = 'refuse'; reason = error; }
  } else if (answer !== 'refuse') {
    const draft = requestedDraft(next, friendId, requesterId, enemyId, answer);
    const result = draft ? applySupport(next, draft) : tr('لا تملك ما يكفي لترسله.', 'It has too little to send.');
    if (typeof result === 'string') { answer = 'refuse'; reason = result; }
    else {
      return {
        world: next,
        ok: true,
        data: answer,
        message: tr(
          `${friendName} استجابت: ${describe(result)}${result.covert ? ' (سراً)' : ''} ضد ${nationName(next, enemyId)}.`,
          `${friendName} answered: ${describe(result)}${result.covert ? ' (covertly)' : ''} against ${nationName(next, enemyId)}.`,
        ),
      };
    }
  }
  if (answer === 'war') {
    return { world: next, ok: true, data: answer, message: tr(`${friendName} دخلت الحرب إلى جانبك ضد ${nationName(next, enemyId)}!`, `${friendName} entered the war on your side against ${nationName(next, enemyId)}!`) };
  }
  adjustRelation(next, requesterId, friendId, -2);
  logEvent(next, 'diplomacy', () => tr(
    `${nationName(next, friendId)} رفضت طلب دعم ${nationName(next, requesterId)}: ${reason}`,
    `${nationName(next, friendId)} turned down ${nationName(next, requesterId)}'s call for help: ${reason}`,
  ), [requesterId, friendId]);
  return { world: next, ok: false, data: 'refuse', message: tr(`${friendName} رفضت: ${reason}`, `${friendName} declined: ${reason}`) };
}

/** Weekly: pay money programmes, trace secrets, bring volunteers home, and let the AI act. */
export function supportTick(world: World): void {
  world.embargoes = (world.embargoes ?? []).filter((e) => e.untilTick > world.tick && world.nations[e.by]?.alive && world.nations[e.on]?.alive);
  for (const support of activeSupports(world)) {
    const supporter = world.nations[support.supporterId];
    const recipient = world.nations[support.recipientId];
    if (!supporter?.alive || !recipient?.alive || !world.nations[support.enemyId]?.alive) {
      endSupport(world, support, () => tr('أحد الأطراف خرج من اللعبة.', 'one of the parties is gone.'));
      continue;
    }
    if (!isAtWar(world, support.recipientId, support.enemyId)) {
      endSupport(world, support, () => tr('انتهت الحرب.', 'the war is over.'));
      continue;
    }
    if (isAtWar(world, support.supporterId, support.recipientId)) {
      endSupport(world, support, () => tr('اندلعت حرب بين المانح والمستفيد.', 'donor and recipient went to war.'));
      continue;
    }
    if (support.kind === 'money') {
      const weekly = support.weekly ?? 0;
      if (supporter.treasury < weekly) {
        endSupport(world, support, () => tr('خزينة المانح لم تعد تكفي.', "the donor's treasury ran dry."));
        continue;
      }
      supporter.treasury -= weekly;
      recipient.treasury += weekly;
      support.delivered = (support.delivered ?? 0) + weekly;
    }
    let casualties = false;
    if (support.kind === 'troops') {
      // Losses at the front came out of the lender's inventory; shrink the contingent to match.
      const other = committedForceExcluding(world, support);
      for (const [unitId, count] of entries(support.units)) {
        const alive = Math.max(0, Math.min(count, (supporter.inventory[unitId] ?? 0) - (other[unitId] ?? 0)));
        if (alive < count) casualties = true;
        if (alive > 0) support.units![unitId] = alive;
        else delete support.units![unitId];
      }
      if (!entries(support.units).length) {
        endSupport(world, support, () => tr('أُبيدت القوات المتطوعة.', 'the volunteers were wiped out.'));
        continue;
      }
    }
    if (support.covert && !support.exposed) {
      if (casualties && chance(world, 0.6)) {
        expose(world, support, () => tr('أسرى وقتلى بزي أجنبي على الجبهة', 'foreign soldiers captured and killed at the front'));
      } else if (chance(world, exposureChance(world, support))) {
        const how = pick(world, [
          () => tr('تسريب استخباراتي', 'an intelligence leak'),
          () => tr('صور أقمار صناعية', 'satellite imagery'),
          () => tr('تحقيق صحفي', 'a press investigation'),
          () => tr('اعتراض اتصالات', 'intercepted communications'),
        ])!;
        expose(world, support, how);
      }
    }
    if (world.tick >= support.untilTick) {
      endSupport(world, support, () => support.kind === 'troops' ? tr('أتمت القوات مهمتها وعادت.', 'the troops completed their tour.') : tr('اكتمل البرنامج.', 'the programme is complete.'));
    }
  }
  for (const support of activeSupports(world)) {
    if (support.exposed && !support.response && support.enemyId !== world.playerId) aiRespond(world, support);
  }
  aiOfferSupport(world);
}

/** Commitments of the supporter other than this troop programme. */
function committedForceExcluding(world: World, support: Support): Inventory {
  const all = committedForce(world, support.supporterId);
  for (const [unitId, count] of entries(support.units)) {
    all[unitId] = Math.max(0, (all[unitId] ?? 0) - count);
  }
  return all;
}
