import { UNITS, canDeployOverseas, isAirUnit, isOccupyingUnit } from './data/units';
import { neighborsOf, terrainOf } from './geography';
import { combatMultiplier } from './power';
import { between, stochasticRound } from './rng';
import { attackModifier, defenseModifier } from './terrain';
import {
  addUnits,
  adjustRelation,
  alliesOf,
  areAllied,
  cloneWorld,
  invalidateAggregates,
  isAtWar,
  landAccess,
  logEvent,
  nationName,
  territoriesOf,
} from './world';
import type { ActionResult, BattleLog, Inventory, Terrain, UnitId, World } from './types';

export type AttackMode = 'direct' | 'allied' | 'overseas';

type Contributor = { nationId: string; force: Inventory };

export type BattleReport = {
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
  controlLeft: number;
  strikeOnly: boolean;
  alliedDefenders: string[];
  defenderForce: Inventory;
  attackerLosses: Inventory;
  defenderLosses: Inventory;
  eliminated: boolean;
};

export type BattlePreview = {
  mode: AttackMode;
  ratio: number;
  airSuperiority: number;
  winChance: number;
  defenderForce: Inventory;
  alliedDefenders: string[];
};

const CONTROL_AFTER_CAPTURE = 35;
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

/** The garrison defending a territory, plus air and border units from the owner's allies. */
export function defenders(world: World, territoryId: string, attackerId: string): Contributor[] {
  const territory = world.territories[territoryId];
  const owner = world.nations[territory.ownerId];
  if (!owner?.alive) return [];
  const home = owner.homeId === territoryId;
  const garrison = scale(owner.inventory, (unitId) => {
    const category = UNITS[unitId].category;
    if (category === 'airDefense') return home ? 0.6 : 0.25;
    if (isAirUnit(unitId)) return home ? 0.5 : 0.25;
    return home ? 0.5 : 0.2;
  });
  const contributors: Contributor[] = [{ nationId: owner.id, force: garrison }];
  for (const allyId of alliesOf(world, owner.id)) {
    if (allyId === attackerId || areAllied(world, allyId, attackerId)) continue;
    const ally = world.nations[allyId];
    const borders = landAccess(world, allyId, territoryId) === 'direct';
    const support = scale(ally.inventory, (unitId) => {
      const category = UNITS[unitId].category;
      if (category === 'fighter' || category === 'drone') return 0.1;
      if (borders && isOccupyingUnit(unitId)) return 0.08;
      return 0;
    });
    if (Object.keys(support).length) contributors.push({ nationId: allyId, force: support });
  }
  return contributors;
}

type Evaluation = {
  attackPower: number;
  defensePower: number;
  ratio: number;
  airSuperiority: number;
  aaFactor: number;
};

function evaluate(
  world: World,
  attackers: Contributor[],
  defending: Contributor[],
  terrain: Terrain,
  mode: AttackMode,
  noise: [number, number],
): Evaluation {
  let airA = 0;
  let strikeA = 0;
  for (const { nationId, force } of attackers) {
    const mult = combatMultiplier(world.nations[nationId]);
    for (const [unitId, count] of entries(force)) {
      const def = UNITS[unitId];
      airA += def.air * count * mult;
      if (isAirUnit(unitId)) strikeA += def.ground * count * mult;
    }
  }
  let airD = 0;
  let aaD = 0;
  for (const { nationId, force } of defending) {
    const mult = combatMultiplier(world.nations[nationId]);
    for (const [unitId, count] of entries(force)) {
      airD += UNITS[unitId].air * count * mult;
      aaD += UNITS[unitId].antiAir * count * mult;
    }
  }
  const airSuperiority = (airA + 1) / (airA + airD + 0.5 * aaD + 1);
  const aaFactor = aaD / (aaD + strikeA * 0.5 + 1);

  let attackPower = 0;
  for (const { nationId, force } of attackers) {
    const mult = combatMultiplier(world.nations[nationId]);
    for (const [unitId, count] of entries(force)) {
      const def = UNITS[unitId];
      const terrainMod = attackModifier(terrain, def.category);
      if (isAirUnit(unitId)) {
        const exposure = def.category === 'drone' ? 1.2 : 1 - def.stealth;
        const penetration = airSuperiority * Math.max(0, 1 - aaFactor * exposure);
        attackPower += def.ground * count * terrainMod * penetration * mult;
      } else {
        attackPower += def.ground * count * terrainMod * MODE_LAND_MOD[mode] * mult;
      }
    }
  }
  let defensePower = 0;
  for (const { nationId, force } of defending) {
    const mult = combatMultiplier(world.nations[nationId]);
    for (const [unitId, count] of entries(force)) {
      const def = UNITS[unitId];
      if (isAirUnit(unitId)) {
        defensePower += def.ground * count * (1 - airSuperiority) * 0.6 * mult;
      } else {
        defensePower += def.defense * count * defenseModifier(terrain, def.category) * mult;
      }
    }
  }
  attackPower *= noise[0];
  defensePower *= noise[1];
  return {
    attackPower,
    defensePower,
    ratio: attackPower / Math.max(defensePower, 0.001),
    airSuperiority,
    aaFactor,
  };
}

