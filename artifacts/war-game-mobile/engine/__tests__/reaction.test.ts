import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import {
  MOBILIZED_PROGRESS, RALLY_WEEKS, TRAINING_WEEKS, battleConditions, createWorld, defenders, mobilizeInPlace, startOperation, trainConscripts,
  type CountryInput, type Inventory, type World,
} from '../index';

const countries = JSON.parse(readFileSync(new URL('../../data/world-map.json', import.meta.url), 'utf8')) as CountryInput[];
function setup(): World {
  const world = createWorld(countries, { playerId: '682', seed: 42, now: 0 });
  world.alliances = [];
  world.wars = [];
  world.nations['682'].inventory = { infantry: 200000, m1a2: 400 };
  world.nations['887'].inventory = { infantry: 40000 };
  return world;
}
const ground = (rows: { force: Inventory }[]) => rows.reduce((n, row) => n + (row.force.infantry ?? 0), 0);

test('an invaded nation rushes its army to the threatened border over the first weeks', () => {
  const started = startOperation(setup(), '682', '887', { infantry: 60000, m1a2: 200 });
  assert.ok(started.ok);
  const world = started.world;
  const first = ground(defenders(world, '887', '682'));
  world.tick += RALLY_WEEKS;
  const rallied = ground(defenders(world, '887', '682'));
  assert.ok(rallied > first * 1.5, `defenders rose from ${first} to ${rallied}`);
});

test('general mobilization floods the front and slows the attacker sharply', () => {
  const world = setup();
  world.wars = [{ a: '682', b: '887', startTick: 0, initiatorId: '682' }];
  const force: Inventory = { infantry: 60000, m1a2: 200 };
  const before = battleConditions(world, '682', '887', force, '682');
  const troops = ground(defenders(world, '887', '682'));
  const raised = mobilizeInPlace(world, world.nations['887']);
  assert.equal(typeof raised, 'number');
  const after = battleConditions(world, '682', '887', force, '682');
  assert.ok(after.list.includes('mobilized'));
  assert.ok(after.progress <= before.progress * MOBILIZED_PROGRESS + 1e-9);
  assert.ok(after.defense > before.defense);
  const firstWave = ground(defenders(world, '887', '682'));
  assert.ok(firstWave > troops, 'a first wave of conscripts reaches the front at once');
  for (let week = 0; week < TRAINING_WEEKS; week += 1) trainConscripts(world.nations['887']);
  assert.ok(!world.nations['887'].draft, 'every conscript finished training');
  assert.ok(ground(defenders(world, '887', '682')) > firstWave * 1.15, 'the trained classes follow over the next weeks');
});
