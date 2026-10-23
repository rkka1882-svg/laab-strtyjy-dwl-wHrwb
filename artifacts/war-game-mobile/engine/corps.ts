import { labels, tr } from './i18n';
import { UNITS, isAirUnit, isNavalUnit } from './data/units';
import { WEEKS_PER_YEAR } from './calendar';
import { inventoryPower } from './power';
import { chance } from './rng';
import { isMobilized } from './mobilization';
import {
  addUnits,
  cloneWorld,
  enemiesOf,
  inventoryValue,
  isHuman,
  logEvent,
  nationGdp,
  nationName,
  PROCUREMENT_SHARE,
} from './world';
import type { ActionResult, Branch, Corps, Doctrine, Inventory, Nation, UnitCategory, UnitId, World } from './types';

/**
 * هيئة الأركان (General Staff): an army is more than its arsenal. Each branch — land, air and
 * sea — carries its own experience (خبرة) and morale (معنويات):
 *  - experience grows in battle and in drills, and thins out as green recruits and new hardware
 *    replace the veterans who fell;
 *  - morale rises with advances and victories and sinks with defeats, heavy losses, long wars,
 *    conscription and unpaid soldiers; a broken army deserts;
 *  - a national doctrine (عقيدة قتالية) bends the whole force toward one way of war.
 * Together they scale every unit's fighting strength, so two equal arsenals no longer fight equally.
 */

export const BRANCHES: Branch[] = ['land', 'air', 'sea'];

export const BRANCH_LABELS: Record<Branch, string> = labels({
  land: ['القوات البرية', 'Land forces'],
  air: ['القوات الجوية', 'Air force'],
  sea: ['القوات البحرية', 'Navy'],
});

export function branchOf(unitId: UnitId): Branch {
  return isAirUnit(unitId) ? 'air' : isNavalUnit(unitId) ? 'sea' : 'land';
}

/** Experience of a fresh draft and of hardware straight off the line. */
const RECRUIT_XP = 10;
/** Drills raise experience only this far; the rest is earned under fire. */
export const DRILL_CAP = 60;
export const DRILL_GAIN = 8;
export const DRILL_WEEKS = 8;
export const BONUS_WEEKS = 13;
export const RALLY_GAIN = 10;
export const DOCTRINE_WEEKS = 26;
/** Experience lost retraining the whole army for a new doctrine. */
export const DOCTRINE_RETRAIN = 10;
const NEUTRAL_MORALE = 65;
/** Below this the soldiers start walking away from the front. */
export const DESERTION_MORALE = 25;

/** Armies with recent combat experience at the 2020 start. */
const VETERANS: Record<string, number> = {
  '840': 10, '643': 10, '376': 15, '792': 8, '364': 6, '682': 5, '804': 8, '760': 6, '586': 5, '356': 4, '818': 3,
};

/** Doctrines the AI follows from the start; everyone else is flexible (balanced). */
const DOCTRINE_2020: Record<string, Doctrine> = {
  '840': 'airpower', '826': 'bluewater', '392': 'bluewater', '250': 'airpower', '643': 'shock', '376': 'shock',
  '792': 'shock', '156': 'peoples', '364': 'peoples', '408': 'fortress', '804': 'fortress', '158': 'fortress',
  '682': 'airpower', '784': 'airpower', '410': 'fortress', '356': 'peoples', '704': 'peoples',
};

type DoctrineDef = {
  name: string;
  nameEn: string;
  description: string;
  descriptionEn: string;
  /** Multipliers on a unit's strength when attacking / defending, by category. */
  attack: Partial<Record<UnitCategory, number>>;
  defense: Partial<Record<UnitCategory, number>>;
  /** Defence bonuses that apply only on the nation's own land. */
  homeOnly?: boolean;
  /** Multiplier on ground this nation gains, and on ground enemies gain on its land. */
  progress?: number;
  enemyProgress?: number;
  /** Multiplier on general mobilization size. */
  mobilization?: number;
};

