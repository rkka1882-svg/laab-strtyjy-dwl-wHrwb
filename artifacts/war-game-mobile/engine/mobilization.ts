import { tr } from './i18n';
import { UNITS } from './data/units';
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

function personnel(nation: Nation): number {
  let total = 0;
  for (const [unitId, count] of Object.entries(nation.inventory) as [UnitId, number][]) {
    if (UNITS[unitId].source === 'population') total += count;
  }
  return total;
}

/** Conscripts raised by a general mobilization: 0.8% of the population, at most doubling the army. */
export function mobilizationSize(world: World, nation: Nation): number {
  const pool = nationPopulation(world, nation.id) * 1e6 * SHARE_OF_POPULATION;
  return Math.round(Math.min(pool, Math.max(personnel(nation), 20_000)));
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
  addUnits(nation.inventory, 'infantry', Math.round(size * 0.8));
  addUnits(nation.inventory, 'heavyInfantry', Math.round(size * 0.2));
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
      `جُنّد ${result.toLocaleString('en-US')} مواطن. سيتباطأ الاقتصاد ${MOBILIZATION_WEEKS} أسبوعاً.`,
      `${result.toLocaleString('en-US')} citizens conscripted. The economy slows for ${MOBILIZATION_WEEKS} weeks.`,
    ),
  };
}
