import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Circle, ClipPath, Defs, G, Line, Path, Polygon, Rect, Text as SvgText } from 'react-native-svg';
import { nationColor } from '@/components/campaign/format';
import { COUNTRY_BY_ID } from '@/constants/game';
import {
  CAPITALS,
  CHOKEPOINTS,
  RESOURCE_SITES,
  UNITS,
  isAirUnit,
  isNavalUnit,
  areAllied,
  defenders,
  enemiesOf,
  heldShare,
  isAtWar,
  truceWeeks,
  neighborsOf,
  project,
  type BattleCondition,
  type BattleLog,
  type CombatOperation,
  type Inventory,
  type ResourceKind,
  type Strategy,
  type Hold,
  type Territory,
  type World,
} from '@/engine';
import { BOXES, CENTERS, type Point } from './geometry';
import { capitalPoint, minePoint, oilPoint, portPoint, targetPoint } from './markers';
import { borderPoints } from './mapShapes';
import { FleetLayer, NavalBattle, isSeaBattle } from './NavalLayer';
import { occupationShape, occupiedAt, type OccupationInput, type OccupationShape } from './occupation';

/** How long a fresh battle plays on the map, in milliseconds. */
/** Flights, interception and ground effects remain visible long enough to read as a battle. */
const ANIMATION_MS = 12_000;
/** At most this many battles animate at once, all of them the player's own. */
const MAX_ANIMATED = 2;
/** ~8 fps is enough for map markers and keeps the JS thread free for touches and the weekly tick. */
const FRAME_MS = 125;
const PLANE =
  'M1,0 L0.25,0.12 L-0.05,0.8 L-0.28,0.8 L-0.12,0.12 L-0.65,0.1 L-0.82,0.38 L-0.98,0.38 L-0.88,0 L-0.98,-0.38 L-0.82,-0.38 L-0.65,-0.1 L-0.12,-0.12 L-0.28,-0.8 L-0.05,-0.8 L0.25,-0.12 Z';
// Keeps `name` live (a getter on the source) so labels follow the chosen language.
const SITES = RESOURCE_SITES.map((site) => ({
  get name() { return site.name; },
  kind: site.kind,
  territoryId: site.territoryId,
  ...project(site.lon, site.lat),
}));

type Colors = { player: string; ally: string; enemy: string };

function sideColor(world: World, nationId: string, colors: Colors): string {
  const playerId = world.playerId ?? '';
  if (nationId === playerId) return colors.player;
  if (areAllied(world, playerId, nationId)) return colors.ally;
  if (isAtWar(world, playerId, nationId)) return colors.enemy;
  return nationColor(nationId);
}

function homeCenter(world: World, nationId: string): Point | undefined {
  return CENTERS.get(world.nations[nationId]?.homeId ?? nationId);
}

type LandZone = { holderId: string; settled: boolean; input: OccupationInput };

/**
 * Every nation's ground inside a territory as drawable inputs: invaders' fronts (`holds`) and
 * partners' settled zones (`zones`), each pushed from that nation's own side of the border.
 */
export function landZones(world: World, t: Territory): LandZone[] {
  const rows: [string, Hold, boolean][] = [
    ...Object.entries(t.holds ?? {}).map(([id, hold]) => [id, hold, false] as [string, Hold, boolean]),
    ...Object.entries(t.zones ?? {}).map(([id, zone]) => [id, zone, true] as [string, Hold, boolean]),
  ];
  return rows.filter(([id, hold]) => world.nations[id]?.alive && hold.share > 0.5).flatMap(([holderId, hold, settled]) => {
    const from = hold.pin ?? (hold.from ? CENTERS.get(hold.from) : homeCenter(world, holderId));
    // The plan of the assault holding this front, or of its last battle.
    const op = world.operations.find((row) => row.status === 'active' && row.territoryId === t.id && row.attackerId === holderId);
    const lastBattle = world.battles.find((b) => b.territoryId === t.id && b.attackerId === holderId);
    const strategy: Strategy = op?.plan.strategy ?? lastBattle?.strategy ?? 'standard';
    const pincerFromId = op?.visual.pincerFromId ?? lastBattle?.pincerFromId ?? null;
    const target = capitalPoint(t.id) ?? CENTERS.get(t.id);
    const box = BOXES.get(t.id);
    if (!target) return [];
    const step = box ? Math.max(box.maxX - box.minX, box.maxY - box.minY) / 45 : 1;
    // The invasion comes across every stretch of border the holder has (both arms of a
    // pincer included), or the side it first came from; with no land border it comes
    // ashore on the coast nearest the launch.
    const sourceIds = neighborsOf(t.id).filter((n) => world.territories[n]?.ownerId === holderId || n === pincerFromId || n === hold.from);
    let sources = borderPoints(t.id, (n) => sourceIds.includes(n), sourceIds.join(','), step);
    if (!sources.length && from) {
      const coast = borderPoints(t.id, () => false, '', step, true);
      const ranked = coast.map((p) => ({ p, d: Math.hypot(p.x - from.x, p.y - from.y) })).sort((x, y) => x.d - y.d);
      sources = ranked.slice(0, Math.max(3, Math.ceil(ranked.length * 0.15))).map((row) => row.p);
    }
    if (!sources.length && from) sources = [from];
    const objectives = [portPoint(t.id), ...SITES.filter((site) => site.territoryId === t.id)]
      .filter((p): p is Point => !!p && Math.hypot(p.x - target.x, p.y - target.y) > step * 3);
    return [{
      holderId,
      settled,
      input: {
        id: t.id, attackerId: holderId, strategy, depth: hold.share / 100, sources, launch: from ?? null, target, objectives,
        key: `${sourceIds.join(',')}|${from ? `${Math.round(from.x)},${Math.round(from.y)}` : ''}`,
      },
    }];
  });
}

/** Which nation holds the ground at a tapped map point inside a territory, if any invader or partner does. */
export function holderAt(world: World, territoryId: string, point: Point): string | null {
  const t = world.territories[territoryId];
  if (!t) return null;
  for (const zone of landZones(world, t)) if (occupiedAt(zone.input, point)) return zone.holderId;
  return null;
}

/** Geometry of an advance into a territory: the axis of attack and how deep the front has moved. */
function advanceGeometry(targetId: string, from: Point | undefined, depth: number) {
  const box = BOXES.get(targetId);
  const center = CENTERS.get(targetId);
  if (!box || !center) return null;
  const origin = from ?? { x: center.x, y: box.minY - 10 };
  let ux = center.x - origin.x;
  let uy = center.y - origin.y;
  const length = Math.hypot(ux, uy) || 1;
  ux /= length;
  uy /= length;
  const vx = -uy;
  const vy = ux;
  const corners = [
    [box.minX, box.minY],
    [box.maxX, box.minY],
    [box.minX, box.maxY],
    [box.maxX, box.maxY],
  ];
  const along = corners.map(([x, y]) => (x - center.x) * ux + (y - center.y) * uy);
  const sMin = Math.min(...along);
  const sMax = Math.max(...along);
  const sFront = sMin + depth * (sMax - sMin);
  const big = (sMax - sMin) * 2 + (box.maxX - box.minX) + (box.maxY - box.minY);
  const at = (s: number, t: number): Point => ({ x: center.x + ux * s + vx * t, y: center.y + uy * s + vy * t });
  const zone = [at(sMin - big, big), at(sFront, big), at(sFront, -big), at(sMin - big, -big)];
  const half = Math.max(box.maxX - box.minX, box.maxY - box.minY) / 2;
  const across = corners.map(([x, y]) => (x - center.x) * vx + (y - center.y) * vy);
  const lateral = Math.max(...across.map(Math.abs)) || 1;
  return {
    zone, frontA: at(sFront, big), frontB: at(sFront, -big), front: at(sFront, 0), origin, ux, uy, vx, vy, half, center,
    sMin, sMax, lateral, big, at,
  };
}

function pointsAttr(points: Point[]): string {
  return points.map((p) => `${p.x},${p.y}`).join(' ');
}