export const DOCTRINES: Record<Doctrine, DoctrineDef> = {
  balanced: {
    name: 'مرنة متوازنة', nameEn: 'Balanced',
    description: 'لا نقاط قوة ولا ضعف خاصة؛ كل الأسلحة بقوتها المعتادة.',
    descriptionEn: 'No special strengths or weaknesses; every arm at its usual strength.',
    attack: {}, defense: {},
  },
  shock: {
    name: 'الصدمة المدرعة', nameEn: 'Armoured shock',
    description: 'مدرعات ومسيّرات +15٪ في الهجوم وتقدم أسرع 10٪، لكن المشاة أضعف دفاعاً −5٪.',
    descriptionEn: 'Armour and drones +15% on the attack and 10% faster advances, but infantry defends 5% worse.',
    attack: { armor: 1.15, drone: 1.15, special: 1.05 }, defense: { infantry: 0.95, heavyInfantry: 0.95 }, progress: 1.1,
  },
  fortress: {
    name: 'الدفاع في العمق', nameEn: 'Defence in depth',
    description: 'على أرضك: مشاة ومدفعية ودفاع جوي +20٪ وتقدم العدو أبطأ 15٪. الهجوم −5٪.',
    descriptionEn: 'On your own land: infantry, guns and air defence +20% and enemy advances 15% slower. Attacks −5%.',
    attack: { infantry: 0.95, heavyInfantry: 0.95, armor: 0.95, special: 0.95 },
    defense: { infantry: 1.2, heavyInfantry: 1.2, mortar: 1.2, artillery: 1.2, airDefense: 1.2 },
    homeOnly: true, enemyProgress: 0.85,
  },
  airpower: {
    name: 'التفوق الجوي', nameEn: 'Air dominance',
    description: 'مقاتلات وقاذفات ومسيّرات +15٪ هجوماً ودفاعاً، والقوات البرية −5٪ في الهجوم.',
    descriptionEn: 'Fighters, bombers and drones +15% in attack and defence; land forces attack 5% weaker.',
    attack: { fighter: 1.15, bomber: 1.15, drone: 1.15, infantry: 0.95, heavyInfantry: 0.95, armor: 0.95 },
    defense: { fighter: 1.15, drone: 1.1 },
  },
  bluewater: {
    name: 'القوة البحرية', nameEn: 'Blue-water navy',
    description: 'السفن والغواصات والحاملات +20٪ وإنزال بحري أقوى، والمدرعات −5٪.',
    descriptionEn: 'Ships, submarines and carriers +20% and stronger sea landings; armour −5%.',
    attack: { warship: 1.2, submarine: 1.2, carrier: 1.2, infantry: 1.05, armor: 0.95 },
    defense: { warship: 1.2, submarine: 1.2, carrier: 1.2 },
  },
  peoples: {
    name: 'الحرب الشعبية', nameEn: "People's war",
    description: 'المشاة +25٪ دفاعاً والتعبئة العامة أكبر 50٪، لكن المدرعات والطيران −5٪.',
    descriptionEn: 'Infantry +25% on defence and 50% bigger mobilizations, but armour and aircraft −5%.',
    attack: { armor: 0.95, fighter: 0.95 }, defense: { infantry: 1.25, heavyInfantry: 1.2, special: 1.1, armor: 0.95 },
    mobilization: 1.5,
  },
};

// Names and descriptions follow the chosen language.
for (const doctrine of Object.values(DOCTRINES)) {
  const { name, description } = doctrine;
  Object.defineProperty(doctrine, 'name', { enumerable: true, get: () => tr(name, doctrine.nameEn) });
  Object.defineProperty(doctrine, 'description', { enumerable: true, get: () => tr(description, doctrine.descriptionEn) });
}

export const DOCTRINE_ORDER: Doctrine[] = ['balanced', 'shock', 'fortress', 'airpower', 'bluewater', 'peoples'];

export function doctrineOf(nation: Nation | undefined): Doctrine {
  return nation?.doctrine ?? 'balanced';
}

