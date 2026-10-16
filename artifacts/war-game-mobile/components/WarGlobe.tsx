import { geoGraticule10, geoInterpolate, geoOrthographic, geoPath, geoRotation } from 'd3-geo';
import { memo, useEffect, useMemo, useState, type ReactElement } from 'react';
import { AppState, StyleSheet, View } from 'react-native';
import Svg, { Circle, Defs, G, Path, RadialGradient, Rect, Stop } from 'react-native-svg';
import { feature } from 'topojson-client';
import landTopology from 'world-atlas/land-110m.json';

type Vec = { x: number; y: number; z: number };

/** Launch sites and targets, as [longitude, latitude]. */
const CITIES: [number, number][] = [
  [-77, 38.9],
  [37.6, 55.7],
  [116.4, 39.9],
  [51.4, 35.7],
  [46.7, 24.7],
  [32.9, 39.9],
  [-0.1, 51.5],
  [2.3, 48.9],
  [139.7, 35.7],
  [127, 37.6],
  [125.8, 39],
  [77.2, 28.6],
  [73, 33.7],
  [34.8, 32.1],
  [30.5, 50.5],
  [31.2, 30],
  [-46.6, -23.5],
  [151.2, -33.9],
  [-99.1, 19.4],
  [28, -26.2],
  [-122.4, 37.8],
  [103.8, 1.35],
  [55.3, 25.2],
  [44.4, 33.3],
];
const TILT = -18;
const SPIN_DEG_PER_SEC = 9;
const LAUNCH_EVERY = 0.4;
const FLIGHT = 3.4;
const BLAST = 0.9;
const SATELLITES = [
  { radius: 1.32, inclination: 52, node: 0, speed: 0.55, phase: 0 },
  { radius: 1.5, inclination: -28, node: 70, speed: 0.38, phase: 2.1 },
  { radius: 1.22, inclination: 82, node: 140, speed: 0.7, phase: 4.2 },
];

const land = feature(
  landTopology as never,
  (landTopology as unknown as { objects: { land: never } }).objects.land,
) as never;
const graticule = geoGraticule10();

function hash(n: number): number {
  let x = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b);
  x ^= x >>> 13;
  x = Math.imul(x, 0xc2b2ae35);
  return (x ^ (x >>> 16)) >>> 0;
}

/** Same rotation the orthographic projection applies, so overlays line up with the land. */
function toView(rotate: (p: [number, number]) => [number, number], lon: number, lat: number, alt = 0): Vec {
  const [l, p] = rotate([lon, lat]);
  const lambda = (l * Math.PI) / 180;
  const phi = (p * Math.PI) / 180;
  const r = 1 + alt;
  return {
    x: r * Math.cos(phi) * Math.sin(lambda),
    y: r * Math.sin(phi),
    z: r * Math.cos(phi) * Math.cos(lambda),
  };
}

/** ~24 fps is smooth for a slow spin and leaves the JS thread free for touches; paused in the background. */
const FRAME_MS = 42;

function useClock(): number {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    let frame = 0;
    let last = 0;
    let elapsed = 0;
    let active = AppState.currentState === 'active';
    const loop = () => {
      const now = Date.now();
      if (active && now - last > FRAME_MS) {
        // Advance by real time, but never jump after a pause.
        if (last) elapsed += Math.min(now - last, 100);
        last = now;
        setSeconds(elapsed / 1000);
      }
      frame = requestAnimationFrame(loop);
    };
    const subscription = AppState.addEventListener('change', (state) => {
      active = state === 'active';
      last = 0;
    });
    frame = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(frame);
      subscription.remove();
    };
  }, []);
  return seconds;
}

/**
 * Everything that never moves: the starfield, a soft halo behind the globe and a vignette
 * that darkens the edges. Drawn once, so each animation frame only redraws the globe itself.
 */