function validateForce(
  world: World,
  attackerId: string,
  territoryId: string,
  force: Inventory,
): string | null {
  const attacker = world.nations[attackerId];
  const territory = world.territories[territoryId];
  if (!attacker?.alive) return 'الدولة المهاجمة خارج اللعبة.';
  if (!territory) return 'الإقليم غير موجود.';
  if (territory.ownerId === attackerId) return 'هذا الإقليم تحت سيطرتك.';
  if (areAllied(world, attackerId, territory.ownerId)) return 'لا يمكن مهاجمة حليف. انسحب من التحالف أولاً.';
  if (!world.nations[territory.ownerId]?.alive) return 'الإقليم بلا حكومة قائمة.';
  const units = entries(force);
  if (!units.length) return 'اختر وحدات للمعركة.';
  for (const [unitId, count] of units) {
    if (count > (attacker.inventory[unitId] ?? 0)) return `لا تملك هذا العدد من ${UNITS[unitId].name}.`;
  }
  if (attackMode(world, attackerId, territoryId) === 'overseas') {
    const blocked = units.find(([unitId]) => !canDeployOverseas(unitId));
    if (blocked) {
      return `${UNITS[blocked[0]].name} لا تصل: الإقليم ليس على حدودك ولا حدود حليف. استخدم الطيران والكوماندوز فقط.`;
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
): BattlePreview {
  const mode = attackMode(world, attackerId, territoryId);
  const defending = defenders(world, territoryId, attackerId);
  const evaluation = evaluate(
    world,
    [{ nationId: attackerId, force }],
    defending,
    terrainOf(territoryId),
    mode,
    [1, 1],
  );
  const hasOccupier = entries(force).some(([unitId]) => isOccupyingUnit(unitId));
  return {
    mode,
    ratio: evaluation.ratio,
    airSuperiority: evaluation.airSuperiority,
    winChance: hasOccupier ? winChance(evaluation.ratio) : 0,
    defenderForce: merge(defending),
    alliedDefenders: defending.slice(1).map((c) => c.nationId),
  };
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
  world.battles.unshift(battle);
  if (world.battles.length > MAX_BATTLE_LOG) world.battles.length = MAX_BATTLE_LOG;
}

/** The neighbouring territory an assault comes from: the attacker's own, else an ally's. */
function launchPoint(world: World, attackerId: string, territoryId: string): string | null {
  const neighbors = neighborsOf(territoryId);
  const own = neighbors.find((id) => world.territories[id]?.ownerId === attackerId);
  if (own) return own;
  const allies = new Set(alliesOf(world, attackerId));
  return neighbors.find((id) => allies.has(world.territories[id]?.ownerId ?? '')) ?? null;
}

export function declareWar(world: World, attackerId: string, targetId: string): void {
  if (isAtWar(world, attackerId, targetId)) return;
  world.wars.push({ a: attackerId, b: targetId, startTick: world.tick });
  adjustRelation(world, attackerId, targetId, -40);
  for (const allyId of alliesOf(world, targetId)) adjustRelation(world, attackerId, allyId, -15);
  logEvent(
    world,
    'war',
    `${nationName(world, attackerId)} أعلنت الحرب على ${nationName(world, targetId)}.`,
    [attackerId, targetId],
  );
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
      offer.reason = 'سقطت حكومة أحد الطرفين.';
      offer.resolvedTick = world.tick;
      if (offer.buyerId !== loserId) world.nations[offer.buyerId].treasury += offer.total;
    }
  }
  logEvent(
    world,
    'war',
    `سقطت ${loser.name} بالكامل في يد ${nationName(world, victorId)}.`,
    [loserId, victorId],
  );
}

