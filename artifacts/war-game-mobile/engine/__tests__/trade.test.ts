import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { allianceTrade, annualGrowth, createWorld, economyTick, formPact, type CountryInput, type World } from '../index';

const countries = JSON.parse(readFileSync(new URL('../../data/world-map.json', import.meta.url), 'utf8')) as CountryInput[];
function setup(): World {
  const world = createWorld(countries, { playerId: '682', seed: 7, now: 0 });
  world.alliances = [];
  world.wars = [];
  return world;
}

test('an alliance pays both partners, the smaller one relatively more', () => {
  const world = setup();
  const before = { sa: annualGrowth(world, world.nations['682']), eg: annualGrowth(world, world.nations['818']) };
  assert.equal(allianceTrade(world, '682').weekly, 0);
  formPact(world, '682', '818');
  const sa = allianceTrade(world, '682');
  const eg = allianceTrade(world, '818');
  assert.ok(sa.weekly > 0 && eg.weekly > 0, 'both earn from trade');
  assert.ok(annualGrowth(world, world.nations['682']) > before.sa);
  assert.ok(annualGrowth(world, world.nations['818']) > before.eg);
  // Egypt's economy is smaller than Saudi Arabia's, so the Saudi market lifts it by a larger share.
  assert.ok(eg.growth >= sa.growth);
  assert.deepEqual(sa.partners.map((row) => row.id), ['818']);

  const treasury = world.nations['818'].treasury;
  const control = setup();
  const controlTreasury = control.nations['818'].treasury;
  economyTick(world);
  economyTick(control);
  assert.ok(world.nations['818'].treasury - treasury > control.nations['818'].treasury - controlTreasury);
});

test('trade gains are capped for nations in big blocs', () => {
  const world = setup();
  const members = ['840', '826', '250', '276', '380', '124', '392', '036', '724', '528'];
  world.alliances.push({ id: 'bloc-test', name: 'Test bloc', kind: 'bloc', members });
  const trade = allianceTrade(world, '528');
  assert.ok(trade.growth <= 0.012 + 1e-9);
  const base = allianceTrade(setup(), '528');
  assert.equal(base.weekly, 0);
  assert.equal(trade.partners.length, members.length - 1);
});
