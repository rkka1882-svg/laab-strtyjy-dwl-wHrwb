import { tr } from '@/engine/i18n';
import { Ionicons } from '@expo/vector-icons';
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Platform, Pressable, StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  cancelAnimation, runOnJS, runOnUI, useAnimatedProps, useAnimatedStyle, useSharedValue, withDecay, withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import Svg, { G, Path } from 'react-native-svg';
import { CAPITALS } from '@/engine/data/cities';
import { project } from '@/engine/projection';
import { COUNTRIES } from '@/constants/game';
import { BOXES, CENTERS, MAP_H, MAP_W, countryAt, warmGeometry } from './geometry';
import { cameraLimits, clampCamera, zoomCamera } from './mapCamera';
import { holdMap, releaseMap } from '@/hooks/mapActivity';
import { borderShape, coastShape, groupShape } from './mapShapes';

type Props = {
  fillFor: (id: string) => string;
  selectedId: string | null;
  /** Tapped territory and the exact map point that was tapped. */
  onSelect: (id: string, point: { x: number; y: number }) => void;
  labelFor: (id: string) => string | null;
  overlay?: (px: number) => ReactNode;
  focusIds?: string[];
  focusKey?: string;
  homeIds?: string[];
  /** Owning nation of each territory: a nation and its annexed land render as one shape. */
  ownerFor?: (id: string) => string;
  /** Every territory of the selected nation: outlined as one block, seams hidden. */
  selectedGroup?: string[];
  /** A nation to point out (e.g. the player's own at the start), outlined in `highlightColor`. */
  highlightIds?: string[];
  highlightColor?: string;
};

const SEA = '#0D2742';
/** Thin, soft national borders and coasts instead of heavy black outlines. */
const BORDER = 'rgba(6, 10, 16, 0.62)';
const COAST = 'rgba(4, 12, 24, 0.5)';
/**
 * The land texture is drawn at this multiple of the screen width and scaled down, so it stays
 * sharp when zoomed in on phones (on web it is vector anyway).
 */
const LAND_RES = Platform.OS === 'web' ? 1 : 2;
const AnimatedMapGroup = Animated.createAnimatedComponent(G);

/**
 * This entire layer stays mounted at a fixed size, independent of the camera. Territories with
 * the same owner and colour are merged into one shape, so annexed land joins its conqueror
 * seamlessly; borders are drawn once, only between different nations.
 */
const Land = memo(function Land({ fills, owners, width }: { fills: string[]; owners: string[]; width: number }) {
  const { groups, borders } = useMemo(() => {
    const byKey = new Map<string, { fill: string; ids: string[] }>();
    const keyOf = new Map<string, string>();
    COUNTRIES.forEach((c, i) => {
      const key = `${owners[i]}|${fills[i]}`;
      keyOf.set(c.id, key);
      const group = byKey.get(key) ?? { fill: fills[i], ids: [] };
      group.ids.push(c.id);
      byKey.set(key, group);
    });
    const signature = COUNTRIES.map((c) => keyOf.get(c.id)).join(';');
    return {
      groups: [...byKey.entries()].map(([key, group]) => ({ key, fill: group.fill, d: groupShape(group.ids) })),
      borders: borderShape((id) => keyOf.get(id) ?? id, signature),
    };
  }, [fills, owners]);
  return (
    <Svg width={width} height={width * MAP_H / MAP_W} viewBox={`0 0 ${MAP_W} ${MAP_H}`}>
      <G>{groups.map((group) => <Path key={group.key} d={group.d} fill={group.fill} />)}</G>
      <Path d={coastShape()} fill="none" stroke={COAST} strokeWidth={0.3} strokeLinejoin="round" />
      <Path d={borders} fill="none" stroke={BORDER} strokeWidth={0.35} strokeLinejoin="round" strokeLinecap="round" />
    </Svg>
  );
});

type Label = { id: string; text: string; x: number; y: number; city?: boolean };
type LabelCamera = { width: number; cameraX: SharedValue<number>; cameraY: SharedValue<number>; cameraZoom: SharedValue<number> };
// `text` is a getter so city names follow the chosen language.
const CityLabels: Label[] = Object.entries(CAPITALS).map(([id, city]) => ({
  id: `city-${id}`,
  get text() { return city.name; },
  ...project(city.lon, city.lat),
  city: true,
}));