/** A chevron unit marker pointing along the axis of advance. */
function Unit({ at, ux, uy, k, color }: { at: Point; ux: number; uy: number; k: number; color: string }) {
  const angle = (Math.atan2(uy, ux) * 180) / Math.PI;
  return (
    <G transform={`translate(${at.x} ${at.y}) rotate(${angle}) scale(${k})`}>
      <Rect x={-6} y={-4.5} width={12} height={9} rx={2} fill={color} stroke="#FFFFFF" strokeWidth={1.2} />
      <Path d="M-2.5,-2.5 L1.5,0 L-2.5,2.5" stroke="#FFFFFF" strokeWidth={1.4} fill="none" />
    </G>
  );
}

/** A tank in profile: tracks, hull, turret and gun pointing at the enemy. */
function Tank({ at, facing, k, color }: { at: Point; facing: number; k: number; color: string }) {
  const sx = facing < 0 ? -1 : 1;
  return (
    <G transform={`translate(${at.x} ${at.y}) scale(${1.5 * k * sx} ${1.5 * k})`}>
      <Line x1={1.5} y1={-3.4} x2={7.2} y2={-3.4} stroke="#0B0F14" strokeWidth={1.1} strokeLinecap="round" />
      <Path d="M-5.6,0.4 L5.6,0.4 L4.4,2.6 L-4.4,2.6 Z" fill="#20262C" stroke="#F4F6F8" strokeWidth={0.4} />
      <Rect x={-5} y={-2.2} width={10} height={2.8} rx={0.8} fill={color} stroke="#F4F6F8" strokeWidth={0.5} />
      <Rect x={-2.4} y={-4.6} width={4.8} height={2.6} rx={1} fill={color} stroke="#F4F6F8" strokeWidth={0.5} />
    </G>
  );
}

/** One tank pictogram stands for this many tanks on the front. */
const TANKS_PER_ICON = 150;
const MAX_TANK_ICONS = 8;

function tankIcons(tanks: number): number {
  return tanks > 0 ? Math.max(1, Math.min(MAX_TANK_ICONS, Math.round(tanks / TANKS_PER_ICON))) : 0;
}

/** One dot stands for this many soldiers; a mobilized army visibly floods the front. */
const TROOPS_PER_DOT = 1200;
const MAX_DOTS = 120;

function dotCount(troops: number): number {
  return Math.max(3, Math.min(MAX_DOTS, Math.round(troops / TROOPS_PER_DOT)));
}

/** Small deterministic jitter in −1…1, so dots stay put between frames and renders. */
function wobble(i: number, salt: number): number {
  const x = Math.sin(i * 12.9898 + salt * 78.233) * 43758.5453;
  return (x - Math.floor(x)) * 2 - 1;
}

/**
 * Troops as dots on both sides of the contact line, as many as each side has soldiers there:
 * the attacker's ranks behind the line, the defender's massed across it, filling deeper rows
 * as the numbers grow, plus small clusters holding ground taken earlier.
 */
function Troops({ shape, k, color, defenderColor, attackers, defending, attackerTanks, defenderTanks }: {
  shape: OccupationShape; k: number; color: string; defenderColor: string; attackers: number; defending: number;
  attackerTanks: number; defenderTanks: number;
}) {
  const contacts = shape.contacts.length ? shape.contacts : shape.units;
  if (!contacts.length) return null;
  const row = Math.max(shape.cell * 0.9, 4.5 * k);
  const r = 2.4 * k;
  const place = (j: number, side: 1 | -1, salt: number) => {
    const c = contacts[j % contacts.length];
    const layer = Math.floor(j / contacts.length);
    const depth = row * (0.8 + layer * 0.85) + wobble(j, salt) * row * 0.25;
    const lateral = wobble(j, salt + 7) * row * 0.45;
    return {
      x: c.at.x + c.ux * depth * side - c.uy * lateral,
      y: c.at.y + c.uy * depth * side + c.ux * lateral,
    };
  };
  return (
    <G>
      {shape.garrison.flatMap((at, i) =>
        [0, 1, 2].map((n) => (
          <Circle key={`g${i}-${n}`} cx={at.x + wobble(i * 3 + n, 3) * 3 * k} cy={at.y + wobble(i * 3 + n, 5) * 3 * k}
            r={r * 0.8} fill={color} stroke="#FFFFFF" strokeWidth={0.7 * k} opacity={0.85} />
        )),
      )}
      {Array.from({ length: dotCount(defending) }, (_, j) => {
        const at = place(j, 1, 11);
        // المدافع: نقاط بحافة سوداء؛ المهاجم: نقاط بحافة بيضاء، فيتميزان حتى فوق أرض بلونهما.
        return <Circle key={`d${j}`} cx={at.x} cy={at.y} r={r} fill={defenderColor} stroke="#05070A" strokeWidth={0.9 * k} />;
      })}
      {Array.from({ length: dotCount(attackers) }, (_, j) => {
        const at = place(j, -1, 23);
        return <Circle key={`a${j}`} cx={at.x} cy={at.y} r={r} fill={color} stroke="#FFFFFF" strokeWidth={0.9 * k} />;
      })}
      {/* Armour rides behind each side's infantry, spread along the front and facing the enemy. */}
      {([[attackerTanks, -1, color], [defenderTanks, 1, defenderColor]] as const).flatMap(([tanks, side, tint]) =>
        Array.from({ length: tankIcons(tanks) }, (_, j) => {
          const c = contacts[Math.floor(((j + 0.5) / tankIcons(tanks)) * contacts.length) % contacts.length];
          const depth = row * 2.6;
          const at = { x: c.at.x + c.ux * depth * side, y: c.at.y + c.uy * depth * side };
          const facing = (Math.abs(c.ux) > 0.2 ? c.ux : 1) * -side;
          return <Tank key={`t${side}${j}`} at={at} facing={facing} k={k} color={tint} />;
        }),
      )}
    </G>
  );
}

/**
 * Small-arms fire and shell bursts flickering along fronts where fighting is going on. It ticks on
 * its own slow timer, so only these few sparks redraw, not the map or the occupation shapes.
 */
const Skirmish = memo(function Skirmish({ zones, k }: { zones: { id: string; key: string; shape: OccupationShape | null }[]; k: number }) {
  const [tick, setTick] = useState(0);
  const any = zones.length > 0;
  useEffect(() => {
    if (!any) return;
    const id = setInterval(() => setTick((n) => n + 1), 280);
    return () => clearInterval(id);
  }, [any]);
  if (!any) return null;
  return (
    <G>
      {zones.map(({ id, key, shape }) => (
        <G key={key} clipPath={`url(#occ-${id})`}>
        {(shape?.contacts ?? []).filter((_, i) => i % 3 === 0).map((unit, i) => {
          const roll = (tick * 7 + i * 13 + id.length * 5) % 6;
          if (roll > 2) return null;
          const row = Math.max(shape!.cell * 0.9, 4.5 * k);
          const muzzle = { x: unit.at.x - unit.ux * row * 0.8, y: unit.at.y - unit.uy * row * 0.8 };
          const across = { x: unit.at.x + unit.ux * row * 0.8, y: unit.at.y + unit.uy * row * 0.8 };
          if (roll === 2) {
            // قذيفة تسقط على خط المدافع.
            return <Circle key={`${id}${i}`} cx={across.x + unit.ux * row} cy={across.y + unit.uy * row} r={3.2 * k} fill="#FF7A2A" opacity={0.75} />;
          }
          const from = roll === 0 ? muzzle : across;
          const to = roll === 0 ? across : muzzle;
          return (
            <G key={`${id}${i}`}>
              <Line x1={from.x} y1={from.y} x2={from.x + (to.x - from.x) * 0.7} y2={from.y + (to.y - from.y) * 0.7}
                stroke="#FFE08A" strokeWidth={0.7 * k} opacity={0.85} />
              <Circle cx={from.x} cy={from.y} r={1.4 * k} fill="#FFF3B0" />
            </G>
          );
        })}
        </G>
      ))}
    </G>
  );
});