/** Experience a nation's branches start with: training standards (tech level) plus recent wars. */
export function startingXp(countryId: string, techLevel: number): number {
  return Math.min(70, 25 + techLevel * 5 + (VETERANS[countryId] ?? 0));
}

export function startingDoctrine(countryId: string): Doctrine | undefined {
  return DOCTRINE_2020[countryId];
}

function branchForce(inventory: Inventory, branch: Branch): Inventory {
  const out: Inventory = {};
  for (const [unitId, count] of Object.entries(inventory) as [UnitId, number][]) {
    if (count > 0 && branchOf(unitId) === branch) out[unitId] = count;
  }
  return out;
}

/** The nation's three branches, created on first use (older saves start from their tech level). */
export function corpsOf(nation: Nation): Record<Branch, Corps> {
  if (!nation.corps) {
    const xp = startingXp(nation.homeId, nation.techLevel);
    nation.corps = Object.fromEntries(BRANCHES.map((branch) => [branch, {
      xp, morale: NEUTRAL_MORALE, strength: inventoryPower(branchForce(nation.inventory, branch)),
    }])) as Record<Branch, Corps>;
  }
  return nation.corps;
}

/** Read-only view for screens: never writes defaults into the world. */
export function corpsView(nation: Nation): Record<Branch, Corps> {
  if (nation.corps) return nation.corps;
  const xp = startingXp(nation.homeId, nation.techLevel);
  return { land: { xp, morale: NEUTRAL_MORALE }, air: { xp, morale: NEUTRAL_MORALE }, sea: { xp, morale: NEUTRAL_MORALE } };
}

/** Multiplier experience and morale give one branch: about ×0.8 for a broken green army, ×1.35 for elite veterans. */
export function corpsEdge(corps: Corps): number {
  const xp = 0.25 * (corps.xp - 30) / 70;
  const morale = 0.12 * (corps.morale - NEUTRAL_MORALE) / 35;
  return Math.max(0.75, Math.min(1.4, 1 + xp + morale));
}

/**
 * Per-unit strength multiplier for one side of a battle: its branch's experience and morale, and
 * the doctrine's bonus for that weapon (defence-in-depth bonuses only on the nation's own land).
 */
export function unitEdge(nation: Nation | undefined, side: 'attack' | 'defend', ownLand = false): (unitId: UnitId) => number {
  if (!nation) return () => 1;
  const corps = corpsView(nation);
  const edges: Record<Branch, number> = { land: corpsEdge(corps.land), air: corpsEdge(corps.air), sea: corpsEdge(corps.sea) };
  const doctrine = DOCTRINES[doctrineOf(nation)];
  const table = side === 'attack' ? doctrine.attack : doctrine.homeOnly && !ownLand ? {} : doctrine.defense;
  return (unitId) => edges[branchOf(unitId)] * (table[UNITS[unitId].category] ?? 1);
}

/** Ground-gain multiplier from both doctrines: shock speeds the attacker, depth slows it at home. */
export function doctrineProgress(attacker: Nation | undefined, defender: Nation | undefined, defenderHome: boolean): number {
  const own = DOCTRINES[doctrineOf(attacker)].progress ?? 1;
  const enemy = defenderHome ? DOCTRINES[doctrineOf(defender)].enemyProgress ?? 1 : 1;
  return own * enemy;
}

export function mobilizationBonus(nation: Nation): number {
  return DOCTRINES[doctrineOf(nation)].mobilization ?? 1;
}

/** Rank shown for an experience level. */
export function xpRank(xp: number): string {
  if (xp >= 80) return tr('نخبة', 'Elite');
  if (xp >= 60) return tr('محترفون', 'Professional');
  if (xp >= 40) return tr('متمرسون', 'Seasoned');
  if (xp >= 20) return tr('مدرَّبون', 'Trained');
  return tr('مجندون جدد', 'Green');
}

export function moraleLabel(morale: number): string {
  if (morale >= 85) return tr('ممتازة', 'Excellent');
  if (morale >= 65) return tr('عالية', 'High');
  if (morale >= 45) return tr('مستقرة', 'Steady');
  if (morale >= DESERTION_MORALE) return tr('متدنية', 'Low');
  return tr('منهارة', 'Broken');
}

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

