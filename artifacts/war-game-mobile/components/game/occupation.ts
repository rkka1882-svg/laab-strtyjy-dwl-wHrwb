import type { Strategy } from '@/engine';
import { BOXES, insideCountry, type Point } from './geometry';

/**
 * Where an invader holds ground inside a territory, drawn like a real front:
 * the advance starts along the whole shared border (or the coast it landed on) and spreads
 * over the land as a "cost to reach" field. Natural irregularity comes from smooth noise;
 * the plan shapes the field — armoured thrusts down corridors to the capital and cities,
 * a pincer from both ends of the border, a ring tightening on the capital, or scattered
 * air-assault pockets. The occupied area is the cheapest `depth` share of the land,
 * outlined with marching squares.
 */
export type FrontUnit = { at: Point; ux: number; uy: number };
export type OccupationShape = {
  fill: string;
  line: string;
  /** Troops on the line of contact, each facing the ground still to be taken. */
  units: FrontUnit[];
  /** Points on the contact line itself, spread along its whole length, each with the direction
   * of the ground still to be taken: where both armies' troops stand face to face. */
  contacts: FrontUnit[];
  /** Troops holding ground well behind the line. */
  garrison: Point[];
  /** Grid spacing, for placing the defenders just across the line. */
  cell: number;
};

/** Picks up to `count` points spread out over the list (greedy farthest-point sampling). */
function spread<T>(items: T[], at: (item: T) => Point, count: number, minGap: number): T[] {
  if (!items.length) return [];
  const chosen: T[] = [items[Math.floor(items.length / 2)]];
  while (chosen.length < count) {
    let best: T | null = null;
    let bestD = minGap;
    for (const item of items) {
      const p = at(item);
      let d = Infinity;
      for (const c of chosen) d = Math.min(d, Math.hypot(p.x - at(c).x, p.y - at(c).y));
      if (d > bestD) { bestD = d; best = item; }
    }
    if (!best) break;
    chosen.push(best);
  }
  return chosen;
}

type Field = {
  nx: number;
  ny: number;
  x0: number;
  y0: number;
  cell: number;
  cost: Float32Array;
  /** 1 for grid points inside the territory. */
  inside: Uint8Array;
  /** Costs of grid points inside the territory, ascending: the depth → threshold lookup. */
  sorted: Float32Array;
};

const GRID = 56;
const fieldCache = new Map<string, Field>();
const insideCache = new Map<string, Uint8Array>();

