import { countryAt, CENTERS, MAP_H, MAP_W, type Point } from './geometry';
import { portPoint } from './markers';

/**
 * Where a nation's ships sit at sea, out from its main port: coastal craft just offshore,
 * frigates and destroyers further out, carriers on the open sea. Every point is checked to be
 * water on the map, so a fleet never sits on land.
 */
export type SeaLane = { near: Point; mid: Point; far: Point; dir: Point };

const lanes = new Map<string, SeaLane | null>();
/** In map units (1000 across the world, ~40 km each at the equator). */
const SEARCH_RADIUS = 14;
const NEAR = 1.6;
const MID = 4.5;
const FAR = 9;

function atSea(p: Point): boolean {
  return p.x > 0 && p.x < MAP_W && p.y > 0 && p.y < MAP_H && countryAt(p.x, p.y) === null;
}

/** First water along a ray from `from`, and how far it reaches before land again. */
function probe(from: Point, dir: Point): { start: number; open: number } | null {
  let start = -1;
  for (let r = 0.5; r <= SEARCH_RADIUS; r += 0.5) {
    const p = { x: from.x + dir.x * r, y: from.y + dir.y * r };
    if (start < 0) {
      if (atSea(p)) start = r;
      continue;
    }
    if (!atSea(p)) return { start, open: r - start };
  }
  return start < 0 ? null : { start, open: SEARCH_RADIUS - start };
}

export function seaLane(countryId: string): SeaLane | null {
  if (lanes.has(countryId)) return lanes.get(countryId)!;
  const port = portPoint(countryId);
  const center = CENTERS.get(countryId);
  let lane: SeaLane | null = null;
  if (port) {
    // Pick the direction that reaches water soonest, preferring open water and pointing away from land.
    let best: { dir: Point; start: number; score: number } | null = null;
    for (let i = 0; i < 32; i += 1) {
      const angle = (i / 32) * Math.PI * 2;
      const dir = { x: Math.cos(angle), y: Math.sin(angle) };
      const hit = probe(port, dir);
      if (!hit) continue;
      const outward = center ? (dir.x * (port.x - center.x) + dir.y * (port.y - center.y)) / (Math.hypot(port.x - center.x, port.y - center.y) || 1) : 0;
      const score = hit.start - Math.min(hit.open, FAR) * 0.35 - outward * 0.8;
      if (!best || score < best.score) best = { dir, start: hit.start, score };
    }
    if (best) {
      const along = (r: number): Point => ({ x: port.x + best!.dir.x * r, y: port.y + best!.dir.y * r });
      // Each ring sits as far out as the water allows, never past the next coast.
      const reach = (wanted: number, fallback: Point): Point => {
        let last = fallback;
        for (let r = best!.start; r <= best!.start + wanted; r += 0.5) {
          const p = along(r);
          if (!atSea(p)) break;
          last = p;
        }
        return last;
      };
      const near = reach(NEAR, along(best.start));
      const mid = reach(MID, near);
      const far = reach(FAR, mid);
      lane = { near, mid, far, dir: best.dir };
    }
  }
  lanes.set(countryId, lane);
  return lane;
}
