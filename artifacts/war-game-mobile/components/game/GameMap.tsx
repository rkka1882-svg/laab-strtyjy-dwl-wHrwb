import { Ionicons } from '@expo/vector-icons';
import { memo, useCallback, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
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
import midDetail from '@/data/world-map-mid.json';
import { BOXES, CENTERS, MAP_H, MAP_W, countryAt } from './geometry';
import { cameraLimits, clampCamera, zoomCamera } from './mapCamera';

type Props = {
  fillFor: (id: string) => string;
  selectedId: string | null;
  onSelect: (id: string) => void;
  labelFor: (id: string) => string | null;
  overlay?: (px: number) => ReactNode;
  focusIds?: string[];
  focusKey?: string;
  homeIds?: string[];
};

const SEA = '#0D2742';
const BORDER = '#0B1218';
const PATHS = new Map((midDetail as { id: string; path: string }[]).map((c) => [c.id, c.path]));
const AnimatedMapGroup = Animated.createAnimatedComponent(G);

const Country = memo(function Country({ id, fill }: { id: string; fill: string }) {
  return <Path d={PATHS.get(id)} fill={fill} stroke={BORDER} strokeWidth={0.65} />;
});

/** This entire layer stays mounted at a fixed size, independent of the camera. */
const Land = memo(function Land({ fills, width }: { fills: string[]; width: number }) {
  return (
    <Svg width={width} height={width * MAP_H / MAP_W} viewBox={`0 0 ${MAP_W} ${MAP_H}`}>
      <G>{COUNTRIES.map((c, i) => <Country key={c.id} id={c.id} fill={fills[i]} />)}</G>
    </Svg>
  );
});

type Label = { id: string; text: string; x: number; y: number; city?: boolean };
type LabelCamera = { width: number; cameraX: SharedValue<number>; cameraY: SharedValue<number>; cameraZoom: SharedValue<number> };
const CityLabels: Label[] = Object.entries(CAPITALS).map(([id, city]) => ({ id: `city-${id}`, text: city.name, ...project(city.lon, city.lat), city: true }));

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
export function GameMap({ fillFor, selectedId, onSelect, labelFor, overlay, focusIds, focusKey, homeIds }: Props) {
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
  const lastFocus = useRef<string | undefined>(undefined);
  const ready = useRef(false);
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

  // Selection callback updates must not replace the native gesture mid-drag on game ticks.
  const selectRef = useRef(onSelect);
  selectRef.current = onSelect;
  const selectAt = useCallback((mx: number, my: number) => {
    const id = countryAt(mx, my);
    if (id) selectRef.current(id);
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
    const worldWidth = Math.max((maxX - minX) * 2.2, (maxY - minY) * 2.2 * width / height, 160);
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
    if (!ready.current) {
      ready.current = true;
      y.value = (height - canvasHeight) / 2;
    }
    // Also reframe on screen-size changes, but never when focusIds changes on a game tick.
    if (focusKey && focusIds?.length && lastFocus.current !== `${focusKey}:${width}:${height}`) {
      lastFocus.current = `${focusKey}:${width}:${height}`;
      frame(focusIds);
    }
  }, [focusKey, focusIds, frame, width, height, canvasHeight, y]);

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
      .onStart(() => {
        cancelAnimation(x); cancelAnimation(y); cancelAnimation(zoom);
        startX.value = x.value; startY.value = y.value;
      })
      .onUpdate((e) => {
        if (pinching.value || e.numberOfPointers !== 1) return;
        const next = clampCamera(startX.value + e.translationX, startY.value + e.translationY, zoom.value, width, height);
        x.value = next.x; y.value = next.y;
      })
      .onEnd((e) => {
        if (pinching.value) return;
        const limits = cameraLimits(zoom.value, width, height);
        x.value = withDecay({ velocity: e.velocityX, deceleration: 0.995, clamp: [limits.minX, limits.maxX] });
        y.value = withDecay({ velocity: e.velocityY, deceleration: 0.995, clamp: [limits.minY, limits.maxY] });
      });
    const pinch = Gesture.Pinch()
      .onStart((e) => {
        cancelAnimation(x); cancelAnimation(y); cancelAnimation(zoom);
        pinching.value = true;
        startZoom.value = zoom.value;
        anchorX.value = (e.focalX - x.value) / zoom.value;
        anchorY.value = (e.focalY - y.value) / zoom.value;
      })
      .onUpdate((e) => {
        const z = Math.max(1, Math.min(MAP_W / 60, startZoom.value * e.scale));
        const next = clampCamera(e.focalX - anchorX.value * z, e.focalY - anchorY.value * z, z, width, height);
        zoom.value = z; x.value = next.x; y.value = next.y;
      })
      .onFinalize(() => {
        pinching.value = false;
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
  }, [width, height, x, y, zoom, startX, startY, startZoom, anchorX, anchorY, pinching, selectAt]);

  const cameraStyle = useAnimatedStyle(() => ({
    // RN scales about the centre by default; compensate so camera coordinates refer to top-left.
    transform: [
      { translateX: x.value + (zoom.value - 1) * width / 2 },
      { translateY: y.value + (zoom.value - 1) * canvasHeight / 2 },
      { scale: zoom.value },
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
    return [...countries, ...CityLabels.filter((city) => annotationZoom >= 2 || city.id === `city-${selectedId}`)];
  }, [width, annotationZoom, labelFor, selectedId]);
  const layerSize = { width, height: canvasHeight };
  const px = width ? MAP_W / width / annotationZoom : 1;

  return (
    <View style={styles.fill} onLayout={onLayout}>
      {width > 0 ? (
        <GestureDetector gesture={gesture}>
          <View style={styles.fill} collapsable={false} testID="world-map">
            <Animated.View pointerEvents="none" style={[styles.layer, layerSize, cameraStyle]}
              renderToHardwareTextureAndroid={Platform.OS === 'android'} shouldRasterizeIOS={Platform.OS === 'ios'}>
              <Land fills={fills} width={width} />
            </Animated.View>
            <View pointerEvents="none" style={StyleSheet.absoluteFill}>
              <Svg width={width} height={height} style={StyleSheet.absoluteFill}>
                <AnimatedMapGroup animatedProps={detailCamera}>
                {selectedId ? <Path d={PATHS.get(selectedId)} fill="none" stroke="#FFFFFF" strokeWidth={2.2 * px} /> : null}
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
        <Pressable testID="map-zoom-in" style={styles.button} onPress={() => zoomBy(1.6)} accessibilityLabel="تكبير">
          <Ionicons name="add" size={20} color="#FFFFFF" />
        </Pressable>
        <Pressable testID="map-zoom-out" style={styles.button} onPress={() => zoomBy(1 / 1.6)} accessibilityLabel="تصغير">
          <Ionicons name="remove" size={20} color="#FFFFFF" />
        </Pressable>
        {homeIds?.length ? <Pressable testID="map-home" style={styles.button} onPress={() => frame(homeIds)} accessibilityLabel="دولتي">
          <Ionicons name="locate" size={18} color="#FFFFFF" />
        </Pressable> : null}
      </View>
    </View>
  );
}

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
    width: 40, height: 40, borderRadius: 12, backgroundColor: 'rgba(12,14,18,0.82)',
    borderWidth: 1, borderColor: 'rgba(255,255,255,0.14)', alignItems: 'center', justifyContent: 'center',
  },
});