function Plane({ at, angle, k, color, opacity = 1 }: { at: Point; angle: number; k: number; color: string; opacity?: number }) {
  return (
    <G transform={`translate(${at.x} ${at.y}) rotate(${angle}) scale(${9 * k})`} opacity={opacity}>
      <Path d={PLANE} fill={color} stroke="#000000" strokeWidth={0.08} />
    </G>
  );
}

function ResourceIcon({ kind, x, y, k }: { kind: ResourceKind; x: number; y: number; k: number }) {
  if (kind === 'oil') {
    return (
      <G transform={`translate(${x} ${y}) scale(${k})`}>
        <Path d="M0,-6 C3,-1 4,1 4,3 A4,4 0 0 1 -4,3 C-4,1 -3,-1 0,-6 Z" fill="#111111" stroke="#F5C542" strokeWidth={1.2} />
      </G>
    );
  }
  if (kind === 'gas') {
    return <Circle cx={x} cy={y} r={4 * k} fill="#7FD1FF" stroke="#0B3B5C" strokeWidth={1.2 * k} />;
  }
  if (kind === 'gold') {
    return <Circle cx={x} cy={y} r={4.2 * k} fill="#F5C542" stroke="#6B4E00" strokeWidth={1.2 * k} />;
  }
  return (
    <G transform={`translate(${x} ${y}) rotate(45) scale(${k})`}>
      <Rect x={-3.6} y={-3.6} width={7.2} height={7.2} fill="#B8C4CC" stroke="#33424B" strokeWidth={1.2} />
    </G>
  );
}

type Facility = {
  key: string;
  kind: 'airport' | 'port' | 'oil' | 'mines';
  at: Point;
  level: number;
  /** Map-pixel nudge so icons sharing a city do not overlap. */
  dx: number;
  dy: number;
};

function FacilityIcon({ kind }: { kind: Facility['kind'] }) {
  if (kind === 'airport') return <Path d={PLANE} transform="rotate(-90) scale(5.5)" fill="#FFFFFF" />;
  if (kind === 'port') {
    return (
      <G stroke="#FFFFFF" strokeWidth={1.4} fill="none">
        <Circle cx={0} cy={-3.6} r={1.4} />
        <Line x1={0} y1={-2.2} x2={0} y2={4} />
        <Path d="M-3.8,1.4 Q-3.4,4.4 0,4.4 Q3.4,4.4 3.8,1.4" />
        <Line x1={-2.4} y1={-0.8} x2={2.4} y2={-0.8} />
      </G>
    );
  }
  if (kind === 'oil') {
    return (
      <G stroke="#FFFFFF" strokeWidth={1.3} fill="none">
        <Path d="M-3.4,4.2 L0,-4.2 L3.4,4.2 M-2,0.8 L2,0.8 M-2.8,2.6 L2.8,2.6" />
      </G>
    );
  }
  return (
    <G stroke="#FFFFFF" strokeWidth={1.4} fill="none">
      <Path d="M-3.6,3.6 L3.2,-3.2 M-3.2,-1.6 Q0,-4.6 3.2,-1.6" />
    </G>
  );
}

const FACILITY_COLORS: Record<Facility['kind'], string> = {
  airport: '#2F80ED',
  port: '#16A3A3',
  oil: '#333333',
  mines: '#B07A12',
};

/** Capitals and every invested airport, port, oil field and mine: visible to all, and targetable in war. */
const FacilityLayer = memo(function FacilityLayer({
  capitals,
  facilities,
  px,
  showFacilities,
}: {
  capitals: { id: string; at: Point; name: string }[];
  facilities: Facility[];
  px: number;
  showFacilities: boolean;
}) {
  return (
    <G>
      {capitals.map((capital) => (
        <G key={capital.id} transform={`translate(${capital.at.x} ${capital.at.y}) scale(${px})`}>
          <Polygon
            points="0,-6 1.8,-1.9 6,-1.9 2.6,0.8 3.8,5 0,2.5 -3.8,5 -2.6,0.8 -6,-1.9 -1.8,-1.9"
            fill="#FFD166"
            stroke="#3A2A00"
            strokeWidth={1}
          />
        </G>
      ))}
      {showFacilities
        ? facilities.map((facility) => (
            <G
              key={facility.key}
              transform={`translate(${facility.at.x + facility.dx * px} ${facility.at.y + facility.dy * px}) scale(${px})`}
            >
              <Circle r={7.5} fill={FACILITY_COLORS[facility.kind]} stroke="#FFFFFF" strokeWidth={1.2} />
              <FacilityIcon kind={facility.kind} />
              {facility.level > 0 ? (
                <G transform="translate(6.5 -6.5)">
                  <Circle r={4.6} fill="#FFD166" stroke="#3A2A00" strokeWidth={0.8} />
                  <SvgText y={2.6} fontSize={7} fontWeight="800" fill="#1A1200" textAnchor="middle">
                    {facility.level}
                  </SvgText>
                </G>
              ) : null}
            </G>
          ))
        : null}
    </G>
  );
});

/** Oil fields, gas, gold and mineral deposits at their real coordinates. */
export const ResourceLayer = memo(function ResourceLayer({ px, labels, territoryIds }: { px: number; labels: boolean; territoryIds: Set<string> }) {
  const sites = useMemo(() => SITES.filter((site) => territoryIds.has(site.territoryId)), [territoryIds]);
  return (
    <G>
      {sites.map((site, index) => (
        <G key={index}>
          <ResourceIcon kind={site.kind} x={site.x} y={site.y} k={px} />
          {labels ? (
            <>
              <SvgText
                x={site.x}
                y={site.y + 14 * px}
                fontSize={10 * px}
                fontWeight="700"
                fill="none"
                stroke="#000000"
                strokeOpacity={0.7}
                strokeWidth={2.6 * px}
                textAnchor="middle"
              >
                {site.name}
              </SvgText>
              <SvgText x={site.x} y={site.y + 14 * px} fontSize={10 * px} fontWeight="700" fill="#F7E7B4" textAnchor="middle">
                {site.name}
              </SvgText>
            </>
          ) : null}
        </G>
      ))}
    </G>
  );
});

function useAnimations(world: World) {
  const { battles, tick, operations, playerId } = world;
  const started = useRef(new Map<string, number>());
  const [now, setNow] = useState(Date.now());
  // Only the player's own battles animate, and each weekly battle plays once: an ongoing front
  // used to loop forever and kept the map redrawing on the JS thread for the whole war.
  // جبهة مجمّدة (تثبيت خط أو هدنة) لا تُعرض فيها معركة.
  const mine = (battle: BattleLog) => battle.attackerId === playerId || battle.defenderId === playerId;
  const ongoing = operations.filter((op) => op.status === 'active' && !op.halted && truceWeeks(world, op.attackerId, op.defenderId) === 0);
  const ongoingIds = new Set(ongoing.map((op) => op.id));
  const fresh = [
    ...ongoing.map((op) => op.visual),
    ...battles.filter((b) => tick - b.tick <= 6 && !ongoingIds.has(b.operationId ?? '')),
  ].filter(mine).slice(0, MAX_ANIMATED);
  const keyOf = (battle: BattleLog) => `${battle.id ?? `${battle.territoryId}-${battle.attackerId}-${battle.defenderId}-${battle.target}`}-w${battle.tick}`;
  const freshKeys = new Set(fresh.map(keyOf));
  for (const key of freshKeys) {
    if (!started.current.has(key)) started.current.set(key, Date.now());
  }
  // Forget a battle only once it is no longer shown, so a paused game never replays it.
  for (const key of started.current.keys()) {
    if (!freshKeys.has(key)) started.current.delete(key);
  }
  const active = fresh
    .map((battle) => ({ battle, key: keyOf(battle), start: started.current.get(keyOf(battle))! }))
    .filter(({ start }) => now - start < ANIMATION_MS);
  const running = active.length > 0;
  useEffect(() => {
    if (!running) return;
    let frame = 0;
    let last = 0;
    const loop = () => {
      const t = Date.now();
      if (t - last > FRAME_MS) {
        last = t;
        setNow(t);
      }
      frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frame);
  }, [running]);
  return { active, now };
}

