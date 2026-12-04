import { OIL, hasCoast } from './data/assets';
import { ALLIANCES_2020, RELATIONS_2020 } from './data/geopolitics';
import { ARSENALS, DEPENDENCIES, NATION_TABLE, NAVIES, TECH_LEVEL_2020, type Supplier } from './data/nations';
import { RESEARCH_2020 } from './data/techs';
import { UNIT_IDS, UNITS, isNavalUnit } from './data/units';
import { countryName, countryNameEn, neighborsOf, registerCountries } from './geography';
import { bi, tr } from './i18n';
import { startingDoctrine } from './corps';
import { pruneHistory } from './housekeeping';
import type {
  ActionResult,
  CountryInput,
  Difficulty,
  EventKind,
  Inventory,
  Nation,
  Territory,
  UnitId,
  World,
} from './types';

const MAX_EVENTS = 300;
/** Share of the defence budget that reaches the war chest; the rest pays salaries and operations. */
export const PROCUREMENT_SHARE = 0.4;
/** Occupied land yields less while the population resists. */
export const OCCUPIED_YIELD = 0.6;
/** The player's starting treasury multiplier per difficulty. */
export const STARTING_CHEST: Record<Difficulty, number> = { easy: 2, normal: 1, hard: 0.6 };

export function cloneWorld(world: World): World {
  return JSON.parse(JSON.stringify(world)) as World;
}

export function createWorld(
  countries: CountryInput[],
  options: {
    playerId?: string | null;
    /** The name the player gave their nation. */
    playerName?: string;
    seed?: number;
    now?: number;
    difficulty?: Difficulty;
  } = {},
): World {
  registerCountries(countries);
  const territories: Record<string, Territory> = {};
  const nations: Record<string, Nation> = {};

  for (const country of countries) {
    const row = NATION_TABLE[country.id];
    const ownerId = DEPENDENCIES[country.id] ?? country.id;
    territories[country.id] = {
      id: country.id,
      name: country.name,
      ownerId,
      originalOwnerId: ownerId,
      gdp: (row?.[0] ?? 0.5) * 1000,
      population: row?.[1] ?? 0.1,
      control: 100,
      airport: 0,
      port: 0,
      extraction: 0,
      mining: 0,
      reserves: OIL[country.id]?.[1] ?? 0,
      output: OIL[country.id]?.[0] ?? 0,
    };
  }

  for (const country of countries) {
    if (DEPENDENCIES[country.id]) continue;
    const [gdpB, popM, milPct, growthPct, personnelK, supplier] =
      NATION_TABLE[country.id] ?? [0.5, 0.1, 0, 2, null, 'W'];
    const milShare = Math.max(0.002, milPct / 100);
    const makers: Partial<Record<UnitId, number>> = {};
    for (const unitId of UNIT_IDS) {
      const capacity = UNITS[unitId].makers[country.id];
      if (capacity) makers[unitId] = capacity;
    }
    const totalGdp = Object.values(territories)
      .filter((territory) => territory.ownerId === country.id)
      .reduce((sum, territory) => sum + territory.gdp, 0);
    nations[country.id] = {
      id: country.id,
      name: country.name,
      alive: true,
      homeId: country.id,
      treasury: Math.round((totalGdp * milShare * PROCUREMENT_SHARE) / 2),
      milShare,
      growth: growthPct / 100,
      techLevel: TECH_LEVEL_2020[country.id] ?? 1,
      inventory: {
        ...(ARSENALS[country.id] ?? generateArsenal(gdpB, popM, milPct, personnelK, supplier)),
        ...startingNavy(country.id),
      },
      orders: [],
      makers,
      research: (RESEARCH_2020[country.id] ?? []).map((project) => ({ ...project })),
      completedTechs: [],
      intelPartners: [],
      camp: supplier,
      doctrine: startingDoctrine(country.id),
    };
  }

  const world: World = {
    version: 2,
    campaignId: `c${options.seed ?? 20200101}-${options.now ?? Date.now()}`,
    tick: 0,
    rngState: options.seed ?? 20200101,
    playerId: options.playerId ?? null,
    nations,
    territories,
    alliances: ALLIANCES_2020.map((alliance) => ({
      ...alliance,
      members: alliance.members.filter((id) => nations[id]),
    })),
    relations: {},
    wars: [],
    battles: [],
    operations: [],
    repairClaims: [],
    offers: [],
    proposals: [],
    events: [],
    carriersSeeded: true,
    winnerId: null,
    oilPrice: 62,
    clock: 'realtime',
    difficulty: options.difficulty ?? 'normal',
    lastTickAt: options.now ?? Date.now(),
    nextId: 1,
    naviesSeeded: true,
  };

  for (const alliance of world.alliances) {
    for (const a of alliance.members) {
      for (const b of alliance.members) {
        if (a < b) world.relations[relationKey(a, b)] = 50;
      }
    }
  }
  for (const [a, b, value] of RELATIONS_2020) {
    if (nations[a] && nations[b]) world.relations[relationKey(a, b)] = value;
  }
  const player = world.playerId ? nations[world.playerId] : undefined;
  if (player) {
    player.treasury *= STARTING_CHEST[world.difficulty];
    const name = cleanNationName(options.playerName ?? '');
    if (name) player.customName = name;
  }
  return world;
}

