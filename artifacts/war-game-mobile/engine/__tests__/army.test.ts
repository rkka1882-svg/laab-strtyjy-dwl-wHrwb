import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import {
  advanceWeeks,
  areAllied,
  backlashPreview,
  corpsEdge,
  corpsView,
  createWorld,
  drillBranch,
  formPact,
  getRelation,
  migrateWorld,
  previewBattle,
  rallyTroops,
  setDoctrine,
  startOperation,
  validateForce,
  type CountryInput,
  type World,
} from '../index';
import { UNITS, carrierCover, seaLift } from '../data/units';

const countries = JSON.parse(
  readFileSync(new URL('../../data/world-map.json', import.meta.url), 'utf8'),
) as CountryInput[];

function fresh(playerId = '682'): World {
  return createWorld(countries, { playerId, seed: 7, now: 0 });
}

test('carrier nations field their real 2020 carriers with real air wings', () => {
  const world = fresh();
  assert.equal(world.nations['840'].inventory.nimitz, 10);
  assert.equal(world.nations['840'].inventory.ford, 1);
  assert.equal(world.nations['643'].inventory.kuznetsov, 1);
  assert.equal(world.nations['356'].inventory.vikramaditya, 1);
  assert.equal(world.nations['250'].inventory.charlesDeGaulle, 1);
  assert.equal(UNITS.ford.wing, 65);
  assert.equal(UNITS.juanCarlos.lift, 913);
  assert.equal(UNITS.mistral.vehicles, 13);
});

test('older saves get the real carrier fleets once', () => {
  const world = fresh();
  delete world.carriersSeeded;
  world.nations['840'].inventory = { ...world.nations['840'].inventory, ford: 11 };
  delete world.nations['840'].inventory.nimitz;
  delete world.nations['356'].inventory.vikramaditya;
  const migrated = migrateWorld(JSON.parse(JSON.stringify(world)));
  assert.equal(migrated.nations['840'].inventory.ford, 1);
  assert.equal(migrated.nations['840'].inventory.nimitz, 10);
  assert.equal(migrated.nations['356'].inventory.vikramaditya, 1);
  assert.equal(migrateWorld(migrated).nations['840'].inventory.nimitz, 10, 'seeding happens only once');
});

test('troops and tanks cross the sea only aboard ships with room for them', () => {
  const world = fresh('724');
  const spain = world.nations['724'];
  spain.inventory = { ...spain.inventory, juanCarlos: 1, leopard2: 100, infantry: 5000 };
  // Morocco has no land border with Spain in the game: an overseas landing.
  const target = '504';
  assert.match(String(validateForce(world, '724', target, { infantry: 500 }, 'overseas')), /carry|تحمل/);
  assert.equal(validateForce(world, '724', target, { juanCarlos: 1, infantry: 900, leopard2: 46 }, 'overseas'), null);
  assert.match(String(validateForce(world, '724', target, { juanCarlos: 1, infantry: 900, leopard2: 47 }, 'overseas')), /tanks|دبابة/);
  assert.match(String(validateForce(world, '724', '040', { infantry: 10 }, 'overseas')), /coast|ساحل/);
});

test('fighters on carrier decks fight far away at full strength, land-based ones weaker', () => {
  assert.equal(carrierCover({ f35: 30, queenElizabeth: 1 }), 1);
  assert.ok(Math.abs(carrierCover({ f35: 72, queenElizabeth: 1 }) - 0.5) < 1e-9);
  assert.equal(seaLift({ ford: 2 }).wing, 130);
  const world = fresh('826');
  world.nations['826'].inventory.f35 = 72;
  const withCarriers = previewBattle(world, '826', '032', { f35: 72, queenElizabeth: 2 }).airSuperiority;
  const without = previewBattle(world, '826', '032', { f35: 72 }).airSuperiority;
  assert.ok(withCarriers > without, `${withCarriers} > ${without}`);
});

test('attacking a friend of your ally angers it: it leaves, then arms the victim', () => {
  let world = fresh('643');
  formPact(world, '643', '156');
  const [china] = backlashPreview(world, '643', '408');
  assert.equal(china.nationId, '156');
  assert.equal(china.bond, 'ally');
  assert.ok(china.after < china.relation);
  const before = getRelation(world, '643', '156');
  world = startOperation(world, '643', '408', { infantry: 100000, t90: 300, artillery: 500 }, {}).world;
  world = advanceWeeks(world, 1, 0);
  assert.ok(getRelation(world, '643', '156') <= before - 25, 'the declaration itself costs goodwill');
  world = advanceWeeks(world, 20, 0);
  assert.equal(areAllied(world, '643', '156'), false, 'China walked out of the alliance');
});

test('experience and morale change what the same army achieves', () => {
  const world = fresh('643');
  const force = { infantry: 50000, t90: 200, artillery: 200 };
  const base = previewBattle(world, '643', '804', force).ratio;
  world.nations['643'].corps = {
    land: { xp: 95, morale: 95 }, air: { xp: 95, morale: 95 }, sea: { xp: 95, morale: 95 },
  };
  const elite = previewBattle(world, '643', '804', force).ratio;
  world.nations['643'].corps = {
    land: { xp: 5, morale: 15 }, air: { xp: 5, morale: 15 }, sea: { xp: 5, morale: 15 },
  };
  const broken = previewBattle(world, '643', '804', force).ratio;
  assert.ok(elite > base * 1.2 && broken < base * 0.85, `${broken} < ${base} < ${elite}`);
  assert.ok(corpsEdge({ xp: 100, morale: 100 }) <= 1.4);
});

test('drills, bonuses and doctrine are staff orders with costs and waits', () => {
  const world = fresh('682');
  const xp = corpsView(world.nations['682']).land.xp;
  const drilled = drillBranch(world, '682', 'land');
  assert.ok(drilled.ok, drilled.message);
  assert.ok(drilled.world.nations['682'].corps!.land.xp > xp);
  assert.ok(drilled.world.nations['682'].treasury < world.nations['682'].treasury);
  assert.equal(drillBranch(drilled.world, '682', 'land').ok, false, 'one exercise per eight weeks');

  const rallied = rallyTroops(world, '682');
  assert.ok(rallied.ok, rallied.message);
  assert.ok(rallied.world.nations['682'].corps!.air.morale > 65);

  const changed = setDoctrine(world, '682', 'fortress');
  assert.ok(changed.ok, changed.message);
  assert.equal(changed.world.nations['682'].doctrine, 'fortress');
  assert.equal(setDoctrine(changed.world, '682', 'shock').ok, false, 'the army needs time to adapt');
});

test('battles season the troops who fight them', () => {
  let world = fresh('643');
  const half = Object.fromEntries(Object.entries(world.nations['643'].inventory)
    .filter(([id]) => UNITS[id as keyof typeof UNITS].category !== 'airDefense')
    .map(([id, n]) => [id, Math.floor((n ?? 0) / 2)]));
  world = startOperation(world, '643', '804', half, {}).world;
  const before = corpsView(world.nations['643']).land;
  world = advanceWeeks(world, 6, 0);
  const after = world.nations['643'].corps!.land;
  assert.ok(after.morale > 60, `winning keeps morale up (${after.morale})`);
  assert.ok(after.xp > before.xp - 5, 'combat experience offsets fresh recruits');
});
