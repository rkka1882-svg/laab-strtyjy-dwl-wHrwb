import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { CAPITALS, PORTS } from '../data/cities';
import { NATION_NAMES } from '../data/fiction';
import { RESOURCE_SITES } from '../data/resources';
import { advanceWeeks, createWorld, nationName, placeName, runCommand, say, setLang, type CountryInput } from '../index';

const countries = JSON.parse(
  readFileSync(new URL('../../data/world-map.json', import.meta.url), 'utf8'),
) as CountryInput[];
const realEn = countries.map((country) => country.nameEn);
const realAr = new Set(countries.map((country) => country.name));
const mentionsRealNation = (text: string) =>
  realEn.find((name) => name.length > 3 && new RegExp(`\\b${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(text));

test('every region is a fictional nation, distinct from the real country names', () => {
  const english = new Set<string>();
  for (const country of countries) {
    const [ar, en] = NATION_NAMES[country.id];
    assert.ok(ar && en, `region ${country.id} has a name`);
    assert.ok(!realAr.has(ar) && !realEn.includes(en), `${en} is not a real country`);
    assert.ok(!english.has(en), `${en} is unique`);
    english.add(en);
  }
});

test('names, cities, sites and blocs shown in the game never name a real nation', () => {
  setLang('en');
  const world = createWorld(countries, { playerId: '682', seed: 5, now: 0 });
  for (const id of Object.keys(world.nations)) assert.equal(mentionsRealNation(nationName(world, id)), undefined);
  for (const id of Object.keys(world.territories)) assert.equal(mentionsRealNation(placeName(world, id)), undefined);
  for (const city of [...Object.values(CAPITALS), ...Object.values(PORTS)]) assert.equal(mentionsRealNation(city.name), undefined, city.name);
  for (const site of RESOURCE_SITES) assert.equal(mentionsRealNation(site.name), undefined, site.name);
  for (const alliance of world.alliances) assert.equal(mentionsRealNation(say(alliance.name)), undefined, say(alliance.name));
  const later = advanceWeeks(world, 52, 0);
  for (const event of later.events) assert.equal(mentionsRealNation(say(event.text)), undefined, say(event.text));
});

test('the player names their nation at the start and can rename it later', () => {
  setLang('en');
  const world = createWorld(countries, { playerId: '076', playerName: '  Republic   of Ra  ', seed: 3, now: 0 });
  assert.equal(nationName(world, '076'), 'Republic of Ra');
  assert.equal(placeName(world, '076'), 'Republic of Ra');

  const renamed = runCommand(world, '076', 'renameNation', ['Sunlands']);
  assert.ok(renamed.ok);
  assert.equal(nationName(renamed.world, '076'), 'Sunlands');
  assert.equal(nationName(world, '076'), 'Republic of Ra', 'the old world is untouched');

  assert.equal(runCommand(renamed.world, '076', 'renameNation', ['x']).ok, false, 'one letter is too short');
  const long = runCommand(renamed.world, '076', 'renameNation', ['A'.repeat(80)]);
  assert.equal(nationName(long.world, '076').length, 24);

  const cleared = runCommand(renamed.world, '076', 'renameNation', ['']);
  assert.equal(nationName(cleared.world, '076'), NATION_NAMES['076'][1], 'an empty name restores the region name');
});