type Props = {
  world: World;
  px: number;
  colors: Colors;
  showResources: boolean;
  labelResources: boolean;
  showFacilities: boolean;
  selectedId: string | null;
  /** Attack being prepared: its rally pin, the target, and where a pin may go (while picking). */
  pinPreview?: { point: Point; targetId: string; validIds: string[] } | null;
};

/**
 * One invader's ground in one territory. Memoised on plain values and a cached shape, so a week
 * redraws only the fronts that actually moved instead of every occupied zone on the map.
 */
const OccupiedZone = memo(function OccupiedZone({ id, settled, color, defenderColor, shape, k, attackers, defending, attackerTanks, defenderTanks }: {
  id: string; settled: boolean; color: string; defenderColor: string; shape: OccupationShape; k: number;
  attackers: number; defending: number; attackerTanks: number; defenderTanks: number;
}) {
  return (
    <G clipPath={`url(#occ-${id})`}>
      <Path d={shape.fill} fill={color} fillOpacity={0.78} />
      {settled ? (
        // A partner's settled zone: a quiet border, no front line or troops.
        <Path d={shape.line} fill="none" stroke="#FFFFFF" strokeOpacity={0.7} strokeWidth={1.2 * k} strokeDasharray={`${3 * k},${2 * k}`} />
      ) : (
        <>
          {/* The line of contact: an irregular trace following the land, not a ruler line. */}
          <Path d={shape.line} fill="none" stroke="#1A1206" strokeOpacity={0.55} strokeWidth={3.4 * k} strokeLinecap="round" />
          <Path d={shape.line} fill="none" stroke="#FFD166" strokeWidth={1.6 * k} strokeLinecap="round" />
          <Troops shape={shape} k={k} color={color} defenderColor={defenderColor} attackers={attackers} defending={defending}
            attackerTanks={attackerTanks} defenderTanks={defenderTanks} />
        </>
      )}
    </G>
  );
});

export const WarOverlay = memo(function WarOverlay({ world, px, colors, showResources, labelResources, showFacilities, selectedId, pinPreview }: Props) {
  const playerId = world.playerId ?? '';
  const k = px;
  // Alliances and wars change with the world; the fleet layer recolours with them.
  const colorOf = useCallback((nationId: string) => sideColor(world, nationId, colors), [world, colors]);
  const selectedTerritoryIds = useMemo(() => {
    const ownerId = selectedId ? world.territories[selectedId]?.ownerId : null;
    return new Set(ownerId ? Object.values(world.territories).filter((territory) => territory.ownerId === ownerId).map((territory) => territory.id) : []);
  }, [world.territories, selectedId]);

  const { front, occupied } = useMemo(() => {
    const enemies = new Set(enemiesOf(world, playerId));
    const frontIds = Object.values(world.territories)
      .filter((t) => enemies.has(t.ownerId) && neighborsOf(t.id).some((n) => world.territories[n]?.ownerId === playerId))
      .map((t) => t.id);
    // One zone per holder: every invader's ground grows from its own border, and partners'
    // settled zones stay drawn in their colour after the land changed hands.
    const occupiedZones = Object.values(world.territories).flatMap((t) => landZones(world, t).map(({ holderId: attackerId, settled, input }) => {
        const shape = occupationShape(input);
        const op = settled ? undefined : world.operations.find((row) => row.status === 'active' && row.territoryId === t.id && row.attackerId === attackerId);
        // معارك جارية فعلاً (لا تثبيت خط ولا هدنة): تظهر فيها نيران الاشتباك.
        const fighting = !!op && !op.halted && truceWeeks(world, attackerId, t.ownerId) === 0;
        // كم جندياً على كل جانب: قوات العملية مقابل ما حشده المدافع (ويتضاعف مع التعبئة العامة).
        const soldiers = (force: Inventory) => Object.entries(force).reduce((n, [unitId, count]) => {
          const def = UNITS[unitId as keyof typeof UNITS];
          return def && !isAirUnit(unitId as keyof typeof UNITS) && !isNavalUnit(unitId as keyof typeof UNITS) && def.category !== 'airDefense' ? n + (count ?? 0) : n;
        }, 0);
        const tanks = (force: Inventory) => Object.entries(force).reduce((n, [unitId, count]) =>
          UNITS[unitId as keyof typeof UNITS]?.category === 'armor' ? n + (count ?? 0) : n, 0);
        const defendingRows = settled ? [] : defenders(world, t.id, attackerId);
        const attackers = op ? soldiers(op.force) : 0;
        const defending = defendingRows.reduce((n, row) => n + soldiers(row.force), 0);
        const attackerTanks = op ? tanks(op.force) : 0;
        const defenderTanks = defendingRows.reduce((n, row) => n + tanks(row.force), 0);
        return {
          id: t.id,
          key: `${t.id}-${attackerId}`,
          settled,
          color: sideColor(world, attackerId, colors),
          defenderColor: sideColor(world, t.ownerId, colors),
          geometry: shape,
          shape,
          fighting,
          mine: attackerId === playerId || t.ownerId === playerId,
          attackers,
          defending,
          attackerTanks,
          defenderTanks,
        };
      }))
      .filter((zone) => zone.geometry);
    return { front: frontIds, occupied: occupiedZones };
  }, [world, playerId, colors]);

  const { capitals, facilities } = useMemo(() => {
    const capitalList: { id: string; at: Point; name: string }[] = [];
    const list: Facility[] = [];
    for (const territory of Object.values(world.territories)) {
      const owner = world.nations[territory.ownerId];
      if (!owner?.alive) continue;
      // عاصمة دولة مضمومة لم تعد عاصمة: تختفي مع اسم الدولة.
      const isCapital = CAPITALS[territory.id] && territory.originalOwnerId === territory.id && territory.ownerId === territory.id;
      const capital = capitalPoint(territory.id);
      if (isCapital && capital) capitalList.push({ id: territory.id, at: capital, name: CAPITALS[territory.id].name });
      if (!selectedTerritoryIds.has(territory.id)) continue;
      if (territory.airport > 0 && capital) {
        list.push({ key: `a${territory.id}`, kind: 'airport', at: capital, level: territory.airport, dx: 13, dy: -9 });
      }
      const port = portPoint(territory.id);
      if ((territory.port > 0 || CHOKEPOINTS[territory.id]) && port) {
        list.push({ key: `p${territory.id}`, kind: 'port', at: port, level: territory.port, dx: port === capital ? -13 : 0, dy: port === capital ? -9 : 0 });
      }
      const oil = territory.extraction > 0 ? oilPoint(territory.id) : null;
      if (oil) list.push({ key: `o${territory.id}`, kind: 'oil', at: oil, level: territory.extraction, dx: 0, dy: -14 });
      const mine = territory.mining > 0 ? minePoint(territory.id) : null;
      if (mine) list.push({ key: `m${territory.id}`, kind: 'mines', at: mine, level: territory.mining, dx: 0, dy: -14 });
    }
    return { capitals: capitalList, facilities: list };
  }, [world, selectedTerritoryIds]);

  return (
    <G>
      <Defs>
        {[...new Set(occupied.map((zone) => zone.id))].map((id) => (
          <ClipPath key={id} id={`occ-${id}`}>
            <Path d={COUNTRY_BY_ID.get(id)?.path ?? ''} />
          </ClipPath>
        ))}
      </Defs>

      {front.map((id) => (
        <Path
          key={`f${id}`}
          d={COUNTRY_BY_ID.get(id)?.path ?? ''}
          fill="none"
          stroke={colors.enemy}
          strokeWidth={2.2}
          strokeDasharray="6,4"
          vectorEffect="non-scaling-stroke"
        />
      ))}

      {occupied.map(({ id, key, settled, color, defenderColor, shape, attackers, defending, attackerTanks, defenderTanks }) => (
        <OccupiedZone key={`o${key}`} id={id} settled={settled} color={color} defenderColor={defenderColor} shape={shape!} k={k}
          attackers={attackers} defending={defending} attackerTanks={attackerTanks} defenderTanks={defenderTanks} />
      ))}
      {/* Gunfire flickers only on the player's own fronts; elsewhere the front line says enough. */}
      <Skirmish zones={occupied.filter((zone) => zone.fighting && zone.mine)} k={k} />

      <FrontMarkers world={world} px={px} />

      {showResources && selectedId ? <ResourceLayer px={px} labels={labelResources} territoryIds={selectedTerritoryIds} /> : null}
      <FacilityLayer capitals={capitals} facilities={facilities} px={px} showFacilities={showFacilities && !!selectedId} />

      <FleetLayer world={world} px={px} colorOf={colorOf} selectedOwner={selectedId ? world.territories[selectedId]?.ownerId ?? null : null} />

      {pinPreview ? <PinPreview preview={pinPreview} px={px} color={colors.player} /> : null}
      <BattleLayer world={world} px={px} colors={colors} />
    </G>
  );
});

