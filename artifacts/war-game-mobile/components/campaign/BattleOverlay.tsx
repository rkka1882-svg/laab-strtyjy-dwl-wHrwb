import { useEffect, useMemo, useState } from 'react';
import { Circle, G, Line, Path, Polygon, Text as SvgText } from 'react-native-svg';
import { COUNTRIES, COUNTRY_BY_ID } from '@/constants/game';
import { areAllied, enemiesOf, isAtWar, neighborsOf, type World } from '@/engine';

/** Battles stay drawn on the map for this many weeks. */
const RECENT_WEEKS = 3;

type Point = { x: number; y: number };

type Box = { minX: number; minY: number; maxX: number; maxY: number };

/** Bounds of a country's largest landmass, so labels, arrows and zoom ignore far-flung islands. */
function mainlandBox(path: string): Box {
  let best: number[] = [];
  for (const part of path.split('M')) {
    const numbers = (part.match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number);
    if (numbers.length > best.length) best = numbers;
  }
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (let i = 0; i + 1 < best.length; i += 2) {
    minX = Math.min(minX, best[i]);
    maxX = Math.max(maxX, best[i]);
    minY = Math.min(minY, best[i + 1]);
    maxY = Math.max(maxY, best[i + 1]);
  }
  return { minX, minY, maxX, maxY };
}

const BOXES = new Map(COUNTRIES.map((country) => [country.id, mainlandBox(country.path)]));
const CENTERS = new Map(
  [...BOXES].map(([id, b]) => [id, { x: (b.minX + b.maxX) / 2, y: (b.minY + b.maxY) / 2 }]),
);
const MAP_W = 1000;
const MAP_H = 520;

/** A viewBox framing the given territories with margin, keeping the map's aspect ratio. */
export function focusViewBox(ids: string[]): string {
  const boxes = ids.map((id) => BOXES.get(id)).filter((b): b is Box => !!b);
  if (!boxes.length) return `0 0 ${MAP_W} ${MAP_H}`;
  const minX = Math.min(...boxes.map((b) => b.minX));
  const maxX = Math.max(...boxes.map((b) => b.maxX));
  const minY = Math.min(...boxes.map((b) => b.minY));
  const maxY = Math.max(...boxes.map((b) => b.maxY));
  let w = Math.max(160, (maxX - minX) * 1.6);
  let h = Math.max(160 * (MAP_H / MAP_W), (maxY - minY) * 1.6);
  if (w / h > MAP_W / MAP_H) h = w * (MAP_H / MAP_W);
  else w = h * (MAP_W / MAP_H);
  w = Math.min(w, MAP_W);
  h = Math.min(h, MAP_H);
  const x = Math.max(0, Math.min(MAP_W - w, (minX + maxX) / 2 - w / 2));
  const y = Math.max(0, Math.min(MAP_H - h, (minY + maxY) / 2 - h / 2));
  return `${x.toFixed(1)} ${y.toFixed(1)} ${w.toFixed(1)} ${h.toFixed(1)}`;
}

function usePulse(): number {
  const [phase, setPhase] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setPhase((p) => (p + 1) % 24), 110);
    return () => clearInterval(timer);
  }, []);
  return (Math.sin((phase / 24) * Math.PI * 2) + 1) / 2;
}

function Arrow({
  from,
  to,
  color,
  opacity,
  k,
}: {
  from: Point;
  to: Point;
  color: string;
  opacity: number;
  k: number;
}) {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const length = Math.hypot(dx, dy) || 1;
  const ux = dx / length;
  const uy = dy / length;
  const tip = { x: to.x - ux * 6 * k, y: to.y - uy * 6 * k };
  const base = { x: tip.x - ux * 16 * k, y: tip.y - uy * 16 * k };
  const half = 8 * k;
  const head = `${tip.x},${tip.y} ${base.x - uy * half},${base.y + ux * half} ${base.x + uy * half},${base.y - ux * half}`;
  return (
    <G opacity={opacity}>
      <Line x1={from.x} y1={from.y} x2={base.x} y2={base.y} stroke="#000000" strokeOpacity={0.5} strokeWidth={8 * k} strokeLinecap="round" />
      <Line x1={from.x} y1={from.y} x2={base.x} y2={base.y} stroke={color} strokeWidth={5 * k} strokeLinecap="round" />
      <Polygon points={head} fill={color} />
    </G>
  );
}

