import { tr } from './i18n';
import { TECHS, doctrineCost } from './data/techs';
import { UNIT_IDS, UNITS, canDeployOverseas, isAirUnit, isOccupyingUnit } from './data/units';
import { WEEKS_PER_YEAR } from './calendar';
import { attackMode, availableTargets, committedForce, previewBattle } from './combat';
import { chooseStrategy } from './commander';
import { MAX_CONCURRENT_OPERATIONS, queueOperation } from './operations';
import { allianceScore, endWar, formPact, peaceAcceptable } from './diplomacy';
import { weeklyIncome } from './economy';
import { aiInvest } from './investments';
import { sellWarBonds, warBondsBlocker } from './wareconomy';
import { mobilizationBlocker, mobilizeInPlace } from './mobilization';
import { neighborsOf } from './geography';
import { exportDecision, playerTakesOrders, sellersOf, submitOffer } from './market';
import { militaryPower, unitPower } from './power';
import { annualCapacity, placeOrder } from './production';
import { researchBlocker } from './research';
import { chance, pick, random } from './rng';
import {
  alliesOf,
  areAllied,
  enemiesOf,
  getRelation,
  isAtWar,
  isHuman,
  logEvent,
  nationName,
  nationGdp,
  newId,
  territoriesOf,
  truceWeeks,
} from './world';
import { heldShare } from './holds';
import type { Difficulty, Inventory, Nation, StrikeTarget, UnitCategory, UnitId, World } from './types';

const SPENDING_WEIGHTS: Partial<Record<UnitCategory, number>> = {
  fighter: 0.3,
  armor: 0.2,
  airDefense: 0.12,
  drone: 0.1,
  artillery: 0.08,
  special: 0.06,
  heavyInfantry: 0.06,
  infantry: 0.04,
  mortar: 0.02,
  bomber: 0.02,
  warship: 0.06,
  submarine: 0.03,
  carrier: 0.01,
};
const IMPORTED: UnitCategory[] = ['fighter', 'drone', 'armor', 'airDefense', 'warship', 'submarine'];
const PIPELINE_WEEKS = 8;
const WAR_CHEST_YEARS = 3;

const SCORES = new Map<UnitId, number>();

function score(unitId: UnitId): number {
  let value = SCORES.get(unitId);
  if (value === undefined) {
    const def = UNITS[unitId];
    const power = unitPower(def);
    value = (power / def.cost) * power ** 0.35;
    SCORES.set(unitId, value);
  }
  return value;
}

// Units of each category from best to worst value, so a nation stops at the first it can build
// instead of checking every line's capacity each week.
const RANKED = new Map<UnitCategory, UnitId[]>();

function bestDomestic(world: World, nation: Nation, category: UnitCategory): UnitId | null {
  let ranked = RANKED.get(category);
  if (!ranked) {
    ranked = UNIT_IDS.filter((id) => UNITS[id].category === category).sort((a, b) => score(b) - score(a));
    RANKED.set(category, ranked);
  }
  return ranked.find((unitId) => annualCapacity(world, nation, unitId) > 0) ?? null;
}

function procure(world: World, nation: Nation): void {
  const annualIncome = weeklyIncome(world, nation) * WEEKS_PER_YEAR;
  nation.treasury = Math.min(nation.treasury, annualIncome * WAR_CHEST_YEARS);
  if (nation.treasury <= 0) return;
  const atWar = enemiesOf(world, nation.id).length > 0;
  const budget = nation.treasury * (atWar ? 0.5 : 0.25);
  for (const [category, weight] of Object.entries(SPENDING_WEIGHTS) as [UnitCategory, number][]) {
    const allocation = budget * weight;
    const unitId = bestDomestic(world, nation, category);
    if (!unitId) {
      if (IMPORTED.includes(category) && allocation > 50 && chance(world, 0.02)) {
        importArms(world, nation, category, allocation * 6);
      }
      continue;
    }
    const capacity = annualCapacity(world, nation, unitId);
    const queued = nation.orders.find((order) => order.unitId === unitId)?.remaining ?? 0;
    const room = Math.floor((capacity / WEEKS_PER_YEAR) * PIPELINE_WEEKS - queued);
    const quantity = Math.min(room, Math.floor(allocation / UNITS[unitId].cost));
    if (quantity > 0) placeOrder(world, nation, unitId, quantity);
  }
}

const COMPATIBLE: Record<Nation['camp'], Nation['camp'][]> = {
  W: ['W'],
  E: ['E', 'C'],
  C: ['C', 'E'],
  M: ['W', 'E', 'C', 'M'],
};