const PositionedLabel = memo(function PositionedLabel({ label, width, cameraX, cameraY, cameraZoom }: LabelCamera & { label: Label }) {
  const u = width / MAP_W;
  const position = useAnimatedStyle(() => ({
    transform: [
      { translateX: cameraX.value + label.x * u * cameraZoom.value - 90 },
      { translateY: cameraY.value + label.y * u * cameraZoom.value + (label.city ? 10 : -9) },
    ],
  }));
  return (
    <Animated.View style={[styles.labelPosition, position]}>
      <Text numberOfLines={1} style={[styles.label, label.city && styles.cityLabel]}>{label.text}</Text>
    </Animated.View>
  );
});

const Labels = memo(function Labels({ labels, ...camera }: LabelCamera & { labels: Label[] }) {
  return (
    <>
      {labels.map((label) => (
        <PositionedLabel key={label.id} label={label} {...camera} />
      ))}
    </>
  );
});

/**
 * Persistent full-world surface. Panning NEVER changes a viewBox, React state, paths or
 * gesture instances. All camera motion (including inertia) is handled on the UI thread.
 * Animated battle SVGs are separate from the cached land texture.
 */
export function GameMap({ fillFor, selectedId, onSelect, labelFor, overlay, focusIds, focusKey, homeIds, ownerFor, selectedGroup, highlightIds, highlightColor = '#FF1F1F' }: Props) {
  const [size, setSize] = useState({ width: 0, height: 0 });
  // Only controls annotation density after zoom finishes, never the camera position.
  const [annotationZoom, setAnnotationZoom] = useState(1);
  const x = useSharedValue(0);
  const y = useSharedValue(0);
  const zoom = useSharedValue(1);
  const startX = useSharedValue(0);
  const startY = useSharedValue(0);
  const startZoom = useSharedValue(1);
  const anchorX = useSharedValue(0);
  const anchorY = useSharedValue(0);
  const pinching = useSharedValue(false);
  // Set once a pinch joins a gesture, so the single-finger pan neither drags nor flings afterwards.
  const pinched = useSharedValue(false);
  const lastFocus = useRef<string | undefined>(undefined);
  const ready = useRef(false);
  const lastSize = useRef<{ width: number; height: number } | null>(null);
  const width = size.width;
  const height = size.height;
  const canvasHeight = width * MAP_H / MAP_W;

  const fillsRef = useRef<string[]>([]);
  const fills = useMemo(() => {
    const next = COUNTRIES.map((c) => fillFor(c.id));
    if (next.length === fillsRef.current.length && next.every((c, i) => c === fillsRef.current[i])) return fillsRef.current;
    fillsRef.current = next;
    return next;
  }, [fillFor]);
  // Same identity until ownership really changes, so the land layer is not redrawn every tick.
  const ownersRef = useRef<string[]>([]);
  const owners = useMemo(() => {
    const next = COUNTRIES.map((c) => ownerFor?.(c.id) ?? c.id);
    if (next.length === ownersRef.current.length && next.every((o, i) => o === ownersRef.current[i])) return ownersRef.current;
    ownersRef.current = next;
    return next;
  }, [ownerFor]);

  // Selection callback updates must not replace the native gesture mid-drag on game ticks.
  const selectRef = useRef(onSelect);
  selectRef.current = onSelect;
  // Parsing every country polygon takes a visible moment: do it once after the first paint,
  // while the player is still taking in the map, instead of freezing mid-tap on countryAt.
  useEffect(() => {
    const timer = setTimeout(warmGeometry, 0);
    return () => clearTimeout(timer);
  }, []);
  const selectAt = useCallback((mx: number, my: number) => {
    const id = countryAt(mx, my);
    if (id) selectRef.current(id, { x: mx, y: my });
  }, []);

  const onLayout = useCallback((event: LayoutChangeEvent) => {
    const { width: w, height: h } = event.nativeEvent.layout;
    if (w > 0 && h > 0) setSize((old) => old.width === w && old.height === h ? old : { width: w, height: h });
  }, []);

  const frame = useCallback((ids: string[]) => {
    const bounds = ids.flatMap((id) => { const b = BOXES.get(id); return b ? [b] : []; });
    if (!bounds.length || !width) return;
    const minX = Math.min(...bounds.map((b) => b.minX));
    const minY = Math.min(...bounds.map((b) => b.minY));
    const maxX = Math.max(...bounds.map((b) => b.maxX));
    const maxY = Math.max(...bounds.map((b) => b.maxY));
    const worldWidth = Math.max((maxX - minX) * 1.8, (maxY - minY) * 1.8 * width / height, 90);
    const z = Math.max(1, Math.min(MAP_W / 60, MAP_W / worldWidth));
    const next = clampCamera(width / 2 - (minX + maxX) / 2 * width / MAP_W * z,
      height / 2 - (minY + maxY) / 2 * width / MAP_W * z, z, width, height);
    runOnUI(() => {
      'worklet';
      cancelAnimation(x); cancelAnimation(y); cancelAnimation(zoom);
      x.value = next.x; y.value = next.y; zoom.value = z;
    })();
    setAnnotationZoom(z);
  }, [width, height, x, y, zoom]);

  useLayoutEffect(() => {
    if (!width) return;
    const old = lastSize.current;
    lastSize.current = { width, height };
    if (!ready.current) {
      ready.current = true;
      y.value = (height - canvasHeight) / 2;
    }
    // Also reframe on screen-size changes, but never when focusIds changes on a game tick.
    if (focusKey && focusIds?.length && lastFocus.current !== `${focusKey}:${width}:${height}`) {
      lastFocus.current = `${focusKey}:${width}:${height}`;
      frame(focusIds);
    } else if (old && (old.width !== width || old.height !== height)) {
      // The screen rotated (the menu is portrait, the map landscape) or the window was resized:
      // keep the same spot in the middle at the same zoom, or the old offsets show the Arctic.
      runOnUI(() => {
        'worklet';
        cancelAnimation(x); cancelAnimation(y); cancelAnimation(zoom);
        const z = zoom.value;
        const mx = (old.width / 2 - x.value) / (old.width * z);
        const my = (old.height / 2 - y.value) / (old.width * z);
        const next = clampCamera(width / 2 - mx * width * z, height / 2 - my * width * z, z, width, height);
        x.value = next.x; y.value = next.y;
      })();
    }
  }, [focusKey, focusIds, frame, width, height, canvasHeight, x, y, zoom]);

  const zoomBy = useCallback((factor: number) => {
    runOnUI(() => {
      'worklet';
      cancelAnimation(x); cancelAnimation(y); cancelAnimation(zoom);
      const next = zoomCamera(x.value, y.value, zoom.value, factor, width / 2, height / 2, width, height);
      x.value = withTiming(next.x, { duration: 180 });
      y.value = withTiming(next.y, { duration: 180 });
      zoom.value = withTiming(next.zoom, { duration: 180 }, (finished) => {
        if (finished) runOnJS(setAnnotationZoom)(next.zoom);
      });
    })();
  }, [width, height, x, y, zoom]);

  const gesture = useMemo(() => {
    const pan = Gesture.Pan().minDistance(2).maxPointers(1)
      .onBegin(() => {
        pinched.value = pinching.value;
        runOnJS(holdMap)();
      })
      .onFinalize(() => {
        runOnJS(releaseMap)();
      })
      .onTouchesDown((e) => {
        // The second finger can end the pan before the pinch activates.
        if (e.numberOfTouches > 1) pinched.value = true;
      })
      .onStart(() => {
        cancelAnimation(x); cancelAnimation(y); cancelAnimation(zoom);
        startX.value = x.value; startY.value = y.value;
      })
      .onUpdate((e) => {
        if (pinching.value || pinched.value || e.numberOfPointers !== 1) return;
        const next = clampCamera(startX.value + e.translationX, startY.value + e.translationY, zoom.value, width, height);
        x.value = next.x; y.value = next.y;
      })
      .onEnd((e) => {
        // A pan cut short by a second finger would otherwise fling the map sideways.
        if (pinching.value || pinched.value) return;
        const limits = cameraLimits(zoom.value, width, height);
        x.value = withDecay({ velocity: e.velocityX, deceleration: 0.995, clamp: [limits.minX, limits.maxX] });
        y.value = withDecay({ velocity: e.velocityY, deceleration: 0.995, clamp: [limits.minY, limits.maxY] });
      });
    const pinch = Gesture.Pinch()
      .onBegin(() => {
        runOnJS(holdMap)();
      })
      .onStart((e) => {
        cancelAnimation(x); cancelAnimation(y); cancelAnimation(zoom);
        pinching.value = true;
        pinched.value = true;
        startZoom.value = zoom.value;
        anchorX.value = (e.focalX - x.value) / zoom.value;
        anchorY.value = (e.focalY - y.value) / zoom.value;
      })
      .onUpdate((e) => {
        // While a finger lifts, the focal point jumps to the remaining finger: ignore that frame.
        if (e.numberOfPointers < 2) return;
        const z = Math.max(1, Math.min(MAP_W / 60, startZoom.value * e.scale));
        const next = clampCamera(e.focalX - anchorX.value * z, e.focalY - anchorY.value * z, z, width, height);
        zoom.value = z; x.value = next.x; y.value = next.y;
      })
      .onFinalize(() => {
        pinching.value = false;
        runOnJS(releaseMap)();
        runOnJS(setAnnotationZoom)(zoom.value);
      });
    const tap = Gesture.Tap().maxDistance(6)
      .onEnd((e, success) => {
        if (!success || pinching.value || !width) return;
        cancelAnimation(x); cancelAnimation(y);
        runOnJS(selectAt)((e.x - x.value) / zoom.value * MAP_W / width,
          (e.y - y.value) / zoom.value * MAP_W / width);
      });
    // Waiting for a composite pan+pinch gesture to fail can suppress taps on web/native.
    // Tap's own distance limit rejects drags without a cross-gesture failure dependency.
    return Gesture.Simultaneous(pan, pinch, tap);
  }, [width, height, x, y, zoom, startX, startY, startZoom, anchorX, anchorY, pinching, pinched, selectAt]);

  const cameraStyle = useAnimatedStyle(() => ({
    // RN scales about the centre by default; compensate so camera coordinates refer to top-left.
    transform: [
      // The layer is LAND_RES× larger than the screen map, scaled about its own centre.
      { translateX: x.value + (zoom.value / LAND_RES - 1) * width * LAND_RES / 2 },
      { translateY: y.value + (zoom.value / LAND_RES - 1) * canvasHeight * LAND_RES / 2 },
      { scale: zoom.value / LAND_RES },
    ],
  }));
  // Draw detail vectors at screen resolution, not into a world-sized bitmap which
  // becomes blurry when its parent View is magnified. The land cache is unchanged.
  const detailCamera = useAnimatedProps<{ transform?: string; matrix?: number[] }>(() => {
    const scale = width / MAP_W * zoom.value;
    if (Platform.OS === 'web') {
      return { transform: `matrix(${scale},0,0,${scale},${x.value},${y.value})` };
    }
    return { matrix: [scale, 0, 0, scale, x.value, y.value] };
  });
  const labels = useMemo(() => {
    if (!width) return [];
    const countries = COUNTRIES.flatMap((c) => {
      const b = BOXES.get(c.id);
      const center = CENTERS.get(c.id);
      if (!b || !center || (c.id !== selectedId && (b.maxX - b.minX) * width / MAP_W * annotationZoom < 20)) return [];
      const text = labelFor(c.id);
      return text ? [{ id: c.id, text, x: center.x, y: center.y }] : [];
    });
    // The capital shows only for the tapped country.
    return [...countries, ...CityLabels.filter((city) => city.id === `city-${selectedId}`)];
  }, [width, annotationZoom, labelFor, selectedId]);
  const layerSize = { width: width * LAND_RES, height: canvasHeight * LAND_RES };
  const px = width ? MAP_W / width / annotationZoom : 1;

  return (
    <View style={styles.fill} onLayout={onLayout}>
      {width > 0 ? (
        <GestureDetector gesture={gesture}>
          <View style={styles.fill} collapsable={false} testID="world-map">
            <Animated.View pointerEvents="none" style={[styles.layer, layerSize, cameraStyle]}
              renderToHardwareTextureAndroid={Platform.OS === 'android'} shouldRasterizeIOS={Platform.OS === 'ios'}>
              <Land fills={fills} owners={owners} width={width * LAND_RES} />
            </Animated.View>
            <View pointerEvents="none" style={StyleSheet.absoluteFill}>
              <Svg width={width} height={height} style={StyleSheet.absoluteFill}>
                <AnimatedMapGroup animatedProps={detailCamera}>
                {highlightIds?.length ? (
                  <Path d={groupShape(highlightIds)} fill="none" stroke={highlightColor} strokeWidth={3.2 * px} strokeLinejoin="round" />
                ) : null}
                {selectedId ? (
                  // The whole nation, annexed land included, outlined as one merged shape.
                  <Path d={groupShape(selectedGroup?.length ? selectedGroup : [selectedId])} fill="none" stroke="#FFFFFF"
                    strokeWidth={2 * px} strokeLinejoin="round" />
                ) : null}
                {overlay?.(px)}
                </AnimatedMapGroup>
              </Svg>
            </View>
            <View pointerEvents="none" style={StyleSheet.absoluteFill}>
              <Labels labels={labels} width={width} cameraX={x} cameraY={y} cameraZoom={zoom} />
            </View>
          </View>
        </GestureDetector>
      ) : null}
      <View style={styles.controls}>
        <Pressable testID="map-zoom-in" style={mapButtonStyle} onPress={() => zoomBy(1.6)} accessibilityLabel={tr('تكبير', 'Zoom in')}>
          <Ionicons name="add" size={20} color="#FFFFFF" />
        </Pressable>
        <Pressable testID="map-zoom-out" style={mapButtonStyle} onPress={() => zoomBy(1 / 1.6)} accessibilityLabel={tr('تصغير', 'Zoom out')}>
          <Ionicons name="remove" size={20} color="#FFFFFF" />
        </Pressable>
        {homeIds?.length ? <Pressable testID="map-home" style={mapButtonStyle} onPress={() => frame(homeIds)} accessibilityLabel={tr('دولتي', 'My nation')}>
          <Ionicons name="locate" size={18} color="#FFFFFF" />
        </Pressable> : null}
      </View>
    </View>
  );
}