/** `zoom` is the visible map width over the full width, so markers keep a steady on-screen size. */
export function BattleOverlay({ world, zoom = 1 }: { world: World; zoom?: number }) {
  const pulse = usePulse();
  const k = zoom * 2.6;
  const playerId = world.playerId ?? '';

  const { contested, front, battles } = useMemo(() => {
    const enemies = new Set(enemiesOf(world, playerId));
    const contestedIds = Object.values(world.territories)
      .filter((t) => t.control < 100 && enemiesOf(world, t.ownerId).length > 0)
      .map((t) => ({ id: t.id, control: t.control }));
    const frontIds = Object.values(world.territories)
      .filter(
        (t) =>
          enemies.has(t.ownerId) &&
          neighborsOf(t.id).some((n) => world.territories[n]?.ownerId === playerId),
      )
      .map((t) => t.id);
    const recent = world.battles.filter((b) => world.tick - b.tick < RECENT_WEEKS);
    return { contested: contestedIds, front: frontIds, battles: recent };
  }, [world, playerId]);

  function battleColor(attackerId: string, defenderId: string): string {
    if (attackerId === playerId) return '#FFFFFF';
    if (defenderId === playerId) return '#FF4D4F';
    if (areAllied(world, playerId, attackerId)) return '#4C9AFF';
    if (isAtWar(world, playerId, attackerId)) return '#FF4D4F';
    return '#F0B232';
  }

  return (
    <G>
      {front.map((id) => (
        <Path
          key={`f${id}`}
          d={COUNTRY_BY_ID.get(id)?.path ?? ''}
          fill="none"
          stroke="#FF4D4F"
          strokeWidth={3 * k}
          strokeDasharray={`${8 * k},${6 * k}`}
          strokeOpacity={0.55 + pulse * 0.45}
        />
      ))}
      {contested.map(({ id }) => (
        <Path
          key={`c${id}`}
          d={COUNTRY_BY_ID.get(id)?.path ?? ''}
          fill="#FF3B1F"
          fillOpacity={0.12 + pulse * 0.3}
          stroke="#FF8A3D"
          strokeWidth={2.4 * k}
        />
      ))}
      {battles.map((battle, index) => {
        const to = CENTERS.get(battle.territoryId);
        const from = battle.fromId ? CENTERS.get(battle.fromId) : undefined;
        if (!to) return null;
        const color = battleColor(battle.attackerId, battle.defenderId);
        const age = world.tick - battle.tick;
        const fade = 1 - age / RECENT_WEEKS;
        return (
          <G key={`b${index}`}>
            {from ? <Arrow from={from} to={to} color={color} opacity={0.5 + fade * 0.5} k={k} /> : null}
            <Circle cx={to.x} cy={to.y} r={(6 + pulse * 16) * k} fill="#FF7A1A" opacity={(1 - pulse) * 0.65 * fade} />
            <Circle cx={to.x} cy={to.y} r={4.5 * k} fill="#FFE29A" opacity={fade} />
          </G>
        );
      })}
      {contested.map(({ id, control }) => {
        const center = CENTERS.get(id);
        if (!center) return null;
        return (
          <G key={`l${id}`}>
            <SvgText
              x={center.x}
              y={center.y - 12 * k}
              fontSize={18 * k}
              fontWeight="800"
              fill="none"
              stroke="#000000"
              strokeWidth={5 * k}
              textAnchor="middle"
            >
              {`${Math.max(0, Math.round(control))}%`}
            </SvgText>
            <SvgText x={center.x} y={center.y - 12 * k} fontSize={18 * k} fontWeight="800" fill="#FFFFFF" textAnchor="middle">
              {`${Math.max(0, Math.round(control))}%`}
            </SvgText>
          </G>
        );
      })}
    </G>
  );
}