function importArms(world: World, nation: Nation, category: UnitCategory, budget: number): void {
  const options = UNIT_IDS.filter((id) => UNITS[id].category === category && UNITS[id].export !== 'never')
    .flatMap((unitId) =>
      sellersOf(world, unitId, nation.id)
        .filter((seller) => {
          if (areAllied(world, seller.nationId, nation.id)) return true;
          if (!COMPATIBLE[nation.camp].includes(world.nations[seller.nationId].camp)) return false;
          return seller.relation >= (nation.camp === 'M' ? 20 : 0);
        })
        .map((seller) => ({ unitId, seller })),
    )
    .sort((a, b) => score(b.unitId) * (1 + b.seller.relation / 100) - score(a.unitId) * (1 + a.seller.relation / 100));
  for (const choice of options) {
    const price = UNITS[choice.unitId].cost;
    const quantity = Math.min(
      Math.floor(budget / price),
      Math.max(1, Math.floor(choice.seller.capacity / 4)),
    );
    if (quantity <= 0) continue;
    const request = { buyerId: nation.id, sellerId: choice.seller.nationId, unitId: choice.unitId, quantity, total: quantity * price };
    if (isHuman(world, choice.seller.nationId) ? !playerTakesOrders(world, nation.id, choice.seller.nationId) : !exportDecision(world, request).accept) continue;
    submitOffer(world, nation.id, choice.seller.nationId, choice.unitId, quantity, price);
    return;
  }
}

function pursueResearch(world: World, nation: Nation): void {
  if (nation.research.length >= 2) return;
  const gdp = nationGdp(world, nation.id);
  if (gdp > 200_000 && nation.treasury > doctrineCost(nation.techLevel) * 2 && chance(world, 0.01)) {
    if (!researchBlocker(world, nation, TECHS.doctrine)) nation.research.push({ techId: 'doctrine', progress: 0 });
    return;
  }
  const programme = pick(world, ['droneProgram', 'airDefenseProgram', 'armorProgram', 'fighterProgram']);
  if (!programme || !chance(world, 0.004)) return;
  const tech = TECHS[programme];
  if (gdp < 50_000 || nation.treasury < tech.cost * 0.3) return;
  if (researchBlocker(world, nation, tech)) return;
  nation.research.push({ techId: programme, progress: 0 });
  logEvent(world, 'research', () => tr(`${nationName(world, nation.id)} أطلقت ${tech.name}.`, `${nationName(world, nation.id)} launched ${tech.name}.`), [nation.id]);
}

/** Commits half the mobile army; overseas strikes can only use air power and commandos. */
function strikeForce(world: World, nation: Nation, territoryId: string): Inventory {
  const overseas = attackMode(world, nation.id, territoryId) === 'overseas';
  const reserved = committedForce(world, nation.id);
  const force: Inventory = {};
  for (const [unitId, count] of Object.entries(nation.inventory) as [UnitId, number][]) {
    if (UNITS[unitId].category === 'airDefense') continue;
    if (overseas && !canDeployOverseas(unitId)) continue;
    const free = count - (reserved[unitId] ?? 0);
    const share = isAirUnit(unitId) ? 0.5 : overseas ? 0.3 : 0.5;
    const send = Math.floor(free * share);
    if (send > 0) force[unitId] = send;
  }
  return force;
}

/** Mostly fight the army; sometimes go for the capital or the enemy's richest infrastructure. */
function chooseTarget(world: World, territoryId: string): StrikeTarget {
  const options = availableTargets(world, territoryId).filter((t) => t !== 'front');
  if (!options.length || !chance(world, 0.3)) return 'front';
  return pick(world, options) ?? 'front';
}

/** Generals fit the plan to the ground: armour dashes across open land, guns grind down mountains. */
function frontline(world: World, nation: Nation, enemyId: string): string[] {
  return territoriesOf(world, enemyId)
    .filter((territory) => attackMode(world, nation.id, territory.id) !== 'overseas')
    .map((territory) => territory.id);
}