/** Small V formation: lead aircraft, then wingmen staggered behind on either side. */
function formationSlot(i: number, k: number): { back: number; side: number } {
  if (i === 0) return { back: 0, side: 0 };
  return { back: Math.ceil(i / 2) * 6 * k, side: (i % 2 ? -1 : 1) * Math.ceil(i / 2) * 5 * k };
}

/**
 * A real sortie: out from the base in a straight line, over the target (or short of it when the
 * defence holds), a banked U-turn, and back home to land. Nothing simply flies off and vanishes.
 */
function sortiePath(base: Point, target: Point, k: number, abort: boolean) {
  let dx = target.x - base.x;
  let dy = target.y - base.y;
  let len = Math.hypot(dx, dy);
  if (len < 1e-6) { dx = 1; dy = 0; len = 1; }
  const ux = dx / len;
  const uy = dy / len;
  // قاعدة ملاصقة للهدف: ابدأ الاقتراب من مسافة معقولة على نفس المحور.
  const approach = Math.max(len, 70 * k);
  const start = { x: target.x - ux * approach, y: target.y - uy * approach };
  // فوق الهدف ثم أبعد قليلاً لإلقاء الذخائر، أو استدارة قبله إذا صدّتها الدفاعات.
  const turnAt = abort ? -26 * k : 10 * k;
  const d1 = approach + turnAt;
  const r = 7 * k;
  const arc = Math.PI * r;
  const total = 2 * d1 + arc;
  return {
    start, ux, uy, nx: -uy, ny: ux, d1, r, arc, total,
    turn: { x: start.x + ux * d1, y: start.y + uy * d1 },
    /** Share of the sortie when the lead plane is over the target (−1 when it turned back). */
    hitT: abort ? -1 : approach / total,
    /** Where fighters meet the raid, and where the flak is thickest. */
    meetT: Math.max(0.05, (approach - 30 * k) / total),
    flakT: Math.max(0.08, (approach - (abort ? 30 : 10) * k) / total),
    meet: { x: target.x - ux * 30 * k, y: target.y - uy * 30 * k },
  };
}
type Sortie = ReturnType<typeof sortiePath>;

function sortiePose(path: Sortie, t: number, slot: { back: number; side: number }) {
  if (t <= 0 || t >= 1) return null;
  const d = path.total * t - slot.back;
  if (d < 0) return null;
  let x: number; let y: number; let hx: number; let hy: number;
  if (d <= path.d1) {
    x = path.start.x + path.ux * d; y = path.start.y + path.uy * d; hx = path.ux; hy = path.uy;
  } else if (d <= path.d1 + path.arc) {
    const a = (d - path.d1) / path.r;
    const cx = path.turn.x + path.nx * path.r;
    const cy = path.turn.y + path.ny * path.r;
    x = cx - path.nx * path.r * Math.cos(a) + path.ux * path.r * Math.sin(a);
    y = cy - path.ny * path.r * Math.cos(a) + path.uy * path.r * Math.sin(a);
    hx = path.ux * Math.cos(a) + path.nx * Math.sin(a);
    hy = path.uy * Math.cos(a) + path.ny * Math.sin(a);
  } else {
    const e = d - path.d1 - path.arc;
    if (e > path.d1) return null;
    x = path.turn.x + path.nx * 2 * path.r - path.ux * e;
    y = path.turn.y + path.ny * 2 * path.r - path.uy * e;
    hx = -path.ux; hy = -path.uy;
  }
  // الطائرة الأخيرة تهبط في القاعدة: تتلاشى عند الوصول لا في منتصف الطريق.
  const home = path.total - d;
  return {
    at: { x: x - hy * slot.side, y: y + hx * slot.side },
    angle: (Math.atan2(hy, hx) * 180) / Math.PI,
    opacity: Math.min(1, t / 0.05, home / (path.total * 0.06)),
  };
}

/** Planes drawn per side: a handful stands for the whole air wing, so big wars stay smooth. */
function flightSize(count: number | undefined, max: number): number {
  if (!count || count <= 0) return 0;
  return Math.min(max, Math.max(1, Math.ceil(Math.log2(count + 1))));
}

function airLosses(losses: Inventory | undefined, keep: (unitId: keyof typeof UNITS) => boolean): number {
  let lost = 0;
  for (const [unitId, count] of Object.entries(losses ?? {}) as [keyof typeof UNITS, number][]) {
    if (keep(unitId)) lost += count ?? 0;
  }
  return lost;
}

/**
 * How many of the drawn planes go down, in proportion to the real losses: a raid that lost a few
 * aircraft out of many shows one burning, a raid wiped out shows none coming home.
 */
function airWing(total: number | undefined, lost: number, max: number) {
  let shown = flightSize(total, max);
  if (!shown || !total) return { shown: 0, down: 0 };
  if (lost >= total) return { shown, down: shown };
  if (lost > 0 && total >= 2) shown = Math.max(2, shown);
  const down = lost > 0 ? Math.min(shown - 1, Math.max(1, Math.round((shown * lost) / total))) : 0;
  return { shown, down };
}

/** A plane hit by a missile or a fighter: a flash, then it spins down trailing smoke and is gone. */
function Downed({ at, angle, q, k }: { at: Point; angle: number; q: number; k: number }) {
  const rad = (angle * Math.PI) / 180;
  const drift = { x: at.x + Math.cos(rad) * q * 9 * k, y: at.y + Math.sin(rad) * q * 9 * k };
  return (
    <G>
      {q < 0.35 ? <Circle cx={at.x} cy={at.y} r={(2 + q * 18) * k} fill="#FFB347" opacity={0.9 * (1 - q / 0.35)} /> : null}
      {[0.25, 0.55, 0.85].map((f, i) =>
        q > f * 0.6 ? (
          <Circle key={i} cx={at.x + (drift.x - at.x) * f} cy={at.y + (drift.y - at.y) * f} r={(1.6 + q * 3) * k} fill="#3A3F44" opacity={0.55 * (1 - q)} />
        ) : null,
      )}
      <G transform={`translate(${drift.x} ${drift.y}) rotate(${angle + q * 480}) scale(${9 * k * (1 - 0.55 * q)})`} opacity={1 - q}>
        <Path d={PLANE} fill="#4A4F55" stroke="#FF7A2A" strokeWidth={0.12} />
      </G>
    </G>
  );
}

/**
 * A formation flying one sortie. `down` of them are lost: to fighters at the meeting point when
 * the defence scrambled any, otherwise to the air-defence belt nearer the target.
 */
