import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import {
  advanceWeeks,
  areAllied,
  createWorld,
  declareWar,
  runCommand,
  submitOffer,
  type CountryInput,
  type World,
} from '../index';

const countries = JSON.parse(
  readFileSync(new URL('../../data/world-map.json', import.meta.url), 'utf8'),
) as CountryInput[];

/** An online world: Saudi Arabia and Iran are both led by people, nobody is the local viewer. */
function onlineWorld(seed = 3): World {
  const world = createWorld(countries, { seed, now: 0 });
  world.humans = ['682', '364'];
  return world;
}

test('orders run for the nation that gives them and keep the viewer', () => {
  const world = onlineWorld();
  const result = runCommand(world, '364', 'setMilitarySpending', [0.07]);
  assert.ok(result.ok, result.message);
  assert.equal(result.world.nations['364'].milShare, 0.07);
  assert.equal(result.world.nations['682'].milShare, world.nations['682'].milShare);
  assert.equal(result.world.playerId, null);
});

test('the AI never commands a nation a human leads', () => {
  const world = onlineWorld(8);
  declareWar(world, '368', '364');
  const later = advanceWeeks(world, 30, 0);
  const launched = later.operations.filter((op) => op.attackerId === '364' || op.attackerId === '682');
  assert.equal(launched.length, 0, 'human nations only attack on their own orders');
});

test('an alliance offer to another commander waits for their answer', () => {
  const world = onlineWorld();
  const offer = runCommand(world, '682', 'proposeAlliance', ['364']);
  assert.ok(offer.ok, offer.message);
  const proposal = offer.world.proposals.find((p) => p.kind === 'alliance' && p.fromId === '682' && p.toId === '364');
  assert.ok(proposal, 'the offer is queued, not decided by the AI');
  assert.equal(areAllied(offer.world, '682', '364'), false);

  const wrong = runCommand(offer.world, '682', 'answerPeace', [proposal.id, true]);
  assert.equal(wrong.ok, false, 'only the addressee answers');
  const answer = runCommand(offer.world, '364', 'answerPeace', [proposal.id, true]);
  assert.ok(answer.ok, answer.message);
  assert.ok(areAllied(answer.world, '682', '364'));
});

test('peace with another commander needs their consent', () => {
  const world = onlineWorld();
  declareWar(world, '682', '364');
  const offer = runCommand(world, '682', 'proposePeace', ['364']);
  assert.ok(offer.world.wars.some((war) => [war.a, war.b].includes('364')), 'the war goes on until Iran answers');
  assert.ok(offer.world.proposals.some((p) => p.kind === 'peace' && p.toId === '364'));
});

test('a commander cannot answer arms orders addressed to someone else', () => {
  const world = onlineWorld();
  const offer = submitOffer(world, '818', '682', 'infantry', 100, 1);
  assert.ok(typeof offer !== 'string', String(offer));
  const result = runCommand(world, '364', 'respondToOffer', [offer.id, true]);
  assert.equal(result.ok, false);
});

test('bad arguments from a remote client are refused, not thrown', () => {
  const world = onlineWorld();
  const result = runCommand(world, '682', 'startOperation', [null as never, null as never]);
  assert.equal(result.ok, false);
});
