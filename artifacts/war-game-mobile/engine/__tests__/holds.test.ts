import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import {
  advanceHold,
  createWorld,
  declareWar,
  heldShare,
  invalidateAggregates,
  isAtWar,
  migrateWorld,
  nationGdp,
  partitionOnCapture,
  settleHolds,
  type CountryInput,
  type World,
} from '../index';

const countries = JSON.parse(
  readFileSync(new URL('../../data/world-map.json', import.meta.url), 'utf8'),
) as CountryInput[];

/** Saudi Arabia (player) and its ally Oman both invade Yemen. */
function jointWar(): World {
  const world = createWorld(countries, { playerId: '682', seed: 5, now: 0 });
  declareWar(world, '682', '887');
  if (!isAtWar(world, '512', '887')) world.wars.push({ a: '512', b: '887', startTick: 0, initiatorId: '682' });
  return world;
}

test('each invader keeps its own share, pushed from its own border', () => {
  const world = jointWar();
  const yemen = world.territories['887'];
  advanceHold(yemen, '682', 20, '682', null);
  advanceHold(yemen, '512', 50, '512', null);
  assert.equal(heldShare(yemen, '682'), 20, 'the stronger ally does not take the player\'s ground');
  assert.equal(heldShare(yemen, '512'), 50);
  assert.equal(yemen.holds?.['512'].from, '512');
  assert.ok(yemen.control <= 30, 'the owner keeps only what nobody holds');
  advanceHold(yemen, '682', -5, '682', null);
  assert.equal(heldShare(yemen, '682'), 15, 'a counterattack takes back the player\'s ground only');
  advanceHold(yemen, '512', 90, '512', null);
  assert.ok(heldShare(yemen, '512') + heldShare(yemen, '682') <= 100.0001, 'shares never exceed the land');
});

test('when the land falls, the largest holder owns it and the partner keeps a paying zone', () => {
  const world = jointWar();
  const yemen = world.territories['887'];
  advanceHold(yemen, '682', 30, '682', null);
  advanceHold(yemen, '512', 60, '512', null);
  const omanBefore = nationGdp(world, '512');
  const winner = partitionOnCapture(world, yemen, '682', (a, b) => isAtWar(world, a, b));
  assert.equal(winner, '512', 'the final blow does not hand the stronger ally\'s land to the player');
  yemen.ownerId = winner;
  assert.equal(yemen.zones?.['682']?.share, 30, 'the player keeps its 30%');
  invalidateAggregates(world);
  assert.ok(nationGdp(world, '512') > omanBefore);
  const yemenOutput = nationGdp(world, '682');
  yemen.zones = undefined;
  invalidateAggregates(world);
  assert.ok(yemenOutput > nationGdp(world, '682'), 'the zone pays the player its share of the economy');
});

test('a hold without its own assault slowly gives ground back, and peace ends it', () => {
  const world = jointWar();
  const yemen = world.territories['887'];
  advanceHold(yemen, '682', 10, '682', null);
  settleHolds(world, yemen, 3, (a, b) => isAtWar(world, a, b));
  assert.equal(heldShare(yemen, '682'), 7);
  settleHolds(world, yemen, 3, () => false);
  assert.equal(heldShare(yemen, '682'), 0);
  assert.equal(yemen.contestedBy, null);
});

test('saves with a single front become that invader\'s share', () => {
  const world = jointWar();
  const yemen = world.territories['887'];
  yemen.control = 65;
  yemen.contestedBy = '682';
  delete yemen.holds;
  migrateWorld(world);
  assert.equal(heldShare(yemen, '682'), 35);
});
