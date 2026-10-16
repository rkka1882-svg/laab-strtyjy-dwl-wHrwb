import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import {
  advanceWeeks,
  createWorld,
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
