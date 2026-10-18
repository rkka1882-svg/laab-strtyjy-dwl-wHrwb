import { memo, useMemo } from 'react';
import { Circle, G, Line, Path, Text as SvgText } from 'react-native-svg';
import {
  committedForce,
  enemiesOf,
  navalRole,
  type BattleLog,
  type Inventory,
  type NavalRole,
  type UnitId,
  type World,
} from '@/engine';
import { seaLane, type SeaLane } from './fleets';
import { portPoint } from './markers';
import type { Point } from './geometry';

/** Fleets only show once the map is zoomed in enough that a ship fits in the water. */
export const FLEET_MAX_PX = 0.55;

// Hull outlines pointing along +x, about two units long; scaled to a fixed size on screen.
const HULLS: Record<'boat' | 'warship' | 'carrier' | 'submarine', string> = {
  boat: 'M1.1,0 L0.35,-0.32 L-0.95,-0.32 L-0.95,0.32 L0.35,0.32 Z',
  warship: 'M1.6,0 L0.9,-0.38 L-1.35,-0.38 L-1.55,0 L-1.35,0.38 L0.9,0.38 Z',
  carrier: 'M1.9,0 L1.55,-0.55 L-1.8,-0.55 L-1.8,0.55 L1.55,0.55 Z',
  submarine: 'M1.4,0 C1.4,-0.3 0.9,-0.3 -1.2,-0.22 L-1.5,0 L-1.2,0.22 C0.9,0.3 1.4,0.3 1.4,0 Z',
};
const ROLE_HULL: Record<NavalRole, keyof typeof HULLS> = {
  coastal: 'boat',
  escort: 'warship',
  destroyer: 'warship',
  submarine: 'submarine',
  carrier: 'carrier',
};
const ICON = 5.2;

type Fleet = Record<NavalRole, number>;

function emptyFleet(): Fleet {
  return { coastal: 0, escort: 0, destroyer: 0, submarine: 0, carrier: 0 };
}

/** Ships at home: everything not sent out on an operation. */
function homeFleet(world: World, nationId: string): Fleet {
  const fleet = emptyFleet();
  const committed = committedForce(world, nationId);
  for (const [unitId, count] of Object.entries(world.nations[nationId]?.inventory ?? {}) as [UnitId, number][]) {
    const role = navalRole(unitId);
    if (role) fleet[role] += Math.max(0, count - (committed[unitId] ?? 0));
  }
  return fleet;
}

function shipCount(force: Inventory | undefined): number {
  return Object.entries(force ?? {}).reduce((n, [unitId, count]) => n + (navalRole(unitId as UnitId) ? count ?? 0 : 0), 0);
}

function Ship({ at, dir, k, hull, color, label, submerged, opacity = 1 }: {
  at: Point; dir: Point; k: number; hull: keyof typeof HULLS; color: string; label?: string; submerged?: boolean; opacity?: number;
}) {
  const angle = (Math.atan2(dir.y, dir.x) * 180) / Math.PI;
  const s = ICON * k;
  return (
    <G opacity={opacity}>
      <G transform={`translate(${at.x} ${at.y}) rotate(${angle}) scale(${s})`}>
        {/* A faint wake behind the hull reads as a ship at sea, not a map pin. */}
        {submerged ? null : <Path d="M-1.6,0 L-3.2,-0.45 M-1.6,0 L-3.2,0.45" stroke="#FFFFFF" strokeOpacity={0.35} strokeWidth={0.12} />}
        <Path
          d={HULLS[hull]}
          fill={submerged ? 'none' : color}
          stroke={submerged ? color : '#08121F'}
          strokeWidth={submerged ? 0.18 : 0.14}
          strokeDasharray={submerged ? '0.35,0.25' : undefined}
        />
        {hull === 'warship' ? <Path d="M-0.5,-0.17 h0.75 v0.34 h-0.75 Z" fill="#08121F" fillOpacity={0.55} /> : null}
        {hull === 'carrier' ? <Line x1={-1.5} y1={0} x2={1.4} y2={0} stroke="#FFFFFF" strokeOpacity={0.6} strokeWidth={0.08} strokeDasharray="0.3,0.2" /> : null}
      </G>
      {label ? (
        <SvgText x={at.x} y={at.y + 9 * k} fontSize={8 * k} fontWeight="700" fill="#E8EEF6" stroke="#08121F" strokeWidth={0.6 * k} textAnchor="middle">
          {label}
        </SvgText>
      ) : null}
    </G>
  );
}

function offset(lane: SeaLane, base: Point, lateral: number): Point {
  return { x: base.x - lane.dir.y * lateral, y: base.y + lane.dir.x * lateral };
}

type Props = {
  world: World;
  px: number;
  colorOf: (nationId: string) => string;
  /** Nation whose card is open: its fleet shows with counts. */
  selectedOwner: string | null;
};