function wageWar(world: World, nation: Nation): void {
  for (const enemyId of enemiesOf(world, nation.id)) {
    if (!nation.alive) return;
    if (truceWeeks(world, nation.id, enemyId) > 0) continue;
    const war = world.wars.find(
      (w) => (w.a === nation.id && w.b === enemyId) || (w.a === enemyId && w.b === nation.id),
    );
    if (!war) continue;
    const weeks = world.tick - war.startTick;

    if (isHuman(world, enemyId)) {
      const losing = militaryPower(world, nation.id) < militaryPower(world, enemyId) * 0.65;
      const pending = world.proposals.some((p) => p.fromId === nation.id && p.toId === enemyId);
      if (losing && weeks >= 3 && !pending && chance(world, 0.18)) {
        world.proposals.push({ id: newId(world, 'peace'), kind: 'peace', fromId: nation.id, toId: enemyId, createdTick: world.tick });
        logEvent(world, 'diplomacy', () => world.humans?.length
          ? tr(`${nationName(world, nation.id)} تعرض السلام على ${nationName(world, enemyId)}.`, `${nationName(world, nation.id)} offers ${nationName(world, enemyId)} peace.`)
          : tr(`${nationName(world, nation.id)} تعرض عليك السلام.`, `${nationName(world, nation.id)} offers you peace.`), [nation.id, enemyId]);
        continue;
      }
    } else if (weeks > 8) {
      // AI-vs-AI: peace odds follow the balance of power, not just the calendar.
      const losingBadly = militaryPower(world, nation.id) < militaryPower(world, enemyId) * 0.6;
      const peaceChance = losingBadly ? 0.12 : weeks > 26 ? 0.04 : 0.006;
      if (chance(world, peaceChance) && peaceAcceptable(world, nation.id, enemyId) && endWar(world, nation.id, enemyId)) {
        continue;
      }
    }

    // No automatic surrender: a beaten nation fights on until it is wiped off the map.

    // رد فعل على الغزو: إن دخل العدو أرضها تعلن التعبئة العامة غالباً، لا عند فارق القوة فقط.
    const invaded = Object.values(world.territories).some(
      (territory) => territory.ownerId === nation.id && heldShare(territory, enemyId) > 0 && territory.control < 92,
    );
    if (
      !mobilizationBlocker(world, nation) &&
      (invaded || coalitionPower(world, enemyId) > militaryPower(world, nation.id) * 1.2) &&
      chance(world, invaded ? 0.6 : isHuman(world, enemyId) && world.difficulty === 'hard' ? 0.5 : 0.35)
    ) {
      mobilizeInPlace(world, nation);
    }

    const hostility = Math.max(
      0,
      Math.min(1, (-getRelation(world, nation.id, enemyId) - 35) / 65),
    );
    const difficultyPressure =
      isHuman(world, enemyId)
        ? world.difficulty === 'hard'
          ? 0.15
          : world.difficulty === 'normal'
            ? 0.06
            : 0
        : 0;
    const attackChance = Math.min(0.68, 0.14 + hostility * 0.25 + difficultyPressure);
    if (!chance(world, attackChance)) continue;
    const active = world.operations.filter((op) => op.attackerId === nation.id && op.status === 'active');
    if (active.length >= MAX_CONCURRENT_OPERATIONS) continue;
    const freeTarget = (id: string) => !active.some((op) => op.territoryId === id);
    const targets = frontline(world, nation, enemyId).filter(freeTarget);
    const hasAirReach = Object.entries(nation.inventory).some(
      ([unitId, count]) => count > 0 && isAirUnit(unitId as UnitId),
    );
    const options = targets.length
      ? targets
      : hasAirReach
        ? territoriesOf(world, enemyId).map((t) => t.id).filter(freeTarget)
        : [];
    const targetId = pick(world, options);
    if (!targetId) continue;
    const force = strikeForce(world, nation, targetId);
    const hasOccupier = Object.keys(force).some((id) => isOccupyingUnit(id as UnitId));
    const hasAirStrike = Object.keys(force).some((id) => isAirUnit(id as UnitId));
    if (!hasOccupier && !hasAirStrike) continue;
    const plan = { strategy: chooseStrategy(world, nation.id, targetId, force), target: chooseTarget(world, targetId) };
    const preview = previewBattle(world, nation.id, targetId, force, plan);
    const threshold = isHuman(world, enemyId) ? 0.5 : 0.6;
    const airStrikeReady =
      !hasOccupier && hasAirStrike && preview.airSuperiority >= 0.3 && preview.ratio >= 0.3;
    if (preview.winChance >= threshold || airStrikeReady) {
      queueOperation(world, nation.id, targetId, force, plan);
    }
  }
}

function neighboringNations(world: World, nationId: string): string[] {
  const found = new Set<string>();
  for (const territory of territoriesOf(world, nationId)) {
    for (const neighborId of neighborsOf(territory.id)) {
      const owner = world.territories[neighborId]?.ownerId;
      if (owner && owner !== nationId && world.nations[owner]?.alive) found.add(owner);
    }
  }
  return [...found];
}