function shift(corps: Corps, xp: number, morale: number): void {
  corps.xp = clamp(corps.xp + xp, 0, 100);
  corps.morale = clamp(corps.morale + morale, 0, 100);
}

export type BattleOutcome = {
  attackerId: string;
  defenderId: string;
  attackerForce: Inventory;
  defenderForce: Inventory;
  attackerLosses: Inventory;
  defenderLosses: Inventory;
  progress: number;
  ratio: number;
  captured: boolean;
  /** Whether land forces fought (an air raid alone moves no front). */
  ground: boolean;
};

/**
 * After an engagement: everyone who fought learns something (winners more), the side moving
 * forward gains heart, and a side bleeding badly or pushed back loses it.
 */
export function corpsAfterBattle(world: World, outcome: BattleOutcome): void {
  const sides = [
    { id: outcome.attackerId, force: outcome.attackerForce, losses: outcome.attackerLosses, won: outcome.progress > 0 || (!outcome.ground && outcome.ratio > 1) },
    { id: outcome.defenderId, force: outcome.defenderForce, losses: outcome.defenderLosses, won: outcome.ground ? outcome.progress <= 0 : outcome.ratio <= 1 },
  ];
  for (const [index, side] of sides.entries()) {
    const nation = world.nations[side.id];
    if (!nation?.alive) continue;
    const corps = corpsOf(nation);
    for (const branch of BRANCHES) {
      const fought = inventoryPower(branchForce(side.force, branch));
      if (fought <= 0) continue;
      const lost = inventoryPower(branchForce(side.losses, branch)) / fought;
      const learn = 1.2 * (1 - corps[branch].xp / 110) * (side.won ? 1.2 : 0.8);
      let heart = side.won ? 0.8 : -0.8;
      if (outcome.ratio >= 3 || outcome.ratio <= 1 / 3) heart *= 1.8;
      if (lost > 0.04) heart -= 1.5;
      shift(corps[branch], learn, heart);
    }
    if (outcome.captured) {
      for (const branch of BRANCHES) shift(corps[branch], 0, index === 0 ? 6 : -8);
    }
  }
}

/**
 * Weekly: new recruits and fresh hardware dilute experience, veterans who fell take theirs with
 * them, skills fade a little in peacetime, and morale drifts back to normal — or sinks under a
 * long war, conscription and unpaid wages. A broken army deserts. AI staffs drill too.
 */
export function corpsTick(world: World): void {
  for (const nation of Object.values(world.nations)) {
    if (!nation.alive) continue;
    const corps = corpsOf(nation);
    const wars = enemiesOf(world, nation.id).length;
    const longestWar = Math.max(0, ...world.wars
      .filter((war) => war.a === nation.id || war.b === nation.id)
      .map((war) => world.tick - war.startTick));
    for (const branch of BRANCHES) {
      const row = corps[branch];
      const now = inventoryPower(branchForce(nation.inventory, branch));
      const before = row.strength ?? now;
      if (now > before) row.xp = (row.xp * before + RECRUIT_XP * (now - before)) / now;
      else if (before > 0 && now < before) row.xp *= 1 - 0.2 * (before - now) / before;
      row.strength = now;
      if (!wars && row.xp > 50) row.xp -= 0.05;
      let morale = (NEUTRAL_MORALE - row.morale) * 0.03;
      if (longestWar > 26) morale -= 0.12 * Math.min(3, wars);
      if (isMobilized(world, nation)) morale -= 0.2;
      if ((nation.unmaintainedWeeks ?? 0) > 0) morale -= 1.5;
      row.morale = clamp(row.morale + morale, 0, 100);
    }
    if (corps.land.morale < DESERTION_MORALE && wars) desert(world, nation);
    if (!isHuman(world, nation.id) && chance(world, 0.04)) {
      const weakest = BRANCHES.filter((branch) => drillBlocker(world, nation, branch) === null)
        .sort((a, b) => corps[a].xp - corps[b].xp)[0];
      if (weakest && drillCost(nation, weakest) < nation.treasury * 0.05) runDrill(world, nation, weakest);
    }
  }
}