function hash(seed: string, i: number, j: number): number {
  let h = 2166136261 ^ (i * 374761393) ^ (j * 668265263);
  for (let k = 0; k < seed.length; k += 1) h = Math.imul(h ^ seed.charCodeAt(k), 16777619);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

/** Smooth value noise in −1…1 over the unit square, `cells` lattice cells across. */
function noise(seed: string, u: number, v: number, cells: number): number {
  const x = u * cells;
  const y = v * cells;
  const i = Math.floor(x);
  const j = Math.floor(y);
  const fx = x - i;
  const fy = y - j;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const a = hash(seed, i, j);
  const b = hash(seed, i + 1, j);
  const c = hash(seed, i, j + 1);
  const d = hash(seed, i + 1, j + 1);
  return (a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy) * 2 - 1;
}

function segmentDistance(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(p.x - a.x - dx * t, p.y - a.y - dy * t);
}

export type OccupationInput = {
  id: string;
  attackerId: string;
  strategy: Strategy;
  /** Share of the territory held, 0…1. */
  depth: number;
  /** Points along the border (or coast) the invasion came across. */
  sources: Point[];
  /** Where the attack was launched or pinned: the advance is strongest near it. */
  launch: Point | null;
  /** The capital or main objective. */
  target: Point;
  /** Other places armoured columns head for (ports, oil fields, mines). */
  objectives: Point[];
  /** Changes whenever the inputs above change (except depth). */
  key: string;
};

function buildField(input: OccupationInput): Field | null {
  const box = BOXES.get(input.id);
  if (!box || !input.sources.length) return null;
  const w = box.maxX - box.minX;
  const h = box.maxY - box.minY;
  const L = Math.max(w, h) || 1;
  const cell = L / GRID;
  const nx = Math.max(2, Math.ceil(w / cell) + 1);
  const ny = Math.max(2, Math.ceil(h / cell) + 1);
  const x0 = box.minX;
  const y0 = box.minY;

  let inside = insideCache.get(input.id);
  if (!inside || inside.length !== nx * ny) {
    inside = new Uint8Array(nx * ny);
    for (let j = 0; j < ny; j += 1) {
      for (let i = 0; i < nx; i += 1) inside[j * nx + i] = insideCountry(input.id, x0 + i * cell, y0 + j * cell) ? 1 : 0;
    }
    insideCache.set(input.id, inside);
  }

  const seed = `${input.id}:${input.attackerId}`;
  // Sources near the launch point push hardest; the rest of the border still moves.
  const weighted = input.sources.map((s) => ({ s, w: input.launch ? 0.45 * Math.hypot(s.x - input.launch.x, s.y - input.launch.y) : 0 }));
  const nearestCost = (p: Point, list: typeof weighted) => {
    let best = Infinity;
    for (const { s, w: bias } of list) {
      const d = Math.hypot(p.x - s.x, p.y - s.y) + bias;
      if (d < best) best = d;
    }
    return best;
  };

  // Pincer: the two ends of the invaded border, not its middle.
  let arms: [typeof weighted, typeof weighted] | null = null;
  if (input.strategy === 'flank') {
    const cx = input.sources.reduce((n, s) => n + s.x, 0) / input.sources.length;
    const cy = input.sources.reduce((n, s) => n + s.y, 0) / input.sources.length;
    let ax = input.target.x - cx;
    let ay = input.target.y - cy;
    const len = Math.hypot(ax, ay) || 1;
    ax /= len;
    ay /= len;
    const side = (s: Point) => (s.x - cx) * -ay + (s.y - cy) * ax;
    const sides = weighted.map((row) => side(row.s));
    const spread = Math.max(...sides.map(Math.abs)) || 1;
    const left = weighted.filter((_, i) => sides[i] < -spread * 0.35);
    const right = weighted.filter((_, i) => sides[i] > spread * 0.35);
    if (left.length && right.length) arms = [left, right];
  }

  // Blitz: armoured columns from the strongest crossing towards the capital and key sites.
  const start = weighted.reduce((best, row) => (row.w < best.w ? row : best), weighted[0]).s;
  const corridors = [input.target, ...input.objectives.slice(0, 2)].map((goal) => [start, goal] as const);

  const cost = new Float32Array(nx * ny);
  for (let j = 0; j < ny; j += 1) {
    for (let i = 0; i < nx; i += 1) {
      const p = { x: x0 + i * cell, y: y0 + j * cell };
      const u = (p.x - x0) / L;
      const v = (p.y - y0) / L;
      const rough = noise(seed, u, v, 3) * 0.5 + noise(seed, u, v, 7) * 0.35 + noise(seed, u, v, 16) * 0.15;
      const fromBorder = nearestCost(p, weighted);
      // Towns and oil fields are taken as salients; the capital holds out longer.
      const toCity = Math.hypot(p.x - input.target.x, p.y - input.target.y);
      let towns = 0;
      for (const o of input.objectives) towns += Math.exp(-((Math.hypot(p.x - o.x, p.y - o.y) / (0.07 * L)) ** 2));
      const terrain = -0.12 * L * Math.min(1, towns) + 0.15 * L * Math.exp(-((toCity / (0.09 * L)) ** 2));
      let c: number;
      switch (input.strategy) {
        case 'blitz': {
          const corridor = Math.min(...corridors.map(([a, b]) => segmentDistance(p, a, b)));
          c = fromBorder * (1 - 0.6 * Math.exp(-((corridor / (0.08 * L)) ** 2))) + 0.14 * L * rough + terrain;
          break;
        }
        case 'flank':
          c = (arms ? Math.min(nearestCost(p, arms[0]), nearestCost(p, arms[1])) : fromBorder) + 0.18 * L * rough + terrain;
          break;
        case 'siege': {
          // Advance from the border, then throw a ring round the capital: the band around
          // the city falls early, the city itself last.
          const ringRadius = 0.16 * L;
          const ring = 2.4 * Math.abs(toCity - ringRadius) + 0.28 * L;
          c = Math.min(fromBorder, ring) + 0.12 * L * rough;
          break;
        }
        case 'air':
          c = 0.65 * fromBorder + 0.35 * L * (noise(seed, u, v, 7) * 0.8 + noise(seed, u, v, 15) * 0.2);
          break;
        default:
          c = fromBorder + 0.22 * L * rough + terrain;
      }
      cost[j * nx + i] = c;
    }
  }
  const insideCosts: number[] = [];
  for (let k = 0; k < cost.length; k += 1) if (inside[k]) insideCosts.push(cost[k]);
  if (!insideCosts.length) return null;
  return { nx, ny, x0, y0, cell, cost, inside, sorted: Float32Array.from(insideCosts.sort((a, b) => a - b)) };
}

function fieldFor(input: OccupationInput): Field | null {
  const cacheKey = `${input.id}|${input.attackerId}|${input.strategy}|${input.key}`;
  let field = fieldCache.get(cacheKey);
  if (!field) {
    const built = buildField(input);
    if (!built) return null;
    field = built;
    if (fieldCache.size > 60) fieldCache.clear();
    fieldCache.set(cacheKey, field);
  }
  return field;
}

function thresholdOf(field: Field, depth: number): number {
  return field.sorted[Math.min(field.sorted.length - 1, Math.floor(Math.min(1, depth) * (field.sorted.length - 1)))];
}

/** Whether a map point lies in the ground this invader holds (same field as the drawn zone). */
export function occupiedAt(input: OccupationInput, point: Point): boolean {
  if (input.depth <= 0.005) return false;
  const field = fieldFor(input);
  if (!field) return false;
  const i = Math.round((point.x - field.x0) / field.cell);
  const j = Math.round((point.y - field.y0) / field.cell);
  if (i < 0 || j < 0 || i >= field.nx || j >= field.ny) return false;
  return field.cost[j * field.nx + i] <= thresholdOf(field, input.depth);
}

const shapeCache = new Map<string, OccupationShape>();

/**
 * The drawn zone, cached by field and depth: the map redraws every week, but most fronts did not
 * move, and the same object back lets their layer skip the redraw.
 */
export function occupationShape(input: OccupationInput): OccupationShape | null {
  if (input.depth <= 0.005) return null;
  const field = fieldFor(input);
  if (!field) return null;
  const cacheKey = `${input.id}|${input.attackerId}|${input.strategy}|${input.key}|${thresholdOf(field, input.depth)}`;
  let shape = shapeCache.get(cacheKey);
  if (!shape) {
    shape = buildShape(field, input);
    if (shapeCache.size > 120) shapeCache.clear();
    shapeCache.set(cacheKey, shape);
  }
  return shape;
}

function buildShape(field: Field, input: OccupationInput): OccupationShape {
  const { nx, ny, x0, y0, cell, cost, inside } = field;
  const threshold = thresholdOf(field, input.depth);
  const f = (i: number, j: number) => threshold - cost[j * nx + i];
  const X = (i: number) => x0 + i * cell;
  const Y = (j: number) => y0 + j * cell;
  const r = (n: number) => Math.round(n * 10) / 10;

  const fill: string[] = [];
  const line: string[] = [];
  const segments: [Point, Point][] = [];
  for (let j = 0; j < ny - 1; j += 1) {
    let runStart = -1;
    for (let i = 0; i < nx - 1; i += 1) {
      const corners = [
        { p: { x: X(i), y: Y(j) }, v: f(i, j) },
        { p: { x: X(i + 1), y: Y(j) }, v: f(i + 1, j) },
        { p: { x: X(i + 1), y: Y(j + 1) }, v: f(i + 1, j + 1) },
        { p: { x: X(i), y: Y(j + 1) }, v: f(i, j + 1) },
      ];
      const full = corners.every((c) => c.v > 0);
      // Fully held cells merge into one rectangle per row run, keeping the path short.
      if (full) {
        if (runStart < 0) runStart = i;
        if (i < nx - 2) continue;
      }
      if (runStart >= 0) {
        const end = full ? i + 1 : i;
        fill.push(`M${r(X(runStart))},${r(Y(j))}H${r(X(end))}V${r(Y(j + 1))}H${r(X(runStart))}Z`);
        runStart = -1;
        if (full) continue;
      }
      if (corners.every((c) => c.v <= 0)) continue;
      const poly: Point[] = [];
      const cross: Point[] = [];
      for (let k = 0; k < 4; k += 1) {
        const a = corners[k];
        const b = corners[(k + 1) % 4];
        if (a.v > 0) poly.push(a.p);
        if ((a.v > 0) !== (b.v > 0)) {
          const t = a.v / (a.v - b.v);
          const q = { x: a.p.x + (b.p.x - a.p.x) * t, y: a.p.y + (b.p.y - a.p.y) * t };
          poly.push(q);
          cross.push(q);
        }
      }
      if (poly.length >= 3) fill.push(`M${poly.map((q) => `${r(q.x)},${r(q.y)}`).join('L')}Z`);
      for (let k = 0; k + 1 < cross.length; k += 2) {
        segments.push([cross[k], cross[k + 1]]);
        line.push(`M${r(cross[k].x)},${r(cross[k].y)}L${r(cross[k + 1].x)},${r(cross[k + 1].y)}`);
      }
    }
  }

  // Troops spread along the whole front, each facing the ground still to be taken.
  const sample = (p: Point) => {
    const i = Math.max(0, Math.min(nx - 1, Math.round((p.x - x0) / cell)));
    const j = Math.max(0, Math.min(ny - 1, Math.round((p.y - y0) / cell)));
    return f(i, j);
  };
  const facing = ([a, b]: [Point, Point]): FrontUnit => {
    const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    let ux = -(b.y - a.y);
    let uy = b.x - a.x;
    const len = Math.hypot(ux, uy) || 1;
    ux /= len;
    uy /= len;
    if (sample({ x: mid.x + ux * cell * 1.5, y: mid.y + uy * cell * 1.5 }) > 0) {
      ux = -ux;
      uy = -uy;
    }
    return { at: mid, ux, uy };
  };
  const contacts = spread(segments, ([a, b]) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }), 40, cell * 1.1).map(facing);
  const count = Math.max(3, Math.min(8, Math.round(segments.length / 5)));
  const picked = spread(segments, ([a, b]) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }), count, cell * 2.5);
  const units = picked.length
    ? picked.map(([a, b]) => {
        const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
        let ux = -(b.y - a.y);
        let uy = b.x - a.x;
        const len = Math.hypot(ux, uy) || 1;
        ux /= len;
        uy /= len;
        if (sample({ x: mid.x + ux * cell * 1.5, y: mid.y + uy * cell * 1.5 }) > 0) {
          ux = -ux;
          uy = -uy;
        }
        return { at: { x: mid.x - ux * cell * 1.2, y: mid.y - uy * cell * 1.2 }, ux, uy };
      })
    : [];
  // A garrison on ground taken well before: deep inside the held area, away from the line.
  const deep: Point[] = [];
  for (let j = 1; j < ny - 1; j += 2) {
    for (let i = 1; i < nx - 1; i += 2) {
      const v = f(i, j);
      if (inside[j * nx + i] && v > 0 && v > threshold * 0.45) deep.push({ x: X(i), y: Y(j) });
    }
  }
  const garrison = spread(deep, (p) => p, Math.min(4, Math.ceil(count / 2)), cell * 4);
  return { fill: fill.join(''), line: line.join(''), units, contacts, garrison, cell };
}
