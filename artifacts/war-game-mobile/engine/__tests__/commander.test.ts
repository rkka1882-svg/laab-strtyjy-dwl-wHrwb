import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import {
  advanceOperations, assessCommand, chooseStrategy, createWorld, haltOperation, migrateWorld, previewBattle,
  setOperationCommander, startOperation, type CountryInput, type Inventory, type World,
} from '../index';
import { estimateAttrition, type AttritionOptions, type FireContributor } from '../attrition';

const countries = JSON.parse(readFileSync(new URL('../../data/world-map.json', import.meta.url), 'utf8')) as CountryInput[];
const options: AttritionOptions = {
  ongoing: true, airSuperiority: 0.5, aaFactor: 0,
  attackerExposure: 1, defenderExposure: 1, suppression: 1,
};
const force = (inventory: Inventory): FireContributor[] => [{
  force: inventory, effectiveness: 1, groundModifier: () => 1,
}];
function setup(): World {
  const world = createWorld(countries, { playerId: '682', seed: 42, now: 0 });
  world.alliances = []; world.wars = [];
  world.nations['682'].inventory = { infantry: 200000 };
  world.nations['887'].inventory = { infantry: 20000 };
  world.nations['682'].techLevel = world.nations['887'].techLevel = 1;
  return world;
}
function round(world: World) { world.tick += 1; advanceOperations(world); }
function forRatio(world: World, target: number) {
  let lo = 1; let hi = 200000;
  for (let i = 0; i < 25; i++) {
    const mid = Math.round((lo + hi) / 2);
    if (previewBattle(world, '682', '887', { infantry: mid }).ratio < target) lo = mid; else hi = mid;
  }
  return hi;
}

test('unarmed opponents cause no aircraft casualties, including actual weekly engagements', () => {
  const expected = estimateAttrition(force({ f15: 100 }), force({ infantry: 20000 }), options);
  assert.equal(expected.attackerLosses.f15, 0);
  const world = setup();
  world.nations['682'].inventory = { f15: 100 };
  const started = startOperation(world, '682', '887', { f15: 100 }, { strategy: 'air' });
  assert.ok(started.ok, started.message);
  round(started.world);
  assert.equal(started.world.nations['682'].inventory.f15, 100);
  assert.equal(started.world.operations[0].report!.attackerLosses.f15 ?? 0, 0);
});

test('air defence and interceptors inflict real air losses; infantry cannot kill parked defending aircraft', () => {
  const helpless = estimateAttrition(force({ f15: 100 }), force({ infantry: 20000 }), options);
  const defended = estimateAttrition(force({ f15: 100 }), force({ infantry: 20000, patriot: 20, f16: 30 }), options);
  assert.ok(defended.attackerLosses.f15! > helpless.attackerLosses.f15!);
  const groundOnly = estimateAttrition(force({ infantry: 50000 }), force({ infantry: 5000, f16: 100 }), options);
  assert.equal(groundOnly.defenderLosses.f16, 0);
});

test('a tiny defender cannot inflict a minimum percentage on an enormous attacking army', () => {
  const small = estimateAttrition(force({ infantry: 10000 }), force({ infantry: 1 }), options);
  const huge = estimateAttrition(force({ infantry: 200000 }), force({ infantry: 1 }), options);
  assert.ok(huge.attackerLosses.infantry! < 1);
  assert.ok(Math.abs(small.attackerLosses.infantry! - huge.attackerLosses.infantry!) < 1e-8,
    'more targets do not magically multiply the defender’s firepower');
});

test('anti-armour capability matters and empty forces cannot cause casualties', () => {
  const rifles = estimateAttrition(force({ m1a2: 100 }), force({ infantry: 10000 }), options);
  const heavy = estimateAttrition(force({ m1a2: 100 }), force({ heavyInfantry: 10000 }), options);
  assert.ok(heavy.attackerLosses.m1a2! > rifles.attackerLosses.m1a2! * 4);
  const none = estimateAttrition(force({ infantry: 10000, f15: 20 }), [], options);
  assert.ok(Object.values(none.attackerLosses).every((n) => n === 0));
});