function desert(world: World, nation: Nation): void {
  const before = (nation.inventory.infantry ?? 0) + (nation.inventory.heavyInfantry ?? 0);
  const infantry = Math.floor((nation.inventory.infantry ?? 0) * 0.004);
  const heavy = Math.floor((nation.inventory.heavyInfantry ?? 0) * 0.003);
  if (infantry > 0) addUnits(nation.inventory, 'infantry', -infantry);
  if (heavy > 0) addUnits(nation.inventory, 'heavyInfantry', -heavy);
  if (before > 0 && world.tick % 4 === 0 && infantry + heavy > 0) {
    logEvent(world, 'war', () => tr(
      `معنويات جيش ${nationName(world, nation.id)} منهارة: فرّ ${(infantry + heavy).toLocaleString('en-US')} جندي من الخدمة هذا الأسبوع.`,
      `${nationName(world, nation.id)}'s army is broken: ${(infantry + heavy).toLocaleString('en-US')} soldiers deserted this week.`,
    ), [nation.id]);
  }
}

/** Manoeuvres cost a share of what the branch is worth: fuel, ammunition, flight hours, sea days. */
export function drillCost(nation: Nation, branch: Branch): number {
  return Math.max(20, Math.round(inventoryValue(branchForce(nation.inventory, branch)) * 0.003));
}

export function drillWait(world: World, nation: Nation, branch: Branch): number {
  const last = nation.drilled?.[branch];
  return last == null ? 0 : Math.max(0, last + DRILL_WEEKS - world.tick);
}

export function drillBlocker(world: World, nation: Nation, branch: Branch): string | null {
  if (!inventoryPower(branchForce(nation.inventory, branch))) return tr('لا وحدات في هذا الفرع للتدريب.', 'No units in this branch to train.');
  const wait = drillWait(world, nation, branch);
  if (wait > 0) return tr(`المناورات التالية بعد ${wait} أسبوع.`, `Next manoeuvres in ${wait} weeks.`);
  if (corpsView(nation)[branch].xp >= DRILL_CAP) {
    return tr(`التدريب يرفع الخبرة حتى ${DRILL_CAP} فقط؛ ما بعدها يُكتسب في المعارك.`, `Drills raise experience only to ${DRILL_CAP}; beyond that it is earned in battle.`);
  }
  if (nation.treasury < drillCost(nation, branch)) return tr('الخزينة لا تكفي لتكلفة المناورات.', 'Not enough treasury for the manoeuvres.');
  return null;
}

function runDrill(world: World, nation: Nation, branch: Branch): void {
  const row = corpsOf(nation)[branch];
  nation.treasury -= drillCost(nation, branch);
  row.xp = Math.min(DRILL_CAP, row.xp + DRILL_GAIN);
  row.morale = clamp(row.morale + 3, 0, 100);
  nation.drilled = { ...(nation.drilled ?? {}), [branch]: world.tick };
}

/** Large-scale manoeuvres: experience +8 (up to 60) and a little pride, every 8 weeks per branch. */
export function drillBranch(world: World, nationId: string, branch: Branch): ActionResult {
  if (!BRANCHES.includes(branch)) return { world, ok: false, message: tr('فرع غير معروف.', 'Unknown branch.') };
  const blocker = drillBlocker(world, world.nations[nationId], branch);
  if (blocker) return { world, ok: false, message: blocker };
  const next = cloneWorld(world);
  const nation = next.nations[nationId];
  const cost = drillCost(nation, branch);
  runDrill(next, nation, branch);
  const xp = Math.round(corpsOf(nation)[branch].xp);
  const message = () => tr(
    `أجرت ${BRANCH_LABELS[branch]} مناورات واسعة بتكلفة ${cost.toLocaleString('en-US')} مليون $: الخبرة الآن ${xp} (${xpRank(xp)}).`,
    `${BRANCH_LABELS[branch]} held large-scale manoeuvres for $${cost.toLocaleString('en-US')}M: experience is now ${xp} (${xpRank(xp)}).`,
  );
  logEvent(next, 'war', message, [nationId]);
  return { world: next, ok: true, message: message() };
}

