import { bi, labels, say, tr } from './i18n';
import { CHOKEPOINTS, hasCoast } from './data/assets';
import { CAPITALS } from './data/cities';
import { miningBase } from './data/resources';
import { FAR_FIGHTER_REACH, UNITS, canDeployOverseas, carrierCover, isAirUnit, isNavalUnit, isOccupyingUnit, landingLoad, landingSlot, navalRole, seaLift, type NavalRole } from './data/units';
import { FAR_SEA_KM, distanceKm } from './geography';
import { tickDate } from './calendar';
import { neighborsOf, terrainOf } from './geography';
import { combatMultiplier, inventoryPower, militaryPower, powerStandings } from './power';
import { weeklyIncome } from './economy';
import { between, stochasticRound } from './rng';
import { attackModifier, defenseModifier } from './terrain';
import { offerRepairs } from './repairs';
import { advanceHold, heldShare, partitionOnCapture, syncFront, totalHeld, totalZones } from './holds';
import { isMobilized } from './mobilization';
import { oilOutput } from './investments';
import { estimateAttrition } from './attrition';
import { REBUILDABLE_SHARE, warDeclarationShock } from './wareconomy';
import { expeditionaryContributors, loanedTroops } from './supportForces';
import { corpsAfterBattle, doctrineProgress, unitEdge } from './corps';
import {
  addUnits,
  adjustRelation,
  alliesOf,
  areAllied,
  cloneWorld,
  invalidateAggregates,
  inventoryValue,
  isAtWar,
  landAccess,
  logEvent,
  nationName,
  placeName,
  territoriesOf,
} from './world';
import type {
  ActionResult,
  AttackPlan,
  BattleLog,
  Inventory,
  RepairClaim,
  Strategy,
  StrikeTarget,
  Terrain,
  UnitCategory,
  UnitId,
  World,
} from './types';

export type AttackMode = 'direct' | 'allied' | 'overseas';

type Contributor = { nationId: string; force: Inventory };

export type BattleReport = {
  forecast?: BattleForecast;
  command?: import('./commander').CommandDecision;
  durationWeeks?: number;
  conclusion?: string;
  defenderPowerBefore?: number;
  defenderPowerAfter?: number;
  fromId: string | null;
  strategy: Strategy;
  target: StrikeTarget;
  civilians: number;
  /** GDP destroyed, millions of USD. */
  economicDamage: number;
  /** Infrastructure knocked out, described for the report. */
  destroyed: string | null;
  attackerId: string;
  defenderId: string;
  territoryId: string;
  terrain: Terrain;
  mode: AttackMode;
  attackPower: number;
  defensePower: number;
  ratio: number;
  airSuperiority: number;
  attackerWon: boolean;
  captured: boolean;
  controlDamage: number;
  /** Signed control change: positive = ground taken, negative = ground lost to a counterattack. */
  progress?: number;
  /** Ground spent driving the defender's troops out of the launch territory first. */
  pushedBack?: number;
  controlLeft: number;
  strikeOnly: boolean;
  alliedDefenders: string[];
  defenderForce: Inventory;
  attackerLosses: Inventory;
  defenderLosses: Inventory;
  eliminated: boolean;
  conditions?: BattleCondition[];
  logistics?: BattleLogistics;
};

export type SupplyLine = 'land' | 'allied' | 'sea' | 'air' | 'cut';

export type SupplyReadiness = {
  /** Percent of estimated weekly fuel demand that can be supplied. */
  fuel: number;
  /** Percent of estimated weekly ammunition demand that can be supplied. */
  ammunition: number;
  /** Combined readiness after route length and supply availability. */
  quality: number;
  /** Land-border hops from the nation's home territory to the front. */
  distance: number;
  line: SupplyLine;
};

export type BattleLogistics = {
  attacker: SupplyReadiness;
  defender: SupplyReadiness;
};

export type BattlePreview = {
  forecast: BattleForecast;
  conditions: BattleCondition[];
  mode: AttackMode;
  ratio: number;
  airSuperiority: number;
  /** Attacker's control of the sea off the target coast, 0–1. */
  seaControl: number;
  winChance: number;
  defenderForce: Inventory;
  alliedDefenders: string[];
  logistics: BattleLogistics;
};

const CONTROL_AFTER_CAPTURE = 35;

export type BattleForecast = {
  /** Expected losses over one simulated week, not guaranteed integer casualties. */
  attackerLosses: Inventory;
  defenderLosses: Inventory;
  progress: number;
};

type StrategyDef = {
  name: string;
  nameEn?: string;
  description: string;
  descriptionEn?: string;
  /** Multiplier on attacking ground power per unit category. */
  attack: Partial<Record<UnitCategory, number>>;
  airBoost: number;
  controlMult: number;
  attackerLossMult: number;
  defenderLossMult: number;
  /** Share of the defender's terrain advantage that still applies. */
  terrainExposure: number;
  /** Multiplier on the defender's aircraft and air-defence losses (suppression campaign). */
  airSuppression: number;
};

export const STRATEGIES: Record<Strategy, StrategyDef> = {
  standard: {
    name: 'متوازن',
    nameEn: 'Balanced',
    description: 'كل الأسلحة بقوتها المعتادة.',
    descriptionEn: 'All arms at their usual strength.',
    attack: {},
    airBoost: 1,
    controlMult: 1,
    attackerLossMult: 1,
    defenderLossMult: 1,
    terrainExposure: 1,
    airSuppression: 1,
  },
  blitz: {
    name: 'خاطفة',
    nameEn: 'Blitz',
    description: 'مدرعات ومسيّرات تندفع بسرعة. تحتاج أرضاً مفتوحة وتفوقاً جوياً، وإلا تتعثر بخسائر كبيرة.',
    descriptionEn: 'Armour and drones surge ahead. Needs open ground and air superiority, or it stalls with heavy losses.',
    attack: { armor: 1.3, drone: 1.2, special: 1.1 },
    airBoost: 1,
    controlMult: 1.5,
    attackerLossMult: 1.3,
    defenderLossMult: 1.1,
    terrainExposure: 1,
    airSuppression: 1,
  },
  siege: {
    name: 'حصار',
    nameEn: 'Siege',
    description: 'مدفعية وهاون تستنزف المدافع ببطء وبخسائر أقل لك. الأفضل في الجبال والغابات.',
    descriptionEn: 'Artillery and mortars grind the defender down slowly with fewer losses for you. Best in mountains and forests.',
    attack: { artillery: 1.4, mortar: 1.4 },
    airBoost: 1,
    controlMult: 0.6,
    attackerLossMult: 0.6,
    defenderLossMult: 1.4,
    terrainExposure: 1,
    airSuppression: 1,
  },
  air: {
    name: 'جوية',
    nameEn: 'Air campaign',
    description: 'تدمير الطيران والدفاع الجوي أولاً. الأرض تتقدم ببطء.',
    descriptionEn: 'Destroy the air force and air defences first. Ground moves slowly.',
    attack: { fighter: 1.35, bomber: 1.35, drone: 1.3, infantry: 0.8, heavyInfantry: 0.8, armor: 0.8, special: 0.8 },
    airBoost: 1.5,
    controlMult: 0.8,
    attackerLossMult: 0.9,
    defenderLossMult: 1,
    terrainExposure: 1,
    airSuppression: 2,
  },
  flank: {
    name: 'كمّاشة',
    nameEn: 'Pincer',
    description: 'هجوم من اتجاهين يلتف على التضاريس. يحتاج حدوداً من جهتين، وإلا يصبح التفافاً ضعيفاً.',
    descriptionEn: 'A two-pronged attack that bypasses terrain. Needs borders on two sides, otherwise it is a weak flank.',
    attack: { special: 1.15 },
    airBoost: 1,
    controlMult: 1.2,
    attackerLossMult: 1.1,
    defenderLossMult: 1.1,
    terrainExposure: 0.45,
    airSuppression: 1,
  },
};

// Plan names and descriptions follow the chosen language.
for (const plan of Object.values(STRATEGIES)) {
  const name = plan.name;
  const description = plan.description;
  Object.defineProperty(plan, 'name', { enumerable: true, get: () => tr(name, plan.nameEn ?? name) });
  Object.defineProperty(plan, 'description', { enumerable: true, get: () => tr(description, plan.descriptionEn ?? description) });
}

export type StrategyFit = 'good' | 'normal' | 'poor';

const OPEN_GROUND = new Set(['desert', 'plain']);
const ROUGH_GROUND = new Set(['mountain', 'jungle', 'forest']);

/** Whether the ground and the borders suit a plan: blitz needs open land, a pincer two borders. */
export function strategyFit(world: World, attackerId: string, territoryId: string, key: Strategy): StrategyFit {
  const terrain = terrainOf(territoryId);
  if (key === 'blitz') {
    if (ROUGH_GROUND.has(terrain.key) || terrain.river) return 'poor';
    return OPEN_GROUND.has(terrain.key) ? 'good' : 'normal';
  }
  if (key === 'flank') return launchOptions(world, attackerId, territoryId).length >= 2 ? 'good' : 'poor';
  if (key === 'siege') return ROUGH_GROUND.has(terrain.key) || !!CAPITALS[territoryId] ? 'good' : 'normal';
  return 'normal';
}

/** The plan as it actually plays out on this ground. */
function effectiveStrategy(world: World, attackerId: string, territoryId: string, key: Strategy): StrategyDef {
  const base = STRATEGIES[key];
  const fit = strategyFit(world, attackerId, territoryId, key);
  if (key === 'blitz' && fit === 'poor') {
    return { ...base, attack: { armor: 0.9, drone: 1, special: 1 }, controlMult: 0.9, attackerLossMult: 1.5 };
  }
  if (key === 'blitz' && fit === 'good') return { ...base, controlMult: 1.7 };
  if (key === 'flank' && fit === 'poor') return { ...base, terrainExposure: 0.85, controlMult: 0.9 };
  if (key === 'siege' && fit === 'good') return { ...base, attack: { artillery: 1.6, mortar: 1.6 } };
  return base;
}

/**
 * How hard one weapon family hits this territory under this plan: the ground's attack modifier
 * times the strategy's emphasis (tanks on open plains ×1.2, in mountains ×0.55; guns under siege ×1.4).
 */
