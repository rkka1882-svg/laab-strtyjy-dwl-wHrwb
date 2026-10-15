// Builds data/world-topo.json: Natural Earth 1:50m country topology keyed by the game's
// territory ids. Shared arcs let the map merge annexed land into one shape and draw only
// the borders between different nations. Also writes data/world-shapes.json, every country's
// outline pre-projected (same projection as engine/projection.ts) so the app needn't project
// 80k points at start-up. Run: node scripts/build-topology.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { geoNaturalEarth1, geoPath } from 'd3-geo';
import { feature } from 'topojson-client';

const require = createRequire(import.meta.url);
const topology = JSON.parse(readFileSync(require.resolve('world-atlas/countries-50m.json'), 'utf8'));
const ours = JSON.parse(readFileSync(new URL('../data/world-map.json', import.meta.url), 'utf8'));
const byName = new Map(ours.map((c) => [c.nameEn, c.id]));

const object = topology.objects.countries;
object.geometries = object.geometries
  .filter((g) => g.id !== '010') // Antarctica is not part of the game map.
  .map((g) => ({ type: g.type, arcs: g.arcs, id: byName.get(g.properties.name) ?? g.id }))
  .filter((g) => g.id);
delete topology.objects.land;
writeFileSync(new URL('../data/world-topo.json', import.meta.url), JSON.stringify(topology));
const missing = ours.filter((c) => !object.geometries.some((g) => g.id === c.id)).map((c) => c.nameEn);
console.log(`${object.geometries.length} countries; not in topology: ${missing.join(', ') || 'none'}`);

// Must match engine/projection.ts.
const projection = geoNaturalEarth1().scale(185.0373636764181).translate([500, 293.1181]);
const toPath = geoPath(projection).digits(1);
const shapes = Object.fromEntries(object.geometries.map((g) => [g.id, toPath(feature(topology, g))]));
writeFileSync(new URL('../data/world-shapes.json', import.meta.url), JSON.stringify(shapes));
console.log(`world-shapes.json: ${Object.keys(shapes).length} outlines`);
