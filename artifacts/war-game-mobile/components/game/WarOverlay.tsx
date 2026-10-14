import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { Circle, ClipPath, Defs, G, Line, Path, Polygon, Rect, Text as SvgText } from 'react-native-svg';
import { nationColor } from '@/components/campaign/format';
import { COUNTRY_BY_ID } from '@/constants/game';
import {
  CAPITALS,
  CHOKEPOINTS,
  RESOURCE_SITES,
  areAllied,
  enemiesOf,
  isAtWar,
  neighborsOf,
  project,
  type BattleLog,
  type CombatOperation,
  type ResourceKind,
  type World,
} from '@/engine';
import { BOXES, CENTERS, type Point } from './geometry';
import { capitalPoint, minePoint, oilPoint, portPoint, targetPoint } from './markers';

/** How long a fresh battle plays on the map, in milliseconds. */
/** Flights, interception and ground effects remain visible long enough to read as a battle. */
const ANIMATION_MS = 12_000;
const PLANE =
  'M1,0 L0.25,0.12 L-0.05,0.8 L-0.28,0.8 L-0.12,0.12 L-0.65,0.1 L-0.82,0.38 L-0.98,0.38 L-0.88,0 L-0.98,-0.38 L-0.82,-0.38 L-0.65,-0.1 L-0.12,-0.12 L-0.28,-0.8 L-0.05,-0.8 L0.25,-0.12 Z';
const SITES = RESOURCE_SITES.map((site) => ({ ...site, ...project(site.lon, site.lat) }));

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
  return { zone, frontA: at(sFront, big), frontB: at(sFront, -big), front: at(sFront, 0), origin, ux, uy, vx, vy, half, center };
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