/** Bonuses, leave rotations and honours: a month of the defence budget buys +10 morale everywhere. */
export function rallyCost(world: World, nation: Nation): number {
  return Math.max(30, Math.round(nationGdp(world, nation.id) * nation.milShare * PROCUREMENT_SHARE / WEEKS_PER_YEAR * 4));
}

export function rallyWait(world: World, nation: Nation): number {
  return nation.rallied == null ? 0 : Math.max(0, nation.rallied + BONUS_WEEKS - world.tick);
}

export function rallyTroops(world: World, nationId: string): ActionResult {
  const nation = world.nations[nationId];
  const wait = rallyWait(world, nation);
  if (wait > 0) return { world, ok: false, message: tr(`يمكن صرف المكافآت مجدداً بعد ${wait} أسبوع.`, `Bonuses can be paid again in ${wait} weeks.`) };
  const cost = rallyCost(world, nation);
  if (nation.treasury < cost) return { world, ok: false, message: tr('الخزينة لا تكفي للمكافآت.', 'Not enough treasury for the bonuses.') };
  const next = cloneWorld(world);
  const target = next.nations[nationId];
  target.treasury -= cost;
  target.rallied = next.tick;
  for (const branch of BRANCHES) shift(corpsOf(target)[branch], 0, RALLY_GAIN);
  const message = () => tr(
    `صرفت ${nationName(next, nationId)} مكافآت وإجازات للجنود (${cost.toLocaleString('en-US')} مليون $): المعنويات +${RALLY_GAIN} في كل الفروع.`,
    `${nationName(next, nationId)} paid bonuses and leave to its soldiers ($${cost.toLocaleString('en-US')}M): morale +${RALLY_GAIN} across all branches.`,
  );
  logEvent(next, 'war', message, [nationId]);
  return { world: next, ok: true, message: message() };
}

export function doctrineWait(world: World, nation: Nation): number {
  return nation.doctrineSince == null ? 0 : Math.max(0, nation.doctrineSince + DOCTRINE_WEEKS - world.tick);
}

/** Retrains the army for a new way of war: every branch loses 10 experience, and it sticks for half a year. */
export function setDoctrine(world: World, nationId: string, doctrine: Doctrine): ActionResult {
  if (!DOCTRINES[doctrine]) return { world, ok: false, message: tr('عقيدة غير معروفة.', 'Unknown doctrine.') };
  const nation = world.nations[nationId];
  if (doctrineOf(nation) === doctrine) return { world, ok: false, message: tr('هذه عقيدتك الحالية.', 'This is already your doctrine.') };
  const wait = doctrineWait(world, nation);
  if (wait > 0) return { world, ok: false, message: tr(`الجيش ما زال يتأقلم مع عقيدته؛ التغيير متاح بعد ${wait} أسبوع.`, `The army is still adapting to its doctrine; change possible in ${wait} weeks.`) };
  const next = cloneWorld(world);
  const target = next.nations[nationId];
  target.doctrine = doctrine;
  target.doctrineSince = next.tick;
  for (const branch of BRANCHES) shift(corpsOf(target)[branch], -DOCTRINE_RETRAIN, 0);
  const message = () => tr(
    `تبنّت ${nationName(next, nationId)} عقيدة «${DOCTRINES[doctrine].name}». إعادة التأهيل تكلف الجيش ${DOCTRINE_RETRAIN} نقاط خبرة.`,
    `${nationName(next, nationId)} adopted the "${DOCTRINES[doctrine].name}" doctrine. Retraining costs the army ${DOCTRINE_RETRAIN} experience.`,
  );
  logEvent(next, 'war', message, [nationId]);
  return { world: next, ok: true, message: message() };
}