function generateArsenal(
  gdpB: number,
  popM: number,
  milPct: number,
  personnelK: number | null,
  supplier: Supplier,
): Inventory {
  const budgetB = (gdpB * milPct) / 100;
  const personnel = personnelK != null ? personnelK * 1000 : popM * 1e6 * 0.0005;
  const tanks = Math.min(1500, budgetB * 12);
  const fighters = Math.min(300, budgetB * 3.5);
  const drones = Math.min(60, budgetB * 2);
  const split: Record<Supplier, Inventory> = {
    W: { leopard2: tanks * 0.25, mbtOld: tanks * 0.75, f16: fighters * 0.6, jetOld: fighters * 0.4, tb2: drones },
    E: { t90: tanks * 0.15, mbtOld: tanks * 0.85, mig29: fighters * 0.35, su35: fighters * 0.1, jetOld: fighters * 0.55, wingLoong: drones },
    C: { mbtOld: tanks, j10: fighters * 0.3, jetOld: fighters * 0.7, wingLoong: drones },
    M: { mbtOld: tanks, f16: fighters * 0.2, mig29: fighters * 0.2, jetOld: fighters * 0.6, wingLoong: drones },
  };
  const raw: Inventory = {
    infantry: personnel * 0.7,
    heavyInfantry: personnel * 0.2,
    commando: personnel * 0.04,
    mortar: personnel / 150,
    artillery: Math.min(2000, budgetB * 10),
    samOld: Math.min(40, budgetB * 0.8),
    ...split[supplier],
  };
  const inventory: Inventory = {};
  for (const [unitId, count] of Object.entries(raw) as [UnitId, number][]) {
    const rounded = Math.round(count);
    if (rounded > 0) inventory[unitId] = rounded;
  }
  return inventory;
}

/** The fleet a nation starts with: the 2020 table, or for other coastal nations a budget-sized one. */
export function startingNavy(countryId: string): Inventory {
  if (NAVIES[countryId]) return { ...NAVIES[countryId] };
  if (!hasCoast(countryId)) return {};
  const [gdpB, , milPct, , , supplier] = NATION_TABLE[countryId] ?? [0.5, 0.1, 0, 2, null, 'W'];
  const budgetB = (gdpB * milPct) / 100;
  const frigate: Record<Supplier, UnitId> = { W: 'meko', E: 'gorshkov', C: 'type054a', M: 'milgem' };
  const raw: Inventory = {
    patrolBoat: Math.min(60, budgetB * 3),
    [frigate[supplier]]: budgetB >= 2 ? Math.min(12, budgetB * 0.4) : 0,
  };
  const navy: Inventory = {};
  for (const [unitId, count] of Object.entries(raw) as [UnitId, number][]) {
    const rounded = Math.round(count);
    if (rounded > 0) navy[unitId] = rounded;
  }
  return navy;
}

/** Whether the nation holds any coastline, and so can buy, build and base warships. */
export function nationHasCoast(world: World, nationId: string): boolean {
  return totals(world).coastal.has(nationId);
}

/** Records the nation's GDP for the week; the panel reads the trend from it. */
export function recordGdp(world: World): void {
  for (const nation of Object.values(world.nations)) {
    if (!nation.alive) continue;
    const history = (nation.gdpHistory ??= []);
    history.push(Math.round(nationGdp(world, nation.id)));
    if (history.length > GDP_HISTORY_WEEKS) history.splice(0, history.length - GDP_HISTORY_WEEKS);
  }
}

/** A year of weekly GDP readings plus the week before it. */
export const GDP_HISTORY_WEEKS = 53;