export function categoryFit(world: World, attackerId: string, territoryId: string, strategy: Strategy, category: UnitCategory): number {
  const plan = effectiveStrategy(world, attackerId, territoryId, strategy);
  return attackModifier(terrainOf(territoryId), category) * (plan.attack[category] ?? 1);
}

const MODE_LAND_MOD: Record<AttackMode, number> = { direct: 1, allied: 0.9, overseas: 0.6 };

function entries(force: Inventory): [UnitId, number][] {
  return (Object.entries(force) as [UnitId, number][]).filter(([, count]) => count > 0);
}

function scale(inventory: Inventory, pick: (unitId: UnitId) => number): Inventory {
  const out: Inventory = {};
  for (const [unitId, count] of entries(inventory)) {
    const share = Math.floor(count * pick(unitId));
    if (share > 0) out[unitId] = share;
  }
  return out;
}

function merge(contributors: Contributor[]): Inventory {
  const total: Inventory = {};
  for (const { force } of contributors) {
    for (const [unitId, count] of entries(force)) addUnits(total, unitId, count);
  }
  return total;
}

export function attackMode(world: World, attackerId: string, territoryId: string): AttackMode {
  const access = landAccess(world, attackerId, territoryId);
  return access === 'none' ? 'overseas' : access;
}

export type LaunchOption = { id: string; mode: AttackMode };

/** Bordering territories an assault can start from: the attacker's own, then allies' (basing rights). */
export function launchOptions(world: World, attackerId: string, territoryId: string): LaunchOption[] {
  const defenderId = world.territories[territoryId]?.ownerId;
  const allies = new Set(alliesOf(world, attackerId));
  const options: LaunchOption[] = [];
  for (const id of neighborsOf(territoryId)) {
    const owner = world.territories[id]?.ownerId;
    if (owner === attackerId) options.push({ id, mode: 'direct' });
    else if (owner && allies.has(owner) && defenderId && !isAtWar(world, owner, defenderId)) {
      options.push({ id, mode: 'allied' });
    }
  }
  return options.sort((a, b) => (a.mode === b.mode ? 0 : a.mode === 'direct' ? -1 : 1));
}

export function resolveLaunch(
  world: World,
  attackerId: string,
  territoryId: string,
  plan: AttackPlan,
): { fromId: string | null; mode: AttackMode } | string {
  const options = launchOptions(world, attackerId, territoryId);
  if (plan.fromId) {
    const chosen = options.find((option) => option.id === plan.fromId);
    if (!chosen) return tr('نقطة الانطلاق لا تحد الهدف أو ليست تحت سيطرتك أو سيطرة حليف.', 'The launch point does not border the target or is not held by you or an ally.');
    return { fromId: chosen.id, mode: chosen.mode };
  }
  const best = options[0];
  return best ? { fromId: best.id, mode: best.mode } : { fromId: null, mode: 'overseas' };
}

/** Territories of a nation currently under assault, the given one included. */
export function frontsAgainst(world: World, nationId: string, territoryId?: string): number {
  const ids = new Set<string>(territoryId ? [territoryId] : []);
  for (const op of world.operations ?? []) {
    if (op.status === 'active' && world.territories[op.territoryId]?.ownerId === nationId) ids.add(op.territoryId);
  }
  return ids.size;
}

/** A conquered territory with no land link back to its holder: supplies cannot reach it. */
export function isEncircled(world: World, territoryId: string): boolean {
  const territory = world.territories[territoryId];
  const owner = world.nations[territory?.ownerId ?? ''];
  if (!territory || !owner || owner.homeId === territoryId) return false;
  const neighbors = neighborsOf(territoryId);
  return neighbors.length > 0 && !neighbors.some((id) => world.territories[id]?.ownerId === owner.id);
}

/**
 * How hard a nation's own land is being pressed while it attacks someone: each active assault
 * on its territory counts, a third party's (e.g. the victim's ally) fully and the victim's own
 * counterattack by half, and an assault on its homeland weighs half again as much. An assault
 * counts in full only once it brings a quarter of the nation's own strength; a pinprick by a
 * small state barely distracts a great power.
 */
export function homePressure(world: World, nationId: string, targetOwnerId: string): number {
  const homeId = world.nations[nationId]?.homeId;
  const own = militaryPower(world, nationId);
  let pressure = 0;
  for (const op of world.operations ?? []) {
    if (op.status !== 'active' || op.halted || world.territories[op.territoryId]?.ownerId !== nationId) continue;
    const weight = Math.min(1, (inventoryPower(op.force) * combatMultiplier(world.nations[op.attackerId])) / Math.max(1, own * 0.25));
    pressure += weight * (op.attackerId === targetOwnerId ? 0.5 : 1) * (op.territoryId === homeId ? 1.5 : 1);
  }
  return pressure;
}

/**
 * Counteroffensive: enemy troops that pushed into our launch territory from the very land we are
 * attacking stand between us and its border. Our gains go first to driving them back out, so the
 * two fronts never cross each other. Returns the ground spent on it.
 */
function clearLaunchBase(world: World, fromId: string | null, enemyId: string, targetId: string, progress: number): number {
  const base = fromId ? world.territories[fromId] : undefined;
  const hold = base?.holds?.[enemyId];
  if (!base || !hold || hold.share <= 0 || (hold.from && hold.from !== targetId)) return 0;
  const cleared = Math.min(hold.share, progress);
  advanceHold(base, enemyId, -cleared, hold.from ?? null, hold.pin ?? null);
  base.control = Math.min(100 - totalHeld(base), base.control + cleared);
  return cleared;
}

/** Weeks the defender needs to bring its whole army to an invaded border. */
export const RALLY_WEEKS = 4;
/** General mobilization: the attacker advances at this share of its normal pace… */
export const MOBILIZED_PROGRESS = 0.45;
/** …against a defence stiffened by masses of fresh conscripts. */
export const MOBILIZED_DEFENSE = 1.2;

/** A defender that can field this many times the attackers' combined strength never thins its fronts. */
export const COMFORTABLE_DEFENSE = 2;

/**
 * How much of its army a defender can give this front while others are open. Fronts are weighed
 * by the strength thrown at them, not counted: three small nations attacking a superpower barely
 * dent it, while great powers attacking together stretch it thin and wear it down fast.
 */
export function frontShare(
  world: World, ownerId: string, territoryId: string, attackerId: string, available: number, force?: Inventory,
): number {
  const threat = (nationId: string, inventory: Inventory) =>
    inventoryPower(inventory) * combatMultiplier(world.nations[nationId]);
  let here = force ? threat(attackerId, force) : 0;
  let total = here;
  let fronts = 1;
  for (const op of world.operations ?? []) {
    const target = world.territories[op.territoryId];
    if (op.status !== 'active' || target?.ownerId !== ownerId) continue;
    const power = threat(op.attackerId, op.force);
    if (op.territoryId === territoryId) {
      if (op.attackerId === attackerId && force) continue;
      here += power;
    } else fronts += 1;
    total += power;
  }
  if (fronts <= 1 || total <= 0) return 1;
  const proportional = here > 0 ? here / total : 1 / fronts;
  return clamp(Math.max(proportional, available / (COMFORTABLE_DEFENSE * total)), 0.1, 1);
}

/**
 * The garrison defending a territory, plus air and border units from the owner's allies.
 * An army is in one place at a time: fronts opened by strong attackers thin each garrison.
 */
export function defenders(world: World, territoryId: string, attackerId: string, force?: Inventory): Contributor[] {
  const territory = world.territories[territoryId];
  const owner = world.nations[territory.ownerId];
  if (!owner?.alive) return [];
  const home = owner.homeId === territoryId;
  const idle = (nationId: string): Inventory => {
    const reserved = committedForce(world, nationId);
    return Object.fromEntries(entries(world.nations[nationId].inventory)
      .map(([id, n]) => [id, Math.max(0, n - (reserved[id] ?? 0))])) as Inventory;
  };
  const split = frontShare(world, owner.id, territoryId, attackerId,
    inventoryPower(idle(owner.id)) * combatMultiplier(owner) * (home ? 0.85 : 0.5), force);
  const groundSplit = split;
  // Aircraft switch fronts within days, so air cover thins less.
  const airSplit = Math.min(1, split ** 0.5);
  const invasion = (world.operations ?? []).find(
    (op) => op.status === 'active' && op.territoryId === territoryId && op.attackerId === attackerId,
  );
  const rally = invasion ? Math.min(1, (world.tick - invasion.startedTick) / RALLY_WEEKS) : 0;
  const coastal = hasCoast(territoryId);
  const garrison = scale(idle(owner.id), (unitId) => {
    const category = UNITS[unitId].category;
    // Fleets guard the coasts; an inland province sees none of them.
    if (isNavalUnit(unitId)) return coastal ? (home ? 0.6 : 0.3) * airSplit : 0;
    if (category === 'airDefense') return (home ? 0.6 : 0.25) * groundSplit;
    if (isAirUnit(unitId)) return (home ? 0.5 : 0.25) * airSplit;
    // The defender reacts: over the first weeks of an invasion its army leaves the barracks
    // and rushes to the threatened border, until most of it stands on the front.
    const base = home ? 0.5 : 0.2;
    const peak = home ? 0.85 : 0.5;
    return (base + (peak - base) * rally) * groundSplit;
  });
  // The owner's own offensive against this attacker, launched from this very territory, stands on
  // the same border: a counterattack across it meets that army, not an empty province. Without it a
  // nation winning every battle had its front wiped out by the enemy's "counteroffensive".
  for (const op of world.operations ?? []) {
    if (op.status !== 'active' || op.attackerId !== owner.id || op.defenderId !== attackerId) continue;
    if ((op.plan.fromId ?? op.visual?.fromId) !== territoryId) continue;
    for (const [unitId, n] of entries(op.force)) {
      if (!isOccupyingUnit(unitId)) continue;
      const free = Math.min(n, owner.inventory[unitId] ?? 0);
      if (free > 0) garrison[unitId] = (garrison[unitId] ?? 0) + free;
    }
  }
  const contributors: Contributor[] = [{ nationId: owner.id, force: garrison }];
  // Foreign volunteers sent to help the owner against this attacker man the defence.
  contributors.push(...expeditionaryContributors(world, owner.id, attackerId, home ? 0.6 : 0.3));
  for (const allyId of alliesOf(world, owner.id)) {
    if (allyId === attackerId || areAllied(world, allyId, attackerId)) continue;
    const ally = world.nations[allyId];
    const borders = landAccess(world, allyId, territoryId) === 'direct';
    // A partner already defending its own land has little to spare.
    const busy = 1 / (1 + 0.75 * frontsAgainst(world, allyId));
    const support = scale(idle(allyId), (unitId) => {
      const category = UNITS[unitId].category;
      if (category === 'fighter' || category === 'drone') return 0.1 * busy;
      if (coastal && isNavalUnit(unitId)) return 0.08 * busy;
      if (borders && isOccupyingUnit(unitId)) return 0.08 * busy;
      return 0;
    });
    if (Object.keys(support).length) contributors.push({ nationId: allyId, force: support });
  }
  return contributors;
}

