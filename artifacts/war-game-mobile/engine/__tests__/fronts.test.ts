import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { advanceOperations, battleConditions, capitulate, createWorld, defenders, startOperation, type CountryInput, type World } from '../index';

const countries = JSON.parse(readFileSync(new URL('../../data/world-map.json', import.meta.url), 'utf8')) as CountryInput[];
// Saudi Arabia, Yemen and Oman.
function setup(): World {
  const world = createWorld(countries, { playerId: '682', seed: 42, now: 0 });
  world.alliances = [];
  world.wars = [];
  for (const id of ['682', '887', '512']) {
    world.nations[id].inventory = { infantry: 20000 };
    world.nations[id].techLevel = 1;
  }
  return world;
}

test('a nation attacked at home by a third party presses its own offensive less hard', () => {
  const opened = startOperation(setup(), '887', '682', { infantry: 8000 });
  assert.ok(opened.ok, opened.message);
  const alone = battleConditions(opened.world, '887', '682', { infantry: 8000 }, '887', opened.data!.id);
  assert.ok(!alone.list.includes('pressure'));
  const allyJoins = startOperation(opened.world, '512', '887', { infantry: 10000 });
  assert.ok(allyJoins.ok, allyJoins.message);
  const pressed = battleConditions(allyJoins.world, '887', '682', { infantry: 8000 }, '887', opened.data!.id);
  assert.ok(pressed.list.includes('pressure'));
  assert.ok(pressed.progress < alone.progress, 'the advance slows');
  assert.ok(pressed.attack < alone.attack, 'and loses punch');
});

test('a counteroffensive drives the invader out of the launch territory before crossing its border', () => {
  const world = setup();
  world.nations['682'].inventory = { infantry: 400000 };
  world.territories['682'].holds = { '887': { share: 20, from: '887', pin: null } };
  world.territories['682'].control = 80;
  const opened = startOperation(world, '682', '887', { infantry: 400000 }, { fromId: '682' });
  assert.ok(opened.ok, opened.message);
  const next = opened.world;
  next.tick += 1;
  advanceOperations(next);
  const report = next.operations.find((op) => op.id === opened.data!.id)!.report!;
  assert.ok((report.pushedBack ?? 0) > 0, 'some ground went to clearing the home territory');
  const left = next.territories['682'].holds?.['887']?.share ?? 0;
  assert.ok(left < 20, 'the invader holds less of the home territory');
  assert.ok(next.territories['682'].control > 80, 'and the home territory regains control');
  if (left > 0) assert.equal(next.territories['887'].control, 100, 'no ground is taken across the border while the invader is still inside');
});

test("an army already attacking from a border also defends it against the enemy's counterattack", () => {
  const world = setup();
  world.nations['682'].inventory = { infantry: 200000 };
  const opened = startOperation(world, '682', '887', { infantry: 200000 }, { fromId: '682' });
  assert.ok(opened.ok, opened.message);
  const home = defenders(opened.world, '682', '887')[0].force.infantry ?? 0;
  assert.ok(home >= 200000 * 0.9, `the front army stands on its own border (${home})`);
});

test('a surrender cedes the land the winner already holds instead of handing it back', () => {
  const world = setup();
  world.wars = [{ a: '682', b: '887', startTick: 0 }];
  world.territories['887'].holds = { '682': { share: 60, from: '682', pin: null } };
  world.territories['887'].control = 40;
  world.territories['512'].holds = { '682': { share: 10, from: '682', pin: null } };
  capitulate(world, '887', '682');
  assert.equal(world.territories['887'].ownerId, '682', 'the held territory is annexed');
  assert.ok(!world.territories['887'].holds?.['682']);
});

test('a small foothold stays an occupied zone after a surrender', () => {
  const world = setup();
  world.wars = [{ a: '682', b: '887', startTick: 0 }];
  world.territories['887'].holds = { '682': { share: 10, from: '682', pin: null } };
  world.territories['887'].control = 90;
  capitulate(world, '887', '682');
  assert.equal(world.territories['887'].ownerId, '887');
  assert.equal(world.territories['887'].zones?.['682']?.share, 10, 'the ground taken is kept, not erased');
});