function Formation({ path, t, shown, down, k, color, fighters, prefix }: {
  path: Sortie; t: number; shown: number; down: number; k: number; color: string; fighters: boolean; prefix: string;
}) {
  return (
    <>
      {Array.from({ length: shown }, (_, i) => {
        const slot = formationSlot(i, k);
        const lostIndex = i - (shown - down);
        if (lostIndex >= 0) {
          const byFighter = fighters && lostIndex % 2 === 0;
          const deathT = (byFighter ? path.meetT + 0.03 : path.flakT) + lostIndex * 0.025;
          if (t >= deathT) {
            const q = (t - deathT) / 0.12;
            const pose = sortiePose(path, deathT, slot);
            return pose && q < 1 ? <Downed key={`${prefix}${i}`} at={pose.at} angle={pose.angle} q={q} k={k} /> : null;
          }
        }
        const pose = sortiePose(path, t, slot);
        return pose ? <Plane key={`${prefix}${i}`} at={pose.at} angle={pose.angle} k={k} color={color} opacity={pose.opacity} /> : null;
      })}
    </>
  );
}

/**
 * Animated battles live in their own layer: only this component re-renders every frame,
 * while borders, occupation zones and facilities stay untouched.
 */
const BattleLayer = memo(function BattleLayer({ world, px, colors }: { world: World; px: number; colors: Colors }) {
  const { active, now } = useAnimations(world);
  const k = px;
  return (
    <G>
      {active.map(({ battle, key, start }) => {
        const p = Math.min(1, (now - start) / ANIMATION_MS);
        // القوات والطائرات تنطلق من الدبوس الذي وضعه القائد، لا من العاصمة.
        const launch = battle.pin ?? (battle.fromId ? CENTERS.get(battle.fromId) : homeCenter(world, battle.attackerId));
        const base = battle.pin ?? (battle.fromId ? capitalPoint(battle.fromId) : capitalPoint(world.nations[battle.attackerId]?.homeId ?? '')) ?? launch;
        const color = sideColor(world, battle.attackerId, colors);
        const defenderColor = sideColor(world, battle.defenderId, colors);
        if (!launch || !base) return null;
        return (
          <G key={key}>
            {isSeaBattle(battle) ? <NavalBattle battle={battle} p={p} k={k} color={color} defenderColor={defenderColor} /> : null}
            {battle.target === 'front'
              ? <FrontBattle clipId={`bat-${key}`} battle={battle} p={p} k={k} launch={launch} base={base} color={color} defenderColor={defenderColor} />
              : <StrikeBattle world={world} battle={battle} p={p} k={k} base={base} defenderColor={defenderColor} />}
          </G>
        );
      })}
    </G>
  );
});

/**
 * A ground offensive: the attacker's line advances from the border it crossed to the current
 * front, facing the defender's line; artillery and impacts fall along the front, not at random.
 */
function FrontBattle({ clipId, battle, p, k, launch, base, color, defenderColor }: {
  clipId: string; battle: BattleLog; p: number; k: number; launch: Point; base: Point; color: string; defenderColor: string;
}) {
  const depth = battle.captured ? 1 : Math.max(0.08, 1 - battle.controlLeft / 100);
  const entry = advanceGeometry(battle.territoryId, launch, 0.04);
  const line = advanceGeometry(battle.territoryId, launch, depth);
  if (!entry || !line) return null;
  const { ux, uy, vx, vy } = line;
  const width = Math.min(line.half * 0.9, 34 * k);
  // ما إن يُفتح خط تماس داخل الإقليم حتى يرسم الجنود عليه بدل هذا النسق المستقيم.
  const ground = (battle.armor || !battle.air) && battle.controlLeft >= 99;
  // يتقدم الخط من الحدود إلى الجبهة ثم يثبت عليها.
  const advance = Math.min(1, Math.max(0, (p - 0.08) / 0.5));
  const progress = battle.progress;
  // تقدم: من الحدود إلى الجبهة. جمود: الخط ثابت على الجبهة. صدّ: يتراجع الخط للخلف.
  const ease = progress === undefined || progress > 0.05
    ? 1 - (1 - advance) ** 2
    : progress < -0.05
      ? 1 - 0.45 * (1 - (1 - advance) ** 2)
      : 1;
  const lineAt = {
    x: entry.front.x + (line.front.x - entry.front.x) * ease,
    y: entry.front.y + (line.front.y - entry.front.y) * ease,
  };
  const along = (point: Point, lateral: number, forward: number): Point => ({
    x: point.x + vx * lateral + ux * forward,
    y: point.y + vy * lateral + uy * forward,
  });
  const slots = [-1, -0.5, 0, 0.5, 1];
  const firing = p > 0.3 && p < 0.92;
  // إسناد جوي قريب: طلعة تمر فوق الجبهة وتعود لقاعدتها، وقد يسقط بعضها بالدفاع الجوي.
  const penetrated = battle.airPenetrated !== false;
  const cas = sortiePath(base, along(line.front, 0, 14 * k), k, !penetrated);
  const wing = airWing(battle.attackingAircraft, airLosses(battle.attackerLosses, isAirUnit), 3);
  const passes = wing.shown;
  const casHit = penetrated ? cas.hitT * 0.95 : -1;
  return (
    <G>
      <Defs>
        <ClipPath id={clipId}>
          <Path d={COUNTRY_BY_ID.get(battle.territoryId)?.path ?? ''} />
        </ClipPath>
      </Defs>
      <G clipPath={`url(#${clipId})`}>
      {ground ? (
        <>
          {/* خط المدافع قبالة الجبهة */}
          {[-0.75, 0, 0.75].map((s, i) => (
            <Unit key={`d${i}`} at={along(line.front, s * width, 11 * k)} ux={-ux} uy={-uy} k={k * 0.9} color={defenderColor} />
          ))}
          {/* النسق الأول للمهاجم، ثم نسق ثانٍ خلفه */}
          {slots.map((s, i) => (
            <Unit key={`a${i}`} at={along(lineAt, s * width, -6 * k)} ux={ux} uy={uy} k={k * 0.9} color={color} />
          ))}
          {[-0.5, 0.5].map((s, i) => (
            <Unit key={`r${i}`} at={along(lineAt, s * width, -20 * k)} ux={ux} uy={uy} k={k * 0.75} color={color} />
          ))}
        </>
      ) : null}
      {firing
        ? [0, 1, 2].map((i) => {
            // قذائف مدفعية متتابعة من خلف الخط على مواقع المدافع.
            const t = ((p - 0.3) * 3.2 + i / 3) % 1;
            const s = slots[(i * 2 + Math.floor((p - 0.3) * 3.2)) % slots.length];
            const from = along(lineAt, s * width * 0.8, -24 * k);
            const to = along(line.front, s * width * 0.9, 12 * k);
            const x = from.x + (to.x - from.x) * t;
            const y = from.y + (to.y - from.y) * t - Math.sin(Math.PI * t) * 10 * k;
            return (
              <G key={`shell${i}`}>
                {t < 0.85 ? <Circle cx={x} cy={y} r={1.3 * k} fill="#FFE29A" /> : null}
                {t >= 0.85 ? (
                  <Circle cx={to.x} cy={to.y} r={(3 + (t - 0.85) * 40) * k} fill="#FF6A1A" opacity={0.85 * (1 - (t - 0.85) / 0.15)} />
                ) : null}
              </G>
            );
          })
        : null}
      {p > 0.35 ? (
        <Line
          x1={along(line.front, -width * 1.2, 4 * k).x} y1={along(line.front, -width * 1.2, 4 * k).y}
          x2={along(line.front, width * 1.2, 4 * k).x} y2={along(line.front, width * 1.2, 4 * k).y}
          stroke="#62676C" strokeWidth={6 * k} strokeLinecap="round" opacity={0.35 * Math.min(1, (p - 0.35) * 5)}
        />
      ) : null}
      {passes && casHit > 0 && p > casHit && p < casHit + 0.16
        ? [-0.4, 0.4].map((s, i) => {
            const t = (p - casHit) / 0.16;
            const at = along(line.front, s * width, 14 * k);
            return <Circle key={`bomb${i}`} cx={at.x} cy={at.y} r={(4 + t * 10) * k} fill="#FF8A2A" opacity={0.8 * (1 - t)} />;
          })
        : null}
      </G>
      {passes ? (
        <Formation path={cas} t={p / 0.95} shown={passes} down={wing.down} k={k} color="#E8EEF5" fighters={false} prefix="cas" />
      ) : null}
      {battle.captured ? (
        <Path d={COUNTRY_BY_ID.get(battle.territoryId)?.path ?? ''} fill={color} fillOpacity={Math.max(0, (p - 0.7) / 0.3) * 0.8} />
      ) : null}
    </G>
  );
}

