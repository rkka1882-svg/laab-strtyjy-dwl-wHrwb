import { UNITS, durability, exposureOf, isAirUnit, isNavalUnit } from './data/units';
import type { Inventory, UnitId } from './types';

export type FireContributor = {
  force: Inventory;
  effectiveness: number;
  groundModifier: (id: UnitId) => number;
  /** Per-unit experience, morale and doctrine multiplier. */
  unitEdge?: (id: UnitId) => number;
};

export type AttritionOptions = {
  ongoing: boolean;
  airSuperiority: number;
  aaFactor: number;
  attackerExposure: number;
  defenderExposure: number;
  suppression: number;
  /** Attacker's grip on the sea lanes, 0–1; ships shell the shore only as far as they hold the sea. */
  seaControl?: number;
};

function rows(force: Inventory): [UnitId, number][] {
  return (Object.entries(force) as [UnitId, number][]).filter(([, n]) => n > 0);
}

/** Anti-personnel fire is not equivalent to anti-armour fire. No weapon gets free aircraft kills. */
function matchup(source: UnitId, target: UnitId): number {
  const from = UNITS[source].category;
  const to = UNITS[target].category;
  if (to === 'armor') {
    if (from === 'infantry') return 0.06;
    if (from === 'heavyInfantry' || from === 'special') return 0.25;
    if (from === 'mortar') return 0.2;
    if (from === 'artillery') return 0.55;
  }
  if (from === 'airDefense') return 0.1;
  // Submarines hunt ships, not soldiers.
  if (from === 'submarine') return 0.15;
  return 1;
}

function expectedLosses(
  shooters: FireContributor[], targets: FireContributor[], attacking: boolean, options: AttritionOptions,
): Inventory {
  const targetRows = targets.flatMap(({ force }) => rows(force));
  // 0 land, 1 air, 2 sea: each domain soaks up only the fire aimed at it.
  const domain = (id: UnitId) => (isAirUnit(id) ? 1 : isNavalUnit(id) ? 2 : 0);
  const mass = [0, 0, 0];
  for (const [id, n] of targetRows) mass[domain(id)] += n * durability(id);
  const result: Inventory = {};
  // Budgets are bounded by the weapons firing, never by a minimum % of the target army.
  const groundIntensity = options.ongoing ? 0.07 : 0.22;
  const airIntensity = options.ongoing ? 0.01 : 0.035;
  const navalIntensity = options.ongoing ? 0.012 : 0.04;
  let airFire = 0;
  let navalFire = 0;
  let groundFire = 0;
  let antiArmourFire = 0;
  // Aggregate once per force, not once per source/target pair; important on a phone with many fronts.
  for (const source of shooters) {
    for (const [id, n] of rows(source.force)) {
      const unit = UNITS[id];
      const effectiveness = source.effectiveness * (source.unitEdge?.(id) ?? 1);
      airFire += (unit.air + unit.antiAir) * n * effectiveness * airIntensity;
      // Fleets duel each other; strike aircraft add anti-ship missiles.
      navalFire += (unit.naval + (isAirUnit(id) ? unit.ground * 0.15 : 0)) * n * effectiveness * navalIntensity;
      let strike = source.groundModifier(id);
      if (isAirUnit(id)) {
        strike *= attacking
          ? options.airSuperiority * Math.max(0, 1 - options.aaFactor * (1 - unit.stealth))
          : (1 - options.airSuperiority) * 0.6;
      } else if (isNavalUnit(id)) {
        const sea = options.seaControl ?? 0.5;
        strike *= attacking ? sea : 0.4 + 0.6 * (1 - sea);
      }
      const weapon = attacking || isAirUnit(id) ? unit.ground : unit.defense;
      const budget = weapon * n * effectiveness * strike * groundIntensity;
      groundFire += budget * matchup(id, 'infantry');
      antiArmourFire += budget * matchup(id, 'm1a2');
    }
  }
  for (const [target, count] of targetRows) {
    const airTarget = isAirUnit(target);
    const seaTarget = isNavalUnit(target);
    const targetUnit = UNITS[target];
    const fire = airTarget ? airFire : seaTarget ? navalFire : targetUnit.category === 'armor' ? antiArmourFire : groundFire;
    let exposure = attacking ? options.defenderExposure : options.attackerExposure;
    if (airTarget || seaTarget) exposure *= exposureOf(target);
    if (airTarget && attacking) exposure *= options.suppression;
    const expected = fire * exposure * count / Math.max(1, mass[domain(target)]);
    result[target] = (result[target] ?? 0) + Math.min(count * (options.ongoing ? 0.35 : 0.75), Math.max(0, expected));
  }
  return result;
}

/** Both sides fire from their pre-engagement forces, so calculation order gives neither a free first strike. */
export function estimateAttrition(attackers: FireContributor[], defenders: FireContributor[], options: AttritionOptions) {
  return {
    attackerLosses: expectedLosses(defenders, attackers, false, options),
    defenderLosses: expectedLosses(attackers, defenders, true, options),
  };
}