/** Fills fields added after a save was written, so older campaigns keep loading. */
export function migrateWorld(world: World): World {
  world.operations ??= [];
  world.battles ??= [];
  for (const [index, battle] of world.battles.entries()) {
    battle.id ??= `saved-${battle.tick}-${battle.territoryId}-${battle.attackerId}-${index}`;
    battle.strategy ??= 'standard';
    battle.air ??= false;
    battle.attackingAircraft ??= 0;
    battle.defendingFighters ??= 0;
    battle.defendingAirDefense ??= 0;
    battle.armor ??= false;
    battle.target ??= 'front';
    battle.civilians ??= 0;
    battle.damage ??= 0;
  }
  // Built-in blocs and treaties carry both languages; refresh names from older saves.
  for (const alliance of world.alliances ?? []) {
    const known = ALLIANCES_2020.find((row) => row.id === alliance.id);
    if (known) alliance.name = known.name;
  }
  world.repairClaims ??= [];
  for (const war of world.wars) {
    war.initiatorId ??= war.a;
    // Wars already running when a save is loaded are not declared all over again.
    war.angered ??= true;
  }
  world.campaignId ??= `c${world.rngState}`;
  world.oilPrice ??= 62;
  // Older saves could carry a treasury in the red; it now floors at zero.
  for (const nation of Object.values(world.nations)) nation.treasury = Math.max(0, nation.treasury ?? 0);
  // Older saves kept every finished deal, battle and operation; drop what is no longer needed.
  pruneHistory(world);
  for (const territory of Object.values(world.territories)) {
    // Older saves kept a single front; it becomes the invader's own share of the land.
    if (!territory.holds && territory.contestedBy && territory.control < 100) {
      territory.holds = { [territory.contestedBy]: { share: 100 - territory.control, from: territory.frontFrom ?? null, pin: territory.frontPin ?? null } };
    }
    territory.airport ??= 0;
    territory.port ??= 0;
    territory.extraction ??= 0;
    territory.mining ??= 0;
    territory.reserves ??= OIL[territory.id]?.[1] ?? 0;
    territory.output ??= OIL[territory.id]?.[0] ?? 0;
  }
  // Saves from before the navy update: hand each surviving nation its starting fleet once.
  if (!world.naviesSeeded) {
    for (const nation of Object.values(world.nations)) {
      if (!nation.alive || Object.keys(nation.inventory).some((id) => isNavalUnit(id as UnitId))) continue;
      if (!nationHasCoast(world, nation.id)) continue;
      for (const [unitId, count] of Object.entries(startingNavy(nation.homeId)) as [UnitId, number][]) {
        addUnits(nation.inventory, unitId, count);
      }
    }
    for (const nation of Object.values(world.nations)) {
      for (const unitId of UNIT_IDS) {
        const capacity = UNITS[unitId].makers[nation.homeId];
        if (capacity && isNavalUnit(unitId) && !nation.makers[unitId]) nation.makers[unitId] = capacity;
      }
    }
    world.naviesSeeded = true;
  }
  // Saves from before the carrier update: the US carried eleven Fords and China two Fujians;
  // they become the real Nimitz and Liaoning fleets, and the other carrier nations get theirs.
  if (!world.carriersSeeded) {
    const us = world.nations['840'];
    if (us?.alive && (us.inventory.ford ?? 0) > 1 && !us.inventory.nimitz) {
      us.inventory.nimitz = us.inventory.ford! - 1;
      us.inventory.ford = 1;
    }
    const china = world.nations['156'];
    if (china?.alive && china.inventory.fujian === 2 && !china.inventory.kuznetsov) {
      delete china.inventory.fujian;
      china.inventory.kuznetsov = 2;
    }
    for (const nation of Object.values(world.nations)) {
      if (!nation.alive || !NAVIES[nation.homeId] || !nationHasCoast(world, nation.id)) continue;
      for (const [unitId, count] of Object.entries(NAVIES[nation.homeId]) as [UnitId, number][]) {
        if (UNITS[unitId].category === 'carrier' && !nation.inventory[unitId]) addUnits(nation.inventory, unitId, count);
      }
      for (const unitId of UNIT_IDS) {
        const capacity = UNITS[unitId].makers[nation.homeId];
        if (capacity && isNavalUnit(unitId) && !nation.makers[unitId]) nation.makers[unitId] = capacity;
      }
    }
    world.carriersSeeded = true;
  }
  return world;
}

