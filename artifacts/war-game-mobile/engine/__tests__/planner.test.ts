import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import {
  FORCE_PLAN_CAP, FORCE_PLAN_ORDER, FORCE_PLAN_RATIO, categoryFit, createWorld, familyWeights, planForces, previewBattle,
  type CountryInput, type Inventory, type UnitId, type World,
} from '../index';

const countries = JSON.parse(readFileSync(new URL('../../data/world-map.json', import.meta.url), 'utf8')) as CountryInput[];

/** Saudi Arabia (desert) next to Yemen (mountains), with no allies to muddy the numbers. */
function setup(attacker: string, defender: string, army: Inventory, enemy: Inventory): World {
  const world = createWorld(countries, { playerId: attacker, seed: 7, now: 0 });
  world.alliances = [];
  world.wars = [];
  world.nations[attacker].inventory = army;
  world.nations[defender].inventory = enemy;
  world.nations[attacker].techLevel = world.nations[defender].techLevel = 1;
  return world;
}

const pool = (inventory: Inventory) => Object.entries(inventory) as [UnitId, number][];
const ARMY: Inventory = { infantry: 60000, commando: 4000, mbtOld: 900 };

test('each plan is the least force that reaches its ratio, and bigger plans send more', () => {
  const world = setup('682', '887', ARMY, { infantry: 15000 });
  const plans = planForces(world, '682', '887', pool(ARMY), { strategy: 'standard', target: 'front' })!;
  assert.ok(plans);
  let previous = 0;
  for (const key of FORCE_PLAN_ORDER) {
    const plan = plans[key];
    assert.ok(plan.share >= previous - 1e-9, `${key} should not send less than the plan before it`);
    previous = plan.share;
    if (plan.reached) {
      assert.ok(plan.ratio >= FORCE_PLAN_RATIO[key], `${key} reaches ${FORCE_PLAN_RATIO[key]}`);
      // Recheck with the engine directly: the plan's own numbers are the real forecast.
      assert.equal(previewBattle(world, '682', '887', plan.force, { strategy: 'standard', target: 'front' }).ratio, plan.ratio);
    }
    for (const [unitId, n] of Object.entries(plan.force) as [UnitId, number][]) {
      assert.ok(n <= Math.floor((ARMY[unitId] ?? 0) * FORCE_PLAN_CAP), `${key} keeps part of ${unitId} at home`);
    }
  }
  assert.ok(plans.lean.reached);
  assert.ok(plans.lean.share < 0.5, 'a weak neighbour should not need half the army');
  assert.ok(plans.lean.winChance > 0.9);
});

test('the mix follows the ground: commandos lead in the mountains, tanks on open ground', () => {
  const mountains = setup('682', '887', ARMY, { infantry: 40000, mbtOld: 200 });
  assert.ok(categoryFit(mountains, '682', '887', 'standard', 'special') > categoryFit(mountains, '682', '887', 'standard', 'armor'));
  const up = planForces(mountains, '682', '887', pool(ARMY), { strategy: 'standard' })!.lean.force;
  const sent = (force: Inventory, id: UnitId) => (force[id] ?? 0) / (ARMY[id] ?? 1);
  assert.ok(sent(up, 'commando') > sent(up, 'mbtOld'), 'mountains: a larger share of commandos than of tanks');

  const desert = setup('887', '682', ARMY, { infantry: 40000, mbtOld: 200 });
  const weights = familyWeights(desert, '887', '682', 'standard', ['armor', 'special']);
  assert.ok(weights.get('armor')! > weights.get('special')!, 'desert favours armour');
  const down = planForces(desert, '887', '682', pool(ARMY), { strategy: 'standard' })!.lean.force;
  assert.ok(sent(down, 'mbtOld') >= sent(down, 'commando'), 'desert: tanks go in first');
});

test('an army too small for a plan says so and offers everything it may send', () => {
  const world = setup('887', '682', { infantry: 2000 }, { infantry: 200000, mbtOld: 3000 });
  const plans = planForces(world, '887', '682', [['infantry', 2000]], { strategy: 'standard' })!;
  assert.equal(plans.overwhelming.reached, false);
  assert.equal(plans.overwhelming.force.infantry, Math.floor(2000 * FORCE_PLAN_CAP));
  assert.equal(planForces(world, '887', '682', [], {}), null);
});

test('planning is quick enough to run on every weekly render', () => {
  const world = setup('682', '887', ARMY, { infantry: 15000 });
  const started = performance.now();
  for (let i = 0; i < 5; i++) planForces(world, '682', '887', pool(ARMY), { strategy: 'standard' });
  assert.ok((performance.now() - started) / 5 < 60, 'three plans in well under a frame budget on a desktop');
});
