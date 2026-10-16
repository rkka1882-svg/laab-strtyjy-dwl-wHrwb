import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { createWorld, deliverProduction, queueProduction, setProductionRate, type CountryInput } from '../index';

const countries = JSON.parse(
  readFileSync(new URL('../../data/world-map.json', import.meta.url), 'utf8'),
) as CountryInput[];

test('a prepaid batch counts down into the arsenal even beside a sustained rate on the same line', () => {
  let world = createWorld(countries, { playerId: '682', seed: 7, now: 0 });
  world = setProductionRate(world, '682', 'mortar', 1).world;
  const result = queueProduction(world, '682', 'mortar', 50);
  assert.ok(result.ok, result.message);
  world = result.world;
  const nation = world.nations['682'];
  const batch = nation.orders.find((order) => order.unitId === 'mortar' && !order.rate)!;
  assert.equal(batch.ordered, 50);
  assert.equal(batch.remaining, 50);
  const before = nation.inventory.mortar ?? 0;
  for (let week = 0; week < 4; week += 1) deliverProduction(world, nation);
  const after = nation.orders.find((order) => order.unitId === 'mortar' && !order.rate);
  const arrived = 50 - (after?.remaining ?? 0);
  assert.ok(arrived > 0, 'batch units are delivered');
  assert.ok((nation.inventory.mortar ?? 0) >= before + arrived, 'delivered units land in the arsenal');
});
