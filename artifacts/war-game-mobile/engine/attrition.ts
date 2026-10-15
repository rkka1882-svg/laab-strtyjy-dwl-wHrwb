import { UNITS, isAirUnit } from './data/units';
import type { Inventory, UnitId } from './types';

export type FireContributor = {
  force: Inventory;
  effectiveness: number;
  groundModifier: (id: UnitId) => number;
};

export type AttritionOptions = {
  ongoing: boolean;
  airSuperiority: number;
  aaFactor: number;
  attackerExposure: number;
  defenderExposure: number;
  suppression: number;
};

function rows(force: Inventory): [UnitId, number][] {
  return (Object.entries(force) as [UnitId, number][]).filter(([, n]) => n > 0);
}

function durability(id: UnitId): number {
  const unit = UNITS[id];
  if (isAirUnit(id)) return Math.max(8, Math.sqrt(unit.cost) * 4);
  if (unit.category === 'armor' || unit.category === 'airDefense') return Math.max(8, Math.sqrt(unit.defense) * 3);
  if (unit.category === 'artillery') return 12;
  if (unit.category === 'mortar') return 4;
  if (unit.category === 'special') return 2;
  return unit.category === 'heavyInfantry' ? 1.5 : 1;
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
  return 1;
}

function expectedLosses(
  shooters: FireContributor[], targets: FireContributor[], attacking: boolean, options: AttritionOptions,
): Inventory {
  const targetRows = targets.flatMap(({ force }) => rows(force));
  const mass = [0, 0];
  for (const [id, n] of targetRows) mass[isAirUnit(id) ? 1 : 0] += n * durability(id);
  const result: Inventory = {};
  // Budgets are bounded by the weapons firing, never by a minimum % of the target army.
  const groundIntensity = options.ongoing ? 0.06 : 0.22;
  const airIntensity = options.ongoing ? 0.01 : 0.035;
  let airFire = 0;
  let groundFire = 0;
  let antiArmourFire = 0;
  // Aggregate once per force, not once per source/target pair; important on a phone with many fronts.
  for (const source of shooters) {
    for (const [id, n] of rows(source.force)) {
      const unit = UNITS[id];
      airFire += (unit.air + unit.antiAir) * n * source.effectiveness * airIntensity;
      let strike = source.groundModifier(id);
      if (isAirUnit(id)) {
        strike *= attacking
          ? options.airSuperiority * Math.max(0, 1 - options.aaFactor * (1 - unit.stealth))
          : (1 - options.airSuperiority) * 0.6;
      }
      const weapon = attacking || isAirUnit(id) ? unit.ground : unit.defense;
      const budget = weapon * n * source.effectiveness * strike * groundIntensity;
      groundFire += budget * matchup(id, 'infantry');
      antiArmourFire += budget * matchup(id, 'm1a2');
    }
  }
  for (const [target, count] of targetRows) {
    const airTarget = isAirUnit(target);
    const targetUnit = UNITS[target];
    const fire = airTarget ? airFire : targetUnit.category === 'armor' ? antiArmourFire : groundFire;
    let exposure = attacking ? options.defenderExposure : options.attackerExposure;
    if (airTarget) {
      exposure *= (1 - targetUnit.stealth) * (targetUnit.category === 'drone' ? 1.3 : 1);
      if (attacking) exposure *= options.suppression;
    }
    const expected = fire * exposure * count / Math.max(1, mass[airTarget ? 1 : 0]);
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
