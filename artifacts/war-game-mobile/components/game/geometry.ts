import { COUNTRIES } from '@/constants/game';

export type Box = { minX: number; minY: number; maxX: number; maxY: number };
export type Point = { x: number; y: number };

export const MAP_W = 1000;
export const MAP_H = 520;

/** Bounds of a country's largest landmass, so labels, arrows and zoom ignore far-flung islands. */
function mainlandBox(path: string): Box {
  let best: number[] = [];
  for (const part of path.split('M')) {
    const numbers = (part.match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number);
    if (numbers.length > best.length) best = numbers;
  }
  const box = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
  for (let i = 0; i + 1 < best.length; i += 2) {
    box.minX = Math.min(box.minX, best[i]);
    box.maxX = Math.max(box.maxX, best[i]);
    box.minY = Math.min(box.minY, best[i + 1]);
    box.maxY = Math.max(box.maxY, best[i + 1]);
  }
  return box;
}

export const BOXES = new Map(COUNTRIES.map((country) => [country.id, mainlandBox(country.path)]));
export const CENTERS = new Map(
  [...BOXES].map(([id, b]) => [id, { x: (b.minX + b.maxX) / 2, y: (b.minY + b.maxY) / 2 }]),
);

type Ring = { box: Box; points: number[] };
let rings: Map<string, Ring[]> | null = null;

function parseRings(): Map<string, Ring[]> {
  const result = new Map<string, Ring[]>();
  for (const country of COUNTRIES) {
    const list: Ring[] = [];
    for (const part of country.path.split('M')) {
      const points = (part.match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number);
      if (points.length < 6) continue;
      const box = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
      for (let i = 0; i + 1 < points.length; i += 2) {
        box.minX = Math.min(box.minX, points[i]);
        box.maxX = Math.max(box.maxX, points[i]);
        box.minY = Math.min(box.minY, points[i + 1]);
        box.maxY = Math.max(box.maxY, points[i + 1]);
      }
      list.push({ box, points });
    }
    result.set(country.id, list);
  }
  return result;
}

function inside(points: number[], x: number, y: number): boolean {
  let hit = false;
  for (let i = 0, j = points.length - 2; i < points.length; j = i, i += 2) {
    const xi = points[i];
    const yi = points[i + 1];
    const xj = points[j];
    const yj = points[j + 1];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit;
  }
  return hit;
}

/**
 * Build the hit-test cache before the first tap: parsing every country path mid-gesture freezes
 * the JS thread for a visible moment. GameMap calls this after its first paint.
 */
export function warmGeometry() {
  rings ??= parseRings();
}

/** The country under a point in map coordinates, if any. */
export function countryAt(x: number, y: number): string | null {
  rings ??= parseRings();
  for (const [id, list] of rings) {
    for (const ring of list) {
      const b = ring.box;
      if (x < b.minX || x > b.maxX || y < b.minY || y > b.maxY) continue;
      if (inside(ring.points, x, y)) return id;
    }
  }
  return null;
}

export function insideCountry(id: string, x: number, y: number): boolean {
  rings ??= parseRings();
  return (rings.get(id) ?? []).some((ring) => {
    const b = ring.box;
    return x >= b.minX && x <= b.maxX && y >= b.minY && y <= b.maxY && inside(ring.points, x, y);
  });
}

/**
 * A point guaranteed inside the country: coastal cities can fall just offshore on the
 * simplified coastline, so they are nudged toward the country's centre until they land.
 */
export function snapInside(id: string, point: Point): Point {
  const center = CENTERS.get(id);
  if (!center || insideCountry(id, point.x, point.y)) return point;
  for (let step = 1; step <= 20; step += 1) {
    const t = step / 20;
    const candidate = { x: point.x + (center.x - point.x) * t, y: point.y + (center.y - point.y) * t };
    if (insideCountry(id, candidate.x, candidate.y)) {
      const nudge = Math.min(1, t + 0.05);
      return { x: point.x + (center.x - point.x) * nudge, y: point.y + (center.y - point.y) * nudge };
    }
  }
  return center;
}

/**
 * Default rally point for an assault: the spot inside `fromId` closest to `targetId` along the
 * line between them — i.e. on the shared border, not the capital.
 */
export function borderPoint(fromId: string, targetId: string): Point | null {
  const a = CENTERS.get(fromId);
  const b = CENTERS.get(targetId);
  if (!a || !b) return a ?? null;
  let last: Point | null = null;
  for (let step = 0; step <= 40; step += 1) {
    const t = step / 40;
    const point = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
    if (insideCountry(fromId, point.x, point.y)) last = point;
    else if (last) break;
  }
  if (!last) return snapInside(fromId, a);
  // Pull back a touch so the pin sits clearly inside the launch territory.
  return { x: last.x + (a.x - last.x) * 0.08, y: last.y + (a.y - last.y) * 0.08 };
}
