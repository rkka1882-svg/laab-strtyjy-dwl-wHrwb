import { CHOKEPOINTS } from './data/assets';
import { CAPITALS } from './data/cities';
import { miningBase } from './data/resources';
import { UNITS, canDeployOverseas, isAirUnit, isOccupyingUnit } from './data/units';
import { neighborsOf, terrainOf } from './geography';
import { combatMultiplier, militaryPower } from './power';
import { between, stochasticRound } from './rng';
import { attackModifier, defenseModifier } from './terrain';
import { offerRepairs } from './repairs';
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

type StrategyDef = {
  name: string;
  description: string;
  /** Multiplier on attacking ground power per unit category. */
  attack: Partial<Record<UnitCategory, number>>;
  airBoost: number;
  controlMult: number;
  attackerLossMult: number;
  defenderLossMult: number;
  /** Share of the defender's terrain advantage that still applies. */
  terrainExposure: number;
};

export const STRATEGIES: Record<Strategy, StrategyDef> = {
  standard: {
    name: 'هجوم متوازن',
    description: 'كل الأسلحة بقوتها المعتادة.',
    attack: {},
    airBoost: 1,
    controlMult: 1,
    attackerLossMult: 1,
    defenderLossMult: 1,
    terrainExposure: 1,
  },
  blitz: {
    name: 'حرب خاطفة',
    description: 'المدرعات والمسيّرات +25٪ وتقدم أسرع، لكن خسائرك أعلى 30٪.',
    attack: { armor: 1.25, drone: 1.25, special: 1.1 },
    airBoost: 1,
    controlMult: 1.35,
    attackerLossMult: 1.3,
    defenderLossMult: 1.1,
    terrainExposure: 1,
  },
  siege: {
    name: 'حصار واستنزاف',
    description: 'المدفعية والهاون +40٪ وخسائرك أقل 30٪، لكن التقدم أبطأ.',
    attack: { artillery: 1.4, mortar: 1.4 },
    airBoost: 1,
    controlMult: 0.7,
    attackerLossMult: 0.7,
    defenderLossMult: 1.2,
    terrainExposure: 1,
  },
  air: {
    name: 'ضربات جوية أولاً',
    description: 'الطيران +30٪ وتفوق جوي أسهل، والقوات البرية −20٪.',
    attack: { fighter: 1.3, bomber: 1.3, drone: 1.3, infantry: 0.8, heavyInfantry: 0.8, armor: 0.8, special: 0.8 },
    airBoost: 1.4,
    controlMult: 1,
    attackerLossMult: 0.9,
    defenderLossMult: 1,
    terrainExposure: 1,
  },
  flank: {
    name: 'التفاف',
    description: 'تتجاوز نصف ميزة التضاريس والكمائن عند المدافع، وخسائرك +10٪.',
    attack: { special: 1.15 },
    airBoost: 1,
    controlMult: 1,
    attackerLossMult: 1.1,
    defenderLossMult: 1,
    terrainExposure: 0.5,
  },
};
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
    if (!chosen) return 'نقطة الانطلاق لا تحد الهدف أو ليست تحت سيطرتك أو سيطرة حليف.';
    return { fromId: chosen.id, mode: chosen.mode };
  }
  const best = options[0];
  return best ? { fromId: best.id, mode: best.mode } : { fromId: null, mode: 'overseas' };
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
  strategy: StrategyDef = STRATEGIES.standard,
): Evaluation {
  let airA = 0;
  let strikeA = 0;
  for (const { nationId, force } of attackers) {
    const mult = combatMultiplier(world.nations[nationId]);
    for (const [unitId, count] of entries(force)) {
      const def = UNITS[unitId];
      airA += def.air * count * mult * strategy.airBoost;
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
      const terrainMod = attackModifier(terrain, def.category) * (strategy.attack[def.category] ?? 1);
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
        defensePower += def.defense * count * defenseModifier(terrain, def.category, strategy.terrainExposure) * mult;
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

export function validateForce(
  world: World,
  attackerId: string,
  territoryId: string,
  force: Inventory,
  mode: AttackMode,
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
  if (mode === 'overseas') {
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
  plan: AttackPlan = {},
): BattlePreview {
  const launch = resolveLaunch(world, attackerId, territoryId, plan);
  const mode = typeof launch === 'string' ? attackMode(world, attackerId, territoryId) : launch.mode;
  const defending = defenders(world, territoryId, attackerId);
  const evaluation = evaluate(
    world,
    [{ nationId: attackerId, force }],
    defending,
    terrainOf(territoryId),
    mode,
    [1, 1],
    STRATEGIES[plan.strategy ?? 'standard'],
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
  battle.id ??= `b-${world.tick}-${battle.attackerId}-${battle.territoryId}-${world.rngState}-${world.battles.length}`;
  world.battles.unshift(battle);
  if (world.battles.length > MAX_BATTLE_LOG) world.battles.length = MAX_BATTLE_LOG;
}

export const TARGET_LABELS: Record<StrikeTarget, string> = {
  front: 'الجيش على الجبهة',
  capital: 'العاصمة',
  airport: 'المطارات',
  port: 'الموانئ',
  oil: 'حقول النفط',
  mines: 'المناجم',
};

export const TARGET_HINTS: Record<StrikeTarget, string> = {
  front: 'تدمير قوات العدو والتقدم في أرضه. أضرار اقتصادية محدودة.',
  capital: 'ضربة للعاصمة: انهيار اقتصادي أكبر وتقدم أسرع، لكن ضحايا مدنيين وإدانة دولية.',
  airport: 'يُسقط مستوى من المطارات ويقطع دخل الطيران.',
  port: 'يُسقط مستوى من الموانئ ويعطل الملاحة ورسوم العبور.',
  oil: 'يوقف إنتاج النفط أسابيع ويُسقط مستوى استخراج، ويرفع سعر النفط عالمياً.',
  mines: 'يُسقط مستوى من المناجم ويقطع دخل الذهب والمعادن.',
};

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
    const knock = (key: 'airport' | 'port' | 'mining' | 'extraction', label: string) => {
      const lost = Math.min(territory[key], levels);
      territory[key] -= lost;
      if (key === 'mining') assets.mining = lost;
      else if (key === 'extraction') assets.extraction = lost;
      else assets[key] = lost;
      destroyed = lost ? `${label}: −${lost} مستوى` : label;
    };
    if (battle.target === 'airport') knock('airport', 'المطارات');
    if (battle.target === 'port') knock('port', 'الموانئ');
    if (battle.target === 'mines') knock('mining', 'المناجم');
    if (battle.target === 'oil') {
      knock('extraction', 'حقول النفط');
      territory.outage = Math.max(territory.outage ?? 0, battle.ratio > 3 ? 12 : 8);
      world.oilPrice = Math.min(150, world.oilPrice + 3);
      destroyed = `${destroyed} · توقف الإنتاج ${territory.outage} أسبوع`;
    }
  }

  attacker.treasury -= inventoryValue(battle.force) * 0.01;
  const attackerHome = world.territories[attacker.homeId];
  if (attackerHome) attackerHome.gdp *= 0.9995;
  invalidateAggregates(world);

  const damage = before - territory.gdp;
  if (battle.target === 'capital') {
    for (const nation of Object.values(world.nations)) {
      if (nation.alive && nation.id !== battle.attackerId) adjustRelation(world, battle.attackerId, nation.id, -2);
    }
    const city = CAPITALS[battle.territoryId]?.name ?? territory.name;
    logEvent(
      world,
      'war',
      `${attacker.name} قصفت ${city}: ${civilians.toLocaleString('en-US')} ضحية مدنية وخسائر اقتصادية ${Math.round(damage).toLocaleString('en-US')} مليون $. إدانة دولية واسعة.`,
      [battle.attackerId, territory.ownerId],
    );
  } else if (battle.target !== 'front' && battle.success) {
    logEvent(world, 'war', `${attacker.name} ضربت ${TARGET_LABELS[battle.target]} في ${territory.name} (${destroyed}).`, [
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
  logEvent(
    world,
    'war',
    `${nationName(world, attackerId)} أعلنت الحرب على ${nationName(world, targetId)}.`,
    [attackerId, targetId],
  );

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
      `${joined.length} دولة من حلف ${nationName(world, targetId)} دخلت الحرب دفاعاً عنه.`,
      [attackerId, targetId, ...joined],
    );
  }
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
  plan: AttackPlan = {},
  ongoing = false,
): BattleReport | string {
  const launch = resolveLaunch(world, attackerId, territoryId, plan);
  if (typeof launch === 'string') return launch;
  const { mode, fromId } = launch;
  const error = validateForce(world, attackerId, territoryId, force, mode);
  if (error) return error;
  const strategyKey = plan.strategy ?? 'standard';
  const strategy = STRATEGIES[strategyKey];
  const territory = world.territories[territoryId];
  const defenderId = territory.ownerId;
  const defenderPowerBefore = militaryPower(world, defenderId);
  const terrain = terrainOf(territoryId);
  const alreadyAtWar = isAtWar(world, attackerId, defenderId);
  declareWar(world, attackerId, defenderId);
  if (alreadyAtWar) adjustRelation(world, defenderId, attackerId, -12);

  const attackers: Contributor[] = [{ nationId: attackerId, force }];
  const defending = defenders(world, territoryId, attackerId);
  for (const ally of defending.slice(1)) adjustRelation(world, attackerId, ally.nationId, -5);
  const evaluation = evaluate(
    world,
    attackers,
    defending,
    terrain,
    mode,
    [between(world, 0.9, 1.1), between(world, 0.9, 1.1)],
    strategy,
  );
  const { ratio, airSuperiority, aaFactor } = evaluation;
  const hasOccupier = entries(force).some(([unitId]) => isOccupyingUnit(unitId));
  const attackerWon = ratio > 1;
  let controlDamage = 0;
  if (attackerWon) {
    // A decisive battle still takes several assaults to occupy a territory, leaving
    // defenders time to rally and counterattack instead of ending a front in one blow.
    const damage = ongoing
      ? clamp(100 / Math.max(1, 104 / ratio ** 1.4) * strategy.controlMult, 0.1, 100)
      : clamp(Math.round(18 * Math.sqrt(ratio) * strategy.controlMult), 8, 36);
    controlDamage = hasOccupier ? damage : Math.min(Math.round(damage / 3), territory.control - 1);
    territory.control -= controlDamage;
  }
  const captured = hasOccupier && territory.control <= 0;
  if (attackerWon && hasOccupier && !captured) {
    territory.contestedBy = attackerId;
    territory.frontFrom = fromId;
  }

  const landAttackLoss = ongoing
    ? clamp((0.03 / ratio ** 0.4) * strategy.attackerLossMult, 0.005, 0.3)
    : clamp((0.12 / ratio ** 0.7) * strategy.attackerLossMult, 0.02, 0.7);
  const landDefenseLoss = ongoing
    ? clamp(0.03 * ratio ** 0.4 * strategy.defenderLossMult, 0.005, 0.4)
    : clamp((0.12 * ratio ** 0.7 + (attackerWon ? 0.1 : 0)) * strategy.defenderLossMult, 0.02, 0.95);
  const attackerLosses = applyLosses(world, attackers, (unitId) => {
    const def = UNITS[unitId];
    if (!isAirUnit(unitId)) return landAttackLoss;
    const drone = def.category === 'drone' ? 1.6 : 1;
    return clamp(((1 - airSuperiority) * 0.15 + aaFactor * 0.1) * (1 - def.stealth) * drone * (ongoing ? 0.25 : 1), 0.003, 0.6);
  });
  const defenderLosses = applyLosses(world, defending, (unitId) => {
    const def = UNITS[unitId];
    if (def.category === 'airDefense') {
      return clamp(airSuperiority * (ongoing ? 0.02 : 0.08) + (captured ? 0.3 : 0), 0, 0.6);
    }
    if (isAirUnit(unitId)) return clamp(airSuperiority * (ongoing ? 0.04 : 0.15) * (1 - def.stealth), 0.003, 0.6);
    return landDefenseLoss;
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
    armor: entries(force).some(([unitId]) => UNITS[unitId].category === 'armor'),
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
  const name = territory.name;
  const attackerName = nationName(world, attackerId);
  const defenderName = nationName(world, defenderId);
  if (captured) {
    territory.ownerId = attackerId;
    territory.control = CONTROL_AFTER_CAPTURE;
    territory.contestedBy = null;
    territory.frontFrom = null;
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
    defenderPowerBefore,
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
  plan: AttackPlan = {},
): ActionResult<BattleReport> {
  const next = cloneWorld(world);
  const result = performAttack(next, attackerId, territoryId, force, plan);
  if (typeof result === 'string') return { world, ok: false, message: result };
  return { world: next, ok: true, message: next.events[0]?.text ?? '', data: result };
}