/**
 * Fleets at sea, kept to the nations that matter to the player (theirs, their enemies', the one
 * selected) so the map stays readable. Coastal craft sit just off the port, frigates and
 * destroyers further out, carriers on the open sea; only the player sees their own submarines.
 * A coast under blockade shows the enemy ships closing it.
 */
export const FleetLayer = memo(function FleetLayer({ world, px, colorOf, selectedOwner }: Props) {
  const k = px;
  const me = world.playerId ?? '';
  const fleets = useMemo(() => {
    const shown = new Set<string>([me, ...enemiesOf(world, me)]);
    if (selectedOwner) shown.add(selectedOwner);
    const list: { id: string; lane: SeaLane; fleet: Fleet; color: string; labeled: boolean; mine: boolean }[] = [];
    const blockades: { id: string; lane: SeaLane; color: string }[] = [];
    for (const id of shown) {
      const nation = world.nations[id];
      if (!id || !nation?.alive) continue;
      const lane = seaLane(nation.homeId);
      if (!lane) continue;
      list.push({ id, lane, fleet: homeFleet(world, id), color: colorOf(id), labeled: id === selectedOwner, mine: id === me });
      if ((nation.blockade ?? 0) >= 0.2) {
        const blocker = enemiesOf(world, id).find((enemyId) => {
          const fleet = homeFleet(world, enemyId);
          return fleet.escort + fleet.destroyer + fleet.carrier > 0;
        });
        if (blocker) blockades.push({ id, lane, color: colorOf(blocker) });
      }
    }
    return { list, blockades };
  }, [world, me, selectedOwner, colorOf]);

  if (k > FLEET_MAX_PX) return null;
  return (
    <G>
      {fleets.list.map(({ id, lane, fleet, color, labeled, mine }) => {
        const label = (n: number) => (labeled ? String(n) : undefined);
        const surface = fleet.escort > 0 && fleet.destroyer > 0;
        return (
          <G key={`fleet${id}`}>
            {fleet.coastal > 0 ? <Ship at={lane.near} dir={lane.dir} k={k} hull="boat" color={color} label={label(fleet.coastal)} /> : null}
            {fleet.escort > 0 ? (
              <Ship at={surface ? offset(lane, lane.mid, -7 * k) : lane.mid} dir={lane.dir} k={k} hull="warship" color={color} label={label(fleet.escort)} />
            ) : null}
            {fleet.destroyer > 0 ? (
              <Ship at={surface ? offset(lane, lane.mid, 7 * k) : lane.mid} dir={lane.dir} k={k} hull="warship" color={color} label={label(fleet.destroyer)} />
            ) : null}
            {fleet.carrier > 0 ? <Ship at={lane.far} dir={lane.dir} k={k} hull="carrier" color={color} label={label(fleet.carrier)} /> : null}
            {mine && fleet.submarine > 0 ? (
              <Ship at={offset(lane, lane.far, -10 * k)} dir={lane.dir} k={k} hull="submarine" color={color} label={label(fleet.submarine)} submerged opacity={0.75} />
            ) : null}
          </G>
        );
      })}
      {fleets.blockades.map(({ id, lane, color }) => (
        <G key={`blockade${id}`}>
          {/* The enemy holds the sea lane: a dashed cordon across it, enemy ships beyond. */}
          <Line
            x1={offset(lane, lane.mid, -14 * k).x} y1={offset(lane, lane.mid, -14 * k).y}
            x2={offset(lane, lane.mid, 14 * k).x} y2={offset(lane, lane.mid, 14 * k).y}
            stroke={color} strokeWidth={1.4 * k} strokeDasharray={`${3 * k},${2.5 * k}`} strokeOpacity={0.85}
          />
          <Ship at={offset(lane, lane.far, -6 * k)} dir={{ x: -lane.dir.x, y: -lane.dir.y }} k={k} hull="warship" color={color} />
          <Ship at={offset(lane, lane.far, 6 * k)} dir={{ x: -lane.dir.x, y: -lane.dir.y }} k={k} hull="warship" color={color} />
        </G>
      ))}
    </G>
  );
});

/**
 * A sea battle off the target coast: the attacking squadron sails in from the open sea, trades
 * fire with the defending ships and shells the shore; ships lost in the engagement sink.
 */
