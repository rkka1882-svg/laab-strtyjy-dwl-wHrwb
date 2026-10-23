import { tr } from './i18n';
import { UNITS } from './data/units';
import { mobilizationBonus } from './corps';
import {
  addUnits,
  cloneWorld,
  enemiesOf,
  logEvent,
  nationName,
  nationPopulation,
} from './world';
import type { ActionResult, Nation, UnitId, World } from './types';

/** Weeks before a nation can call up its population again. */
export const MOBILIZATION_COOLDOWN = 52;
/** Weeks the economy suffers while conscripts are away from work. */
export const MOBILIZATION_WEEKS = 26;
/** Annual growth lost while mobilized. */
export const MOBILIZATION_DRAG = 0.05;
const SHARE_OF_POPULATION = 0.008;
/** A call-up adds at most this share of the standing army's soldiers. */
const MAX_GROWTH = 0.4;
/** Share of the conscripts at the front at once; the rest finish training over the next weeks. */
const FIRST_WAVE = 0.25;
export const TRAINING_WEEKS = 6;

function personnel(nation: Nation): number {
  let total = 0;
  for (const [unitId, count] of Object.entries(nation.inventory) as [UnitId, number][]) {
    if (UNITS[unitId].source === 'population') total += count;
  }
  return total;
}

/** Conscripts raised by a general mobilization: 0.8% of the population, at most +40% soldiers. */
export function mobilizationSize(world: World, nation: Nation): number {
  const pool = nationPopulation(world, nation.id) * 1e6 * SHARE_OF_POPULATION;
  const bonus = mobilizationBonus(nation);
  return Math.round(Math.min(pool * bonus, Math.max(personnel(nation) * MAX_GROWTH * bonus, 20_000)));
}

function enlist(nation: Nation, soldiers: number): void {
  addUnits(nation.inventory, 'infantry', Math.round(soldiers * 0.8));
  addUnits(nation.inventory, 'heavyInfantry', Math.round(soldiers * 0.2));
}

/** Weekly: another class of conscripts leaves boot camp and joins the army. */
export function trainConscripts(nation: Nation): void {
  if (!nation.draft) return;
  const soldiers = Math.min(nation.draft.left, nation.draft.weekly);
  enlist(nation, soldiers);
  nation.draft.left -= soldiers;
  if (nation.draft.left <= 0) delete nation.draft;
}

export function isMobilized(world: World, nation: Nation): boolean {
  return nation.lastMobilized != null && world.tick - nation.lastMobilized < MOBILIZATION_WEEKS;
}

export function mobilizationBlocker(world: World, nation: Nation): string | null {
  if (!enemiesOf(world, nation.id).length) return tr('التعبئة العامة متاحة فقط أثناء الحرب.', 'General mobilization is only available in wartime.');
  if (nation.lastMobilized != null && world.tick - nation.lastMobilized < MOBILIZATION_COOLDOWN) {
    const weeks = MOBILIZATION_COOLDOWN - (world.tick - nation.lastMobilized);
    return tr(`استُنفدت التعبئة؛ تتاح مجدداً بعد ${weeks} أسبوع.`, `Mobilization used up; available again in ${weeks} weeks.`);
  }
  return null;
}

/** Forced conscription in place: floods the army with infantry at the cost of growth. */
export function mobilizeInPlace(world: World, nation: Nation): number | string {
  const blocker = mobilizationBlocker(world, nation);
  if (blocker) return blocker;
  const size = mobilizationSize(world, nation);
  // Raw recruits need weeks of training: a first wave goes to the front, the rest follow.
  const first = Math.round(size * FIRST_WAVE);
  enlist(nation, first);
  if (size > first) nation.draft = { left: size - first, weekly: Math.ceil((size - first) / TRAINING_WEEKS) };
  nation.lastMobilized = world.tick;
  logEvent(
    world,
    'war',
    () => tr(
      `${nationName(world, nation.id)} أعلنت التعبئة العامة وجنّدت ${size.toLocaleString('en-US')} مواطن إجبارياً.`,
      `${nationName(world, nation.id)} declared general mobilization, conscripting ${size.toLocaleString('en-US')} citizens.`,
    ),
    [nation.id, ...enemiesOf(world, nation.id)],
  );
  return size;
}

export function mobilize(world: World, nationId: string): ActionResult {
  const next = cloneWorld(world);
  const result = mobilizeInPlace(next, next.nations[nationId]);
  if (typeof result === 'string') return { world, ok: false, message: result };
  return {
    world: next,
    ok: true,
    message: tr(
      `جُنّد ${result.toLocaleString('en-US')} مواطن: ربعهم إلى الجبهة الآن والباقي بعد تدريب ${TRAINING_WEEKS} أسابيع. سيتباطأ الاقتصاد ${MOBILIZATION_WEEKS} أسبوعاً.`,
      `${result.toLocaleString('en-US')} citizens conscripted: a quarter go to the front now, the rest after ${TRAINING_WEEKS} weeks of training. The economy slows for ${MOBILIZATION_WEEKS} weeks.`,
    ),
  };
}