export function relationKey(a: string, b: string): string {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

export function getRelation(world: World, a: string, b: string): number {
  if (a === b) return 100;
  return world.relations[relationKey(a, b)] ?? 0;
}

export function adjustRelation(world: World, a: string, b: string, delta: number): void {
  if (a === b) return;
  const key = relationKey(a, b);
  const next = Math.max(-100, Math.min(100, (world.relations[key] ?? 0) + delta));
  if (Math.abs(next) < 0.5) delete world.relations[key];
  else world.relations[key] = Math.round(next * 10) / 10;
}

export function isAtWar(world: World, a: string, b: string): boolean {
  return world.wars.some(
    (war) => (war.a === a && war.b === b) || (war.a === b && war.b === a),
  );
}

export function enemiesOf(world: World, id: string): string[] {
  return world.wars.flatMap((war) =>
    war.a === id ? [war.b] : war.b === id ? [war.a] : [],
  );
}

export function alliancesOf(world: World, id: string) {
  return world.alliances.filter((alliance) => alliance.members.includes(id));
}

export function alliesOf(world: World, id: string): string[] {
  const allies = new Set<string>();
  for (const alliance of alliancesOf(world, id)) {
    for (const member of alliance.members) {
      if (member !== id && world.nations[member]?.alive) allies.add(member);
    }
  }
  return [...allies];
}

export function areAllied(world: World, a: string, b: string): boolean {
  return alliancesOf(world, a).some((alliance) => alliance.members.includes(b));
}

/**
 * Territories per owner, built once per world and dropped by `invalidateAggregates` (ownership
 * only changes on capture or cession, which call it). The weekly AI asks this hundreds of times;
 * scanning every territory each time was ~8% of a week's simulation.
 */
const owned = new WeakMap<World, { territories: World['territories']; byOwner: Map<string, Territory[]> }>();

export function territoriesOf(world: World, nationId: string): Territory[] {
  let index = owned.get(world);
  // A new territories object (a save loaded, a test rebuilding the map) invalidates the index.
  if (!index || index.territories !== world.territories) {
    index = { territories: world.territories, byOwner: new Map() };
    for (const territory of Object.values(world.territories)) {
      const list = index.byOwner.get(territory.ownerId);
      if (list) list.push(territory);
      else index.byOwner.set(territory.ownerId, [territory]);
    }
    owned.set(world, index);
  }
  // A copy: callers sort and filter the result freely.
  return index.byOwner.get(nationId)?.slice() ?? [];
}

type Aggregates = { gdp: Map<string, number>; population: Map<string, number>; coastal: Set<string> };
const aggregates = new WeakMap<World, Aggregates>();

/** Call after territory GDP, population or ownership changes. */
export function invalidateAggregates(world: World): void {
  aggregates.delete(world);
  owned.delete(world);
}

function totals(world: World): Aggregates {
  let cached = aggregates.get(world);
  if (!cached) {
    cached = { gdp: new Map(), population: new Map(), coastal: new Set() };
    for (const territory of Object.values(world.territories)) {
      if (hasCoast(territory.id)) cached.coastal.add(territory.ownerId);
      const output = territoryYield(territory, world.tick);
      // Partners holding a settled zone take that share of the land's output and people.
      let ownerShare = 1;
      for (const [id, zone] of Object.entries(territory.zones ?? {})) {
        const share = Math.min(ownerShare, zone.share / 100);
        ownerShare -= share;
        cached.gdp.set(id, (cached.gdp.get(id) ?? 0) + output * share);
        cached.population.set(id, (cached.population.get(id) ?? 0) + territory.population * share);
      }
      const owner = territory.ownerId;
      cached.gdp.set(owner, (cached.gdp.get(owner) ?? 0) + output * ownerShare);
      cached.population.set(owner, (cached.population.get(owner) ?? 0) + territory.population * ownerShare);
    }
    aggregates.set(world, cached);
  }
  return cached;
}

/** Weeks for annexed land to be fully absorbed into its conqueror's economy. */
export const INTEGRATION_WEEKS = 26;

/** Share of annexed land's output its conqueror already collects: 60% at capture, 100% once absorbed. */
export function integration(territory: Territory, tick: number): number {
  if (territory.ownerId === territory.originalOwnerId) return 1;
  const weeks = territory.annexedTick === undefined ? 0 : Math.max(0, tick - territory.annexedTick);
  return OCCUPIED_YIELD + (1 - OCCUPIED_YIELD) * Math.min(1, weeks / INTEGRATION_WEEKS);
}

export function territoryYield(territory: Territory, tick = 0): number {
  return territory.gdp * integration(territory, tick);
}

/** Effective GDP in millions of USD, discounting occupied land. */
export function nationGdp(world: World, nationId: string): number {
  return totals(world).gdp.get(nationId) ?? 0;
}

export function nationPopulation(world: World, nationId: string): number {
  return totals(world).population.get(nationId) ?? 0;
}

/** Whether `nationId` holds land touching the territory, directly or via an ally granting basing rights. */
export function landAccess(
  world: World,
  nationId: string,
  territoryId: string,
): 'direct' | 'allied' | 'none' {
  const neighbors = neighborsOf(territoryId);
  const allies = new Set(alliesOf(world, nationId));
  let allied = false;
  for (const neighborId of neighbors) {
    const owner = world.territories[neighborId]?.ownerId;
    if (owner === nationId) return 'direct';
    if (owner && allies.has(owner) && !isAtWar(world, owner, world.territories[territoryId].ownerId)) {
      allied = true;
    }
  }
  return allied ? 'allied' : 'none';
}

export function newId(world: World, prefix: string): string {
  const id = `${prefix}${world.nextId}`;
  world.nextId += 1;
  return id;
}

/**
 * Records an event. Pass the text as a builder (`() => tr(…)`) so it is stored in both
 * languages and the log follows a later language switch.
 */
export function logEvent(
  world: World,
  kind: EventKind,
  text: string | (() => string),
  actors: string[],
): void {
  world.events.unshift({ tick: world.tick, kind, text: typeof text === 'function' ? bi(text) : text, actors });
  if (world.events.length > MAX_EVENTS) world.events.length = MAX_EVENTS;
}

/** Whether a human (the local player, or anyone in an online match) commands this nation. */
export function isHuman(world: World, id: string | null | undefined): boolean {
  return !!id && (id === world.playerId || !!world.humans?.includes(id));
}

/**
 * A nation's name in the current language (its id is its home country's id): the name its
 * commander chose, else the region's fictional name.
 */
export function nationName(world: World, id: string): string {
  return world.nations[id]?.customName || tr(countryName(id), countryNameEn(id));
}

/** A territory's name in the current language; a nation's home region carries the nation's chosen name. */
export function placeName(world: World, territoryId: string): string {
  return world.nations[territoryId]?.customName || tr(countryName(territoryId), countryNameEn(territoryId));
}

export const NATION_NAME_MIN = 2;
export const NATION_NAME_MAX = 24;

/** Trims a commander's chosen nation name to one tidy line; empty when it is unusable. */
export function cleanNationName(raw: string): string {
  const name = raw.replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069␟<>{}]/g, '').replace(/\s+/g, ' ').trim();
  return name.length >= NATION_NAME_MIN ? [...name].slice(0, NATION_NAME_MAX).join('').trim() : '';
}

