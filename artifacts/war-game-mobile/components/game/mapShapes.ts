import { geoPath } from 'd3-geo';
import { merge, mesh } from 'topojson-client';
import topologyJson from '@/data/world-topo.json';
import midDetail from '@/data/world-map-mid.json';
import shapesJson from '@/data/world-shapes.json';
import { projection } from '@/engine/projection';

/**
 * Country shapes built from a shared-arc topology, so that:
 * - a nation and every territory it annexed render as ONE shape (no seam, no smudge);
 * - borders are drawn once, only where two different nations meet.
 * Every result is cached; ownership changes only recompute the affected shapes.
 */
type Topo = Parameters<typeof mesh>[0];
type Geometry = Record<string, unknown>;
type Collection = Parameters<typeof mesh>[1];
type Edge = { id?: string | number };

const topology = topologyJson as unknown as Topo;
const countries = (topologyJson as unknown as { objects: { countries: Collection & { geometries: (Geometry & Edge)[] } } })
  .objects.countries;
const GEOMETRY = new Map<string, Geometry>(countries.geometries.map((g) => [String(g.id), g]));
const FALLBACK = new Map((midDetail as { id: string; path: string }[]).map((c) => [c.id, c.path]));
const toPath = geoPath(projection).digits(1);

const countryCache = new Map<string, string>();
const groupCache = new Map<string, string>();
let borderCache: { key: string; path: string } | null = null;
let coastCache: string | null = null;

/** One territory's outline. */
export function countryShape(id: string): string {
  let path = countryCache.get(id);
  if (path === undefined) {
    path = (shapesJson as Record<string, string>)[id] ?? FALLBACK.get(id) ?? '';
    countryCache.set(id, path);
  }
  return path;
}

/** Several territories merged into a single outline, inner borders dissolved. */
export function groupShape(ids: string[]): string {
  if (ids.length === 1) return countryShape(ids[0]);
  const key = [...ids].sort().join(',');
  let path = groupCache.get(key);
  if (path === undefined) {
    const geometries = ids.flatMap((id) => (GEOMETRY.has(id) ? [GEOMETRY.get(id)!] : []));
    const outside = ids.filter((id) => !GEOMETRY.has(id)).map((id) => FALLBACK.get(id) ?? '');
    path = [toPath(merge(topology, geometries as never) as never) ?? '', ...outside].join(' ');
    if (groupCache.size > 400) groupCache.clear();
    groupCache.set(key, path);
  }
  return path;
}

/** Borders only between territories in different groups (different nations / colours). */
export function borderShape(groupOf: (id: string) => string, key: string): string {
  if (borderCache?.key === key) return borderCache.path;
  const path = toPath(mesh(topology, countries, (a, b) =>
    a !== b && groupOf(String((a as Edge).id)) !== groupOf(String((b as Edge).id)))) ?? '';
  borderCache = { key, path };
  return path;
}

/** Every coastline (edges with land on one side only). */
export function coastShape(): string {
  coastCache ??= toPath(mesh(topology, countries, (a, b) => a === b)) ?? '';
  return coastCache;
}

type Pt = { x: number; y: number };
const borderPointCache = new Map<string, Pt[]>();

/** Projected points every `step` map units along a mesh (MultiLineString in lon/lat). */
function sampleMesh(lines: number[][][], step: number): Pt[] {
  const out: Pt[] = [];
  for (const line of lines) {
    let prev: Pt | null = null;
    let carried = 0;
    for (const [lon, lat] of line) {
      const projected = projection([lon, lat]);
      if (!projected) continue;
      const p = { x: projected[0], y: projected[1] };
      if (!prev) {
        out.push(p);
      } else {
        const len = Math.hypot(p.x - prev.x, p.y - prev.y);
        carried += len;
        if (carried >= step) {
          out.push(p);
          carried = 0;
        }
      }
      prev = p;
    }
    if (prev) out.push(prev);
  }
  return out;
}

/**
 * Points along the stretch of `territoryId`'s border that touches land matching `isSource`
 * (e.g. the attacker's territories); with `coast`, along its coastline instead. Cached by `key`.
 */
export function borderPoints(territoryId: string, isSource: (id: string) => boolean, key: string, step: number, coast = false): Pt[] {
  const cacheKey = `${territoryId}|${coast ? 'coast' : key}|${step.toFixed(2)}`;
  let points = borderPointCache.get(cacheKey);
  if (!points) {
    const id = (g: unknown) => String((g as Edge).id);
    const lines = mesh(topology, countries, coast
      ? (a, b) => a === b && id(a) === territoryId
      : (a, b) => a !== b && ((id(a) === territoryId && isSource(id(b))) || (id(b) === territoryId && isSource(id(a)))));
    points = sampleMesh((lines as unknown as { coordinates: number[][][] }).coordinates ?? [], step);
    if (borderPointCache.size > 300) borderPointCache.clear();
    borderPointCache.set(cacheKey, points);
  }
  return points;
}