/** The target plus the share of its allies' strength that would realistically come to its aid. */
function coalitionPower(world: World, nationId: string): number {
  return (
    militaryPower(world, nationId) +
    alliesOf(world, nationId).reduce((sum, id) => sum + militaryPower(world, id) * 0.15, 0)
  );
}

/** How hostile and how much stronger an AI must be before it invades the player. */
/** When the AI goes to war on the player: relations below `relation`, and stronger by `edge`. */
export const VS_PLAYER: Record<Difficulty, { relation: number; edge: number }> = {
  easy: { relation: -70, edge: 2.5 },
  normal: { relation: -50, edge: 1.5 },
  hard: { relation: -30, edge: 1.1 },
};

/** The AI may fight this many countries at once; a great power can open several fronts. */
const MAX_CONCURRENT_WARS = 3;

function considerWar(world: World, nation: Nation): void {
  if (world.operations.filter((op) => op.attackerId === nation.id && op.status === 'active').length >= MAX_CONCURRENT_OPERATIONS) return;
  if (enemiesOf(world, nation.id).length >= MAX_CONCURRENT_WARS) return;
  const mine = militaryPower(world, nation.id);
  const targets = neighboringNations(world, nation.id).sort(
    (a, b) => getRelation(world, nation.id, a) - getRelation(world, nation.id, b),
  );
  for (const targetId of targets) {
    if (areAllied(world, nation.id, targetId) || isAtWar(world, nation.id, targetId)) continue;
    const rules = isHuman(world, targetId) ? VS_PLAYER[world.difficulty] : VS_PLAYER.normal;
    const relation = getRelation(world, nation.id, targetId);
    if (relation > rules.relation) continue;
    if (mine < coalitionPower(world, targetId) * rules.edge) continue;
    const hostility = Math.max(0, Math.min(1, (rules.relation - relation) / 50));
    const baseChance = isHuman(world, targetId) && world.difficulty === 'hard' ? 0.18 : 0.06;
    if (!chance(world, Math.min(0.48, baseChance + hostility * 0.25))) continue;
    const targetTerritory = pick(world, frontline(world, nation, targetId));
    if (!targetTerritory) continue;
    const force = strikeForce(world, nation, targetTerritory);
    queueOperation(world, nation.id, targetTerritory, force, { strategy: chooseStrategy(world, nation.id, targetTerritory, force) });
    return;
  }
}

function seekAllies(world: World, nation: Nation): void {
  if (!chance(world, 0.01)) return;
  const threats = Object.values(world.nations).filter(
    (other) =>
      other.alive &&
      other.id !== nation.id &&
      getRelation(world, nation.id, other.id) <= -60 &&
      militaryPower(world, other.id) > militaryPower(world, nation.id),
  );
  const threat = pick(world, threats);
  if (!threat) return;
  const candidates = Object.values(world.nations).filter(
    (other) =>
      other.alive &&
      other.id !== nation.id &&
      !isHuman(world, other.id) &&
      !areAllied(world, nation.id, other.id) &&
      getRelation(world, other.id, threat.id) <= -30 &&
      allianceScore(world, nation.id, other.id) >= 40,
  );
  const partner = pick(world, candidates);
  if (partner) formPact(world, nation.id, partner.id);
}

export function aiTick(world: World): void {
  for (const _ of aiTickSteps(world)) { /* run every nation at once */ }
}

/** AI nations decided between two yields: small enough that a phone never stalls a frame long. */
const AI_NATIONS_PER_STEP = 6;

/**
 * The weekly AI, a few nations at a time: the caller may yield to the screen between steps.
 * The order and the random draws are exactly those of a single pass.
 */
export function* aiTickSteps(world: World): Generator<void, void, void> {
  const order = Object.values(world.nations)
    .filter((nation) => nation.alive && !isHuman(world, nation.id))
    .map((nation) => ({ nation, key: random(world) }))
    .sort((a, b) => a.key - b.key);
  let done = 0;
  for (const { nation } of order) {
    if (done > 0 && done % AI_NATIONS_PER_STEP === 0) yield;
    done += 1;
    if (!nation.alive) continue;
    // A government short of money for its war borrows from its citizens.
    if (enemiesOf(world, nation.id).length && nation.treasury < weeklyIncome(world, nation) * 8
      && !warBondsBlocker(world, nation) && chance(world, 0.1)) {
      sellWarBonds(world, nation);
    }
    procure(world, nation);
    aiInvest(world, nation.id);
    pursueResearch(world, nation);
    wageWar(world, nation);
    considerWar(world, nation);
    seekAllies(world, nation);
  }
}