/** Gives the commander's nation a name of their own (an empty name restores the region's name). */
export function renameNation(world: World, id: string, raw: string): ActionResult {
  const nation = world.nations[id];
  if (!nation) return { world, ok: false, message: tr('الدولة غير موجودة.', 'Unknown nation.') };
  const name = cleanNationName(typeof raw === 'string' ? raw : '');
  if (typeof raw === 'string' && raw.trim() && !name) {
    return { world, ok: false, message: tr(`الاسم قصير جداً (${NATION_NAME_MIN} أحرف على الأقل).`, `The name is too short (at least ${NATION_NAME_MIN} letters).`) };
  }
  if ((nation.customName ?? '') === name) return { world, ok: true, message: tr(`دولتك: ${nationName(world, id)}`, `Your nation: ${nationName(world, id)}`) };
  const next = cloneWorld(world);
  if (name) next.nations[id].customName = name;
  else delete next.nations[id].customName;
  return { world: next, ok: true, message: tr(`دولتك الآن: ${nationName(next, id)}`, `Your nation is now ${nationName(next, id)}`) };
}

export function addUnits(inventory: Inventory, unitId: UnitId, count: number): void {
  const next = (inventory[unitId] ?? 0) + count;
  if (next > 0) inventory[unitId] = next;
  else delete inventory[unitId];
}

export function inventoryValue(inventory: Inventory): number {
  let total = 0;
  for (const [unitId, count] of Object.entries(inventory) as [UnitId, number][]) {
    total += UNITS[unitId].cost * count;
  }
  return total;
}

/** Remaining weeks of a truce between two nations, 0 when none. */
export function truceWeeks(world: World, a: string, b: string): number {
  const truce = (world.truces ?? []).find((t) => (t.a === a && t.b === b) || (t.a === b && t.b === a));
  return truce ? Math.max(0, truce.untilTick - world.tick) : 0;
}