/** Map tools: dark keys that stay readable over any land or sea colour. */
const mapButtonStyle = ({ pressed }: { pressed: boolean }) => [styles.button, pressed && styles.buttonSunk];

const styles = StyleSheet.create({
  fill: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, overflow: 'hidden', backgroundColor: SEA },
  layer: { position: 'absolute', left: 0, top: 0 },
  labelPosition: { position: 'absolute', left: 0, top: 0, width: 180, alignItems: 'center' },
  cityLabel: { color: '#FFE8A3', fontSize: 10 },
  label: {
    color: '#FFFFFF', fontSize: 11, fontWeight: '700', textAlign: 'center',
    textShadowColor: 'rgba(0,0,0,0.85)', textShadowOffset: { width: 0, height: 0 }, textShadowRadius: 3,
  },
  controls: { position: 'absolute', left: 12, bottom: 84, gap: 8 },
  button: {
    width: 40, height: 40, borderRadius: 8, backgroundColor: 'rgba(12,14,18,0.86)',
    borderWidth: 1, borderBottomWidth: 3, borderColor: 'rgba(255,255,255,0.12)', borderTopColor: 'rgba(255,255,255,0.2)',
    borderBottomColor: 'rgba(0,0,0,0.75)', alignItems: 'center', justifyContent: 'center',
  },
  buttonSunk: { borderBottomWidth: 1, paddingTop: 2, backgroundColor: 'rgba(28,31,38,0.9)' },
});
