import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { NATION_NAMES } from '../data/fiction';
import {
  CATEGORY_LABELS, INTEGRATION_WEEKS, advanceWeeks, TRUCE_WEEKS, UNITS, nationName, say, setLang, terrainOf, advanceOperations, assetIncome, integration, nationAssetIncome, battleConditions, createWorld, haltOperation, proposeTruce, reinforceOperation, truceWeeks, trucesTick, migrateWorld, militaryPower, operationWeeks,
  previewBattle, startOperation, strategyFit, withdrawOperation, economyTick, type CountryInput, type World,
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
  assert.equal(startOperation(restored, '682', '887', { infantry: 100 }).ok, false, 'a second front on the same territory is refused');
});

test('forces committed to open fronts are reserved from new operations', () => {
  const world = setup();
  world.nations['682'].inventory = { infantry: 30000 };
  const first = startOperation(world, '682', '887', { infantry: 12000 });
  assert.ok(first.ok, first.message);
  const overloaded = startOperation(first.world, '682', '368', { infantry: 19000 });
  assert.equal(overloaded.ok, false, 'infantry already tied up in the first front cannot back a second one');
  const second = startOperation(first.world, '682', '368', { infantry: 18000 });
  assert.ok(second.ok, second.message);
  assert.equal(second.data!.status, 'active');
  second.world.tick += 1;
  advanceOperations(second.world);
  const active = second.world.operations.filter((op) => op.status === 'active');
  assert.equal(active.length, 2, 'both fronts keep fighting the weekly engagement without tripping over each other');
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

test('each weekly battle and campaign report records fuel, ammunition, and route readiness', () => {
  const started = startOperation(setup(), '682', '887', { infantry: 20000 });
  assert.ok(started.ok, started.message);
  round(started.world);
  const battle = started.world.battles[0];
  const report = started.world.operations[0].report!;
  assert.ok(battle.logistics);
  assert.ok(report.logistics);
  assert.ok(report.logistics!.attacker.fuel >= 0 && report.logistics!.attacker.fuel <= 1);
  assert.ok(report.logistics!.attacker.ammunition >= 0 && report.logistics!.attacker.ammunition <= 1);
  assert.equal(report.logistics!.attacker.line, 'land');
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

test('reinforcement adds freshly trained units to an existing front without a duplicate', () => {
  const world = setup();
  world.nations['682'].inventory = { infantry: 30000 };
  const started = startOperation(world, '682', '887', { infantry: 10000 });
  assert.ok(started.ok, started.message);
  const opId = started.data!.id;
  const weeksBefore = started.world.operations.find((op) => op.id === opId)!.estimatedWeeks;
  const reinforced = reinforceOperation(started.world, opId, { infantry: 5000 });
  assert.ok(reinforced.ok, reinforced.message);
  const op = reinforced.world.operations.find((row) => row.id === opId)!;
  assert.equal(op.force.infantry, 15000, 'the fresh units join the committed force');
  assert.ok(op.estimatedWeeks < weeksBefore, 'a stronger front promises a shorter campaign');
  const again = reinforceOperation(reinforced.world, opId, { infantry: 5000 });
  assert.ok(again.ok, again.message);
  const over = reinforceOperation(again.world, opId, { infantry: 99999 });
  assert.equal(over.ok, false, 'only free units left at home can reinforce');
  assert.equal(reinforceOperation(again.world, opId, {}).ok, false, 'an empty reinforcement is refused');
  round(again.world);
  assert.ok(again.world.operations.find((row) => row.id === opId)!.report, 'the reinforced front keeps fighting');
  assert.equal(
    again.world.operations.filter((row) => row.territoryId === '887' && row.status === 'active').length,
    1,
    'reinforcement never opens a second front on the same territory',
  );
});

test('one nation can open several fronts at once, up to the cap', () => {
  const world = setup();
  world.nations['368'].inventory = { infantry: 1000 };
  world.nations['368'].techLevel = 1;
  world.nations['784'].inventory = { infantry: 1000 };
  world.nations['784'].techLevel = 1;
  const first = startOperation(world, '682', '887', { infantry: 10000 });
  assert.ok(first.ok, first.message);
  const second = startOperation(first.world, '682', '368', { infantry: 5000 });
  assert.ok(second.ok, second.message);
  assert.equal(second.world.operations.filter((op) => op.status === 'active').length, 2);
  const third = startOperation(second.world, '682', '784', { infantry: 4000 });
  assert.ok(third.ok, third.message);
  const overCap = startOperation(third.world, '682', '634', { infantry: 100 });
  assert.equal(overCap.ok, false, 'no more than three fronts at once');
  const duplicate = startOperation(third.world, '682', '784', { infantry: 100 });
  assert.equal(duplicate.ok, false, 'a duplicate front on the same territory is refused');
  // كل جبهة تتقدم بشكل مستقل
  round(third.world);
  const active = third.world.operations.filter((op) => op.status === 'active');
  assert.ok(active.length >= 2, 'fronts run in parallel');
  assert.ok(active.every((op) => op.report !== undefined), 'each front keeps its own cumulative report');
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

/** Infantry count whose preview ratio against Yemen lands near `target`. */
function forceFor(world: World, target: number): number {
  let lo = 1;
  let hi = 200000;
  for (let i = 0; i < 40; i += 1) {
    const mid = Math.round((lo + hi) / 2);
    if (previewBattle(world, '682', '887', { infantry: mid }).ratio < target) lo = mid; else hi = mid;
  }
  return hi;
}

test('a defender attacked on two fronts cannot hold both with its whole army', () => {
  const world = setup();
  world.nations['682'].inventory = { infantry: 60000 };
  world.territories['512'].ownerId = '887';
  const alone = previewBattle(world, '682', '887', { infantry: 10000 }).ratio;
  const second = startOperation(world, '682', '512', { infantry: 10000 });
  assert.ok(second.ok, second.message);
  const split = previewBattle(second.world, '682', '887', { infantry: 10000 }).ratio;
  assert.ok(split > alone * 1.4, `second front thins the garrison (${alone.toFixed(2)} → ${split.toFixed(2)})`);
});

test('an assault short of parity still gains some ground, and a beaten one is pushed back', () => {
  const world = setup();
  world.nations['682'].inventory = { infantry: 200000 };
  const near = forceFor(world, 0.8);
  const started = startOperation(world, '682', '887', { infantry: near });
  assert.ok(started.ok, started.message);
  round(started.world);
  const after = started.world.territories['887'];
  assert.ok(after.control < 100, 'the line moves even without a decisive win');
  assert.equal(after.contestedBy, '682');
  assert.ok((started.world.battles[0].progress ?? 0) > 0);

  const weak = setup();
  weak.nations['682'].inventory = { infantry: 200000 };
  weak.territories['887'].control = 60;
  weak.territories['887'].holds = { '682': { share: 40 } };
  const feeble = forceFor(weak, 0.3);
  const doomed = startOperation(weak, '682', '887', { infantry: feeble });
  assert.ok(doomed.ok, doomed.message);
  round(doomed.world);
  assert.ok(doomed.world.territories['887'].control > 60, 'the defender counterattacks and retakes ground');
  assert.ok((doomed.world.battles[0].progress ?? 0) < 0);
});

test('plans depend on the ground and the borders', () => {
  const world = setup();
  assert.equal(strategyFit(world, '682', '887', 'blitz'), 'poor', 'no armoured blitz through Yemeni mountains');
  assert.equal(strategyFit(world, '682', '887', 'flank'), 'poor', 'a pincer needs two borders');
  world.territories['512'].ownerId = '682';
  assert.equal(strategyFit(world, '682', '887', 'flank'), 'good', 'bordering from Saudi Arabia and Oman allows a pincer');
  assert.equal(strategyFit(world, '682', '368', 'blitz'), 'poor', 'river crossings slow armour in Iraq');
});

test('battle conditions: combined arms, prepared lines, city fighting and winter', () => {
  const world = setup();
  const combined = battleConditions(world, '682', '887', { infantry: 100, m1a2: 10, artillery: 10 }, '682');
  assert.ok(combined.list.includes('combined') && combined.attack > 1, 'infantry, armour and artillery together hit harder');
  const tanksAlone = battleConditions(world, '682', '887', { m1a2: 10 }, '682');
  assert.ok(tanksAlone.list.includes('unbalanced') && tanksAlone.attack < 1, 'tanks without infantry cannot clear ground');
  assert.ok(combined.list.includes('entrenched'), 'a fresh assault meets prepared defences');

  world.territories['887'].control = 30;
  world.territories['887'].contestedBy = '682';
  const city = battleConditions(world, '682', '887', { infantry: 100 }, '682');
  assert.ok(city.list.includes('urban') && city.progress < 1, 'the last third of a homeland is taken street by street');
  assert.ok(!city.list.includes('entrenched'));

  world.tick = 50; // mid-December
  const winter = battleConditions(world, '682', '643', { infantry: 100 }, null);
  assert.ok(winter.list.includes('winter') && winter.progress < 1, 'a Russian winter slows the advance');
  const desert = battleConditions(world, '682', '887', { infantry: 100 }, '682');
  assert.ok(!desert.list.includes('winter'), 'no snow in Yemen');
});

test('holding the line freezes the front without giving ground back', () => {
  const world = setup();
  world.nations['682'].inventory = { infantry: 200000 };
  const started = startOperation(world, '682', '887', { infantry: 150000 });
  assert.ok(started.ok, started.message);
  round(started.world);
  const taken = started.world.territories['887'].control;
  assert.ok(taken < 100);
  const held = haltOperation(started.world, started.data!.id, true);
  assert.ok(held.ok, held.message);
  const losses = Object.values(held.world.nations['887'].inventory).reduce((n, v) => n + (v ?? 0), 0);
  for (let i = 0; i < 4; i += 1) { round(held.world); economyTick(held.world); }
  assert.equal(held.world.territories['887'].control, taken, 'neither advance nor recovery while holding');
  assert.equal(Object.values(held.world.nations['887'].inventory).reduce((n, v) => n + (v ?? 0), 0), losses, 'no fighting while holding');
});

test('a truce freezes fronts and blocks new assaults until it expires', () => {
  const world = setup();
  world.nations['682'].inventory = { infantry: 30000 };
  world.nations['887'].inventory = { infantry: 40000 };
  const started = startOperation(world, '682', '887', { infantry: 10000 });
  assert.ok(started.ok, started.message);
  const truce = proposeTruce(started.world, '682', '887');
  assert.ok(truce.ok, truce.message);
  const control = truce.world.territories['887'].control;
  round(truce.world);
  assert.equal(truce.world.territories['887'].control, control, 'the front is frozen');
  assert.equal(startOperation(truce.world, '682', '887', { infantry: 100 }).ok, false);
  assert.ok(truceWeeks(truce.world, '682', '887') > 0);
  truce.world.tick += TRUCE_WEEKS;
  trucesTick(truce.world);
  assert.equal(truceWeeks(truce.world, '682', '887'), 0, 'the truce runs out and the war resumes');
});

test('a pinned rally point travels with the assault and sets the front axis', () => {
  const world = setup();
  world.nations['682'].inventory = { infantry: 200000 };
  const pin = { x: 612, y: 301 };
  const started = startOperation(world, '682', '887', { infantry: 150000 }, { fromId: '682', pin });
  assert.ok(started.ok, started.message);
  assert.deepEqual(started.data!.visual.pin, pin);
  round(started.world);
  assert.deepEqual(started.world.battles[0].pin, pin);
  assert.deepEqual(started.world.territories['887'].frontPin, pin, 'the occupied zone advances from the pin');
});

test('conquest annexes the economy: facilities pay the conqueror, the loser takes a shock, output integrates over months', () => {
  const world = setup();
  world.nations['682'].inventory = { infantry: 400000 };
  world.territories['512'].ownerId = '887';
  world.territories['512'].airport = 3;
  world.territories['512'].control = 1;
  world.territories['512'].contestedBy = '682';
  const yemenGdp = world.territories['887'].gdp;
  const assets = assetIncome(world, world.territories['512']).total;
  const before682 = nationAssetIncome(world, '682').total;
  const started = startOperation(world, '682', '512', { infantry: 300000 });
  assert.ok(started.ok, started.message);
  round(started.world);
  const after = started.world;
  assert.equal(after.territories['512'].ownerId, '682', 'Oman taken');
  assert.ok(nationAssetIncome(after, '682').total > before682 + assets * 0.5, 'airports now pay Saudi Arabia');
  assert.ok(after.territories['887'].gdp < yemenGdp, 'the loser\'s remaining economy is shaken');
  const t = after.territories['512'];
  assert.ok(integration(t, after.tick) < 0.7, 'freshly annexed land yields part of its output');
  assert.equal(integration(t, after.tick + INTEGRATION_WEEKS), 1, 'fully absorbed after half a year');
});

test('everything speaks both languages: names, labels and the stored event log', () => {
  const world = setup();
  setLang('ar');
  const started = startOperation(world, '682', '887', { infantry: 5000 });
  assert.ok(started.ok);
  const text = started.world.events[0].text;
  assert.match(say(text), /[؀-ۿ]/, 'Arabic while Arabic is chosen');
  setLang('en');
  assert.doesNotMatch(say(text), /[؀-ۿ]/, 'the same stored event reads in English after switching');
  assert.equal(nationName(started.world, '682'), NATION_NAMES['682'][1]);
  assert.equal(UNITS.infantry.name, 'Infantry');
  assert.equal(CATEGORY_LABELS.armor, 'Armour');
  assert.doesNotMatch(terrainOf('887').label, /[؀-ۿ]/);
  setLang('ar');
  assert.match(UNITS.infantry.name, /[؀-ۿ]/);
  setLang('en');
});

test('two simulated years leave no untranslated text in the event log', () => {
  setLang('en');
  const world = createWorld(countries, { playerId: '682', seed: 7, now: 0 });
  const later = advanceWeeks(world, 104, 0);
  assert.ok(later.events.length > 20);
  for (const event of later.events) {
    assert.doesNotMatch(say(event.text), /[؀-ۿ]/, `English log entry: ${say(event.text)}`);
  }
  setLang('ar');
  for (const event of later.events) {
    if (/[A-Za-z]{4,}/.test(say(event.text).replace(/[A-Z]-?\d+|Type \d+|K2|TB2|MQ-9|S-400|HQ-9|J-\d+|KAAN|F-\d+|B-\d+|H-6|Tu-160|Su-\d+|MiG-\d+|M1A2/g, ''))) {
      assert.fail(`Arabic log entry still has English: ${say(event.text)}`);
    }
  }
  setLang('en');
});
