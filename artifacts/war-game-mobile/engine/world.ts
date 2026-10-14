import { ALLIANCES_2020, RELATIONS_2020 } from './data/geopolitics';
import { ARSENALS, DEPENDENCIES, NATION_TABLE, type Supplier } from './data/nations';
import { RESEARCH_2020 } from './data/techs';
import { UNIT_IDS, UNITS } from './data/units';
import { countryName, neighborsOf, registerCountries } from './geography';
import type {
  CountryInput,
  EventKind,
  Inventory,
  Nation,
  Territory,
  UnitId,
  World,
} from './types';

const MAX_EVENTS = 200;
/** Share of the defence budget that reaches the war chest; the rest pays salaries and operations. */
export const PROCUREMENT_SHARE = 0.45;
/** Occupied land yields less while the population resists. */
export const OCCUPIED_YIELD = 0.6;

export function cloneWorld(world: World): World {
  return JSON.parse(JSON.stringify(world)) as World;
}

export function createWorld(
  countries: CountryInput[],
  options: { playerId?: string | null; seed?: number; now?: number } = {},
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
      techLevel: 1,
      inventory:
        ARSENALS[country.id] ??
        generateArsenal(gdpB, popM, milPct, personnelK, supplier),
      orders: [],
      makers,
      research: (RESEARCH_2020[country.id] ?? []).map((project) => ({ ...project })),
      completedTechs: [],
      intelPartners: [],
    };
  }

  const world: World = {
    version: 2,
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
    offers: [],
    proposals: [],
    events: [],
    winnerId: null,
    clock: 'realtime',
    lastTickAt: options.now ?? Date.now(),
    nextId: 1,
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

export function territoriesOf(world: World, nationId: string): Territory[] {
  return Object.values(world.territories).filter(
    (territory) => territory.ownerId === nationId,
  );
}

export function territoryYield(territory: Territory): number {
  return territory.ownerId === territory.originalOwnerId
    ? territory.gdp
    : territory.gdp * OCCUPIED_YIELD;
}

/** Effective GDP in millions of USD, discounting occupied land. */
export function nationGdp(world: World, nationId: string): number {
  let total = 0;
  for (const territory of Object.values(world.territories)) {
    if (territory.ownerId === nationId) total += territoryYield(territory);
  }
  return total;
}

export function nationPopulation(world: World, nationId: string): number {
  let total = 0;
  for (const territory of Object.values(world.territories)) {
    if (territory.ownerId === nationId) total += territory.population;
  }
  return total;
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

export function logEvent(
  world: World,
  kind: EventKind,
  text: string,
  actors: string[],
): void {
  world.events.unshift({ tick: world.tick, kind, text, actors });
  if (world.events.length > MAX_EVENTS) world.events.length = MAX_EVENTS;
}

export function nationName(world: World, id: string): string {
  return world.nations[id]?.name ?? countryName(id);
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
