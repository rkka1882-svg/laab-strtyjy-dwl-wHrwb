import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import {
  advanceWeeks,
  combatMultiplier,
  createWorld,
  declareWar,
  deliverProduction,
  economyTick,
  nationGdp,
  PRODUCTION_TEMPO,
  productionRateCap,
  setProductionRate,
  upkeepEscalation,
  weeklyIncome,
  weeklyUpkeep,
  COMMAND_BUDGET_FACTOR,
  COMMAND_GDP_SHARE,
  WEEKS_PER_YEAR,
  type CountryInput,
  type World,
} from '../index';

const countries = JSON.parse(
  readFileSync(new URL('../../data/world-map.json', import.meta.url), 'utf8'),
) as CountryInput[];

function fresh(playerId = '682'): World {
  return createWorld(countries, { playerId, seed: 11, now: 0 });
}

/** A quiet world: no wars or alliances, so treasury deltas reflect upkeep alone. */
function quiet(world: World): World {
  world.alliances = [];
  world.wars = [];
  return world;
}

test('weekly upkeep combines a fixed GDP share with a per-unit price', () => {
  const world = quiet(fresh());
  const nation = world.nations['682'];
  const upkeep = weeklyUpkeep(world, nation);
  const gdp = nationGdp(world, '682');
  const share = Math.min(COMMAND_GDP_SHARE, nation.milShare * COMMAND_BUDGET_FACTOR);
  assert.ok(Math.abs(upkeep.gdp - (gdp * share) / WEEKS_PER_YEAR) < 1e-6);
  assert.ok(upkeep.gdp <= (gdp * COMMAND_GDP_SHARE) / WEEKS_PER_YEAR + 1e-6, 'the 3% headline is a cap');
  assert.equal(upkeep.total, upkeep.gdp + upkeep.units);
  // Personnel pay sits outside procurement, so infantry alone adds no per-unit upkeep.
  const bare = quiet(fresh());
  bare.nations['682'].inventory = { infantry: 5000 };
  const bareUpkeep = weeklyUpkeep(bare, bare.nations['682']);
  assert.ok(bareUpkeep.units < upkeep.units);
  assert.ok(Math.abs(bareUpkeep.gdp - upkeep.gdp) < 1e-6, 'the GDP share does not depend on the arsenal');
});

test('the per-unit price escalates with the size of the inventory', () => {
  assert.equal(upkeepEscalation({}), 1);
  assert.equal(upkeepEscalation({ infantry: 999 }), 1);
  assert.equal(upkeepEscalation({ infantry: 1000 }), 2);
  assert.equal(upkeepEscalation({ infantry: 2500 }), 3);
  assert.equal(upkeepEscalation({ infantry: 12000 }), 5, 'escalation is capped at 5×');

  const world = quiet(fresh());
  const small = world.nations['682'];
  small.inventory = { m1a2: 100 };
  const smallUnits = weeklyUpkeep(world, small).units;
  const big = world.nations['818'];
  big.inventory = { m1a2: 2100 };
  const bigUnits = weeklyUpkeep(world, big).units;
  // 21× the units at a 3× price lands well above 21× the bill.
  assert.ok(bigUnits > smallUnits * 40, `${bigUnits} vs ${smallUnits}`);
});

test('upkeep is deducted weekly and drains the treasury faster as the army grows', () => {
  const small = quiet(fresh());
  const big = quiet(fresh());
  small.nations['682'].inventory = { m1a2: 100 };
  big.nations['682'].inventory = { m1a2: 2100 };
  small.nations['682'].treasury = 1e9;
  big.nations['682'].treasury = 1e9;
  economyTick(small);
  economyTick(big);
  const income = weeklyIncome(small, small.nations['682']);
  const smallDelta = small.nations['682'].treasury - 1e9;
  const bigDelta = big.nations['682'].treasury - 1e9;
  assert.ok(smallDelta < income, 'upkeep is deducted from the weekly budget');
  assert.ok(bigDelta < smallDelta, 'a bigger arsenal drains the treasury faster');
});

