import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import {
  UNITS, advanceWeeks, annualCapacity, cloneWorld, createWorld, declareWar, weekSteps, deliverProduction, placeArmsOffer, queueProduction, resolveOffers,
  sellersOf, setProductionPace, setProductionRate, type CountryInput, type UnitId, type World,
} from '../index';

const countries = JSON.parse(readFileSync(new URL('../../data/world-map.json', import.meta.url), 'utf8')) as CountryInput[];
function setup(): World {
  const world = createWorld(countries, { playerId: '682', seed: 7, now: 0 });
  world.alliances = [];
  world.wars = [];
  world.nations['682'].treasury = 1e7;
  return world;
}

function weeks(world: World, n: number): void {
  for (let i = 0; i < n; i += 1) deliverProduction(world, world.nations['682']);
}

test('an overtime line delivers a batch faster and bills the premium as it delivers', () => {
  const unit: UnitId = 'mortar';
  const queued = queueProduction(setup(), '682', unit, 400);
  assert.ok(queued.ok, queued.message);
  const normal = queued.world;
  const sped = setProductionPace(queueProduction(setup(), '682', unit, 400).world, '682', unit, 4);
  assert.ok(sped.ok, sped.message);
  const before = { normal: normal.nations['682'].inventory[unit] ?? 0, sped: sped.world.nations['682'].inventory[unit] ?? 0 };
  const cash = sped.world.nations['682'].treasury;
  weeks(normal, 2);
  weeks(sped.world, 2);
  const gotNormal = (normal.nations['682'].inventory[unit] ?? 0) - before.normal;
  const gotSped = (sped.world.nations['682'].inventory[unit] ?? 0) - before.sped;
  assert.ok(gotSped >= gotNormal * 3.5, `×4 pace delivers about four times as much (${gotSped} vs ${gotNormal})`);
  assert.ok(sped.world.nations['682'].treasury < cash, 'the rush premium is charged');
});

test('a weekly line may run above nominal capacity at overtime, at a higher unit price', () => {
  const world = setup();
  const nation = world.nations['682'];
  const unit: UnitId = 'infantry';
  const base = annualCapacity(world, nation, unit) / 52;
  assert.equal(setProductionRate(world, '682', unit, base * 2).ok, false);
  const fast = setProductionPace(world, '682', unit, 2).world;
  const line = setProductionRate(fast, '682', unit, base * 2);
  assert.ok(line.ok, line.message);
});

test('a buyer can order more than a seller exports in a year; the rest ships weekly', () => {
  const world = setup();
  const unit = (['fighter', 'tank', 'drone'] as UnitId[]).find((id) => UNITS[id] && sellersOf(world, id, '682').length) ??
    (Object.keys(UNITS) as UnitId[]).find((id) => sellersOf(world, id, '682').some((s) => s.capacity >= 4))!;
  const seller = sellersOf(world, unit, '682').sort((a, b) => b.capacity - a.capacity)[0];
  const quantity = seller.capacity * 3;
  const before = world.nations['682'].inventory[unit] ?? 0;
  const placed = placeArmsOffer(world, '682', seller.nationId, unit, quantity, UNITS[unit].cost * 1.15);
  assert.ok(placed.ok, placed.message);
  const next = placed.world;
  next.tick += 1;
  resolveOffers(next);
  const offer = next.offers.find((o) => o.id === placed.data!.id)!;
  assert.equal(offer.status, 'accepted', offer.reason);
  assert.equal((next.nations['682'].inventory[unit] ?? 0) - before, seller.capacity, 'a year of exports ships at once');
  assert.equal(offer.remaining, quantity - seller.capacity);
  for (let i = 0; i < 20 && offer.remaining; i += 1) { next.tick += 1; resolveOffers(next); }
  assert.equal(offer.remaining, undefined);
  assert.equal((next.nations['682'].inventory[unit] ?? 0) - before, quantity, 'everything paid for arrives');
});

test('a war between buyer and seller stops shipments and refunds the undelivered part', () => {
  const world = setup();
  const offer = { id: 'deal-x', buyerId: '682', sellerId: '840', unitId: 'mbtOld' as UnitId, quantity: 100, total: 1000, status: 'accepted' as const, createdTick: 0, resolvedTick: 0, remaining: 40 };
  world.offers.unshift(offer);
  declareWar(world, '840', '682');
  const cash = world.nations['682'].treasury;
  world.tick += 1;
  resolveOffers(world);
  assert.equal(offer.remaining, undefined);
  assert.ok(Math.abs(world.nations['682'].treasury - cash - 400) < 1e-6, 'refund is 40% of the price');
});

test('a week simulated in slices lands exactly like a week run in one go', () => {
  const base = createWorld(countries, { playerId: '682', seed: 9, now: 0 });
  let whole = base;
  for (let i = 0; i < 6; i += 1) whole = advanceWeeks(whole, 1, 0);
  let sliced = base;
  let yields = 0;
  for (let i = 0; i < 6; i += 1) {
    // As the app does it: a fresh copy each week, then the week's steps one by one.
    sliced = cloneWorld(sliced);
    for (const _ of weekSteps(sliced)) yields += 1;
  }
  sliced.lastTickAt = 0;
  assert.ok(yields > 6 * 5, 'the week really is split into many steps');
  assert.equal(JSON.stringify(sliced), JSON.stringify(whole));
});
