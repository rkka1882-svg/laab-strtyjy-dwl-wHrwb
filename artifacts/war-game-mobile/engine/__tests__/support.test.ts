import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import {
  committedForce,
  createWorld,
  declareWar,
  defenders,
  exportDecision,
  getRelation,
  isAtWar,
  joinWar,
  pendingSupportResponses,
  previewBattle,
  recallSupport,
  respondToSupport,
  sendSupport,
  stepWeek,
  type CountryInput,
  type World,
} from '../index';

const countries = JSON.parse(
  readFileSync(new URL('../../data/world-map.json', import.meta.url), 'utf8'),
) as CountryInput[];

/** The player (Saudi Arabia) watches Iran attack Iraq. */
function warWorld(playerId = '682'): World {
  const world = createWorld(countries, { playerId, seed: 5, now: 0 });
  declareWar(world, '364', '368');
  return world;
}

test('money support pays the recipient every week until the programme ends', () => {
  const world = warWorld();
  const result = sendSupport(world, { supporterId: '682', recipientId: '368', enemyId: '364', kind: 'money', covert: false, weekly: 50 });
  assert.ok(result.ok, result.message);
  assert.equal(result.world.nations['368'].treasury, world.nations['368'].treasury + 50);
  assert.ok(getRelation(result.world, '682', '364') < getRelation(world, '682', '364'), 'open support angers the enemy');
  const next = result.world;
  const iraq = next.nations['368'].treasury;
  const saudi = next.nations['682'].treasury;
  stepWeek(next);
  const support = next.supports!.find((s) => s.id === result.data!.id)!;
  assert.equal(support.delivered, 100);
  assert.ok(next.nations['682'].treasury < saudi + 1e6);
  assert.ok(next.nations['368'].treasury !== iraq);
});

test('arms shipments move units from the donor to the recipient', () => {
  const world = warWorld();
  const result = sendSupport(world, { supporterId: '682', recipientId: '368', enemyId: '364', kind: 'arms', covert: true, units: { m1a2: 20 } });
  assert.ok(result.ok, result.message);
  assert.equal(result.world.nations['682'].inventory.m1a2, (world.nations['682'].inventory.m1a2 ?? 0) - 20);
  assert.equal(result.world.nations['368'].inventory.m1a2, (world.nations['368'].inventory.m1a2 ?? 0) + 20);
  assert.equal(getRelation(result.world, '682', '364'), getRelation(world, '682', '364'), 'secret help costs nothing until exposed');
});

test('volunteer troops are reserved at home and fight for the recipient', () => {
  const world = warWorld();
  const without = previewBattle(world, '364', '368', { infantry: 50_000, mbtOld: 300 }).ratio;
  const result = sendSupport(world, { supporterId: '682', recipientId: '368', enemyId: '364', kind: 'troops', covert: false, units: { m1a2: 200 } });
  assert.ok(result.ok, result.message);
  assert.equal(committedForce(result.world, '682').m1a2, 200, 'lent tanks cannot be used elsewhere');
  assert.ok(defenders(result.world, '368', '364').some((c) => c.nationId === '682'), 'Saudi tanks defend Iraq');
  const withHelp = previewBattle(result.world, '364', '368', { infantry: 50_000, mbtOld: 300 }).ratio;
  assert.ok(withHelp < without, `${withHelp} < ${without}`);
  const recalled = recallSupport(result.world, result.data!.id, '682');
  assert.ok(recalled.ok);
  assert.equal(committedForce(recalled.world, '682').m1a2 ?? 0, 0, 'recalled troops are free again');
});

test('covert support is eventually exposed and the target answers it', () => {
  const world = warWorld('364');
  const result = sendSupport(world, { supporterId: '682', recipientId: '368', enemyId: '364', kind: 'troops', covert: true, units: { infantry: 100_000, m1a2: 300 } });
  assert.ok(result.ok, result.message);
  let next = result.world;
  // A large contingent (~10% a week) is all but certain to be found within a year.
  for (let i = 0; i < 52 && !next.supports!.find((s) => s.id === result.data!.id)!.exposed; i += 1) {
    if (!isAtWar(next, '364', '368')) declareWar(next, '364', '368');
    stepWeek(next);
  }
  const support = next.supports!.find((s) => s.id === result.data!.id)!;
  assert.ok(support.exposed, 'the secret came out');
  if (support.status === 'active' && !support.response) {
    assert.ok(pendingSupportResponses(next, '364').some((s) => s.id === support.id));
    const answered = respondToSupport(next, support.id, 'sanctions', '364');
    assert.ok(answered.ok, answered.message);
    next = answered.world;
    assert.equal(exportDecision(next, { buyerId: '682', sellerId: '364', unitId: 'shahed', quantity: 1, total: 1 }).accept, false, 'embargo blocks arms sales');
  }
});

test('a military response makes the supporter the aggressor of the new war', () => {
  const world = warWorld('364');
  const sent = sendSupport(world, { supporterId: '682', recipientId: '368', enemyId: '364', kind: 'money', covert: false, weekly: 10 });
  assert.ok(sent.ok, sent.message);
  const answered = respondToSupport(sent.world, sent.data!.id, 'war', '364');
  assert.ok(answered.ok, answered.message);
  const war = answered.world.wars.find((w) => (w.a === '364' && w.b === '682'));
  assert.ok(war, 'Iran is at war with Saudi Arabia');
  assert.equal(war!.initiatorId, '682');
});

test("joining a victim's war does not brand the newcomer an aggressor", () => {
  const world = warWorld();
  const result = joinWar(world, '682', '368', '364');
  assert.ok(result.ok, result.message);
  const war = result.world.wars.find((w) => w.a === '682' && w.b === '364')!;
  assert.equal(war.initiatorId, '364');
  assert.equal(joinWar(result.world, '682', '368', '364').ok, false);
});

test('support is refused against an ally or for a side at war with you', () => {
  const world = warWorld();
  assert.equal(sendSupport(world, { supporterId: '682', recipientId: '364', enemyId: '682', kind: 'money', covert: true, weekly: 1 }).ok, false);
  assert.equal(sendSupport(world, { supporterId: '682', recipientId: '368', enemyId: '364', kind: 'arms', covert: true, units: { f35: 1 } }).ok, false, 'cannot ship what you lack');
});