/** Battlefield conditions shown on the map as icons and folded into every engagement. */
export type BattleCondition = 'combined' | 'unbalanced' | 'entrenched' | 'fatigue' | 'urban' | 'winter' | 'mud' | 'supply' | 'collapse' | 'mobilized' | 'pressure';

export type Conditions = {
  list: BattleCondition[];
  attack: number;
  defense: number;
  /** Multiplier on ground gained (never on ground lost). */
  progress: number;
  /** Multiplier on the defender's land losses. */
  defenderLosses: number;
  logistics: BattleLogistics;
};

const SUPPLY_RATES: Record<UnitCategory, { fuel: number; ammunition: number }> = {
  infantry: { fuel: 0.0002, ammunition: 0.002 },
  heavyInfantry: { fuel: 0.0004, ammunition: 0.003 },
  special: { fuel: 0.0005, ammunition: 0.003 },
  mortar: { fuel: 0.001, ammunition: 0.012 },
  artillery: { fuel: 0.002, ammunition: 0.012 },
  armor: { fuel: 0.01, ammunition: 0.006 },
  fighter: { fuel: 0.012, ammunition: 0.004 },
  bomber: { fuel: 0.016, ammunition: 0.006 },
  drone: { fuel: 0.006, ammunition: 0.003 },
  airDefense: { fuel: 0.003, ammunition: 0.004 },
  // Ships sail with their own bunkers and magazines (carriers often on reactors), so the front
  // supplies only a sliver of what their hull price would suggest.
  warship: { fuel: 0.003, ammunition: 0.003 },
  submarine: { fuel: 0.001, ammunition: 0.001 },
  carrier: { fuel: 0.0015, ammunition: 0.0015 },
};

function routeToFront(world: World, nationId: string, startId: string | null, mode: AttackMode): {
  distance: number;
  line: SupplyLine;
  routeFactor: number;
} {
  if (mode === 'overseas' || !startId) {
    return { distance: 4, line: 'air', routeFactor: 0.78 };
  }
  if (isEncircled(world, startId)) {
    return { distance: 4, line: 'cut', routeFactor: 0.62 };
  }
  const allied = world.territories[startId]?.ownerId !== nationId;
  const homeId = world.nations[nationId]?.homeId;
  if (!homeId || !world.territories[homeId]) {
    return { distance: 3, line: 'sea', routeFactor: 0.84 };
  }
  const canSupply = (id: string) => {
    const ownerId = world.territories[id]?.ownerId;
    return id === homeId || ownerId === nationId || (!!ownerId && areAllied(world, nationId, ownerId));
  };
  const queue: Array<{ id: string; distance: number }> = [{ id: homeId, distance: 0 }];
  const visited = new Set([homeId]);
  for (let cursor = 0; cursor < queue.length; cursor += 1) {
    const current = queue[cursor];
    if (current.id === startId) {
      const distance = current.distance;
      return {
        distance,
        line: allied ? 'allied' : 'land',
        routeFactor: Math.max(0.72, 1 - Math.max(0, distance - 1) * 0.035 - (allied ? 0.04 : 0)),
      };
    }
    for (const neighbor of neighborsOf(current.id)) {
      if (visited.has(neighbor) || !canSupply(neighbor)) continue;
      visited.add(neighbor);
      queue.push({ id: neighbor, distance: current.distance + 1 });
    }
  }
  return { distance: 3, line: allied ? 'allied' : 'sea', routeFactor: allied ? 0.78 : 0.82 };
}

function supplyReadiness(
  world: World,
  nationId: string,
  force: Inventory,
  startId: string | null,
  mode: AttackMode,
  operationId?: string,
): SupplyReadiness {
  const route = routeToFront(world, nationId, startId, mode);
  let fuelDemand = 0;
  let ammunitionDemand = 0;
  for (const [unitId, count] of entries(force)) {
    const unit = UNITS[unitId];
    const rates = SUPPLY_RATES[unit.category];
    const value = unit.cost * count;
    fuelDemand += value * rates.fuel;
    ammunitionDemand += value * rates.ammunition;
  }

  const activeFronts = (world.operations ?? []).filter(
    (operation) => operation.status === 'active' &&
      (operation.attackerId === nationId || operation.defenderId === nationId),
  ).length;
  const alreadyCounted = operationId && world.operations?.some(
    (operation) => operation.id === operationId &&
      (operation.attackerId === nationId || operation.defenderId === nationId),
  );
  const frontShare = Math.max(1, activeFronts + (alreadyCounted ? 0 : 1));
  const income = weeklyIncome(world, world.nations[nationId]);
  const missionBudget = income * 0.15 / frontShare;
  const oilSupport = territoriesOf(world, nationId).reduce(
    (sum, territory) => sum + oilOutput(territory) * 7 * world.oilPrice * 0.1,
    0,
  ) * 0.05;
  const treasuryFactor = Math.max(0.35, Math.min(1.15, 1 + world.nations[nationId].treasury / Math.max(1, income * 26)));
  const routeDemand = 1 + Math.min(route.distance, 12) * 0.025 + (route.line === 'air' || route.line === 'sea' ? 0.15 : 0);
  const fuelCapacity = (missionBudget * 0.45 + oilSupport) * treasuryFactor;
  const ammunitionCapacity = missionBudget * 0.55 * treasuryFactor;
  const ratio = (capacity: number, demand: number) => demand <= 0 ? 1 : Math.max(0.1, Math.min(1, capacity / (demand * routeDemand)));
  const fuel = ratio(fuelCapacity, fuelDemand);
  const ammunition = ratio(ammunitionCapacity, ammunitionDemand);
  const availability = Math.min(fuel, ammunition);
  const quality = Math.max(0.42, Math.min(1, route.routeFactor * (0.58 + 0.42 * availability)));
  return { fuel, ammunition, quality, distance: route.distance, line: route.line };
}

function combinedReadiness(readiness: Array<{ force: Inventory; readiness: SupplyReadiness }>): SupplyReadiness {
  if (!readiness.length) return { fuel: 1, ammunition: 1, quality: 1, distance: 0, line: 'land' };
  const totalWeight = readiness.reduce((sum, row) => sum + Math.max(1, inventoryValue(row.force)), 0);
  const mean = (key: 'fuel' | 'ammunition' | 'quality' | 'distance') =>
    readiness.reduce((sum, row) => sum + row.readiness[key] * Math.max(1, inventoryValue(row.force)), 0) / totalWeight;
  const weakest = readiness.reduce((a, b) => a.readiness.quality <= b.readiness.quality ? a : b);
  return {
    fuel: mean('fuel'),
    ammunition: mean('ammunition'),
    quality: mean('quality'),
    distance: mean('distance'),
    line: weakest.readiness.line,
  };
}

const FULL_SUPPLY: SupplyReadiness = { fuel: 1, ammunition: 1, quality: 1, distance: 0, line: 'land' };

const INFANTRY = new Set<UnitCategory>(['infantry', 'heavyInfantry', 'special']);
const FIRES = new Set<UnitCategory>(['artillery', 'mortar']);
const AIR = new Set<UnitCategory>(['fighter', 'bomber', 'drone']);

/**
 * Real-war friction: arms that work together, prepared defences, exhausted offensives,
 * city fighting, the season, and a threatened rear. Previews use the same rules (week 0).
 */