/** Resolves a battle in place. Returns a report, or an error message when the order is invalid. */
export function performAttack(
  world: World,
  attackerId: string,
  territoryId: string,
  force: Inventory,
): BattleReport | string {
  const error = validateForce(world, attackerId, territoryId, force);
  if (error) return error;
  const territory = world.territories[territoryId];
  const defenderId = territory.ownerId;
  const terrain = terrainOf(territoryId);
  const mode = attackMode(world, attackerId, territoryId);
  declareWar(world, attackerId, defenderId);

  const attackers: Contributor[] = [{ nationId: attackerId, force }];
  const defending = defenders(world, territoryId, attackerId);
  for (const ally of defending.slice(1)) adjustRelation(world, attackerId, ally.nationId, -5);
  const evaluation = evaluate(world, attackers, defending, terrain, mode, [
    between(world, 0.9, 1.1),
    between(world, 0.9, 1.1),
  ]);
  const { ratio, airSuperiority, aaFactor } = evaluation;
  const hasOccupier = entries(force).some(([unitId]) => isOccupyingUnit(unitId));
  const attackerWon = ratio > 1;
  let controlDamage = 0;
  if (attackerWon) {
    const damage = clamp(Math.round(18 * Math.sqrt(ratio)), 10, 60);
    controlDamage = hasOccupier ? damage : Math.min(Math.round(damage / 3), territory.control - 1);
    territory.control -= controlDamage;
  }
  const captured = hasOccupier && territory.control <= 0;

  const landAttackLoss = clamp(0.12 / ratio ** 0.7, 0.02, 0.7);
  const landDefenseLoss = clamp(0.12 * ratio ** 0.7 + (attackerWon ? 0.1 : 0), 0.02, 0.95);
  const attackerLosses = applyLosses(world, attackers, (unitId) => {
    const def = UNITS[unitId];
    if (!isAirUnit(unitId)) return landAttackLoss;
    const drone = def.category === 'drone' ? 1.6 : 1;
    return clamp(((1 - airSuperiority) * 0.15 + aaFactor * 0.1) * (1 - def.stealth) * drone, 0.003, 0.6);
  });
  const defenderLosses = applyLosses(world, defending, (unitId) => {
    const def = UNITS[unitId];
    if (def.category === 'airDefense') {
      return clamp(airSuperiority * 0.08 + (captured ? 0.3 : 0), 0, 0.6);
    }
    if (isAirUnit(unitId)) return clamp(airSuperiority * 0.15 * (1 - def.stealth), 0.003, 0.6);
    return landDefenseLoss;
  });

  recordBattle(world, {
    tick: world.tick,
    territoryId,
    fromId: launchPoint(world, attackerId, territoryId),
    attackerId,
    defenderId,
    attackerWon,
    captured,
    controlLeft: Math.max(0, territory.control),
  });

  let eliminated = false;
  const name = territory.name;
  const attackerName = nationName(world, attackerId);
  const defenderName = nationName(world, defenderId);
  if (captured) {
    territory.ownerId = attackerId;
    territory.control = CONTROL_AFTER_CAPTURE;
    territory.gdp *= 0.85;
    invalidateAggregates(world);
    const defender = world.nations[defenderId];
    logEvent(world, 'war', `${attackerName} سيطرت على ${name} بعد معركة مع ${defenderName}.`, [attackerId, defenderId]);
    const remaining = territoriesOf(world, defenderId);
    if (!remaining.length) {
      eliminate(world, defenderId, attackerId);
      eliminated = true;
    } else if (defender.homeId === territoryId) {
      const fallback =
        remaining.filter((t) => t.originalOwnerId === defenderId).sort((a, b) => b.gdp - a.gdp)[0] ??
        remaining[0];
      defender.homeId = fallback.id;
    }
  } else if (!hasOccupier) {
    logEvent(world, 'war', `${attackerName} نفذت ضربات جوية على ${name}.`, [attackerId, defenderId]);
  } else if (attackerWon) {
    logEvent(
      world,
      'war',
      `${attackerName} تتقدم في ${name}؛ سيطرة ${defenderName} تراجعت إلى ${territory.control}٪.`,
      [attackerId, defenderId],
    );
  } else {
    logEvent(world, 'war', `${defenderName} صدّت هجوم ${attackerName} على ${name}.`, [attackerId, defenderId]);
  }

  return {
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
    controlLeft: Math.max(0, territory.control),
    strikeOnly: !hasOccupier,
    alliedDefenders: defending.slice(1).map((c) => c.nationId),
    defenderForce: merge(defending),
    attackerLosses,
    defenderLosses,
    eliminated,
  };
}

export function launchAttack(
  world: World,
  attackerId: string,
  territoryId: string,
  force: Inventory,
): ActionResult<BattleReport> {
  const next = cloneWorld(world);
  const result = performAttack(next, attackerId, territoryId, force);
  if (typeof result === 'string') return { world, ok: false, message: result };
  return { world: next, ok: true, message: next.events[0]?.text ?? '', data: result };
}