function Plane({ at, angle, k, color }: { at: Point; angle: number; k: number; color: string }) {
  return (
    <G transform={`translate(${at.x} ${at.y}) rotate(${angle}) scale(${9 * k})`}>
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

function useAnimations(battles: BattleLog[], tick: number, operations: CombatOperation[], playerId: string | null) {
  const started = useRef(new Map<string, number>());
  const [now, setNow] = useState(Date.now());
  // A fast campaign advances every two seconds. Keep a generous tick window as a safety
  // margin, while the wall-clock animation duration decides when each battle actually fades.
  const ongoing = operations.filter((op) => op.status === 'active');
  ongoing.sort((a, b) => Number(b.attackerId === playerId || b.defenderId === playerId) - Number(a.attackerId === playerId || a.defenderId === playerId));
  const ongoingIds = new Set(ongoing.map((op) => op.id));
  const fresh = [
    ...ongoing.map((op) => op.visual),
    ...battles.filter((b) => tick - b.tick <= 6 && !ongoingIds.has(b.operationId ?? '')),
  ].slice(0, 6);
  for (const battle of fresh) {
    const key = battle.id ?? `${battle.tick}-${battle.territoryId}-${battle.attackerId}-${battle.defenderId}-${battle.target}`;
    if (!started.current.has(key)) started.current.set(key, Date.now());
  }
  const staleBefore = Date.now() - ANIMATION_MS * 2;
  for (const [key, start] of started.current) {
    if (start < staleBefore && !ongoingIds.has(key)) started.current.delete(key);
  }
  const active = fresh
    .map((battle) => ({
      battle,
      looping: ongoingIds.has(battle.id ?? ''),
      start: started.current.get(battle.id ?? `${battle.tick}-${battle.territoryId}-${battle.attackerId}-${battle.defenderId}-${battle.target}`)!,
    }))
    .filter(({ start, looping }) => looping || now - start < ANIMATION_MS);
  const running = active.length > 0;
  useEffect(() => {
    if (!running) return;
    let frame = 0;
    let last = 0;
    const loop = () => {
      const t = Date.now();
      if (t - last > 33) {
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
};

export const WarOverlay = memo(function WarOverlay({ world, px, colors, showResources, labelResources, showFacilities, selectedId }: Props) {
  const playerId = world.playerId ?? '';
  const k = px;
  const { active, now } = useAnimations(world.battles, world.tick, world.operations, world.playerId);
  const selectedTerritoryIds = useMemo(() => {
    const ownerId = selectedId ? world.territories[selectedId]?.ownerId : null;
    return new Set(ownerId ? Object.values(world.territories).filter((territory) => territory.ownerId === ownerId).map((territory) => territory.id) : []);
  }, [world.territories, selectedId]);

  const { front, occupied } = useMemo(() => {
    const enemies = new Set(enemiesOf(world, playerId));
    const frontIds = Object.values(world.territories)
      .filter((t) => enemies.has(t.ownerId) && neighborsOf(t.id).some((n) => world.territories[n]?.ownerId === playerId))
      .map((t) => t.id);
    const occupiedZones = Object.values(world.territories)
      .filter((t) => t.contestedBy && t.control < 100 && world.nations[t.contestedBy]?.alive)
      .map((t) => {
        const from = t.frontFrom ? CENTERS.get(t.frontFrom) : homeCenter(world, t.contestedBy!);
        return {
          id: t.id,
          color: sideColor(world, t.contestedBy!, colors),
          geometry: advanceGeometry(t.id, from, 1 - t.control / 100),
        };
      })
      .filter((zone) => zone.geometry);
    return { front: frontIds, occupied: occupiedZones };
  }, [world, playerId, colors]);

  const { capitals, facilities } = useMemo(() => {
    const capitalList: { id: string; at: Point; name: string }[] = [];
    const list: Facility[] = [];
    for (const territory of Object.values(world.territories)) {
      const owner = world.nations[territory.ownerId];
      if (!owner?.alive) continue;
      const isCapital = CAPITALS[territory.id] && territory.originalOwnerId === territory.id;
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
        {occupied.map((zone) => (
          <ClipPath key={zone.id} id={`occ-${zone.id}`}>
            <Path d={COUNTRY_BY_ID.get(zone.id)?.path ?? ''} />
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

      {occupied.map(({ id, color, geometry }) => {
        const g = geometry!;
        const spread = g.half * 0.45;
        return (
          <G key={`o${id}`} clipPath={`url(#occ-${id})`}>
            <Polygon points={pointsAttr(g.zone)} fill={color} fillOpacity={0.82} />
            <Line x1={g.frontA.x} y1={g.frontA.y} x2={g.frontB.x} y2={g.frontB.y} stroke="#FFD166" strokeWidth={3 * k} strokeDasharray={`${6 * k},${4 * k}`} />
            {[-1, 0, 1].map((i) => (
              <Unit
                key={i}
                at={{ x: g.front.x + g.vx * spread * i - g.ux * 7 * k, y: g.front.y + g.vy * spread * i - g.uy * 7 * k }}
                ux={g.ux}
                uy={g.uy}
                k={k}
                color={color}
              />
            ))}
          </G>
        );
      })}

      {showResources && selectedId ? <ResourceLayer px={px} labels={labelResources} territoryIds={selectedTerritoryIds} /> : null}
      <FacilityLayer capitals={capitals} facilities={facilities} px={px} showFacilities={showFacilities && !!selectedId} />

      {active.map(({ battle, start, looping }) => {
        const p = looping ? ((now - start) % ANIMATION_MS) / ANIMATION_MS : Math.min(1, (now - start) / ANIMATION_MS);
        const target = targetPoint(battle.territoryId, battle.target) ?? CENTERS.get(battle.territoryId);
        const from = battle.fromId ? CENTERS.get(battle.fromId) : homeCenter(world, battle.attackerId);
        if (!target || !from) return null;
        const color = sideColor(world, battle.attackerId, colors);
        const dx = target.x - from.x;
        const dy = target.y - from.y;
        const length = Math.hypot(dx, dy) || 1;
        const ux = dx / length;
        const uy = dy / length;
        const angle = (Math.atan2(dy, dx) * 180) / Math.PI;
        const box = BOXES.get(battle.territoryId);
        const reach =
          battle.target === 'front' && box ? Math.min(box.maxX - box.minX, box.maxY - box.minY) * 0.35 : 9 * k;
        const depth = battle.captured ? 1 : 1 - battle.controlLeft / 100;
        const geometry = advanceGeometry(battle.territoryId, from, depth);
        const end = geometry?.front ?? target;
        const key = battle.id ?? `${battle.tick}-${battle.territoryId}-${battle.attackerId}-${battle.defenderId}-${battle.target}`;
        return (
          <G key={key}>
            {battle.air && (battle.attackingAircraft ?? 1) > 0
              ? (() => {
                  const planes = Math.min(10, Math.max(4, Math.ceil(Math.sqrt(battle.attackingAircraft ?? 1))));
                  return Array.from({ length: planes }, (_, i) => {
                  const t = Math.min(1, Math.max(0, (p - i * 0.035) / 0.72));
                  if (t <= 0 || t >= 1) return null;
                  const offset = (i - (planes - 1) / 2) * 3.2 * k;
                  return <Plane
                    key={`attacker-plane-${i}`}
                    at={{ x: from.x + dx * t - uy * offset, y: from.y + dy * t + ux * offset }}
                    angle={angle} k={k} color="#E8EEF5"
                  />;
                  });
                })()
              : null}
            {battle.air && (battle.defendingFighters ?? 0) > 0
              ? (() => {
                  const defenseBase = homeCenter(world, battle.defenderId) ?? target;
                  const interceptX = target.x - dx * 0.18;
                  const interceptY = target.y - dy * 0.18;
                  const defenseDx = interceptX - defenseBase.x;
                  const defenseDy = interceptY - defenseBase.y;
                  const defenseAngle = (Math.atan2(defenseDy, defenseDx) * 180) / Math.PI;
                  const planes = Math.min(10, Math.max(4, Math.ceil(Math.sqrt(battle.defendingFighters ?? 0))));
                  return Array.from({ length: planes }, (_, i) => {
                    const t = Math.min(1, Math.max(0, (p - 0.12 - i * 0.045) / 0.68));
                    if (t <= 0 || t >= 1) return null;
                    const offset = (i - (planes - 1) / 2) * 3.5 * k;
                    return <Plane
                      key={`defender-interceptor-${i}`}
                      at={{ x: defenseBase.x + defenseDx * t - (defenseDy / (Math.hypot(defenseDx, defenseDy) || 1)) * offset,
                        y: defenseBase.y + defenseDy * t + (defenseDx / (Math.hypot(defenseDx, defenseDy) || 1)) * offset }}
                      angle={defenseAngle} k={k} color={sideColor(world, battle.defenderId, colors)}
                    />;
                  });
                })()
              : null}
            {[0, 1, 2, 3, 4].map((i) => {
              const t = (p * 2 + i * 0.19) % 1;
              if (p < 0.04) return null;
              const ox = Math.cos(i * 2.1) * reach;
              const oy = Math.sin(i * 2.7) * reach;
              return (
                <G key={`x${i}`}>
                  <Circle cx={target.x + ox} cy={target.y + oy} r={(4 + t * 14) * k} fill="#FF6A1A" opacity={0.75 * (1 - t)} />
                  <Circle cx={target.x + ox} cy={target.y + oy} r={(2 + t * 5) * k} fill="#FFE29A" opacity={1 - t} />
                </G>
              );
            })}
            {p > 0.5 ? [0, 1, 2].map((i) => (
              <Circle key={`smoke-${i}`} cx={target.x + (i - 1) * 9 * k}
                cy={target.y - (p - 0.5) * (20 + i * 7) * k}
                r={(4 + (p - 0.5) * 12) * k} fill="#62676C"
                opacity={0.42 * Math.min(1, (p - 0.5) * 8) * (1 - (p - 0.5) * 1.4)} />
            )) : null}
            {battle.target === 'front' && [0, 1, 2].map((i) => {
              const t = Math.min(1, Math.max(0, (p - 0.25 - i * 0.08) / 0.6));
              if (t <= 0) return null;
              const spread = (i - 1) * 8 * k;
              const at = {
                x: from.x + (end.x - from.x) * t - uy * spread,
                y: from.y + (end.y - from.y) * t + ux * spread,
              };
              return <Unit key={`u${i}`} at={at} ux={ux} uy={uy} k={k} color={color} />;
            })}
            {battle.captured ? (
              <Path
                d={COUNTRY_BY_ID.get(battle.territoryId)?.path ?? ''}
                fill={color}
                fillOpacity={Math.max(0, (p - 0.7) / 0.3) * 0.8}
              />
            ) : null}
          </G>
        );
      })}
    </G>
  );
});