export function battleConditions(
  world: World,
  attackerId: string,
  territoryId: string,
  force: Inventory,
  fromId: string | null,
  operationId?: string,
  defendingOverride?: Contributor[],
): Conditions {
  const out: Conditions = {
    list: [],
    attack: 1,
    defense: 1,
    progress: 1,
    defenderLosses: 1,
    logistics: { attacker: FULL_SUPPLY, defender: FULL_SUPPLY },
  };
  const territory = world.territories[territoryId];
  const defender = world.nations[territory?.ownerId ?? ''];
  if (!territory || !defender) return out;
  const launch = resolveLaunch(world, attackerId, territoryId, { fromId });
  const attackingMode = typeof launch === 'string' ? attackMode(world, attackerId, territoryId) : launch.mode;
  const defending = defendingOverride ?? defenders(world, territoryId, attackerId, force);
  out.logistics = {
    attacker: supplyReadiness(world, attackerId, force, fromId, attackingMode, operationId),
    defender: combinedReadiness(defending.map(({ nationId, force: defendingForce }) => ({
      force: defendingForce,
      readiness: supplyReadiness(world, nationId, defendingForce, territoryId, 'direct', operationId),
    }))),
  };
  out.attack *= out.logistics.attacker.quality;
  out.defense *= out.logistics.defender.quality;
  if (out.logistics.attacker.quality < 0.94 || out.logistics.defender.quality < 0.94) {
    out.list.push('supply');
  }
  const units = entries(force);
  const has = (set: Set<UnitCategory>) => units.some(([id]) => set.has(UNITS[id].category));
  const infantry = has(INFANTRY);
  const armor = units.some(([id]) => UNITS[id].category === 'armor');
  const ground = infantry || armor || has(FIRES);

  // الأسلحة المشتركة: مشاة تمسك الأرض، مدرعات تخترق، مدفعية تمهّد، وطيران يغطي.
  if (ground) {
    const arms = [infantry, armor, has(FIRES), has(AIR)].filter(Boolean).length;
    if (armor && !infantry) {
      out.attack *= 0.8;
      out.list.push('unbalanced');
    } else if (arms === 1) {
      out.attack *= 0.85;
      out.list.push('unbalanced');
    } else if (arms >= 3) {
      out.attack *= 1 + 0.06 * arms;
      out.list.push('combined');
    }
  }

  const op = operationId ? world.operations?.find((row) => row.id === operationId) : undefined;
  const weeks = op ? world.tick - op.startedTick : 0;
  // خطوط محصّنة: أول أسابيع الهجوم تصطدم بدفاعات مجهزة مسبقاً.
  const fortified = Math.max(0, 0.25 - weeks * 0.05);
  if (fortified > 0 && territory.control >= 90) {
    out.defense *= 1 + fortified;
    out.list.push('entrenched');
  }
  // نقطة الذروة: كل هجوم يفقد زخمه مع طول الأسابيع وتراكم الخسائر.
  if (op) {
    const lost = Object.values(op.report?.attackerLosses ?? {}).reduce((n, v) => n + (v ?? 0), 0);
    const left = Object.values(op.force).reduce((n, v) => n + (v ?? 0), 0);
    const share = lost / Math.max(1, lost + left);
    const fatigue = clamp(1 - weeks * 0.003, 0.75, 1) * clamp(1 - share * 0.6, 0.65, 1);
    if (fatigue < 0.9) out.list.push('fatigue');
    out.attack *= fatigue;
  }
  // حرب المدن: آخر ثلث من أرض الدولة الأم يُنتزع شارعاً شارعاً.
  if (defender.homeId === territoryId && territory.control < 35 && ground) {
    out.progress *= 0.5;
    out.defense *= 1.15;
    out.list.push('urban');
  }
  // الطقس: شتاء الشمال يجمّد المدرعات، وموحل الربيع يبطئ كل شيء.
  const lat = CAPITALS[territoryId]?.lat ?? 0;
  const month = tickDate(world.tick).getUTCMonth();
  const winter = (lat > 38 && (month === 11 || month <= 1)) || (lat < -38 && month >= 5 && month <= 7);
  const mud = lat > 46 && (month === 2 || month === 3);
  if (winter && ground) {
    out.attack *= armor ? 0.8 : 0.9;
    out.progress *= 0.7;
    out.list.push('winter');
  } else if (mud && ground) {
    out.progress *= 0.75;
    out.list.push('mud');
  }
  // خط إمداد مهدد: قاعدة الانطلاق نفسها تحت الهجوم.
  const base = fromId ? world.territories[fromId] : undefined;
  if (base && base.contestedBy && base.control < 70) {
    out.attack *= 0.85;
    if (!out.list.includes('supply')) out.list.push('supply');
  }
  // التعبئة العامة: الأرض تمتلئ بمجندين جدد يسدّون كل ثغرة، فيتباطأ الزحف كثيراً.
  if (isMobilized(world, defender) && ground) {
    out.progress *= MOBILIZED_PROGRESS;
    out.defense *= MOBILIZED_DEFENSE;
    out.list.push('mobilized');
  }
  // حرب على جبهتين: دولة تُهاجَم أرضها تسحب الاحتياط والإمدادات لحمايتها، فيفتر هجومها.
  const pressure = homePressure(world, attackerId, defender.id);
  if (pressure > 0 && ground) {
    out.attack *= Math.max(0.55, 1 - 0.15 * pressure);
    out.progress *= Math.max(0.35, 1 - 0.25 * pressure);
    out.list.push('pressure');
  }
  // العقيدة القتالية: الصدمة المدرعة تسرّع الزحف، والدفاع في العمق يبطئه على أرض المدافع.
  if (ground) out.progress *= doctrineProgress(world.nations[attackerId], defender, territory.originalOwnerId === defender.id);
  // انهيار المعنويات: خط على وشك السقوط يستسلم جنوده بالجملة.
  if (heldShare(territory, attackerId) > 0 && territory.control < 25) {
    out.defenderLosses *= 1.5;
    out.list.push('collapse');
  }
  return out;
}

/** A side's naval strength by role, before range, hunting and air cover are applied. */
type FleetMix = Record<NavalRole, number> & { shipAntiAir: number };

function fleetMix(world: World, contributors: Contributor[], side: 'attack' | 'defend'): FleetMix {
  const mix: FleetMix = { coastal: 0, escort: 0, destroyer: 0, submarine: 0, carrier: 0, shipAntiAir: 0 };
  for (const [index, { nationId, force }] of contributors.entries()) {
    const mult = combatMultiplier(world.nations[nationId]);
    const edge = unitEdge(world.nations[nationId], side, side === 'defend' && index === 0);
    for (const [unitId, count] of entries(force)) {
      const role = navalRole(unitId);
      if (!role) continue;
      const strength = count * mult * edge(unitId);
      mix[role] += UNITS[unitId].naval * strength;
      // Destroyers carry the fleet's air-defence umbrella; frigates add a lighter screen.
      if (role === 'destroyer') mix.shipAntiAir += UNITS[unitId].antiAir * strength;
      if (role === 'escort') mix.shipAntiAir += UNITS[unitId].antiAir * strength * 0.5;
    }
  }
  return mix;
}

/** Coastal craft fight best in home waters and barely matter far from their ports. */
const COASTAL_RANGE = { home: 1.5, near: 1, far: 0.25 };

/**
 * Whether ships sailing from the attacker's home to this coast are far from home: more than
 * ~1,500 km between capitals (the Gulf is near for Saudi Arabia, it is far for the US even with
 * allied bases there). Without known capitals, an overseas attack counts as far.
 */
export function farFromHome(world: World, attackerId: string, territoryId: string, mode?: AttackMode): boolean {
  const km = distanceKm(world.nations[attackerId]?.homeId ?? attackerId, territoryId);
  return km === null ? mode === 'overseas' : km > FAR_SEA_KM;
}
/** Frigates are built for long patrols but are not blue-water battle fleets. */
const ESCORT_FAR = 0.85;

/**
 * Sea-control strength of one side. Ranges: coastal boats are strong at home and weak overseas.
 * Hunting: submarines strike hard unless the enemy brought escorts (anti-submarine frigates).
 * Air cover: a fleet under enemy air superiority loses strength unless destroyers shield it.
 */
function fleetPower(
  own: FleetMix,
  enemy: FleetMix,
  { home, far, airShare, enemyAir }: { home: boolean; far: boolean; airShare: number; enemyAir: number },
): number {
  const coastal = own.coastal * (home ? COASTAL_RANGE.home : far ? COASTAL_RANGE.far : COASTAL_RANGE.near);
  const escort = own.escort * (far ? ESCORT_FAR : 1);
  const hunters = enemy.escort + enemy.destroyer * 0.4;
  const submarine = own.submarine * (1.3 - 0.7 * (hunters / (hunters + own.submarine + 1)));
  const surface = coastal + escort + own.destroyer + own.carrier;
  const shield = own.shipAntiAir / (own.shipAntiAir + enemyAir + 1);
  const cover = 0.7 + 0.3 * Math.max(airShare, shield);
  // Submarines dive under air attack: only the surface fleet pays for missing air cover.
  return surface * cover + submarine;
}

type Evaluation = {
  attackPower: number;
  defensePower: number;
  ratio: number;
  airSuperiority: number;
  aaFactor: number;
  /** Attacker's control of the sea off the target coast, 0–1 (0.5 when no fleet is involved). */
  seaControl: number;
};

function evaluate(
  world: World,
  attackers: Contributor[],
  defending: Contributor[],
  terrain: Terrain,
  mode: AttackMode,
  noise: [number, number],
  strategy: StrategyDef = STRATEGIES.standard,
  conditions?: Conditions,
  /** The target coast lies far from the attacker's home waters. */
  farFromHome = mode === 'overseas',
): Evaluation {
  // Far across the sea, fighters on a carrier deck fight at full strength; the rest fly long,
  // tanker-bound sorties from home.
  const reach = (force: Inventory) => {
    if (mode !== 'overseas') return () => 1;
    const cover = carrierCover(force);
    return (unitId: UnitId) => (UNITS[unitId].category === 'fighter' ? cover + (1 - cover) * FAR_FIGHTER_REACH : 1);
  };
  let airA = 0;
  let strikeA = 0;
  // Experience, morale and doctrine scale every unit (see engine/corps.ts).
  const attackEdge = (nationId: string) => unitEdge(world.nations[nationId], 'attack');
  const defendEdge = (nationId: string, index: number) => unitEdge(world.nations[nationId], 'defend', index === 0);
  for (const { nationId, force } of attackers) {
    const mult = combatMultiplier(world.nations[nationId]);
    const range = reach(force);
    const edge = attackEdge(nationId);
    for (const [unitId, count] of entries(force)) {
      const def = UNITS[unitId];
      const strength = count * mult * (conditions?.logistics.attacker.fuel ?? 1) * range(unitId) * edge(unitId);
      airA += def.air * strength * strategy.airBoost;
      if (isAirUnit(unitId)) strikeA += def.ground * strength;
    }
  }
  let airD = 0;
  let aaD = 0;
  for (const [index, { nationId, force }] of defending.entries()) {
    const mult = combatMultiplier(world.nations[nationId]);
    const edge = defendEdge(nationId, index);
    for (const [unitId, count] of entries(force)) {
      airD += UNITS[unitId].air * count * mult * (conditions?.logistics.defender.fuel ?? 1) * edge(unitId);
      aaD += UNITS[unitId].antiAir * count * mult * (conditions?.logistics.defender.ammunition ?? 1) * edge(unitId);
    }
  }
  const airSuperiority = (airA + 1) / (airA + airD + 0.5 * aaD + 1);
  const aaFactor = aaD / (aaD + strikeA * 0.5 + 1);
  // معركة البحر: الأساطيل تتصارع على السيطرة قبل أن تقصف السفن الساحل، ولكل سفينة دورها.
  const fleetA = fleetMix(world, attackers, 'attack');
  const fleetD = fleetMix(world, defending, 'defend');
  const navalA = fleetPower(fleetA, fleetD, {
    home: false,
    far: farFromHome,
    airShare: airSuperiority,
    enemyAir: airD,
  });
  const navalD = fleetPower(fleetD, fleetA, {
    home: true,
    far: false,
    airShare: 1 - airSuperiority,
    enemyAir: airA,
  });
  const seaControl = navalA + navalD > 0 ? (navalA + 1) / (navalA + navalD + 1) : 0.5;

  // A seaborne landing comes ashore only as well as the fleet holds the sea around the beaches.
  const beachhead = 0.5 + 0.5 * seaControl;
  let attackPower = 0;
  for (const { nationId, force } of attackers) {
    const range = reach(force);
    const edge = attackEdge(nationId);
    for (const [unitId, count] of entries(force)) {
      const mult = combatMultiplier(world.nations[nationId]) * edge(unitId);
      const def = UNITS[unitId];
      const terrainMod = attackModifier(terrain, def.category) * (strategy.attack[def.category] ?? 1);
      if (isAirUnit(unitId)) {
        const exposure = def.category === 'drone' ? 1.2 : 1 - def.stealth;
        const penetration = airSuperiority * Math.max(0, 1 - aaFactor * exposure);
        attackPower += def.ground * count * terrainMod * penetration * mult * range(unitId);
      } else if (isNavalUnit(unitId)) {
        attackPower += def.ground * count * (strategy.attack[def.category] ?? 1) * seaControl * mult;
      } else {
        const landing = mode === 'overseas' && landingSlot(unitId) ? beachhead : 1;
        attackPower += def.ground * count * terrainMod * MODE_LAND_MOD[mode] * mult * landing;
      }
    }
  }
  let defensePower = 0;
  for (const [index, { nationId, force }] of defending.entries()) {
    const edge = defendEdge(nationId, index);
    for (const [unitId, count] of entries(force)) {
      const mult = combatMultiplier(world.nations[nationId]) * edge(unitId);
      const def = UNITS[unitId];
      if (isAirUnit(unitId)) {
        defensePower += def.ground * count * (1 - airSuperiority) * 0.6 * mult;
      } else if (isNavalUnit(unitId)) {
        defensePower += def.defense * count * (0.4 + 0.6 * (1 - seaControl)) * mult;
      } else {
        defensePower += def.defense * count * defenseModifier(terrain, def.category, strategy.terrainExposure) * mult;
      }
    }
  }
  attackPower *= noise[0] * (conditions?.attack ?? 1);
  defensePower *= noise[1] * (conditions?.defense ?? 1);
  return {
    attackPower,
    defensePower,
    ratio: attackPower / Math.max(defensePower, 0.001),
    airSuperiority,
    aaFactor,
    seaControl,
  };
}