test('an unaffordable week leaves no debt and unmaintains the army, which recovers once it can pay', () => {
  const world = quiet(fresh());
  const nation = world.nations['682'];
  // An arsenal far beyond the shrunken budget: unit upkeep alone outruns the weekly income.
  nation.inventory = { m1a2: 5000 };
  nation.milShare = 0.005;
  nation.treasury = 0;
  const baseline = combatMultiplier(nation);
  economyTick(world);
  assert.equal(nation.unmaintainedWeeks, 1);
  assert.ok(nation.treasury >= 0, 'no debt is taken on to cover command costs');
  assert.ok(combatMultiplier(nation) < baseline, 'unmaintained forces fight worse');

  nation.treasury = 1e9;
  economyTick(world);
  assert.equal(nation.unmaintainedWeeks, 0, 'maintenance resumes once the treasury can pay');
  assert.equal(combatMultiplier(nation), baseline);
});

test('a production line set to a sustained rate delivers N units per week, charged on delivery', () => {
  const world = fresh('792');
  const nation = world.nations['792'];
  const cap = productionRateCap(world, nation, 'tb2');
  assert.ok(Math.abs(cap - (200 * PRODUCTION_TEMPO) / WEEKS_PER_YEAR) < 1e-9, 'TB2 line runs at 200 a year, delivered at wartime tempo');

  const tooFast = setProductionRate(world, '792', 'tb2', 7);
  assert.equal(tooFast.ok, false, 'a rate above the line cap is rejected');

  const set = setProductionRate(world, '792', 'tb2', 2);
  assert.ok(set.ok, set.message);
  const start = nation.inventory.tb2 ?? 0;

  const withRate = advanceWeeks(set.world, 4, 0);
  const control = advanceWeeks(world, 4, 0);
  const order = withRate.nations['792'].orders.find((o) => o.unitId === 'tb2');
  assert.ok(order, 'the sustained order keeps standing after delivering');
  assert.equal(order!.delivered, 8);
  assert.equal((withRate.nations['792'].inventory.tb2 ?? 0) - start, 8, '2 units a week for 4 weeks');
  const paid = 8 * 5;
  const treasuryDiff =
    control.nations['792'].treasury - withRate.nations['792'].treasury;
  assert.ok(Math.abs(treasuryDiff - paid) < 2, `paid about $${paid}M for the 8 drones, got ${treasuryDiff}`);

  const cancelled = setProductionRate(withRate, '792', 'tb2', 0);
  assert.ok(cancelled.ok, cancelled.message);
  assert.ok(!cancelled.world.nations['792'].orders.some((o) => o.unitId === 'tb2' && o.rate));
});

test('sustained production pauses when the treasury cannot cover a unit and resumes when it can', () => {
  const world = fresh('792');
  const nation = world.nations['792'];
  const set = setProductionRate(world, '792', 'tb2', 2);
  assert.ok(set.ok, set.message);
  const next = set.world;
  next.nations['792'].treasury = 3; // less than one 5M drone

  deliverProduction(next, next.nations['792']);
  const order = next.nations['792'].orders.find((o) => o.unitId === 'tb2')!;
  assert.equal(order.delivered, 0);
  assert.equal(order.paused, true);
  assert.equal(next.nations['792'].treasury, 3, 'the skipped week costs nothing');
  assert.ok(
    next.events.some((event) => event.text.includes('توقف إنتاج')),
    'pausing is reported in the event log',
  );

  next.nations['792'].treasury = 1000;
  deliverProduction(next, next.nations['792']);
  assert.equal(order.delivered, 2, 'delivery resumes once the treasury can pay');
  assert.equal(order.paused, false);
  assert.equal(next.nations['792'].treasury, 1000 - 2 * 5);
});

test('a long war never leaves any treasury below zero, even from a broke start', () => {
  const world = fresh();
  for (const nation of Object.values(world.nations)) nation.treasury = nation.id === '682' ? -5000 : nation.treasury;
  declareWar(world, '682', '364');
  const later = advanceWeeks(world, 40);
  for (const nation of Object.values(later.nations)) {
    assert.ok(nation.treasury >= 0, `${nation.id} ended at ${nation.treasury}`);
  }
});
