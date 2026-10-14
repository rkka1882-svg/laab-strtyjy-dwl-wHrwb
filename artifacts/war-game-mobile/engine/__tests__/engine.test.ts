import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import {
  advanceWeeks,
  answerPeace,
  catchUp,
  createWorld,
  launchAttack,
  militaryPower,
  nationGdp,
  placeArmsOffer,
  powerStandings,
  previewBattle,
  proposeAlliance,
  queueProduction,
  REAL_MS_PER_TICK,
  MAX_CATCH_UP_TICKS,
  respondToOffer,
  startResearch,
  stepWeek,
  type CountryInput,
  type World,
  COUNTRY_PRICES,
  FREE_POOL,
  PRICE_ORDER,
  assignCountry,
  countryPrice,
  mobilize,
} from '../index';
import { attackModifier, defenseModifier, terrainFor } from '../terrain';

const countries = JSON.parse(
  readFileSync(new URL('../../data/world-map.json', import.meta.url), 'utf8'),
) as CountryInput[];

function fresh(playerId = '682'): World {
  return createWorld(countries, { playerId, seed: 42, now: 0 });
}

test('starts in 2020 with real-world economic scale', () => {
  const world = fresh();
  const usa = nationGdp(world, '840') / 1e6;
  const saudi = nationGdp(world, '682') / 1e6;
  assert.ok(usa > 20 && usa < 23, `US GDP ${usa}T`);
  assert.ok(saudi > 0.6 && saudi < 0.8, `Saudi GDP ${saudi}T`);
  assert.equal(world.territories['316'].ownerId, '840', 'Guam belongs to the US');
  assert.ok(world.nations['840'].inventory.f35, 'US fields F-35s');
  assert.ok(world.nations['840'].inventory.b2, 'US fields B-2s');
  assert.ok(world.nations['792'].research.some((p) => p.techId === 'kaan'), 'Turkey is developing KAAN');
  assert.ok(world.alliances.find((a) => a.id === 'nato')?.members.includes('792'));
});

test('the same seed replays the same history', () => {
  const a = advanceWeeks(fresh(), 30, 0);
  const b = advanceWeeks(fresh(), 30, 0);
  assert.deepEqual(a, b);
});

test('rejected arms deals refund the full escrow', () => {
  let world = fresh('364');
  const before = world.nations['364'].treasury;
  const offer = placeArmsOffer(world, '364', '840', 'f15', 2, 95);
  assert.ok(offer.ok, offer.message);
  world = offer.world;
  assert.equal(world.nations['364'].treasury, before - 190);
  world = advanceWeeks(world, 1, 0);
  const settled = world.offers.find((o) => o.id === offer.data!.id)!;
  assert.equal(settled.status, 'rejected');
  assert.ok(!world.nations['364'].inventory.f15);
  const iranTreasuryWithoutDeal = advanceWeeks(fresh('364'), 1, 0).nations['364'].treasury;
  assert.ok(Math.abs(world.nations['364'].treasury - iranTreasuryWithoutDeal) < 1e-6);
});

test('accepted arms deals move weapons and money', () => {
  let world = fresh('682');
  const sellerBefore = world.nations['840'].treasury;
  const result = placeArmsOffer(world, '682', '840', 'f35', 10, 90);
  assert.ok(result.ok, result.message);
  world = advanceWeeks(result.world, 1, 0);
  const settled = world.offers.find((o) => o.id === result.data!.id)!;
  assert.equal(settled.status, 'accepted', settled.reason);
  assert.equal(world.nations['682'].inventory.f35, 10);
  assert.ok(world.nations['840'].treasury > sellerBefore);
});

test('the player answers offers addressed to them', () => {
  let world = fresh('792');
  const buyer = '031';
  const offer = placeArmsOffer(world, buyer, '792', 'tb2', 10, 5);
  assert.ok(offer.ok, offer.message);
  world = offer.world;
  const accepted = respondToOffer(world, offer.data!.id, true);
  assert.ok(accepted.ok, accepted.message);
  assert.equal(accepted.world.nations[buyer].inventory.tb2, (world.nations[buyer].inventory.tb2 ?? 0) + 10);
});

