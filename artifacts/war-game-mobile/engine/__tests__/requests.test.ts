import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import {
  MAX_PLAYER_ORDERS,
  adjustRelation,
  createWorld,
  declareWar,
  formPact,
  getRelation,
  pendingOrdersFor,
  playerTakesOrders,
  requestSupport,
  resolveOffers,
  sellAllOrders,
  submitOffer,
  type CountryInput,
  type World,
} from '../index';

const countries = JSON.parse(
  readFileSync(new URL('../../data/world-map.json', import.meta.url), 'utf8'),
) as CountryInput[];

/** Iran attacks the player (Saudi Arabia); Egypt becomes a close ally after the war began, so it is not already fighting. */
function besieged(seed = 5): World {
  const world = createWorld(countries, { playerId: '682', seed, now: 0 });
  declareWar(world, '364', '682');
  formPact(world, '682', '818');
  adjustRelation(world, '682', '818', 100 - getRelation(world, '682', '818'));
  return world;
}

test('a close ally answers a call for help with aid or by joining the war', () => {
  let helped = 0;
  for (let seed = 1; seed <= 6; seed += 1) {
    const result = requestSupport(besieged(seed), '682', '818');
    if (result.data && result.data !== 'refuse') helped += 1;
  }
  assert.ok(helped >= 4, `allies usually help (${helped}/6)`);
});

test('the same friend cannot be asked again straight away, and strangers cannot be asked', () => {
  const first = requestSupport(besieged(), '682', '818');
  const again = requestSupport(first.world, '682', '818');
  assert.equal(again.ok, false);
  assert.equal(again.world, first.world, 'a blocked request changes nothing');
  assert.equal(requestSupport(besieged(), '682', '076').ok, false, 'Brazil is not a close friend');
});

test('orders to the player wait in a capped inbox, are never trimmed, and sell in one tap', () => {
  const world = createWorld(countries, { playerId: '682', seed: 5, now: 0 });
  world.nations['682'].makers.mortar = 1000;
  const buyers = Object.keys(world.nations).filter((id) => id !== '682').slice(0, MAX_PLAYER_ORDERS);
  for (const buyerId of buyers) {
    world.nations[buyerId].treasury += 1000;
    assert.ok(playerTakesOrders(world, buyerId));
    submitOffer(world, buyerId, '682', 'mortar', 1, 1);
  }
  assert.equal(playerTakesOrders(world, 'other'), false, 'the inbox is full');
  // AI-to-AI history must not push the player's waiting orders out.
  for (let i = 0; i < 80; i += 1) submitOffer(world, buyers[0], buyers[1], 'mortar', 1, 0.0001);
  world.tick += 20;
  resolveOffers(world);
  assert.equal(pendingOrdersFor(world, '682').length, MAX_PLAYER_ORDERS, 'still waiting after 20 weeks');
  const before = world.nations['682'].treasury;
  const sold = sellAllOrders(world, '682');
  assert.ok(sold.ok, sold.message);
  assert.equal(pendingOrdersFor(sold.world, '682').length, 0);
  assert.ok(sold.world.nations['682'].treasury > before);
});