/** Defending fighters: scramble from their base, fight round the meeting point, and fly home. */
function interceptPose(home: Point, meet: Point, p: number, meetP: number, k: number, slot: { back: number; side: number }) {
  const out0 = Math.max(0, meetP - 0.22);
  const fight = 0.1;
  const back = 0.25;
  if (p < out0 || p > meetP + fight + back) return null;
  const dx = meet.x - home.x;
  const dy = meet.y - home.y;
  const len = Math.hypot(dx, dy) || 1;
  let x: number; let y: number; let hx: number; let hy: number;
  if (p < meetP) {
    const f = (p - out0) / (meetP - out0 || 1);
    x = home.x + dx * f; y = home.y + dy * f; hx = dx / len; hy = dy / len;
  } else if (p < meetP + fight) {
    // اشتباك: دوائر ضيقة حول نقطة الالتقاء.
    const a = ((p - meetP) / fight) * Math.PI * 2;
    const r = 6 * k;
    x = meet.x + Math.cos(a) * r - r; y = meet.y + Math.sin(a) * r;
    hx = -Math.sin(a); hy = Math.cos(a);
  } else {
    const f = (p - meetP - fight) / back;
    x = meet.x - dx * f; y = meet.y - dy * f; hx = -dx / len; hy = -dy / len;
  }
  return {
    at: { x: x - hx * slot.back * 0.5 - hy * slot.side, y: y - hy * slot.back * 0.5 + hx * slot.side },
    angle: (Math.atan2(hy, hx) * 180) / Math.PI,
    opacity: Math.min(1, (p - out0) / 0.04, (meetP + fight + back - p) / 0.05),
  };
}

/**
 * An air or missile strike on a city, airport, port, oil field or mine. The raid flies out, meets
 * the defence, strikes if it broke through (or turns back if it did not), and flies home; planes
 * the defence actually shot down fall on the way, in proportion to the real losses.
 */
function StrikeBattle({ world, battle, p, k, base, defenderColor }: {
  world: World; battle: BattleLog; p: number; k: number; base: Point; defenderColor: string;
}) {
  const target = targetPoint(battle.territoryId, battle.target) ?? CENTERS.get(battle.territoryId);
  if (!target) return null;
  const boom = battle.target === 'capital' ? 1.4 : 1;
  const penetrated = battle.airPenetrated !== false;
  const raid = sortiePath(base, target, k, !penetrated);
  const none = { shown: 0, down: 0 };
  const wing = battle.air ? airWing(battle.attackingAircraft, airLosses(battle.attackerLosses, isAirUnit), 4) : none;
  const fighterWing = battle.air
    ? airWing(battle.defendingFighters, airLosses(battle.defenderLosses, (unitId) => UNITS[unitId].category === 'fighter'), 3)
    : none;
  const raiders = wing.shown;
  const interceptors = fighterWing.shown;
  const flakGuns = battle.air ? Math.min(3, Math.ceil(Math.sqrt((battle.defendingAirDefense ?? 0) / 2))) : 0;
  const span = 0.95;
  const meetP = raid.meetT * span;
  const flakP = raid.flakT * span;
  // بلا طائرات (صواريخ فقط) تقع الضربة في منتصف المشهد؛ وإن صُدّت الطلعة فلا انفجار على الهدف.
  const hit = raiders ? (penetrated ? raid.hitT * span : -1) : 0.48;
  const home = capitalPoint(world.nations[battle.defenderId]?.homeId ?? '') ?? target;
  return (
    <G>
      {raiders ? (
        <Formation path={raid} t={p / span} shown={raiders} down={wing.down} k={k} color="#E8EEF5" fighters={interceptors > 0} prefix="raid" />
      ) : null}
      {Array.from({ length: interceptors }, (_, i) => {
        const slot = formationSlot(i, k);
        const lostIndex = i - (interceptors - fighterWing.down);
        const deathP = meetP + 0.04 + Math.max(0, lostIndex) * 0.02;
        if (lostIndex >= 0 && raiders && p >= deathP) {
          const pose = interceptPose(home, raid.meet, deathP, meetP, k, slot);
          const q = (p - deathP) / 0.12;
          return pose && q < 1 ? <Downed key={`int${i}`} at={pose.at} angle={pose.angle} q={q} k={k} /> : null;
        }
        const pose = interceptPose(home, raid.meet, p, meetP, k, slot);
        return pose ? <Plane key={`int${i}`} at={pose.at} angle={pose.angle} k={k} color={defenderColor} opacity={pose.opacity} /> : null;
      })}
      {interceptors && raiders && p > meetP && p < meetP + 0.1
        ? [0, 1, 2].map((i) => {
            // تبادل صواريخ جو-جو أثناء الاشتباك.
            const t = ((p - meetP) / 0.1 + i / 3) % 1;
            return (
              <Circle key={`aam${i}`} cx={raid.meet.x + Math.cos(i * 2.1 + t * 6) * 6 * k} cy={raid.meet.y + Math.sin(i * 2.1 + t * 6) * 6 * k}
                r={(1 + t * 3) * k} fill="#FFF6D8" opacity={0.7 * (1 - t)} />
            );
          })
        : null}
      {Array.from({ length: flakGuns }, (_, i) => {
        // نيران الدفاع الجوي: انفجارات رمادية في الحزام الأخير قبل الهدف.
        const t = (p - (flakP - 0.06 + i * 0.05)) / 0.1;
        if (t <= 0 || t >= 1 || !raiders) return null;
        const along = (14 + i * 7) * k;
        const fx = target.x - raid.ux * along + raid.nx * (i - 1) * 7 * k;
        const fy = target.y - raid.uy * along + raid.ny * (i - 1) * 7 * k;
        return <Circle key={`flak${i}`} cx={fx} cy={fy} r={(2 + t * 4) * k} fill="#3A3F44" opacity={0.7 * (1 - t)} />;
      })}
      {hit > 0 && p > hit - 0.08 && p < hit + 0.02 ? (
        <Line x1={target.x - raid.ux * 10 * k} y1={target.y - raid.uy * 10 * k} x2={target.x} y2={target.y}
          stroke="#FFB84D" strokeWidth={1.4 * k} opacity={0.9} />
      ) : null}
      {hit > 0 && p > hit && p < hit + 0.18 ? (
        <Circle cx={target.x} cy={target.y} r={(6 + (p - hit) * 120) * boom * k} fill="#FF6A1A" opacity={0.8 * (1 - (p - hit) / 0.18)} />
      ) : null}
      {hit > 0 && p > hit && p < hit + 0.45 ? (
        <Circle cx={target.x} cy={target.y} r={(8 + (p - hit) * 70) * boom * k} stroke="#FFD166"
          strokeWidth={2 * k} fill="none" opacity={0.6 * Math.max(0, 1 - (p - hit) / 0.45)} />
      ) : null}
      {hit > 0 && p > hit + 0.05 ? (
        <>
          <Circle cx={target.x} cy={target.y} r={4 * boom * k} fill="#FF6A1A" opacity={0.55} />
          <Circle cx={target.x + 3 * k} cy={target.y - (p - hit) * 30 * k} r={(4 + (p - hit) * 12) * k}
            fill="#62676C" opacity={0.4 * (1 - (p - hit) / (1 - hit))} />
        </>
      ) : null}
    </G>
  );
}

/**
 * Quiet markers on each active front, no arrows: condition pictograms (winter, city fighting…),
 * a pause sign while the line is held or under truce, and a dotted noose round cut-off ground.
 */