test('the local assessment uses the displayed forecast and never mutates the campaign or RNG', () => {
  const world = setup();
  const original = JSON.stringify(world);
  const deployed = { infantry: 20000 };
  const preview = previewBattle(world, '682', '887', deployed);
  const command = assessCommand(world, '682', '887', deployed, {}, { preview });
  assert.equal(command.expectedProgress, preview.forecast.progress);
  assert.equal(command.ratio, preview.ratio);
  assert.equal(chooseStrategy(world, '682', '887', deployed), chooseStrategy(world, '682', '887', deployed));
  assert.equal(JSON.stringify(world), original);
});

test('manual command remains in control; opt-in automatically withdraws an overmatched attack', () => {
  const started = startOperation(setup(), '682', '887', { infantry: 100 });
  assert.ok(started.ok);
  const manual = JSON.parse(JSON.stringify(started.world)) as World;
  round(manual);
  assert.equal(manual.operations[0].status, 'active');
  assert.equal(manual.operations[0].command!.action, 'withdraw', 'advice does not override the player');
  assert.deepEqual(manual.operations[0].report!.command, manual.operations[0].command, 'the assessment is preserved with the battle report');
  const auto = setOperationCommander(started.world, started.data!.id, true);
  assert.ok(auto.ok);
  const inventory = JSON.stringify(auto.world.nations['682'].inventory);
  round(auto.world);
  assert.equal(auto.world.operations[0].status, 'cancelled');
  assert.equal(JSON.stringify(auto.world.nations['682'].inventory), inventory, 'withdrawal does not destroy troops');
  assert.equal(auto.world.battles.length, 0);
});

test('computer-controlled nations also withdraw instead of throwing away hopeless forces', () => {
  const world = setup();
  world.playerId = '840';
  const started = startOperation(world, '682', '887', { infantry: 100 });
  round(started.world);
  assert.equal(started.world.operations[0].status, 'cancelled');
  assert.equal(started.world.operations[0].command!.reason, 'overmatched');
});

test('the commander holds an unfavourable front, resumes after real reinforcement, and respects manual holds', () => {
  const world = setup();
  const deployed = forRatio(world, 0.5);
  const started = startOperation(world, '682', '887', { infantry: deployed });
  const auto = setOperationCommander(started.world, started.data!.id, true).world;
  round(auto);
  assert.equal(auto.operations[0].command!.action, 'hold');
  assert.equal(auto.battles.length, 0);
  auto.operations[0].force.infantry = 150000; // Actual available national troops, not invented by the commander.
  round(auto);
  assert.equal(auto.operations[0].command!.action, 'advance');
  assert.equal(auto.battles.length, 1);
  const frozen = haltOperation(auto, auto.operations[0].id, true).world;
  const before = JSON.stringify(frozen.nations['682'].inventory);
  for (let i = 0; i < 6; i++) round(frozen);
  assert.equal(JSON.stringify(frozen.nations['682'].inventory), before);
  assert.equal(frozen.operations[0].status, 'active');
});

test('a commander-held front is reviewed and eventually withdrawn, not frozen forever', () => {
  const world = setup();
  const started = startOperation(world, '682', '887', { infantry: forRatio(world, 0.5) });
  const auto = setOperationCommander(started.world, started.data!.id, true).world;
  for (let i = 0; i < 5; i++) round(auto);
  assert.equal(auto.operations[0].status, 'cancelled');
  assert.equal(auto.battles.length, 0);
});

test('troops deployed abroad are not duplicated as a home garrison', () => {
  const world = setup();
  const before = previewBattle(world, '887', '682', { infantry: 10000 }).defenderForce.infantry!;
  const started = startOperation(world, '682', '368', { infantry: 180000 });
  assert.ok(started.ok, started.message);
  const after = previewBattle(started.world, '887', '682', { infantry: 10000 }).defenderForce.infantry!;
  assert.ok(after <= before * 0.11);
});

test('older saved operations acquire a valid local assessment without requiring a new campaign', () => {
  const started = startOperation(setup(), '682', '887', { infantry: 20000 });
  const saved = JSON.parse(JSON.stringify(started.world)) as World;
  delete saved.operations[0].initialPower;
  const restored = migrateWorld(saved);
  round(restored);
  assert.ok(restored.operations[0].initialPower! > 0);
  assert.ok(restored.operations[0].command);
  assert.equal(restored.operations[0].autoCommand, undefined, 'old saves do not opt the player into automatic withdrawals');
});
