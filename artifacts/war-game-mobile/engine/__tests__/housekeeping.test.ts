import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { advanceWeeks, createWorld, pruneHistory, CLOSED_RECORD_WEEKS, type CountryInput } from '../index';

const countries = JSON.parse(
  readFileSync(new URL('../../data/world-map.json', import.meta.url), 'utf8'),
) as CountryInput[];

test('finished deals drop off after a few weeks; open ones and their escrow stay', () => {
  const world = advanceWeeks(createWorld(countries, { playerId: '840', seed: 11, now: 0 }), 30);
  const pending = world.offers.filter((offer) => offer.status === 'pending').map((offer) => offer.id);
  for (const offer of world.offers) {
    if (offer.status !== 'pending') {
      offer.resolvedTick = world.tick - CLOSED_RECORD_WEEKS - 1;
      offer.remaining = undefined;
    }
  }
  pruneHistory(world);
  assert.ok(world.offers.every((offer) => offer.status === 'pending'));
  assert.deepEqual(world.offers.map((offer) => offer.id), pending);
});

test('a long campaign keeps only recent battles and chronicle entries', () => {
  const world = advanceWeeks(createWorld(countries, { playerId: '682', seed: 11, now: 0 }), 80);
  assert.ok(world.battles.every((battle) => world.tick - battle.tick < 12));
  assert.ok(world.events.every((event) => world.tick - event.tick < 26));
  assert.ok(world.operations.every((op) => op.status === 'active' || world.tick - (op.finishedTick ?? op.startedTick) < CLOSED_RECORD_WEEKS));
});
