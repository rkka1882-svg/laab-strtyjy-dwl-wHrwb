import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import {
  advanceWeeks,
  blockadeOn,
  createWorld,
  declareWar,
  gdpTrend,
  migrateWorld,
  placeArmsOffer,
  previewBattle,
  queueProduction,
  sellersOf,
  validateForce,
  type CountryInput,
  type World,
} from '../index';
import { UNIT_IDS, isNavalUnit, survivability } from '../data/units';

const countries = JSON.parse(
  readFileSync(new URL('../../data/world-map.json', import.meta.url), 'utf8'),
) as CountryInput[];

function fresh(playerId = '682'): World {
  return createWorld(countries, { playerId, seed: 7, now: 0 });
}

test('coastal nations start with fleets, landlocked ones without', () => {
  const world = fresh();
  assert.ok((world.nations['840'].inventory.ford ?? 0) > 0, 'US fields supercarriers');
  assert.ok((world.nations['682'].inventory.patrolBoat ?? 0) > 0, 'Saudi Arabia has a navy');
  assert.ok(!Object.keys(world.nations['756'].inventory).some((id) => isNavalUnit(id as never)), 'Switzerland has no ships');
});

test('each shipbuilder sells its own ships; only coastal nations may buy', () => {
  const world = fresh();
  assert.ok(sellersOf(world, 'meko', '682').some((s) => s.nationId === '276'), 'Germany sells MEKO frigates');
  assert.ok(sellersOf(world, 'milgem', '682').some((s) => s.nationId === '792'), 'Turkey sells MILGEM corvettes');
  assert.deepEqual(sellersOf(world, 'meko', '756'), [], 'no seller offers ships to a landlocked buyer');
  assert.equal(placeArmsOffer(world, '756', '276', 'meko', 1, 450).ok, false);
  assert.equal(queueProduction(world, '756', 'patrolBoat', 1).ok, false);
  assert.equal(queueProduction(world, '682', 'patrolBoat', 1).ok, true);
});

test('ships cannot sail to a landlocked territory', () => {
  const world = fresh();
  world.nations['682'].inventory.meko = 2;
  const error = validateForce(world, '682', '756', { meko: 2 }, 'overseas');
  assert.ok(error && /coast|ساحل/.test(error), String(error));
});

test('a defending fleet contests the coast before ships can strike it', () => {
  const world = fresh('840');
  const force = { arleighBurke: 10 };
  const contested = previewBattle(world, '840', '364', force).ratio;
  for (const id of UNIT_IDS) if (isNavalUnit(id)) delete world.nations['364'].inventory[id];
  const open = previewBattle(world, '840', '364', force).ratio;
  assert.ok(open > contested, `${open} > ${contested}`);
});

test('stealth and armour make top weapons hard to kill', () => {
  assert.equal(survivability('f35'), 5);
  assert.ok(survivability('f35') > survivability('f16'));
  assert.equal(survivability('shahed'), 1);
  assert.ok(survivability('virginia') > survivability('kilo'));
  assert.ok(survivability('ford') > survivability('patrolBoat'));
});

test('the economy trend tracks weekly GDP', () => {
  let world = fresh();
  assert.equal(gdpTrend(world, '682').weekly, null);
  world = advanceWeeks(world, 3, 0);
  const trend = gdpTrend(world, '682');
  assert.equal(trend.history.length, 3);
  assert.equal(typeof trend.weekly, 'number');
  assert.equal(typeof trend.outlook, 'number');
});

test('older saves receive their starting fleets once', () => {
  const world = fresh();
  for (const nation of Object.values(world.nations)) {
    for (const id of UNIT_IDS) if (isNavalUnit(id)) delete nation.inventory[id];
  }
  delete world.naviesSeeded;
  migrateWorld(world);
  assert.ok((world.nations['682'].inventory.patrolBoat ?? 0) > 0);
  const boats = world.nations['682'].inventory.patrolBoat;
  migrateWorld(world);
  assert.equal(world.nations['682'].inventory.patrolBoat, boats);
});

/** Iran with only the fleet given, so each test controls who is at sea. */
function iranWithFleet(fleet: Record<string, number>): World {
  const world = fresh('840');
  for (const id of UNIT_IDS) if (isNavalUnit(id)) delete world.nations['364'].inventory[id];
  Object.assign(world.nations['364'].inventory, fleet);
  return world;
}

test('coastal boats are a weak fleet far from home; frigates hold up overseas', () => {
  const world = iranWithFleet({ meko: 10 });
  // About the same raw naval strength in each force.
  const boats = previewBattle(world, '840', '364', { patrolBoat: 200 }).seaControl;
  const frigates = previewBattle(world, '840', '364', { meko: 23 }).seaControl;
  assert.ok(frigates > boats * 1.5, `frigates ${frigates} vs boats ${boats}`);
});

test('coastal boats defend their home coast better than they would elsewhere', () => {
  const force = { fremm: 20 };
  const home = previewBattle(iranWithFleet({ patrolBoat: 200 }), '840', '364', force).seaControl;
  const sameStrengthFrigates = previewBattle(iranWithFleet({ meko: 23 }), '840', '364', force).seaControl;
  assert.ok(home < sameStrengthFrigates, `the US holds less sea against home boats (${home}) than equal frigates (${sameStrengthFrigates})`);
});

test('submarines are deadlier against a fleet without anti-submarine escorts', () => {
  const subs = { virginia: 10 };
  // Equal naval strength: destroyers barely hunt submarines, frigates are built for it.
  const vsDestroyers = previewBattle(iranWithFleet({ type055: 10 }), '840', '364', subs).seaControl;
  const vsEscorts = previewBattle(iranWithFleet({ fremm: 15 }), '840', '364', subs).seaControl;
  assert.ok(vsDestroyers > vsEscorts, `${vsDestroyers} > ${vsEscorts}`);
});

test('destroyers shield a fleet from enemy air power', () => {
  const world = iranWithFleet({ meko: 15 });
  world.nations['364'].inventory.su35 = 400;
  const destroyers = previewBattle(world, '840', '364', { type055: 10 }).seaControl;
  const frigates = previewBattle(world, '840', '364', { fremm: 15 }).seaControl;
  assert.ok(destroyers > frigates, `${destroyers} > ${frigates}`);
});

test('a far-off enemy cannot blockade a coast with missile boats alone', () => {
  const world = iranWithFleet({ patrolBoat: 20 });
  for (const id of UNIT_IDS) if (isNavalUnit(id)) delete world.nations['840'].inventory[id];
  world.nations['840'].inventory.patrolBoat = 300;
  declareWar(world, '840', '364');
  assert.equal(blockadeOn(world, '364'), 0, 'boats on the other side of the world do not close Iran');
  world.nations['840'].inventory = { ...world.nations['840'].inventory, patrolBoat: 0, arleighBurke: 60 };
  assert.ok(blockadeOn(world, '364') > 0.5, 'a blue-water fleet does');
});