const Sky = memo(function Sky({ width, height, cx, cy, radius }: { width: number; height: number; cx: number; cy: number; radius: number }) {
  const stars = useMemo(
    () =>
      Array.from({ length: 160 }, (_, i) => ({
        x: (hash(i * 3 + 1) % 10000) / 10000,
        y: (hash(i * 3 + 2) % 10000) / 10000,
        r: 0.4 + ((hash(i * 3 + 3) % 100) / 100) * 1.1,
      })),
    [],
  );
  return (
    <Svg width={width} height={height} style={StyleSheet.absoluteFill}>
      <Defs>
        <RadialGradient id="halo" cx={cx} cy={cy} r={radius * 1.9} gradientUnits="userSpaceOnUse">
          <Stop offset="0.45" stopColor="#1E5AA8" stopOpacity="0.35" />
          <Stop offset="1" stopColor="#1E5AA8" stopOpacity="0" />
        </RadialGradient>
        <RadialGradient id="vignette" cx="50%" cy="50%" r="75%">
          <Stop offset="0.55" stopColor="#000" stopOpacity="0" />
          <Stop offset="1" stopColor="#000" stopOpacity="0.85" />
        </RadialGradient>
      </Defs>
      {stars.map((star, i) => (
        <Circle
          key={`st${i}`}
          cx={star.x * width}
          cy={star.y * height}
          r={star.r}
          fill="#FFFFFF"
          opacity={0.25 + (star.r - 0.4) * 0.5}
        />
      ))}
      <Circle cx={cx} cy={cy} r={radius * 1.9} fill="url(#halo)" />
      <Rect width={width} height={height} fill="url(#vignette)" />
    </Svg>
  );
});

