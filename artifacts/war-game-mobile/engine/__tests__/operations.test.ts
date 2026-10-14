import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import {
  advanceOperations, createWorld, migrateWorld, militaryPower, operationWeeks,
  previewBattle, startOperation, withdrawOperation, economyTick, type CountryInput, type World,
} from '../index';

const countries = JSON.parse(readFileSync(new URL('../../data/world-map.json', import.meta.url), 'utf8')) as CountryInput[];
function setup(): World {
  const world = createWorld(countries, { playerId: '682', seed: 42, now: 0 });
  world.alliances = [];
  world.wars = [];
  world.nations['682'].inventory = { infantry: 20000 };
  world.nations['887'].inventory = { infantry: 8000 };
  world.nations['682'].techLevel = world.nations['887'].techLevel = 1;
  return world;
}
function round(world: World): void { world.tick += 1; advanceOperations(world); }

test('estimates depend on deployed strength; peer conflicts take years while overwhelming assaults can take a week', () => {
  assert.ok(operationWeeks(1.05, true) >= 90);
  assert.equal(operationWeeks(100, true), 1);
  assert.ok(operationWeeks(2, true) > operationWeeks(8, true));
  assert.ok(operationWeeks(1, false) < operationWeeks(1, true));
});

test('launch queues a saved operation without instantaneous damage or victory', () => {
  const original = setup();
  const strength = militaryPower(original, '887');
  const result = startOperation(original, '682', '887', { infantry: 20000 });
  assert.ok(result.ok, result.message);
  assert.equal(original.operations.length, 0);
  assert.equal(result.data!.status, 'active');
  assert.equal(result.data!.report, undefined);
  assert.equal(result.world.battles.length, 0);
  assert.equal(militaryPower(result.world, '887'), strength);
  assert.equal(result.world.territories['887'].ownerId, '887');
  const restored = migrateWorld(JSON.parse(JSON.stringify(result.world)));
  assert.equal(restored.operations[0].status, 'active');
  assert.equal(startOperation(restored, '682', '887', { infantry: 100 }).ok, false, 'deployed force cannot be reused concurrently');
});

test('weekly losses decrease real enemy stock and deployed survivors; cumulative report matches inventory losses', () => {
  const result = startOperation(setup(), '682', '887', { infantry: 20000 });
  assert.ok(result.ok, result.message);
  const world = result.world;
  const before = militaryPower(world, '887');
  round(world);
  assert.ok(militaryPower(world, '887') < before);
  assert.ok(world.operations[0].force.infantry! < 20000);
  assert.ok(world.battles[0].defenderPowerAfter! < world.battles[0].defenderPowerBefore!);
  round(world);
  const op = world.operations[0];
  assert.equal(op.report!.attackerLosses.infantry, 20000 - world.nations['682'].inventory.infantry!);
  assert.equal(op.report!.defenderLosses.infantry, 8000 - world.nations['887'].inventory.infantry!);
  assert.equal(op.report!.durationWeeks, undefined, 'no final report before operation ends');
});

test('peer defender resists repeated engagements without immediate capture', () => {
  const world = setup();
  // Normalize deployment against this terrain to a near-peer force ratio.
  for (let i = 0; i < 4; i++) {
    const ratio = previewBattle(world, '682', '887', { infantry: 20000 }).ratio;
    world.nations['887'].inventory.infantry = Math.max(1, Math.round(world.nations['887'].inventory.infantry! * ratio / 1.05));
  }
  const result = startOperation(world, '682', '887', { infantry: 20000 });
  assert.ok(result.ok, result.message);
  assert.ok(result.data!.estimatedWeeks >= 80);
  for (let i = 0; i < 52; i++) round(result.world);
  assert.equal(result.world.operations[0].status, 'active');
  assert.equal(result.world.territories['887'].ownerId, '887');
});

test('an overwhelmingly weak defender falls quickly to occupying forces and only then receives a victory report', () => {
  const world = setup();
  world.nations['887'].inventory = { infantry: 1 };
  const result = startOperation(world, '682', '887', { infantry: 20000 });
  assert.ok(result.ok, result.message);
  assert.equal(result.data!.status, 'active');
  round(result.world);
  const op = result.world.operations[0];
  assert.equal(op.status, 'completed');
  assert.equal(op.report!.captured, true);
  assert.equal(op.report!.durationWeeks, 1);
  assert.equal(result.world.territories['887'].ownerId, '682');
});

test('air strikes finish as raids, not territorial conquest', () => {
  const world = setup();
  world.nations['682'].inventory = { f15: 200 };
  world.nations['887'].inventory = { infantry: 1 };
  const result = startOperation(world, '682', '887', { f15: 200 }, { strategy: 'air' });
  assert.ok(result.ok, result.message);
  for (let i = 0; i < result.data!.estimatedWeeks; i++) round(result.world);
  assert.equal(result.world.operations[0].status, 'completed');
  assert.equal(result.world.operations[0].report!.captured, false);
  assert.equal(result.world.territories['887'].ownerId, '887');
  assert.ok(result.world.territories['887'].control > 0);
});

test('peace and withdrawal stop further damage; old saves migrate without active missions', () => {
  const result = startOperation(setup(), '682', '887', { infantry: 20000 });
  round(result.world);
  const stopped = withdrawOperation(result.world, result.data!.id);
  assert.ok(stopped.ok);
  const strength = militaryPower(stopped.world, '887');
  round(stopped.world);
  assert.equal(militaryPower(stopped.world, '887'), strength);
  assert.equal(stopped.world.operations[0].status, 'cancelled');
  const peace = startOperation(setup(), '682', '887', { infantry: 20000 }).world;
  peace.wars = [];
  round(peace);
  assert.equal(peace.operations[0].status, 'cancelled');
  const legacy = setup();
  delete (legacy as Partial<World>).operations;
  assert.deepEqual(migrateWorld(legacy).operations, []);
});

test('an ongoing assault prevents automatic control recovery; recovery resumes after withdrawal', () => {
  const result = startOperation(setup(), '682', '887', { infantry: 20000 });
  const world = result.world;
  world.territories['887'].control = 60;
  economyTick(world);
  assert.equal(world.territories['887'].control, 60);
  const withdrawn = withdrawOperation(world, result.data!.id).world;
  economyTick(withdrawn);
  assert.ok(withdrawn.territories['887'].control > 60);
});