export function NavalBattle({ battle, p, k, color, defenderColor }: {
  battle: BattleLog; p: number; k: number; color: string; defenderColor: string;
}) {
  const lane = seaLane(battle.territoryId);
  const shore = portPoint(battle.territoryId);
  if (!lane || !shore || k > FLEET_MAX_PX) return null;
  const attackers = Math.min(3, Math.max(1, Math.ceil((battle.ships ?? 0) / 8)));
  const defenders = (battle.defendingShips ?? 0) > 0 ? Math.min(2, Math.ceil((battle.defendingShips ?? 0) / 10)) : 0;
  const attackerSunk = shipCount(battle.attackerLosses) > 0;
  const defenderSunk = shipCount(battle.defenderLosses) > 0;
  const inward = { x: -lane.dir.x, y: -lane.dir.y };
  // The squadron closes from the open sea to the line of battle, then holds and fires.
  const approach = Math.min(1, p / 0.35);
  const ease = 1 - (1 - approach) ** 2;
  const from = { x: lane.far.x + lane.dir.x * 14 * k, y: lane.far.y + lane.dir.y * 14 * k };
  const line = lane.mid;
  const head = { x: from.x + (line.x - from.x) * ease, y: from.y + (line.y - from.y) * ease };
  const firing = p > 0.35 && p < 0.95;
  const sinkAt = 0.72;
  const ships = Array.from({ length: attackers }, (_, i) => offset(lane, head, (i - (attackers - 1) / 2) * 9 * k));
  const guard = Array.from({ length: defenders }, (_, i) => offset(lane, lane.near, (i - (defenders - 1) / 2) * 8 * k));
  const salvo = (i: number) => ((p - 0.35) * 6 + i * 0.37) % 1;
  return (
    <G>
      {ships.map((at, i) => {
        const sinking = attackerSunk && i === ships.length - 1 && p > sinkAt;
        const q = sinking ? Math.min(1, (p - sinkAt) / 0.2) : 0;
        return <Ship key={`as${i}`} at={at} dir={inward} k={k * (1 - 0.3 * q)} hull="warship" color={color} opacity={1 - q} />;
      })}
      {guard.map((at, i) => {
        const sinking = defenderSunk && i === guard.length - 1 && p > sinkAt;
        const q = sinking ? Math.min(1, (p - sinkAt) / 0.2) : 0;
        return <Ship key={`ds${i}`} at={at} dir={lane.dir} k={k * (1 - 0.3 * q)} hull="warship" color={defenderColor} opacity={1 - q} />;
      })}
      {firing
        ? ships.map((at, i) => {
            // Shells fly from the squadron: at the defending ships while they float, then at the shore.
            const t = salvo(i);
            const aim = guard.length && !(defenderSunk && p > sinkAt) ? guard[i % guard.length] : shore;
            const x = at.x + (aim.x - at.x) * t;
            const y = at.y + (aim.y - at.y) * t;
            return (
              <G key={`sh${i}`}>
                {t < 0.15 ? <Circle cx={at.x} cy={at.y} r={2.4 * k} fill="#FFE29A" opacity={1 - t / 0.15} /> : null}
                <Circle cx={x} cy={y} r={1.1 * k} fill="#FFD166" />
                {t > 0.85 ? <Circle cx={aim.x} cy={aim.y} r={(2 + (t - 0.85) * 40) * k} fill="#FF6A1A" opacity={(1 - t) * 5} /> : null}
              </G>
            );
          })
        : null}
      {firing
        ? guard.map((at, i) => {
            const t = salvo(i + 2);
            const aim = ships[i % ships.length];
            if (!aim || (defenderSunk && i === guard.length - 1 && p > sinkAt)) return null;
            return (
              <G key={`rf${i}`}>
                {t < 0.15 ? <Circle cx={at.x} cy={at.y} r={2 * k} fill="#FFE29A" opacity={1 - t / 0.15} /> : null}
                <Circle cx={at.x + (aim.x - at.x) * t} cy={at.y + (aim.y - at.y) * t} r={1 * k} fill="#FFFFFF" />
              </G>
            );
          })
        : null}
      {attackerSunk && p > sinkAt ? (
        <Circle cx={ships[ships.length - 1].x} cy={ships[ships.length - 1].y - (p - sinkAt) * 20 * k} r={(3 + (p - sinkAt) * 14) * k}
          fill="#5F656B" opacity={0.5 * (1 - (p - sinkAt) / (1 - sinkAt))} />
      ) : null}
      {defenderSunk && guard.length && p > sinkAt ? (
        <Circle cx={guard[guard.length - 1].x} cy={guard[guard.length - 1].y - (p - sinkAt) * 20 * k} r={(3 + (p - sinkAt) * 14) * k}
          fill="#5F656B" opacity={0.5 * (1 - (p - sinkAt) / (1 - sinkAt))} />
      ) : null}
    </G>
  );
}

/** Whether a battle involved ships on either side, so it plays out at sea too. */
export function isSeaBattle(battle: BattleLog): boolean {
  return (battle.ships ?? 0) > 0 || ((battle.defendingShips ?? 0) > 0 && shipCount(battle.attackerLosses) > 0);
}