export function WarGlobe({ width, height }: { width: number; height: number }) {
  const t = useClock();
  const cx = width / 2;
  // Centred on the screen, so the Play button sits on the globe's heart.
  const cy = height / 2;
  const radius = Math.min(width, height) * (width > height ? 0.34 : 0.38);

  const spin = t * SPIN_DEG_PER_SEC;
  const angles: [number, number] = [spin, TILT];
  const projection = geoOrthographic().scale(radius).translate([cx, cy]).rotate(angles).clipAngle(90);
  const path = geoPath(projection);
  const rotate = geoRotation(angles) as unknown as (p: [number, number]) => [number, number];
  const screen = (v: Vec) => `${(cx + v.x * radius).toFixed(1)},${(cy - v.y * radius).toFixed(1)}`;

  const back: ReactElement[] = [];
  const front: ReactElement[] = [];

  // Draws a 3D polyline, splitting it into the half hidden behind the globe and the half in front.
  function polyline(key: string, points: Vec[], stroke: string, width: number, opacity: number) {
    let run: Vec[] = [];
    let behind = points[0]?.z < 0;
    let part = 0;
    const flush = () => {
      if (run.length > 1) {
        const element = (
          <Path
            key={`${key}-${part++}`}
            d={`M${run.map(screen).join('L')}`}
            stroke={stroke}
            strokeWidth={width}
            strokeOpacity={behind ? opacity * 0.35 : opacity}
            strokeLinecap="round"
            fill="none"
          />
        );
        (behind ? back : front).push(element);
      }
    };
    for (const point of points) {
      const isBehind = point.z < 0;
      if (isBehind !== behind && run.length) {
        run.push(point);
        flush();
        run = [point];
        behind = isBehind;
      } else {
        run.push(point);
      }
    }
    flush();
  }

  // Missiles: a new launch every LAUNCH_EVERY seconds, flying a great-circle arc over the curvature.
  const slot = Math.floor(t / LAUNCH_EVERY);
  for (let s = slot - Math.ceil((FLIGHT + BLAST) / LAUNCH_EVERY); s <= slot; s += 1) {
    if (s < 0) continue;
    const age = t - s * LAUNCH_EVERY;
    const from = CITIES[hash(s) % CITIES.length];
    let to = CITIES[hash(s + 7919) % CITIES.length];
    if (to === from) to = CITIES[(hash(s) + 5) % CITIES.length];
    const interpolate = geoInterpolate(from, to);
    const progress = Math.min(1, age / FLIGHT);
    const apex = 0.22 + (hash(s + 31) % 100) / 400;
    if (progress < 1) {
      const tail = Math.max(0, progress - 0.35);
      const trail: Vec[] = [];
      for (let i = 0; i <= 24; i += 1) {
        const k = tail + ((progress - tail) * i) / 24;
        const [lon, lat] = interpolate(k);
        trail.push(toView(rotate, lon, lat, apex * Math.sin(Math.PI * k)));
      }
      polyline(`m${s}`, trail, '#FFB347', 2, 0.95);
      const head = trail[trail.length - 1];
      const [hx, hy] = screen(head).split(',').map(Number);
      (head.z < 0 ? back : front).push(
        <G key={`h${s}`} opacity={head.z < 0 ? 0.4 : 1}>
          <Circle cx={hx} cy={hy} r={4.5} fill="#FF7A1A" opacity={0.35} />
          <Circle cx={hx} cy={hy} r={1.8} fill="#FFF3D6" />
        </G>,
      );
    } else if (age < FLIGHT + BLAST) {
      const blast = (age - FLIGHT) / BLAST;
      const impact = toView(rotate, to[0], to[1]);
      if (impact.z > 0) {
        const [ix, iy] = screen(impact).split(',').map(Number);
        front.push(
          <G key={`b${s}`}>
            <Circle cx={ix} cy={iy} r={3 + blast * 14} fill="#FF5A1F" opacity={0.55 * (1 - blast)} />
            <Circle cx={ix} cy={iy} r={2 + blast * 5} fill="#FFE29A" opacity={1 - blast} />
          </G>,
        );
      }
    }
  }

  // Satellites on inclined orbits, passing behind and in front of the globe.
  SATELLITES.forEach((sat, index) => {
    const inc = (sat.inclination * Math.PI) / 180;
    const node = ((sat.node + spin * 0.15) * Math.PI) / 180;
    const orbitPoint = (u: number): Vec => {
      const x0 = Math.cos(u);
      const y0 = Math.sin(u);
      const x = x0 * Math.cos(node) - y0 * Math.cos(inc) * Math.sin(node);
      const z = x0 * Math.sin(node) + y0 * Math.cos(inc) * Math.cos(node);
      const y = y0 * Math.sin(inc);
      const tiltRad = (TILT * Math.PI) / 180;
      return {
        x: x * sat.radius,
        y: (y * Math.cos(tiltRad) - z * Math.sin(tiltRad)) * sat.radius,
        z: (y * Math.sin(tiltRad) + z * Math.cos(tiltRad)) * sat.radius,
      };
    };
    const ring: Vec[] = [];
    for (let i = 0; i <= 72; i += 1) ring.push(orbitPoint((i / 72) * Math.PI * 2));
    polyline(`o${index}`, ring, '#9FB6D9', 0.6, 0.35);
    const pos = orbitPoint(sat.phase + t * sat.speed);
    const [sx, sy] = screen(pos).split(',').map(Number);
    (pos.z < 0 ? back : front).push(
      <G key={`s${index}`} opacity={pos.z < 0 ? 0.45 : 1}>
        <Rect x={sx - 7} y={sy - 1.6} width={5} height={3.2} fill="#4D7CC7" />
        <Rect x={sx + 2} y={sy - 1.6} width={5} height={3.2} fill="#4D7CC7" />
        <Rect x={sx - 2} y={sy - 2} width={4} height={4} fill="#E8E8E8" />
        {Math.floor(t * 2 + index) % 2 === 0 ? <Circle cx={sx} cy={sy - 3.4} r={0.9} fill="#FF4D4D" /> : null}
      </G>,
    );
  });

  return (
    <View style={{ width, height }}>
    <Sky width={width} height={height} cx={cx} cy={cy} radius={radius} />
    <Svg width={width} height={height} style={StyleSheet.absoluteFill}>
      <Defs>
        <RadialGradient id="ocean" cx="40%" cy="35%" r="70%">
          <Stop offset="0" stopColor="#2E6BB8" />
          <Stop offset="0.6" stopColor="#164A8C" />
          <Stop offset="1" stopColor="#0A2550" />
        </RadialGradient>
        <RadialGradient id="atmosphere" cx="50%" cy="50%" r="50%">
          <Stop offset="0.82" stopColor="#5AA9FF" stopOpacity="0" />
          <Stop offset="0.9" stopColor="#5AA9FF" stopOpacity="0.35" />
          <Stop offset="1" stopColor="#5AA9FF" stopOpacity="0" />
        </RadialGradient>
        <RadialGradient id="shade" cx="35%" cy="30%" r="75%">
          <Stop offset="0.5" stopColor="#000" stopOpacity="0" />
          <Stop offset="1" stopColor="#000" stopOpacity="0.55" />
        </RadialGradient>
      </Defs>
      {back}
      <Circle cx={cx} cy={cy} r={radius * 1.12} fill="url(#atmosphere)" />
      <Circle cx={cx} cy={cy} r={radius} fill="url(#ocean)" />
      <Path d={path(graticule) ?? ''} stroke="#FFFFFF" strokeOpacity={0.08} strokeWidth={0.5} fill="none" />
      <Path d={path(land) ?? ''} fill="#4F8A3C" stroke="#7FB069" strokeWidth={0.4} />
      <Circle cx={cx} cy={cy} r={radius} fill="url(#shade)" />
      {front}
    </Svg>
    </View>
  );
}