test('battles only touch the units chosen for deployment', () => {
  const world = fresh('643');
  const force = { infantry: 20000, mbtOld: 300 };
  const mountain = previewBattle(world, '643', '268', force);
  const plain = previewBattle(world, '643', '804', force);
  assert.equal(mountain.mode, 'direct');
  const result = launchAttack(world, '643', '268', force);
  assert.ok(result.ok, result.message);
  const lost = result.data!.attackerLosses;
  for (const unitId of Object.keys(lost)) {
    assert.ok(unitId in force, `${unitId} was not deployed but suffered losses`);
  }
  assert.ok(mountain.ratio > 0 && plain.ratio > 0);
});

test('mountains blunt armour and reward dug-in artillery', () => {
  const mountain = terrainFor('364');
  const plain = terrainFor('804');
  assert.ok(attackModifier(mountain, 'armor') < attackModifier(plain, 'armor'));
  assert.ok(attackModifier(mountain, 'special') > attackModifier(plain, 'special'));
  assert.ok(defenseModifier(mountain, 'artillery') > defenseModifier(plain, 'artillery'));
  assert.ok(attackModifier(terrainFor('368'), 'armor') < attackModifier(terrainFor('250'), 'armor'), 'rivers slow armour');
});

test('overseas attacks only accept air power and commandos', () => {
  const world = fresh('840');
  const tanks = launchAttack(world, '840', '192', { m1a2: 100 });
  assert.equal(tanks.ok, false);
  const air = launchAttack(world, '840', '192', { f35: 50, commando: 5000 });
  assert.ok(air.ok, air.message);
  assert.equal(air.data!.mode, 'overseas');
});

test('conquest takes a campaign, not a single battle', () => {
  let world = fresh('643');
  const first = launchAttack(world, '643', '268', { infantry: 200000, heavyInfantry: 60000, t90: 300, su35: 80 });
  assert.ok(first.ok, first.message);
  assert.equal(first.data!.captured, false);
  assert.ok(first.data!.controlLeft < 100);
  world = first.world;
  let captured = false;
  for (let i = 0; i < 12 && !captured; i += 1) {
    const next = launchAttack(world, '643', '268', { infantry: 150000, heavyInfantry: 40000, t90: 200, su35: 60 });
    assert.ok(next.ok, next.message);
    world = next.world;
    captured = next.data!.captured;
  }
  assert.ok(captured, 'Russia eventually takes Georgia');
  assert.equal(world.territories['268'].ownerId, '643');
  assert.equal(world.nations['268'].alive, false);
});

test('allied borders open a land route', () => {
  assert.equal(previewBattle(fresh('840'), '840', '364', { m1a2: 10 }).mode, 'allied');
});

test('allies send air support to the defender', () => {
  const world = fresh('643');
  const preview = previewBattle(world, '643', '233', { infantry: 10000 });
  assert.ok(preview.alliedDefenders.includes('840'), 'US helps defend Estonia');
});

test('production delivers over time and research unlocks lines', () => {
  let world = fresh('792');
  const queued = queueProduction(world, '792', 'tb2', 40);
  assert.ok(queued.ok, queued.message);
  world = queued.world;
  const start = world.nations['792'].inventory.tb2 ?? 0;
  world = advanceWeeks(world, 8, 0);
  assert.ok((world.nations['792'].inventory.tb2 ?? 0) > start);

  const research = startResearch(fresh('682'), '682', 'droneProgram');
  assert.ok(research.ok, research.message);
  const later = advanceWeeks(research.world, 60, 0);
  assert.ok(later.nations['682'].makers.droneLocal, 'drone line unlocked');
});