const FrontMarkers = memo(function FrontMarkers({ world, px }: { world: World; px: number }) {
  const k = px;
  const fronts = useMemo(() => (world.operations ?? [])
    .filter((op) => op.status === 'active')
    .flatMap((op) => {
      const territory = world.territories[op.territoryId];
      const from = territory?.holds?.[op.attackerId]?.pin ?? op.visual.pin ?? (op.visual.fromId ? CENTERS.get(op.visual.fromId) : homeCenter(world, op.attackerId));
      if (!territory || !from) return [];
      const held = heldShare(territory, op.attackerId);
      const line = advanceGeometry(op.territoryId, from, held > 0 ? Math.max(0.06, held / 100) : 0.05);
      if (!line) return [];
      const frozen = !!op.halted || truceWeeks(world, op.attackerId, op.defenderId) > 0;
      return [{ op, tip: line.front, center: line.center, radius: line.half * 0.6, frozen }];
    }), [world]);
  return (
    <G>
      {fronts.map((f) => (
        <G key={f.op.id}>
          {f.frozen ? (
            <G transform={`translate(${f.tip.x} ${f.tip.y}) scale(${k * 1.1})`}>
              <Circle r={7} fill="#5D6D7E" stroke="#FFFFFF" strokeWidth={0.9} />
              <Rect x={-3} y={-3.5} width={2.2} height={7} fill="#FFFFFF" />
              <Rect x={0.8} y={-3.5} width={2.2} height={7} fill="#FFFFFF" />
            </G>
          ) : (
            <ConditionBadges at={{ x: f.tip.x + 12 * k, y: f.tip.y - 12 * k }} conditions={f.op.visual.conditions} k={k} />
          )}
          {f.op.visual.encircled ? (
            <Circle cx={f.center.x} cy={f.center.y} r={Math.max(f.radius, 18 * k)} stroke="#FF4D4D" strokeWidth={2 * k}
              strokeDasharray={`${1 * k},${3 * k}`} fill="none" />
          ) : null}
        </G>
      ))}
    </G>
  );
});

const BADGE_ORDER: BattleCondition[] = ['mobilized', 'collapse', 'pressure', 'urban', 'winter', 'mud', 'supply', 'entrenched', 'fatigue'];
const BADGE_COLORS: Partial<Record<BattleCondition, string>> = {
  mobilized: '#A93226', collapse: '#2E7D32', urban: '#6B5B95', winter: '#2F80ED', mud: '#7A5230', supply: '#C0392B', entrenched: '#5D6D7E', fatigue: '#B9770E', pressure: '#D35400',
};

/** Tiny pictogram for a battlefield condition, drawn in a unit box (−5…5). */
function ConditionSymbol({ kind }: { kind: BattleCondition }) {
  const w = { stroke: '#FFFFFF', strokeWidth: 1.2, fill: 'none' as const, strokeLinecap: 'round' as const };
  if (kind === 'winter') {
    return <G {...w}><Line x1={0} y1={-4} x2={0} y2={4} /><Line x1={-3.5} y1={-2} x2={3.5} y2={2} /><Line x1={-3.5} y1={2} x2={3.5} y2={-2} /></G>;
  }
  if (kind === 'urban') {
    return <G fill="#FFFFFF"><Rect x={-4} y={-1} width={2.4} height={5} /><Rect x={-1.2} y={-4} width={2.4} height={8} /><Rect x={1.6} y={-2} width={2.4} height={6} /></G>;
  }
  if (kind === 'entrenched') {
    return <G {...w}><Rect x={-4} y={-3} width={8} height={6} /><Line x1={-4} y1={0} x2={4} y2={0} /><Line x1={0} y1={-3} x2={0} y2={0} /><Line x1={-2} y1={0} x2={-2} y2={3} /><Line x1={2} y1={0} x2={2} y2={3} /></G>;
  }
  if (kind === 'collapse') {
    return <G><Line x1={-3} y1={-4} x2={-3} y2={4.5} stroke="#FFFFFF" strokeWidth={1.2} /><Path d="M-3,-4 L4,-2.5 L-3,-0.5 Z" fill="#FFFFFF" /></G>;
  }
  if (kind === 'fatigue') {
    return <G><Rect x={-4} y={-2.2} width={7} height={4.4} stroke="#FFFFFF" strokeWidth={1} fill="none" /><Rect x={3} y={-1} width={1.2} height={2} fill="#FFFFFF" /><Rect x={-3.2} y={-1.4} width={1.8} height={2.8} fill="#FFFFFF" /></G>;
  }
  if (kind === 'mud') {
    return <G {...w}><Path d="M-4,-1 Q-2,-3 0,-1 T4,-1" /><Path d="M-4,2.5 Q-2,0.5 0,2.5 T4,2.5" /></G>;
  }
  if (kind === 'mobilized') {
    // حشود: ثلاث رؤوس متجاورة.
    return <G fill="#FFFFFF"><Circle cx={-2.8} cy={-0.5} r={1.4} /><Circle cx={0} cy={-1.6} r={1.6} /><Circle cx={2.8} cy={-0.5} r={1.4} /><Rect x={-4.2} y={1.2} width={8.4} height={2.6} rx={1.2} /></G>;
  }
  if (kind === 'pressure') {
    // سهمان متقابلان: الدولة تُضرب من الخلف وهي تهاجم.
    return <G {...w}><Path d="M-4,-2 L1,-2 M-1,-4 L1,-2 L-1,0" /><Path d="M4,2 L-1,2 M1,0 L-1,2 L1,4" /></G>;
  }
  if (kind === 'supply') {
    return <G {...w}><Line x1={-4} y1={0} x2={-1.2} y2={0} /><Line x1={1.2} y1={0} x2={4} y2={0} /><Line x1={-1.5} y1={-2.5} x2={1.5} y2={2.5} /></G>;
  }
  return null;
}

function ConditionBadges({ at, conditions, k }: { at: Point; conditions: BattleCondition[] | undefined; k: number }) {
  const shown = BADGE_ORDER.filter((c) => conditions?.includes(c)).slice(0, 2);
  return (
    <>
      {shown.map((kind, i) => (
        <G key={kind} transform={`translate(${at.x + i * 16 * k} ${at.y}) scale(${k * 1.1})`}>
          <Circle r={7} fill={BADGE_COLORS[kind]} stroke="#FFFFFF" strokeWidth={0.9} />
          <ConditionSymbol kind={kind} />
        </G>
      ))}
    </>
  );
}

/** The rally pin of the attack being prepared, its route to the target, and (while picking) the land it may go on. */
function PinPreview({ preview, px, color }: { preview: { point: Point; targetId: string; validIds: string[] }; px: number; color: string }) {
  const k = px;
  const target = CENTERS.get(preview.targetId);
  const { x, y } = preview.point;
  return (
    <G>
      {preview.validIds.map((id) => (
        <Path key={id} d={COUNTRY_BY_ID.get(id)?.path ?? ''} fill={color} fillOpacity={0.18} stroke="#FFD166"
          strokeWidth={2.2} strokeDasharray="5,4" vectorEffect="non-scaling-stroke" />
      ))}
      {target ? (
        <Line x1={x} y1={y} x2={target.x} y2={target.y} stroke="#FFD166" strokeWidth={2 * k} strokeDasharray={`${5 * k},${4 * k}`} opacity={0.85} />
      ) : null}
      {target ? <Circle cx={target.x} cy={target.y} r={6 * k} stroke="#FF4D4D" strokeWidth={2 * k} fill="none" /> : null}
      <G transform={`translate(${x} ${y}) scale(${k})`}>
        <Circle r={3} fill="#000000" opacity={0.35} />
        <Path d="M0,0 C-2,-6 -8,-9 -8,-15 A8,8 0 1 1 8,-15 C8,-9 2,-6 0,0 Z" fill="#FFD166" stroke="#3A2A00" strokeWidth={1.2} />
        <Circle cy={-15} r={3.2} fill="#3A2A00" />
      </G>
    </G>
  );
}