/** Units tied up in a nation's active operations; unavailable for new fronts unless excluded. */
export function committedForce(world: World, nationId: string, excludeOperationId?: string): Inventory {
  const committed: Inventory = {};
  for (const op of world.operations ?? []) {
    if (op.status !== 'active' || op.attackerId !== nationId) continue;
    if (excludeOperationId && op.id === excludeOperationId) continue;
    for (const [unitId, count] of Object.entries(op.force) as [UnitId, number][]) {
      if (count > 0) committed[unitId] = (committed[unitId] ?? 0) + count;
    }
  }
  // Volunteers lent to another country's war are away from home too.
  for (const [unitId, count] of Object.entries(loanedTroops(world, nationId)) as [UnitId, number][]) {
    committed[unitId] = (committed[unitId] ?? 0) + count;
  }
  return committed;
}

export function validateForce(
  world: World,
  attackerId: string,
  territoryId: string,
  force: Inventory,
  mode: AttackMode,
  excludeOperationId?: string,
): string | null {
  const attacker = world.nations[attackerId];
  const territory = world.territories[territoryId];
  if (!attacker?.alive) return tr('الدولة المهاجمة خارج اللعبة.', 'The attacking nation is out of the game.');
  if (!territory) return tr('الإقليم غير موجود.', 'Territory not found.');
  if (territory.ownerId === attackerId) return tr('هذا الإقليم تحت سيطرتك.', 'You already control this territory.');
  if (areAllied(world, attackerId, territory.ownerId)) return tr('لا يمكن مهاجمة حليف. انسحب من التحالف أولاً.', 'You cannot attack an ally. Leave the alliance first.');
  if (!world.nations[territory.ownerId]?.alive) return tr('الإقليم بلا حكومة قائمة.', 'The territory has no standing government.');
  const units = entries(force);
  if (!units.length) return tr('اختر وحدات للمعركة.', 'Choose units for the battle.');
  const committed = committedForce(world, attackerId, excludeOperationId);
  for (const [unitId, count] of units) {
    const available = (attacker.inventory[unitId] ?? 0) - (committed[unitId] ?? 0);
    if (count > available) {
      return (committed[unitId] ?? 0) > 0
        ? tr(`المتاح من ${UNITS[unitId].name} للجبهة الجديدة ${available} فقط؛ الباقي ملتزم بعمليات قائمة.`, `Only ${available} ${UNITS[unitId].name} are free for a new front; the rest are committed.`)
        : tr(`لا تملك هذا العدد من ${UNITS[unitId].name}.`, `You don't have that many ${UNITS[unitId].name}.`);
    }
  }
  if (!hasCoast(territoryId)) {
    const ship = units.find(([unitId]) => isNavalUnit(unitId));
    if (ship) {
      return tr(`${UNITS[ship[0]].name} لا تصل: الإقليم بلا ساحل بحري.`, `${UNITS[ship[0]].name} cannot reach: the territory has no sea coast.`);
    }
  }
  if (mode === 'overseas') {
    // Soldiers and tanks cross the sea only aboard the ships sent with them, and only to a coast.
    const coast = hasCoast(territoryId);
    const blocked = units.find(([unitId]) => !canDeployOverseas(unitId) && !(coast && landingSlot(unitId)));
    if (blocked) {
      return coast
        ? tr(`${UNITS[blocked[0]].name} لا تصل بحراً ولا جواً إلى إقليم بلا حدود معك أو مع حليف.`, `${UNITS[blocked[0]].name} cannot cross the sea or be flown to a territory with no border to you or an ally.`)
        : tr(`${UNITS[blocked[0]].name} لا تصل: الإقليم بلا ساحل للإنزال البحري ولا حدود معك أو مع حليف. استخدم الطيران والكوماندوز.`, `${UNITS[blocked[0]].name} cannot reach: no coast for a sea landing and no border to you or an ally. Use aircraft and commandos.`);
    }
    const lift = seaLift(force);
    const load = landingLoad(force);
    if (load.troops > lift.troops) {
      return tr(
        `سفنك المرسلة تحمل ${lift.troops.toLocaleString('en-US')} جندي فقط، واخترت ${load.troops.toLocaleString('en-US')}. أضف سفن إنزال أو قلّل المشاة.`,
        `Your ships carry only ${lift.troops.toLocaleString('en-US')} soldiers; you chose ${load.troops.toLocaleString('en-US')}. Add landing ships or send fewer troops.`,
      );
    }
    if (load.vehicles > lift.vehicles) {
      return tr(
        `سفنك المرسلة تحمل ${lift.vehicles} دبابة ومدفع فقط، واخترت ${load.vehicles}. سفن الإنزال الكبيرة وحدها تحمل المدرعات.`,
        `Your ships carry only ${lift.vehicles} tanks and guns; you chose ${load.vehicles}. Only big landing ships carry armour.`,
      );
    }
  }
  return null;
}

function winChance(ratio: number): number {
  return 1 / (1 + Math.exp(-Math.log(Math.max(ratio, 1e-6)) / 0.08));
}

export function previewBattle(
  world: World,
  attackerId: string,
  territoryId: string,
  force: Inventory,
  plan: AttackPlan = {},
  operationId?: string,
): BattlePreview {
  const launch = resolveLaunch(world, attackerId, territoryId, plan);
  const mode = typeof launch === 'string' ? attackMode(world, attackerId, territoryId) : launch.mode;
  const defending = defenders(world, territoryId, attackerId, force);
  const attackers: Contributor[] = [
    { nationId: attackerId, force },
    ...expeditionaryContributors(world, attackerId, world.territories[territoryId].ownerId, 0.5),
  ];
  const conditions = battleConditions(
    world,
    attackerId,
    territoryId,
    force,
    typeof launch === 'string' ? null : launch.fromId,
    operationId,
    defending,
  );
  const evaluation = evaluate(
    world,
    attackers,
    defending,
    terrainOf(territoryId),
    mode,
    [1, 1],
    effectiveStrategy(world, attackerId, territoryId, plan.strategy ?? 'standard'),
    conditions,
    farFromHome(world, attackerId, territoryId, mode),
  );
  const hasOccupier = entries(force).some(([unitId]) => isOccupyingUnit(unitId));
  return {
    forecast: forecastEngagement(world, attackers, defending, evaluation, conditions,
      effectiveStrategy(world, attackerId, territoryId, plan.strategy ?? 'standard'), terrainOf(territoryId),
      plan.strategy ?? 'standard', true, hasOccupier, world.territories[territoryId].control,
      heldShare(world.territories[territoryId], attackerId) > 0),
    conditions: conditions.list,
    mode,
    ratio: evaluation.ratio,
    airSuperiority: evaluation.airSuperiority,
    seaControl: evaluation.seaControl,
    winChance: hasOccupier ? winChance(evaluation.ratio) : 0,
    defenderForce: merge(defending),
    alliedDefenders: defending.slice(1).map((c) => c.nationId),
    logistics: conditions.logistics,
  };
}