test('joint research shares the programme with a partner', () => {
  const result = startResearch(fresh('682'), '682', 'fighterProgram', '784');
  assert.ok(result.ok, result.message);
  const later = advanceWeeks(result.world, 215, 0);
  assert.ok(later.nations['682'].makers.fighterLocal);
  assert.ok(later.nations['784'].makers.fighterLocal);
});

test('alliances depend on relations', () => {
  const world = fresh('682');
  assert.equal(proposeAlliance(world, '682', '364').ok, false, 'Iran refuses Saudi Arabia');
  assert.ok(proposeAlliance(world, '682', '818').ok, 'Egypt accepts Saudi Arabia');
});

test('peace offers from the AI can be accepted', () => {
  let world = fresh('840');
  world = launchAttack(world, '840', '364', { f35: 10 }).world;
  world.proposals.push({ id: 'p1', kind: 'peace', fromId: '364', toId: '840', createdTick: world.tick });
  const result = answerPeace(world, 'p1', true);
  assert.ok(result.ok);
  assert.equal(result.world.wars.length, 0);
});

test('real-time clock advances one week per 15 minutes, capped at one day', () => {
  const world = fresh();
  assert.equal(catchUp(world, REAL_MS_PER_TICK * 3 + 5).ticks, 3);
  assert.equal(catchUp(world, REAL_MS_PER_TICK * 1000).ticks, MAX_CATCH_UP_TICKS);
  assert.equal(catchUp({ ...world, clock: 'manual' }, REAL_MS_PER_TICK * 10).ticks, 0);
});

test('victory goes to a nation holding 60% of world power', () => {
  const world = fresh('840');
  for (const nation of Object.values(world.nations)) {
    if (nation.id !== '840') nation.inventory = {};
  }
  for (const territory of Object.values(world.territories)) territory.ownerId = '840';
  stepWeek(world);
  assert.equal(world.winnerId, '840');
  assert.ok(powerStandings(world)[0].share >= 0.6);
});

test('country prices follow 2020 power: US 150, China 100, great powers 50', () => {
  assert.equal(countryPrice('840'), 150);
  assert.equal(countryPrice('156'), 100);
  for (const id of ['250', '826', '276']) assert.equal(countryPrice(id), 50);
  assert.equal(countryPrice('887'), 0);
});

test('random entry buys the strongest unreserved nation the points cover, else a free one', () => {
  const all = () => true;
  assert.deepEqual(assignCountry(14, all, () => 0), { id: PRICE_ORDER.find((id) => countryPrice(id) === 10), price: 10 });
  assert.deepEqual(assignCountry(150, (id) => id !== '840', () => 0), { id: '156', price: 100 });
  const free = assignCountry(0, all, () => 0.5)!;
  assert.equal(free.price, 0);
  assert.ok(FREE_POOL.includes(free.id));
});

test('the server price table matches the engine', () => {
  const server = JSON.parse(
    readFileSync(new URL('../../../api-server/src/data/country-prices.json', import.meta.url), 'utf8'),
  );
  assert.deepEqual(server, { prices: COUNTRY_PRICES, order: PRICE_ORDER, freePool: FREE_POOL });
});

test('battles are logged with the front they came from', () => {
  const result = launchAttack(fresh('682'), '682', '887', { infantry: 50000, m1a2: 200 });
  assert.ok(result.ok, result.message);
  const [battle] = result.world.battles;
  assert.equal(battle.territoryId, '887');
  assert.equal(battle.fromId, '682');
});

test('general mobilization conscripts civilians only in wartime, once a year', () => {
  let world = fresh('682');
  assert.equal(mobilize(world, '682').ok, false);
  world = launchAttack(world, '682', '887', { infantry: 1000 }).world;
  const before = world.nations['682'].inventory.infantry ?? 0;
  const first = mobilize(world, '682');
  assert.ok(first.ok, first.message);
  assert.ok((first.world.nations['682'].inventory.infantry ?? 0) > before);
  assert.equal(mobilize(first.world, '682').ok, false);
});
