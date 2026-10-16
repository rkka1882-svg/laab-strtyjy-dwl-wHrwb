import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import {
  advanceWeeks,
  answerPeace,
  answerRepairClaim,
  capitulate,
  catchUp,
  createWorld,
  launchAttack,
  militaryPower,
  nationGdp,
  peaceAcceptable,
  peaceDecision,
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
  openProductionLine,
  invest,
  nationAssetIncome,
  launchOptions,
  RESOURCE_SITES,
  project,
  availableTargets,
  getRelation,
  declareWar,
  enemiesOf,
  isAtWar,
  peaceReparations,
  surrender,
} from '../index';
import { attackModifier, defenseModifier, terrainFor } from '../terrain';
import { aiTick } from '../ai';
import { advanceOperations } from '../operations';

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
  // The seller's own weekly procurement moves its treasury too; compare with the same week without the deal.
  const sellerWithoutDeal = advanceWeeks(world, 1, 0).nations['840'].treasury;
  const result = placeArmsOffer(world, '682', '840', 'f35', 10, 90);
  assert.ok(result.ok, result.message);
  world = advanceWeeks(result.world, 1, 0);
  const settled = world.offers.find((o) => o.id === result.data!.id)!;
  assert.equal(settled.status, 'accepted', settled.reason);
  assert.equal(world.nations['682'].inventory.f35, 10);
  assert.ok(Math.abs(world.nations['840'].treasury - sellerWithoutDeal - 900) < 1e-6);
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

