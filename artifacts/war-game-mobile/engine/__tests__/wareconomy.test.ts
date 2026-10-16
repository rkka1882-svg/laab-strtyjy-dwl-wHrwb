import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import {
  createWorld,
  declareWar,
  endWar,
  exportDecision,
  growthFactors,
  inflationOf,
  invalidateAggregates,
  issueWarBonds,
  nationAssetIncome,
  nationGdp,
  stepWeek,
  type CountryInput,
  type World,
} from '../index';

const countries = JSON.parse(
  readFileSync(new URL('../../data/world-map.json', import.meta.url), 'utf8'),
) as CountryInput[];

function fresh(playerId = '682'): World {
  return createWorld(countries, { playerId, seed: 11, now: 0 });
}

test('declaring war crashes markets; the slump is rebuilt after peace', () => {
  const world = fresh();
  world.tick = 60; // past the 2020 pandemic slump, so recovery is not masked by it
  const before = nationGdp(world, '887');
  declareWar(world, '682', '887');
  const crashed = nationGdp(world, '887');
  assert.ok(crashed < before * 0.975, 'the attacked country loses about 3% at once');
  assert.ok((world.territories['887'].warDamage ?? 0) > 0, 'the loss is booked for reconstruction');
  endWar(world, '682', '887');
  for (let i = 0; i < 26; i += 1) stepWeek(world);
  assert.ok(nationGdp(world, '887') > crashed, 'reconstruction lifts GDP back');
  assert.ok((world.territories['887'].warDamage ?? 0) < before * 0.03 * 0.6, 'most damage is rebuilt within half a year');
});

test("an aggressor is sanctioned by its victim's friends and they refuse to arm it", () => {
  const world = fresh('682');
  declareWar(world, '643', '616');
  stepWeek(world);
  const russia = world.nations['643'];
  assert.ok((russia.sanctions ?? 0) >= 0.05, `sanctions ${russia.sanctions}`);
  // NATO members join the war itself; friends outside the alliance sanction instead.
  assert.ok(russia.sanctionedBy?.includes('392'), 'Japan sanctions the aggressor');
  assert.ok(growthFactors(world, russia).find((row) => row.key === 'sanctions')!.value < 0);
  const decision = exportDecision(world, { buyerId: '643', sellerId: '276', unitId: 'leopard2', quantity: 1, total: 8 });
  assert.equal(decision.accept, false);
});

test('an outgunned coast is blockaded and loses oil and port income', () => {
  const world = fresh('682');
  const income = nationAssetIncome(world, '364').total;
  declareWar(world, '840', '364');
  stepWeek(world);
  const iran = world.nations['364'];
  assert.ok((iran.blockade ?? 0) > 0.5, `blockade ${iran.blockade}`);
  assert.ok(nationAssetIncome(world, '364').total < income * 0.8, 'oil exports are stranded');
  assert.equal(world.nations['840'].blockade ?? 0, 0, 'the US fleet is not blockaded by Iran');
});

test('war pushes inflation up and drags growth', () => {
  const world = fresh('682');
  const peace = inflationOf(world.nations['887']);
  declareWar(world, '682', '887');
  const wars = growthFactors(world, world.nations['887']).find((row) => row.key === 'wars')!;
  assert.ok(wars.value < 0);
  for (let i = 0; i < 12; i += 1) stepWeek(world);
  assert.ok(inflationOf(world.nations['887']) > peace + 0.01);
});

test('war bonds raise cash now, are owed back with interest, and wait between issues', () => {
  let world = fresh('682');
  assert.equal(issueWarBonds(world, '682').ok, false, 'only in wartime');
  declareWar(world, '682', '887');
  const treasury = world.nations['682'].treasury;
  const first = issueWarBonds(world, '682');
  assert.ok(first.ok, first.message);
  world = first.world;
  assert.ok(world.nations['682'].treasury > treasury);
  assert.ok((world.nations['682'].bondDebt ?? 0) > world.nations['682'].treasury - treasury);
  assert.equal(issueWarBonds(world, '682').ok, false, 'cooldown between issues');
});

test('people flee a contested front into a peaceful neighbour', () => {
  const world = fresh('682');
  declareWar(world, '682', '887');
  const yemen = world.territories['887'];
  yemen.contestedBy = '682';
  yemen.control = 40;
  world.operations.push({
    id: 'op-test', attackerId: '682', defenderId: '887', territoryId: '887', force: {}, plan: {},
    startedTick: world.tick, estimatedWeeks: 10, status: 'active',
    visual: { tick: 0, territoryId: '887', fromId: null, attackerId: '682', defenderId: '887', attackerWon: false, captured: false, controlLeft: 40, strategy: 'standard', target: 'front', air: false, armor: false, civilians: 0, damage: 0 },
  });
  const people = yemen.population;
  const oman = world.territories['512'].population;
  invalidateAggregates(world);
  stepWeek(world);
  assert.ok(world.territories['887'].population < people, 'the front empties');
  assert.ok((world.nations['887'].displaced ?? 0) > 0);
  assert.ok(world.territories['512'].population > oman, 'Oman takes in refugees');
});