function forecastEngagement(
  world: World, attackers: Contributor[], defending: Contributor[], evaluation: Evaluation, conditions: Conditions,
  strategy: StrategyDef, terrain: Terrain, strategyKey: Strategy, ongoing: boolean,
  hasOccupier: boolean, control: number, holdsGround: boolean,
): BattleForecast {
  // The side with the upper hand fights on its own terms: it breaks units, the other loses them.
  // Terrain already blunts the attacker's fire, so it only partly shields the defender here.
  const edge = clamp(evaluation.ratio, 0.4, 3) ** 0.35;
  const losses = estimateAttrition(
    attackers.map(({ nationId, force }) => ({
      force, effectiveness: combatMultiplier(world.nations[nationId]) * conditions.attack,
      unitEdge: unitEdge(world.nations[nationId], 'attack'),
      groundModifier: (id: UnitId) => attackModifier(terrain, UNITS[id].category) * (strategy.attack[UNITS[id].category] ?? 1),
    })),
    defending.map(({ nationId, force }, index) => ({
      force, effectiveness: combatMultiplier(world.nations[nationId]) * conditions.defense,
      unitEdge: unitEdge(world.nations[nationId], 'defend', index === 0),
      groundModifier: () => 1,
    })),
    {
      ongoing, airSuperiority: evaluation.airSuperiority, aaFactor: evaluation.aaFactor, seaControl: evaluation.seaControl,
      attackerExposure: strategy.attackerLossMult * (strategyKey === 'blitz' && evaluation.airSuperiority < 0.5 ? 1.35 : 1) / edge,
      defenderExposure: strategy.defenderLossMult * conditions.defenderLosses * edge / (1 + terrain.defense / 100 * 0.25),
      suppression: strategy.airSuppression,
    },
  );
  const raw = frontProgress(evaluation.ratio, ongoing, strategy, hasOccupier, control, holdsGround);
  return { ...losses, progress: raw > 0 ? raw * conditions.progress : raw };
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function applyLosses(
  world: World,
  contributors: Contributor[],
  fraction: (unitId: UnitId) => number,
): Inventory {
  const losses: Inventory = {};
  for (const { nationId, force } of contributors) {
    const nation = world.nations[nationId];
    for (const [unitId, count] of entries(force)) {
      const lost = Math.min(
        nation.inventory[unitId] ?? 0,
        stochasticRound(world, count * fraction(unitId)),
      );
      if (lost > 0) {
        addUnits(nation.inventory, unitId, -lost);
        addUnits(losses, unitId, lost);
      }
    }
  }
  return losses;
}

const MAX_BATTLE_LOG = 40;

function recordBattle(world: World, battle: BattleLog): void {
  battle.id ??= `b-${world.tick}-${battle.attackerId}-${battle.territoryId}-${world.rngState}-${world.battles.length}`;
  world.battles.unshift(battle);
  if (world.battles.length > MAX_BATTLE_LOG) world.battles.length = MAX_BATTLE_LOG;
}

export const TARGET_LABELS: Record<StrikeTarget, string> = labels({
  front: ['الجيش على الجبهة', 'The army at the front'],
  capital: ['العاصمة', 'The capital'],
  airport: ['المطارات', 'Airports'],
  port: ['الموانئ', 'Ports'],
  oil: ['حقول النفط', 'Oil fields'],
  mines: ['المناجم', 'Mines'],
});

export const TARGET_HINTS: Record<StrikeTarget, string> = labels({
  front: ['تدمير قوات العدو والتقدم في أرضه. أضرار اقتصادية محدودة.', 'Destroy enemy forces and advance into their land. Limited economic damage.'],
  capital: ['ضربة للعاصمة: انهيار اقتصادي أكبر وتقدم أسرع، لكن ضحايا مدنيين وإدانة دولية.', 'Strike the capital: bigger economic collapse and faster gains, but civilian casualties and condemnation.'],
  airport: ['يُسقط مستوى من المطارات ويقطع دخل الطيران.', 'Knocks out an airport level and cuts aviation income.'],
  port: ['يُسقط مستوى من الموانئ ويعطل الملاحة ورسوم العبور.', 'Knocks out a port level and disrupts shipping and transit fees.'],
  oil: ['يوقف إنتاج النفط أسابيع ويُسقط مستوى استخراج، ويرفع سعر النفط عالمياً.', 'Halts oil output for weeks, knocks out an extraction level and lifts world oil prices.'],
  mines: ['يُسقط مستوى من المناجم ويقطع دخل الذهب والمعادن.', 'Knocks out a mining level and cuts gold and mineral income.'],
});

/** Targets that exist in a territory: infrastructure can only be hit once it has been built. */
export function availableTargets(world: World, territoryId: string): StrikeTarget[] {
  const territory = world.territories[territoryId];
  if (!territory) return ['front'];
  const targets: StrikeTarget[] = ['front'];
  if (CAPITALS[territoryId] || world.nations[territory.ownerId]?.homeId === territoryId) targets.push('capital');
  if (territory.airport > 0) targets.push('airport');
  if (territory.port > 0 || CHOKEPOINTS[territoryId]) targets.push('port');
  if (territory.reserves > 0 && territory.output > 0) targets.push('oil');
  if (miningBase(territoryId) > 0) targets.push('mines');
  return targets;
}

const GDP_LOSS: Record<StrikeTarget, number> = {
  front: 0.012,
  capital: 0.06,
  airport: 0.015,
  port: 0.015,
  oil: 0.02,
  mines: 0.015,
};
const CIVILIAN_RATE: Record<StrikeTarget, number> = {
  front: 0.0002,
  capital: 0.0008,
  airport: 0.00008,
  port: 0.00008,
  oil: 0.00005,
  mines: 0.00005,
};

/** Economic and human cost of a battle on both sides; strikes on infrastructure knock levels down. */
function applyWarDamage(
  world: World,
  battle: { attackerId: string; territoryId: string; force: Inventory; target: StrikeTarget; ratio: number; success: boolean },
): { damage: number; civilians: number; destroyed: string | null; assets: RepairClaim['assets'] } {
  const territory = world.territories[battle.territoryId];
  const attacker = world.nations[battle.attackerId];
  const intensity = clamp(Math.sqrt(Math.min(battle.ratio, 9)) / 3, 0.15, 1) * (battle.success ? 1 : 0.4);
  const before = territory.gdp;
  territory.gdp *= 1 - GDP_LOSS[battle.target] * intensity;
  const civilians = Math.round(territory.population * 1e6 * CIVILIAN_RATE[battle.target] * intensity);
  territory.population = Math.max(0.01, territory.population - civilians / 1e6);

  let destroyed: string | null = null;
  const assets: RepairClaim['assets'] = {};
  const levels = battle.ratio > 3 ? 2 : 1;
  if (battle.success) {
    const knock = (key: 'airport' | 'port' | 'mining' | 'extraction') => {
      const lost = Math.min(territory[key], levels);
      territory[key] -= lost;
      if (key === 'mining') assets.mining = lost;
      else if (key === 'extraction') assets.extraction = lost;
      else assets[key] = lost;
      const label = () => TARGET_LABELS[battle.target];
      const outage = key === 'extraction'
        ? () => tr(` · توقف الإنتاج ${territory.outage} أسبوع`, ` · output halted ${territory.outage} weeks`)
        : () => '';
      destroyed = bi(() => (lost ? `${label()}: −${lost} ${tr('مستوى', lost === 1 ? 'level' : 'levels')}` : label()) + outage());
    };
    if (battle.target === 'airport') knock('airport');
    if (battle.target === 'port') knock('port');
    if (battle.target === 'mines') knock('mining');
    if (battle.target === 'oil') {
      territory.outage = Math.max(territory.outage ?? 0, battle.ratio > 3 ? 12 : 8);
      knock('extraction');
      world.oilPrice = Math.min(150, world.oilPrice + 3);
    }
  }

  // Fuel and munitions come out of what the treasury holds; it never goes into the red.
  attacker.treasury = Math.max(0, attacker.treasury - inventoryValue(battle.force) * 0.01);
  const attackerHome = world.territories[attacker.homeId];
  if (attackerHome) attackerHome.gdp *= 0.9995;
  invalidateAggregates(world);

  const damage = before - territory.gdp;
  // Most of what bombs destroy can be rebuilt once the front moves on.
  if (damage > 0) territory.warDamage = (territory.warDamage ?? 0) + damage * REBUILDABLE_SHARE;
  if (battle.target === 'capital') {
    for (const nation of Object.values(world.nations)) {
      if (nation.alive && nation.id !== battle.attackerId) adjustRelation(world, battle.attackerId, nation.id, -2);
    }
    const city = () => CAPITALS[battle.territoryId]?.name ?? placeName(world, battle.territoryId);
    logEvent(
      world,
      'war',
      () => tr(
        `${nationName(world, attacker.id)} قصفت ${city()}: ${civilians.toLocaleString('en-US')} ضحية مدنية وخسائر اقتصادية ${Math.round(damage).toLocaleString('en-US')} مليون $. إدانة دولية واسعة.`,
        `${nationName(world, attacker.id)} bombed ${city()}: ${civilians.toLocaleString('en-US')} civilian casualties and $${Math.round(damage).toLocaleString('en-US')}M in economic losses. Widespread international condemnation.`,
      ),
      [battle.attackerId, territory.ownerId],
    );
  } else if (battle.target !== 'front' && battle.success) {
    logEvent(world, 'war', () => tr(
      `${nationName(world, attacker.id)} ضربت ${TARGET_LABELS[battle.target]} في ${placeName(world, battle.territoryId)} (${say(destroyed)}).`,
      `${nationName(world, attacker.id)} struck ${TARGET_LABELS[battle.target]} in ${placeName(world, battle.territoryId)} (${say(destroyed)}).`,
    ), [
      battle.attackerId,
      territory.ownerId,
    ]);
  }
  return { damage, civilians, destroyed, assets };
}

export function declareWar(world: World, attackerId: string, targetId: string): void {
  if (isAtWar(world, attackerId, targetId)) return;
  world.wars.push({ a: attackerId, b: targetId, startTick: world.tick, initiatorId: attackerId });
  adjustRelation(world, attackerId, targetId, -40);
  const standings = powerStandings(world);
  const rankOf = (id: string) => standings.findIndex((row) => row.id === id);
  const attackerRank = rankOf(attackerId);
  const targetRank = rankOf(targetId);
  const greatPowerWar = attackerRank !== -1 && targetRank !== -1 && attackerRank < 8 && targetRank < 8;
  logEvent(
    world,
    'war',
    () => greatPowerWar
      ? tr(
        `حرب كبرى: ${nationName(world, attackerId)} تنخرط في مواجهة مباشرة مع ${nationName(world, targetId)}. أسواق النفط ترتجف وأنظار العالم مشدودة إلى الجبهات.`,
        `Major war: ${nationName(world, attackerId)} enters direct confrontation with ${nationName(world, targetId)}. Oil markets tremble and the world watches the fronts.`,
      )
      : tr(`${nationName(world, attackerId)} أعلنت الحرب على ${nationName(world, targetId)}.`, `${nationName(world, attackerId)} declared war on ${nationName(world, targetId)}.`),
    [attackerId, targetId],
  );
  if (greatPowerWar) world.oilPrice = Math.min(150, world.oilPrice + 2);
  warDeclarationShock(world, attackerId, targetId, greatPowerWar);

  const joined: string[] = [];
  for (const allyId of alliesOf(world, targetId)) {
    if (
      !world.nations[allyId]?.alive ||
      areAllied(world, attackerId, allyId) ||
      isAtWar(world, attackerId, allyId)
    ) {
      continue;
    }
    world.wars.push({ a: allyId, b: attackerId, startTick: world.tick, initiatorId: attackerId });
    adjustRelation(world, attackerId, allyId, -40);
    joined.push(allyId);
  }
  if (joined.length) {
    logEvent(
      world,
      'war',
      () => tr(
        `${joined.length} دولة من حلف ${nationName(world, targetId)} دخلت الحرب دفاعاً عنه.`,
        `${joined.length} ${joined.length === 1 ? 'ally' : 'allies'} of ${nationName(world, targetId)} entered the war in its defence.`,
      ),
      [attackerId, targetId, ...joined],
    );
  }
}

/** A surrendering nation cedes land the winner already holds at least this share of. */
export const CEDE_HELD_SHARE = 25;

/**
 * Surrender terms: ground the winner already took is not handed back. Every territory of the loser
 * the winner holds at least a quarter of is annexed outright; a smaller foothold stays a settled zone
 * (that share of the land and its economy). Before this, a capitulation deleted every hold and the
 * attacker had to start the war again for land it had all but conquered. Returns the land annexed.
 */
export function cedeOccupiedLand(world: World, loserId: string, winnerId: string): string[] {
  const annexed: string[] = [];
  for (const territory of territoriesOf(world, loserId)) {
    const share = heldShare(territory, winnerId);
    if (share <= 0) continue;
    delete territory.holds![winnerId];
    if (share < CEDE_HELD_SHARE) {
      const zone = territory.zones?.[winnerId];
      (territory.zones ??= {})[winnerId] = { share: share + (zone?.share ?? 0), from: zone?.from ?? null, pin: zone?.pin ?? null };
      territory.control = Math.min(territory.control, 100 - totalHeld(territory) - totalZones(territory));
      syncFront(territory);
      continue;
    }
    // Anyone else still fighting the loser keeps its ground here, now against the new owner.
    for (const id of Object.keys(territory.holds ?? {})) {
      if (!isAtWar(world, id, winnerId)) delete territory.holds![id];
    }
    syncFront(territory);
    territory.ownerId = winnerId;
    territory.control = Math.min(CONTROL_AFTER_CAPTURE + share / 2, 100 - totalHeld(territory));
    territory.gdp *= 0.85;
    territory.annexedTick = world.tick;
    annexed.push(territory.id);
  }
  if (!annexed.length) return annexed;
  invalidateAggregates(world);
  const loser = world.nations[loserId];
  const remaining = territoriesOf(world, loserId);
  const names = () => annexed.map((id) => placeName(world, id)).join(tr('، ', ', '));
  logEvent(world, 'war', () => tr(
    `بموجب الاستسلام ضمّت ${nationName(world, winnerId)} ما احتلته من ${nationName(world, loserId)}: ${names()}.`,
    `Under the surrender ${nationName(world, winnerId)} annexed the land it held from ${nationName(world, loserId)}: ${names()}.`,
  ), [winnerId, loserId]);
  if (!remaining.length) eliminate(world, loserId, winnerId);
  else if (annexed.includes(loser.homeId)) {
    loser.homeId = (remaining.filter((t) => t.originalOwnerId === loserId).sort((a, b) => b.gdp - a.gdp)[0] ?? remaining[0]).id;
  }
  return annexed;
}

function eliminate(world: World, loserId: string, victorId: string): void {
  const loser = world.nations[loserId];
  loser.alive = false;
  world.nations[victorId].treasury += Math.max(0, loser.treasury) / 2;
  loser.treasury = 0;
  loser.inventory = {};
  loser.orders = [];
  loser.research = [];
  world.wars = world.wars.filter((war) => war.a !== loserId && war.b !== loserId);
  for (const alliance of world.alliances) {
    alliance.members = alliance.members.filter((id) => id !== loserId);
  }
  world.alliances = world.alliances.filter((alliance) => alliance.members.length > 1);
  for (const offer of world.offers) {
    if (offer.status === 'pending' && (offer.buyerId === loserId || offer.sellerId === loserId)) {
      offer.status = 'rejected';
      offer.reason = bi(() => tr('سقطت حكومة أحد الطرفين.', 'One side\'s government fell.'));
      offer.resolvedTick = world.tick;
      if (offer.buyerId !== loserId) world.nations[offer.buyerId].treasury += offer.total;
    }
  }
  // رعب سياسي: سقوط دولة كاملة يخيف الجميع من المنتصر.
  for (const nation of Object.values(world.nations)) {
    if (nation.alive && nation.id !== victorId) adjustRelation(world, victorId, nation.id, -12);
  }
  logEvent(
    world,
    'war',
    () => tr(
      `سقطت ${nationName(world, loserId)} بالكامل في يد ${nationName(world, victorId)}، والعالم يراقب المنتصر بقلق متزايد.`,
      `${nationName(world, loserId)} has fallen entirely to ${nationName(world, victorId)}; the world watches the victor with growing unease.`,
    ),
    [loserId, victorId],
  );
}

/**
 * How far the front moves. Gains start below parity (a 0.6:1 push still bites into the line);
 * a clearly beaten assault lets the defender counterattack and retake ground it had lost.
 */
function frontProgress(
  ratio: number, ongoing: boolean, strategy: StrategyDef, hasOccupier: boolean, control: number, holdsGround: boolean,
): number {
  const bite = ratio >= 1 ? 1 : clamp((ratio - 0.6) / 0.4, 0, 1);
  const full = ongoing
    ? clamp((100 / Math.max(1, 104 / ratio ** 1.4)) * strategy.controlMult, 0.1, 100)
    : clamp(18 * Math.sqrt(ratio) * strategy.controlMult, 8, 36);
  if (!hasOccupier) return ratio > 1 ? Math.max(0, Math.min(Math.round(full / 3), control - 1)) : 0;
  if (bite > 0) return full * bite;
  if (!holdsGround) return 0;
  return -clamp((0.6 - ratio) * (ongoing ? 8 : 25), 0.5, ongoing ? 5 : 20);
}

/** Resolves a battle in place. Returns a report, or an error message when the order is invalid. */
export function performAttack(
  world: World,
  attackerId: string,
  territoryId: string,
  force: Inventory,
  plan: AttackPlan = {},
  ongoing = false,
  operationId?: string,
): BattleReport | string {
  const launch = resolveLaunch(world, attackerId, territoryId, plan);
  if (typeof launch === 'string') return launch;
  const { mode, fromId } = launch;
  const error = validateForce(world, attackerId, territoryId, force, mode, operationId);
  if (error) return error;
  const strategyKey = plan.strategy ?? 'standard';
  const strategy = effectiveStrategy(world, attackerId, territoryId, strategyKey);
  const territory = world.territories[territoryId];
  const defenderId = territory.ownerId;
  const defenderPowerBefore = militaryPower(world, defenderId);
  const terrain = terrainOf(territoryId);
  const alreadyAtWar = isAtWar(world, attackerId, defenderId);
  declareWar(world, attackerId, defenderId);
  if (alreadyAtWar) adjustRelation(world, defenderId, attackerId, -12);

  // Volunteers lent to the attacker join its offensives with half their strength.
  const attackers: Contributor[] = [{ nationId: attackerId, force }, ...expeditionaryContributors(world, attackerId, defenderId, 0.5)];
  const defending = defenders(world, territoryId, attackerId, force);
  for (const ally of defending.slice(1)) adjustRelation(world, attackerId, ally.nationId, -5);
  const conditions = battleConditions(world, attackerId, territoryId, force, fromId, operationId);
  const evaluation = evaluate(
    world,
    attackers,
    defending,
    terrain,
    mode,
    [between(world, 0.96, 1.04), between(world, 0.96, 1.04)],
    strategy,
    conditions,
    farFromHome(world, attackerId, territoryId, mode),
  );
  const { ratio, airSuperiority } = evaluation;
  const hasOccupier = entries(force).some(([unitId]) => isOccupyingUnit(unitId));
  const attackerWon = ratio > 1;
  const forecast = forecastEngagement(world, attackers, defending, evaluation, conditions, strategy, terrain,
    strategyKey, ongoing, hasOccupier, territory.control, heldShare(territory, attackerId) > 0);
  const pushedBack = hasOccupier && forecast.progress > 0
    ? clearLaunchBase(world, fromId, defenderId, territoryId, forecast.progress)
    : 0;
  const progress = forecast.progress - pushedBack;
  territory.control = clamp(territory.control - progress, 0, 100);
  const controlDamage = Math.max(0, progress);
  // كل مهاجم يتقدم من حدوده ويحتفظ بحصته؛ الصدّ يعيد له الأرض حتى الحدود.
  if (hasOccupier) advanceHold(territory, attackerId, progress, fromId, plan.pin ?? null);
  const captured = hasOccupier && territory.control <= 0;
  // Losses fall on every attacking contributor in proportion; the report (and the operation's
  // force) only counts the attacker's own units, while volunteers' losses come off their lender.
  const attackerForce = merge(attackers);
  const attackerShare = (id: UnitId) => (forecast.attackerLosses[id] ?? 0) / Math.max(1, attackerForce[id] ?? 0);
  const attackerLosses = applyLosses(world, attackers.slice(0, 1), attackerShare);
  applyLosses(world, attackers.slice(1), attackerShare);
  const defenderForce = merge(defending);
  const defenderLosses = applyLosses(world, defending, (id) => (forecast.defenderLosses[id] ?? 0) / Math.max(1, defenderForce[id] ?? 0));
  // Experience and morale move with the fight; the owner's own garrison speaks for the defence.
  const garrison = defending[0]?.force ?? {};
  corpsAfterBattle(world, {
    attackerId,
    defenderId,
    attackerForce: force,
    defenderForce: garrison,
    attackerLosses,
    defenderLosses: Object.fromEntries(entries(defenderLosses).map(([id, n]) => [id, Math.min(n, garrison[id] ?? 0)])) as Inventory,
    progress,
    ratio,
    captured,
    ground: hasOccupier,
  });

  const target = plan.target ?? 'front';
  const harm = applyWarDamage(world, {
    attackerId,
    territoryId,
    force,
    target,
    ratio,
    success: attackerWon || airSuperiority > 0.6,
  });

  const battleLog: BattleLog = {
    attackerLosses,
    defenderLosses,
    defenderPowerBefore,
    defenderPowerAfter: militaryPower(world, defenderId),
    tick: world.tick,
    territoryId,
    fromId,
    target,
    civilians: harm.civilians,
    damage: harm.damage,
    attackerId,
    defenderId,
    attackerWon,
    captured,
    controlLeft: Math.max(0, territory.control),
    strategy: strategyKey,
    air: entries(force).some(([unitId]) => isAirUnit(unitId)),
    attackingAircraft: entries(force).reduce(
      (sum, [unitId, count]) => sum + (isAirUnit(unitId) ? count : 0),
      0,
    ),
    defendingFighters: defending.reduce(
      (sum, contributor) => sum + entries(contributor.force).reduce(
        (fighters, [unitId, count]) => fighters + (UNITS[unitId].category === 'fighter' ? count : 0),
        0,
      ),
      0,
    ),
    defendingAirDefense: defending.reduce(
      (sum, contributor) => sum + entries(contributor.force).reduce(
        (guns, [unitId, count]) => guns + (UNITS[unitId].category === 'airDefense' ? count : 0),
        0,
      ),
      0,
    ),
    airPenetrated: attackerWon || airSuperiority > 0.6,
    armor: entries(force).some(([unitId]) => UNITS[unitId].category === 'armor'),
    ships: entries(force).reduce((sum, [unitId, count]) => sum + (isNavalUnit(unitId) ? count : 0), 0),
    defendingShips: defending.reduce(
      (sum, contributor) => sum + entries(contributor.force).reduce((n, [unitId, count]) => n + (isNavalUnit(unitId) ? count : 0), 0),
      0,
    ),
    seaControl: evaluation.seaControl,
    progress,
    pin: plan.pin ?? null,
    conditions: conditions.list,
    logistics: conditions.logistics,
    encircled: isEncircled(world, territoryId),
    pincerFromId: strategyKey === 'flank'
      ? launchOptions(world, attackerId, territoryId).find((option) => option.id !== fromId)?.id ?? null
      : null,
  };
  recordBattle(world, battleLog);
  if (harm.damage > 0 || Object.values(harm.assets).some((levels) => (levels ?? 0) > 0)) {
    offerRepairs(
      world,
      attackerId,
      defenderId,
      territoryId,
      battleLog.id ?? `${world.tick}-${attackerId}-${territoryId}`,
      harm.damage,
      harm.assets,
    );
  }

  let eliminated = false;
  // Builders, not fixed strings: the log is rendered once per language.
  const name = () => placeName(world, territoryId);
  const attackerName = () => nationName(world, attackerId);
  const defenderName = () => nationName(world, defenderId);
  const winnerName = () => nationName(world, winnerId);
  // Who ends up owning it: the largest holder, not simply whoever struck last.
  let winnerId = attackerId;
  let partners: [string, number][] = [];
  if (captured) {
    winnerId = partitionOnCapture(world, territory, attackerId, (a, b) => isAtWar(world, a, b));
    partners = Object.entries(territory.zones ?? {}).map(([id, zone]) => [id, zone.share]);
    territory.ownerId = winnerId;
    territory.control = Math.min(CONTROL_AFTER_CAPTURE, 100 - totalHeld(territory));
    territory.gdp *= 0.85;
    territory.annexedTick = world.tick;
    const defender = world.nations[defenderId];
    // ضم حقيقي: كل مرافق الإقليم (نفط، موانئ، مطارات، مناجم) صارت تدرّ على المحتل،
    // والدولة الخاسرة تتلقى صدمة في بقية اقتصادها بقدر ما كان الإقليم يمثله.
    const lostShare = territory.gdp / Math.max(1, territory.gdp + territoriesOf(world, defenderId).reduce((n, t) => n + t.gdp, 0));
    for (const rest of territoriesOf(world, defenderId)) rest.gdp *= 1 - 0.25 * lostShare;
    invalidateAggregates(world);
    const gains = () => [
      oilOutput(territory) > 0 ? tr(`نفط ${oilOutput(territory).toFixed(1)} مليون برميل/يوم`, `oil ${oilOutput(territory).toFixed(1)}M barrels/day`) : '',
      territory.port > 0 || CHOKEPOINTS[territoryId] ? tr('الموانئ', 'ports') : '',
      territory.airport > 0 ? tr('المطارات', 'airports') : '',
      miningBase(territoryId) > 0 ? tr('المناجم', 'mines') : '',
    ].filter(Boolean);
    if (gains().length) {
      logEvent(world, 'economy', () => tr(
        `${winnerName()} ضمّت مرافق ${name()}: ${gains().join('، ')}. عائداتها صارت لها، وخسرتها ${defenderName()}.`,
        `${winnerName()} annexed the assets of ${name()}: ${gains().join(', ')}. Their revenue is now its own; ${defenderName()} lost it.`,
      ), [winnerId, defenderId]);
    }
    logEvent(world, 'war', () => tr(`${winnerName()} سيطرت على ${name()} بعد معركة مع ${defenderName()}.`, `${winnerName()} took ${name()} after a battle with ${defenderName()}.`), [winnerId, defenderId]);
    for (const [partnerId, share] of partners) {
      logEvent(world, 'war', () => tr(
        `${nationName(world, partnerId)} تحتفظ بالأرض التي حررتها في ${name()} (${Math.round(share)}٪) ونصيبها من اقتصادها.`,
        `${nationName(world, partnerId)} keeps the ground it took in ${name()} (${Math.round(share)}%) and that share of its economy.`,
      ), [partnerId, winnerId]);
    }
    const remaining = territoriesOf(world, defenderId);
    if (!remaining.length) {
      eliminate(world, defenderId, winnerId);
      eliminated = true;
    } else if (defender.homeId === territoryId) {
      const fallback =
        remaining.filter((t) => t.originalOwnerId === defenderId).sort((a, b) => b.gdp - a.gdp)[0] ??
        remaining[0];
      defender.homeId = fallback.id;
    }
  } else if (!hasOccupier) {
    logEvent(world, 'war', () => tr(`${attackerName()} نفذت ضربات جوية على ${name()}.`, `${attackerName()} carried out air strikes on ${name()}.`), [attackerId, defenderId]);
  } else if (pushedBack > 0 && progress <= 0) {
    logEvent(world, 'war', () => tr(
      `هجوم مضاد: ${attackerName()} تطرد قوات ${defenderName()} من ${placeName(world, fromId!)} قبل العبور إلى ${name()}.`,
      `Counteroffensive: ${attackerName()} drives ${defenderName()}'s troops out of ${placeName(world, fromId!)} before crossing into ${name()}.`,
    ), [attackerId, defenderId]);
  } else if (progress > 0) {
    logEvent(
      world,
      'war',
      () => ratio >= 3
        ? tr(
          `انتصار ساحق لـ${attackerName()} في ${name()} بميزان قوى ${ratio.toFixed(1)}:1؛ انهيار واسع في صفوف ${defenderName()} وسيطرته تراجعت إلى ${Math.round(territory.control)}٪.`,
          `Crushing victory for ${attackerName()} in ${name()} at ${ratio.toFixed(1)}:1; ${defenderName()}'s lines collapse and its control falls to ${Math.round(territory.control)}%.`,
        )
        : tr(
          `${attackerName()} تتقدم في ${name()}؛ سيطرة ${defenderName()} تراجعت إلى ${Math.round(territory.control)}٪.`,
          `${attackerName()} advances in ${name()}; ${defenderName()}'s control falls to ${Math.round(territory.control)}%.`,
        ),
      [attackerId, defenderId],
    );
  } else {
    logEvent(world, 'war', () => progress < 0
      ? tr(
        `هجوم مضاد: ${defenderName()} تستعيد أرضاً في ${name()} (السيطرة ${Math.round(territory.control)}٪).`,
        `Counterattack: ${defenderName()} retakes ground in ${name()} (control ${Math.round(territory.control)}%).`,
      )
      : tr(`${defenderName()} صدّت هجوم ${attackerName()} على ${name()}.`, `${defenderName()} repelled ${attackerName()}'s assault on ${name()}.`), [attackerId, defenderId]);
  }

  return {
    defenderPowerBefore,
    forecast,
    defenderPowerAfter: militaryPower(world, defenderId),
    fromId,
    strategy: strategyKey,
    target,
    civilians: harm.civilians,
    economicDamage: harm.damage,
    destroyed: harm.destroyed,
    attackerId,
    defenderId,
    territoryId,
    terrain,
    mode,
    attackPower: evaluation.attackPower,
    defensePower: evaluation.defensePower,
    ratio,
    airSuperiority,
    attackerWon,
    captured,
    controlDamage,
    progress,
    pushedBack,
    controlLeft: Math.max(0, territory.control),
    strikeOnly: !hasOccupier,
    alliedDefenders: defending.slice(1).map((c) => c.nationId),
    defenderForce: merge(defending),
    attackerLosses,
    defenderLosses,
    eliminated,
    conditions: conditions.list,
    logistics: conditions.logistics,
  };
}

export function launchAttack(
  world: World,
  attackerId: string,
  territoryId: string,
  force: Inventory,
  plan: AttackPlan = {},
): ActionResult<BattleReport> {
  const next = cloneWorld(world);
  const result = performAttack(next, attackerId, territoryId, force, plan);
  if (typeof result === 'string') return { world, ok: false, message: result };
  return { world: next, ok: true, message: next.events[0]?.text ?? '', data: result };
}