test('fuel, ammunition shortages, and distant air supply reduce battle readiness and strength', () => {
  const force = { infantry: 200000, m1a2: 200, artillery: 200, f15: 40 };
  const supplied = fresh();
  const suppliedPreview = previewBattle(supplied, '682', '887', force, { fromId: '682' });

  const strained = fresh();
  strained.nations['682'].milShare = 0.002;
  strained.nations['682'].treasury = -1e12;
  const strainedPreview = previewBattle(strained, '682', '887', force, { fromId: '682' });

  assert.ok(strainedPreview.logistics.attacker.fuel < suppliedPreview.logistics.attacker.fuel);
  assert.ok(strainedPreview.logistics.attacker.ammunition < suppliedPreview.logistics.attacker.ammunition);
  assert.ok(strainedPreview.logistics.attacker.quality < suppliedPreview.logistics.attacker.quality);
  assert.ok(strainedPreview.ratio < suppliedPreview.ratio, 'shortages reduce effective combat strength');
  assert.ok(strainedPreview.conditions.includes('supply'));

  const overseas = createWorld(countries, { playerId: '840', seed: 7, now: 0 });
  const overseasPreview = previewBattle(overseas, '840', '192', { f35: 50 });
  assert.equal(overseasPreview.logistics.attacker.line, 'air');
  assert.ok(overseasPreview.logistics.attacker.distance > suppliedPreview.logistics.attacker.distance);
  assert.ok(overseasPreview.logistics.attacker.quality < 1, 'airlifted forces face a long-line penalty');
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

test('peace depends on the balance of power: the crushed accept, the crusher refuses', () => {
  const world = fresh('682');
  declareWar(world, '682', '887');
  assert.equal(
    peaceAcceptable(world, '887', '682'),
    true,
    'a nation whose army is far weaker accepts peace at once',
  );
  assert.equal(
    peaceAcceptable(world, '682', '887'),
    false,
    'the far stronger side refuses and fights on',
  );
  const stalemate = fresh('682');
  declareWar(stalemate, '682', '887');
  stalemate.tick = 60;
  stalemate.nations['887'].inventory = { ...stalemate.nations['682'].inventory };
  let opened = false;
  for (let i = 0; i < 50 && !opened; i += 1) opened = peaceAcceptable(stalemate, '887', '682');
  assert.ok(opened, 'a long war between equals stays open to peace');
});

test('the attacked side accepts peace unless clearly winning; refusals give a reason and a cooldown', () => {
  const world = fresh('682');
  declareWar(world, '682', '887');
  world.tick += 2;
  world.nations['887'].inventory = { ...world.nations['682'].inventory };
  assert.equal(peaceDecision(world, '887', '682').accept, true, 'the attacked peer accepts a ceasefire');
  const aggressor = peaceDecision(world, '682', '887');
  assert.equal(aggressor.accept, false, 'the aggressor at parity early in the war fights on');
  assert.ok(aggressor.reason.length > 0);
});

test('capitulation ends the war immediately and pays spoils to the winner', () => {
  const world = fresh('682');
  declareWar(world, '682', '887');
  world.nations['887'].treasury = 1000;
  world.proposals.push({ id: 'p9', kind: 'peace', fromId: '887', toId: '682', createdTick: world.tick });
  const winnerBefore = world.nations['682'].treasury;
  capitulate(world, '887', '682');
  assert.equal(isAtWar(world, '682', '887'), false);
  assert.equal(world.nations['682'].treasury, winnerBefore + 500);
  assert.equal(world.nations['887'].treasury, 500);
  assert.equal(world.proposals.length, 0, 'outstanding peace offers are wiped with the surrender');
});

test('the player can surrender a losing war: half the treasury goes as spoils and the war ends', () => {
  const world = fresh('682');
  declareWar(world, '682', '887');
  world.nations['682'].treasury = 800;
  const winnerBefore = world.nations['887'].treasury;
  const result = surrender(world, '682', '887');
  assert.ok(result.ok, result.message);
  assert.equal(isAtWar(result.world, '682', '887'), false);
  assert.equal(result.world.nations['682'].treasury, 400);
  assert.equal(result.world.nations['887'].treasury, winnerBefore + 400);
  assert.equal(world.nations['682'].treasury, 800, 'the original world is untouched until applied');
  const again = surrender(result.world, '682', '887');
  assert.equal(again.ok, false, 'no surrender once the war has ended');
});

test('a collapsing AI at war sues for peace or surrenders instead of fighting forever', () => {
  const world = fresh('682');
  declareWar(world, '682', '887');
  world.tick = 10;
  // دمر جيش اليمن بالكامل: القوة الصفر تستدعي طلب استسلام خلال أسابيع قليلة
  world.nations['887'].inventory = {};
  let ended = false;
  for (let week = 0; week < 40 && !ended; week += 1) {
    world.tick += 1;
    advanceOperations(world);
    aiTick(world);
    ended = !isAtWar(world, '682', '887');
  }
  assert.ok(ended, 'the hopeless war does not drag on once the army is gone');
});

test('peace offers from the AI end the bilateral war without deleting allied wars', () => {
  let world = fresh('840');
  world = launchAttack(world, '840', '364', { f35: 10 }).world;
  world.proposals.push({ id: 'p1', kind: 'peace', fromId: '364', toId: '840', createdTick: world.tick });
  const result = answerPeace(world, 'p1', true);
  assert.ok(result.ok);
  assert.equal(isAtWar(result.world, '840', '364'), false);
  assert.equal(isAtWar(result.world, '840', '760'), true, 'Syria remains in the defensive war');
});

test('repair offers pay the attacked country and restore repairable territorial losses', () => {
  const world = fresh('887');
  const beforeGdp = world.territories['887'].gdp;
  const battle = launchAttack(world, '682', '887', { infantry: 100 });
  assert.ok(battle.ok, battle.message);
  const claim = battle.world.repairClaims.find((item) => item.payerId === '682' && item.recipientId === '887');
  assert.ok(claim, 'the strike creates a repair offer');
  assert.equal(claim.status, 'pending');
  assert.ok(claim.amount > 0);
  const payerFunds = battle.world.nations['682'].treasury;
  const receiverFunds = battle.world.nations['887'].treasury;
  const result = answerRepairClaim(battle.world, claim.id, true);
  assert.ok(result.ok, result.message);
  assert.equal(result.world.repairClaims.find((item) => item.id === claim.id)?.status, 'paid');
  assert.ok(result.world.nations['682'].treasury < payerFunds);
  assert.ok(result.world.nations['887'].treasury > receiverFunds);
  // The strike's damage is repaid; the 3% market slump on the declaration of war recovers separately.
  assert.ok(result.world.territories['887'].gdp >= beforeGdp * 0.97 - 0.001, 'the lost GDP is restored');
});

test('peace pays the aggressor’s unresolved damage claims before ending war', () => {
  const battle = launchAttack(fresh('682'), '682', '887', { infantry: 100 });
  assert.ok(battle.ok, battle.message);
  const world = battle.world;
  const claim = world.repairClaims.find((item) => item.payerId === '682' && item.recipientId === '887');
  assert.ok(claim);
  claim.status = 'rejected';
  const amountDue = peaceReparations(world, '682', '887');
  assert.ok(amountDue > 0);
  world.proposals.push({ id: 'peace-with-reparations', kind: 'peace', fromId: '887', toId: '682', createdTick: world.tick });
  const payerFunds = world.nations['682'].treasury;
  const receiverFunds = world.nations['887'].treasury;
  const result = answerPeace(world, 'peace-with-reparations', true);
  assert.ok(result.ok, result.message);
  assert.equal(isAtWar(result.world, '682', '887'), false);
  assert.equal(result.world.repairClaims.find((item) => item.id === claim.id)?.status, 'paid');
  assert.ok(result.world.nations['682'].treasury <= payerFunds - amountDue);
  assert.ok(result.world.nations['887'].treasury >= receiverFunds + amountDue);
});

test('peace stays open when the original aggressor cannot pay outstanding repairs', () => {
  const battle = launchAttack(fresh('682'), '682', '887', { infantry: 100 });
  assert.ok(battle.ok, battle.message);
  const world = battle.world;
  const claim = world.repairClaims.find((item) => item.payerId === '682' && item.recipientId === '887');
  assert.ok(claim);
  claim.status = 'rejected';
  world.nations['682'].treasury = 0;
  world.proposals.push({ id: 'unaffordable-peace', kind: 'peace', fromId: '887', toId: '682', createdTick: world.tick });
  const result = answerPeace(world, 'unaffordable-peace', true);
  assert.equal(result.ok, false);
  assert.ok(isAtWar(result.world, '682', '887'));
  assert.equal(result.world.repairClaims.find((item) => item.id === claim.id)?.status, 'rejected');
});

test('repeated attacks make the defending nation increasingly hostile', () => {
  let world = fresh('682');
  const before = getRelation(world, '682', '887');
  const first = launchAttack(world, '682', '887', { infantry: 1000 });
  assert.ok(first.ok, first.message);
  const afterFirst = getRelation(first.world, '682', '887');
  const second = launchAttack(first.world, '682', '887', { infantry: 1000 });
  assert.ok(second.ok, second.message);
  const afterSecond = getRelation(second.world, '682', '887');
  assert.ok(afterFirst < before, `${before} -> ${afterFirst}`);
  assert.ok(afterSecond < afterFirst, `${afterFirst} -> ${afterSecond}`);
});

test('allies enter a defensive war when an allied country is attacked', () => {
  const world = fresh('156');
  declareWar(world, '156', '233');
  assert.ok(isAtWar(world, '156', '233'));
  assert.ok(isAtWar(world, '840', '156'), 'the US joins Estonia in NATO');
  assert.ok(enemiesOf(world, '840').includes('156'));
  assert.ok(getRelation(world, '840', '156') < 0);
});

test('an allied AI can send an overseas air strike in support of its ally', () => {
  const world = fresh('156');
  for (const nation of Object.values(world.nations)) {
    if (!['156', '233', '840'].includes(nation.id)) nation.alive = false;
  }
  world.nations['840'].inventory = { f35: 10_000 };
  world.nations['156'].inventory = {};
  declareWar(world, '156', '233');
  for (let week = 0; week < 40 && !world.battles.some((battle) => battle.attackerId === '840'); week += 1) {
    world.tick += 1;
    advanceOperations(world);
    aiTick(world);
  }
  assert.ok(
    world.battles.some((battle) => battle.attackerId === '840' && battle.defenderId === '156'),
    'the US retaliates against China after joining Estonia’s defensive war',
  );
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
  assert.ok(battle.controlLeft >= 64, 'a single battle cannot take most of the territory');
});

test('air strikes log enemy fighters scrambling to intercept when available', () => {
  const world = fresh('682');
  // Replace this campaign's inventory instead of mutating a shared starting roster.
  world.nations['887'].inventory = { ...world.nations['887'].inventory, f16: 100 };
  const result = launchAttack(world, '682', '887', { f15: 50 });
  assert.ok(result.ok, result.message);
  const battle = result.world.battles[0];
  assert.equal(battle.air, true);
  assert.equal(battle.attackingAircraft, 50);
  assert.ok((battle.defendingFighters ?? 0) > 0, 'defending jets join the air battle');
  assert.ok((result.data!.defenderForce.f16 ?? 0) > 0, 'the responding fighters are actually committed');
});

test('repeated ground assaults take several battles to occupy a territory', () => {
  let world = fresh('682');
  let landed = false;
  let attacks = 0;
  while (!landed && attacks < 8) {
    const result = launchAttack(world, '682', '887', { infantry: 50000, m1a2: 200 });
    assert.ok(result.ok, result.message);
    world = result.world;
    landed = world.territories['887'].ownerId === '682';
    attacks += 1;
  }
  assert.ok(landed);
  assert.ok(attacks >= 3, `expected a drawn-out campaign, landed after ${attacks} attacks`);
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

test('any weapon can be unlocked by opening a production line', () => {
  const world = fresh('682');
  world.nations['682'].treasury = 100_000;
  const opened = openProductionLine(world, '682', 'kaan');
  assert.ok(opened.ok, opened.message);
  assert.ok(queueProduction(opened.world, '682', 'kaan', 2).ok);
});

test('oil, airports and waterways pay into the war chest, and oil runs out', () => {
  let world = fresh('818');
  const suez = nationAssetIncome(world, '818');
  assert.ok(suez.port > 30, 'Suez canal fees');
  world.nations['818'].treasury = 50_000;
  const upgraded = invest(world, '818', '818', 'port');
  assert.ok(upgraded.ok, upgraded.message);
  assert.ok(nationAssetIncome(upgraded.world, '818').port > suez.port);
  world = fresh('682');
  world.territories['048'].reserves = 0.001;
  const before = world.territories['682'].reserves;
  world = advanceWeeks(world, 2, 0);
  assert.ok(world.territories['682'].reserves < before);
  assert.equal(world.territories['048'].reserves, 0);
  assert.ok(world.oilPrice > 0);
});

test('strategies change the fight: flanking blunts mountains, siege spares your troops', () => {
  const world = fresh('643');
  const force = { infantry: 100000, artillery: 600, t90: 200 };
  const plain = previewBattle(world, '643', '268', force);
  const flank = previewBattle(world, '643', '268', force, { strategy: 'flank' });
  const siege = previewBattle(world, '643', '268', force, { strategy: 'siege' });
  assert.ok(flank.ratio > plain.ratio, 'flanking beats Georgian mountains');
  assert.ok(siege.ratio > plain.ratio, 'siege guns add firepower');
});

test('the player picks the launch point, and the advance is tracked on the territory', () => {
  const world = fresh('682');
  assert.ok(launchOptions(world, '682', '887').some((o) => o.id === '682'));
  assert.equal(launchAttack(world, '682', '887', { infantry: 1000 }, { fromId: '364' }).ok, false);
  const result = launchAttack(world, '682', '887', { infantry: 30000, m1a2: 100 }, { fromId: '682', strategy: 'blitz' });
  assert.ok(result.ok, result.message);
  const yemen = result.world.territories['887'];
  assert.equal(yemen.contestedBy, '682');
  assert.equal(yemen.frontFrom, '682');
  assert.equal(result.world.battles[0].strategy, 'blitz');
});

test('every oil field and mine sits inside its country on the map', () => {
  const rings = countries.map((c) => ({
    id: c.id,
    rings: ((c as unknown as { path: string }).path.split('M'))
      .map((p) => (p.match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number))
      .filter((r) => r.length >= 6),
  }));
  const inside = (pts: number[], x: number, y: number) => {
    let hit = false;
    for (let i = 0, j = pts.length - 2; i < pts.length; j = i, i += 2) {
      if (pts[i + 1] > y !== pts[j + 1] > y && x < ((pts[j] - pts[i]) * (y - pts[i + 1])) / (pts[j + 1] - pts[i + 1]) + pts[i]) hit = !hit;
    }
    return hit;
  };
  for (const site of RESOURCE_SITES) {
    const { x, y } = project(site.lon, site.lat);
    const owner = rings.find((c) => c.rings.some((r) => inside(r, x, y)))?.id;
    assert.equal(owner, site.territoryId, site.name);
  }
});

test('gold and minerals pay their owner', () => {
  const world = fresh('710');
  assert.ok(nationAssetIncome(world, '710').mining > 10);
});

test('war damages the economies of both sides, and capitals hurt most', () => {
  const world = fresh('682');
  const attackerGdp = nationGdp(world, '682');
  const yemenGdp = world.territories['887'].gdp;
  const front = launchAttack(world, '682', '887', { infantry: 30000, m1a2: 100 }, { target: 'front' });
  const capital = launchAttack(world, '682', '887', { infantry: 30000, m1a2: 100 }, { target: 'capital' });
  assert.ok(front.ok && capital.ok);
  assert.ok(front.world.territories['887'].gdp < yemenGdp, 'front battles destroy GDP');
  assert.ok(capital.data!.economicDamage > front.data!.economicDamage * 2, 'capital strikes hurt far more');
  assert.ok(capital.data!.civilians > front.data!.civilians, 'capital strikes kill more civilians');
  assert.ok(nationGdp(front.world, '682') < attackerGdp, 'the attacker pays too');
  assert.ok(getRelation(capital.world, '682', '250') < getRelation(world, '682', '250'), 'the world condemns it');
});

test('strikes on infrastructure knock down investment levels', () => {
  const world = fresh('682');
  world.territories['887'].port = 3;
  assert.ok(availableTargets(world, '887').includes('port'));
  const strike = launchAttack(world, '682', '887', { f15: 100, typhoon: 50 }, { target: 'port' });
  assert.ok(strike.ok, strike.message);
  assert.ok(strike.world.territories['887'].port < 3);
  const oil = launchAttack(world, '682', '887', { f15: 100 }, { target: 'oil' });
  assert.ok(oil.world.territories['887'].outage! > 0);
});
