import { Ionicons } from '@expo/vector-icons';
import { memo, useCallback, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { PixelRatio, Platform, Pressable, StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { runOnJS, useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import Svg, { G, Path } from 'react-native-svg';
import { COUNTRIES } from '@/constants/game';
import lowDetail from '@/data/world-map-low.json';
import midDetail from '@/data/world-map-mid.json';
import { BOXES, CENTERS, MAP_H, MAP_W, countryAt } from './geometry';

type Detail = 'low' | 'mid' | 'full';
const LOW = (lowDetail as { id: string; path: string }[]).map((c) => c.path);
const MID = (midDetail as { id: string; path: string }[]).map((c) => c.path);

/** Full extent of every landmass of a country, used to skip countries outside the view. */
const EXTENTS = LOW.map((path) => {
  const n = (path.match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number);
  const b = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
  for (let i = 0; i + 1 < n.length; i += 2) {
    b.minX = Math.min(b.minX, n[i]);
    b.maxX = Math.max(b.maxX, n[i]);
    b.minY = Math.min(b.minY, n[i + 1]);
    b.maxY = Math.max(b.maxY, n[i + 1]);
  }
  return b;
});

type ViewBox = { x: number; y: number; w: number };

type Props = {
  fillFor: (id: string) => string;
  selectedId: string | null;
  onSelect: (id: string) => void;
  /** Country label for the map, or null to hide it. */
  labelFor: (id: string) => string | null;
  /** Extra SVG drawn above the countries; `px` is map units per screen pixel. */
  overlay?: (px: number) => ReactNode;
  /** Territories to frame when `focusKey` changes. */
  focusIds?: string[];
  focusKey?: string;
  /** What the locate button frames: usually the player's territories. */
  homeIds?: string[];
};

const MIN_W = 60;
const MAX_W = MAP_W;
const SEA = '#0D2742';
const BORDER = '#0B1218';
/** Labels appear once a country is at least this wide on screen. */
const LABEL_MIN_PX = 58;
/**
 * The map is drawn this much wider than the screen on every side, so panning only moves the
 * already-rendered picture on the UI thread. A redraw happens only once the view drifts past it.
 */
const MARGIN = 0.3;
/** Largest texture Android GPUs reliably accept, in physical pixels; the margin shrinks to stay under it. */
const MAX_TEXTURE_PX = 4096;
const LABEL_W = 180;

/** Margin in points on each side of a screen dimension. */
function marginFor(dim: number): number {
  const limit = (MAX_TEXTURE_PX / PixelRatio.get() - dim) / 2;
  return Math.max(0, Math.min(dim * MARGIN, limit));
}

function clampBox(box: ViewBox, aspect: number): ViewBox {
  const w = Math.max(MIN_W, Math.min(MAX_W, box.w));
  const h = w * aspect;
  const x = Math.max(-w * 0.3, Math.min(MAP_W - w * 0.7, box.x));
  const y = Math.max(-h * 0.3, Math.min(MAP_H - h * 0.7, box.y));
  return { x, y, w };
}

function sameList<T>(a: T[], b: T[], eq: (x: T, y: T) => boolean) {
  return a.length === b.length && a.every((item, i) => eq(item, b[i]));
}

/** Borders use non-scaling strokes, so a country only re-renders when its colour changes. */
const Country = memo(function Country({ d, fill }: { d: string; fill: string }) {
  return <Path d={d} fill={fill} stroke={BORDER} strokeWidth={0.8} vectorEffect="non-scaling-stroke" />;
});

const Countries = memo(function Countries({
  fills,
  detail,
  visible,
}: {
  fills: string[];
  detail: Detail;
  visible: boolean[];
}) {
  return (
    <G>
      {COUNTRIES.map((country, index) =>
        visible[index] ? (
          <Country
            key={country.id}
            d={detail === 'low' ? LOW[index] : detail === 'mid' ? MID[index] : country.path}
            fill={fills[index]}
          />
        ) : null,
      )}
    </G>
  );
});

type Label = { id: string; left: number; top: number; text: string };

/** Country names as native text views: far cheaper than SVG text, and never re-rasterised on pan. */
const Labels = memo(function Labels({ labels }: { labels: Label[] }) {
  return (
    <>
      {labels.map((label) => (
        <View key={label.id} pointerEvents="none" style={[styles.label, { left: label.left - LABEL_W / 2, top: label.top - 8 }]}>
          <Text style={styles.labelText} numberOfLines={1}>
            {label.text}
          </Text>
        </View>
      ))}
    </>
  );
});

/**
 * Full-screen world map. The map is rendered larger than the screen; pan and pinch move that
 * picture on the UI thread and the SVG is only redrawn after a pinch or when the view drifts
 * past the rendered margin.
 */
export function GameMap({ fillFor, selectedId, onSelect, labelFor, overlay, focusIds, focusKey, homeIds }: Props) {
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [box, setBox] = useState<ViewBox | null>(null);
  const offX = useSharedValue(0);
  const offY = useSharedValue(0);
  const scale = useSharedValue(1);
  const focalX = useSharedValue(0);
  const focalY = useSharedValue(0);
  const lastPanX = useSharedValue(0);
  const lastPanY = useSharedValue(0);
  const pending = useSharedValue(false);
  const lastGesture = useRef(0);
  const lastFocus = useRef<string | undefined>(undefined);
  const fillsRef = useRef<string[]>([]);
  const labelsRef = useRef<Label[]>([]);
  const aspect = size.width ? size.height / size.width : MAP_H / MAP_W;

  const fills = useMemo(() => {
    const next = COUNTRIES.map((country) => fillFor(country.id));
    if (sameList(fillsRef.current, next, (a, b) => a === b)) return fillsRef.current;
    fillsRef.current = next;
    return next;
  }, [fillFor]);

  function onLayout(event: LayoutChangeEvent) {
    const { width, height } = event.nativeEvent.layout;
    setSize({ width, height });
    setBox((current) => current ?? clampBox({ x: 0, y: (MAP_H - MAP_W * (height / width)) / 2, w: MAP_W }, height / width));
  }

  const frame = useCallback(
    (ids: string[]) => {
      const boxes = ids.map((id) => BOXES.get(id)).filter((b) => !!b);
      if (!boxes.length || !size.width) return;
      const minX = Math.min(...boxes.map((b) => b!.minX));
      const maxX = Math.max(...boxes.map((b) => b!.maxX));
      const minY = Math.min(...boxes.map((b) => b!.minY));
      const maxY = Math.max(...boxes.map((b) => b!.maxY));
      const w = Math.max((maxX - minX) * 2.2, ((maxY - minY) * 2.2) / aspect, 160);
      setBox(clampBox({ x: (minX + maxX) / 2 - w / 2, y: (minY + maxY) / 2 - (w * aspect) / 2, w }, aspect));
    },
    [aspect, size.width],
  );

  useLayoutEffect(() => {
    if (focusKey && focusKey !== lastFocus.current && focusIds?.length && size.width) {
      lastFocus.current = focusKey;
      frame(focusIds);
    }
  }, [focusKey, focusIds, frame, size.width]);

  // A new box is rendered at offset zero, so the on-screen transform starts over.
  useLayoutEffect(() => {
    offX.value = 0;
    offY.value = 0;
    scale.value = 1;
    pending.value = false;
  }, [box, offX, offY, scale, pending]);

  const unitsPerPx = box && size.width ? box.w / size.width : 1;

  /**
   * Applies the accumulated screen offset and an optional zoom (factor around screen point px,py,
   * both measured in the current offset frame) to the view box.
   */
  const commit = useCallback(
    (ox: number, oy: number, factor: number, px: number, py: number) => {
      lastGesture.current = Date.now();
      setBox((current) => {
        if (!current || !size.width) return current;
        const u = current.w / size.width;
        const panned = { x: current.x - ox * u, y: current.y - oy * u, w: current.w };
        if (factor === 1) return clampBox(panned, aspect);
        const w = Math.max(MIN_W, Math.min(MAX_W, panned.w / factor));
        const mx = panned.x + px * u;
        const my = panned.y + py * u;
        return clampBox({ x: mx - px * (w / size.width), y: my - py * (w / size.width), w }, aspect);
      });
    },
    [size.width, aspect],
  );

  const zoomAt = useCallback(
    (factor: number) => commit(offX.value, offY.value, factor, size.width / 2, size.height / 2),
    [commit, offX, offY, size.width, size.height],
  );

  const handleTap = useCallback(
    (x: number, y: number) => {
      if (!box || Date.now() - lastGesture.current < 250) return;
      const id = countryAt(box.x + (x - offX.value) * unitsPerPx, box.y + (y - offY.value) * unitsPerPx);
      if (id) onSelect(id);
    },
    [box, unitsPerPx, onSelect, offX, offY],
  );

  const gesture = useMemo(() => {
    const halfW = size.width / 2;
    const halfH = size.height / 2;
    const marginX = marginFor(size.width);
    const marginY = marginFor(size.height);
    // How far the picture may be dragged before the map's own edge limits take over.
    const u = unitsPerPx;
    const w = box?.w ?? MAP_W;
    const h = w * aspect;
    const bx = box?.x ?? 0;
    const by = box?.y ?? 0;
    const minOffX = (bx - (MAP_W - w * 0.7)) / u;
    const maxOffX = (bx + w * 0.3) / u;
    const minOffY = (by - (MAP_H - h * 0.7)) / u;
    const maxOffY = (by + h * 0.3) / u;

    const pan = Gesture.Pan()
      .minDistance(4)
      .averageTouches(true)
      .onStart(() => {
        lastPanX.value = 0;
        lastPanY.value = 0;
      })
      .onUpdate((e) => {
        const nx = offX.value + (e.translationX - lastPanX.value);
        const ny = offY.value + (e.translationY - lastPanY.value);
        lastPanX.value = e.translationX;
        lastPanY.value = e.translationY;
        offX.value = Math.max(minOffX, Math.min(maxOffX, nx));
        offY.value = Math.max(minOffY, Math.min(maxOffY, ny));
        // Dragged past the pre-rendered margin: redraw around the new position without waiting for release.
        if (!pending.value && scale.value === 1 && (Math.abs(offX.value) > marginX || Math.abs(offY.value) > marginY)) {
          pending.value = true;
          runOnJS(commit)(offX.value, offY.value, 1, 0, 0);
        }
      })
      .onEnd(() => {
        if (!pending.value && scale.value === 1 && (Math.abs(offX.value) > marginX * 0.6 || Math.abs(offY.value) > marginY * 0.6)) {
          pending.value = true;
          runOnJS(commit)(offX.value, offY.value, 1, 0, 0);
        }
      });
    const pinch = Gesture.Pinch()
      .onStart((e) => {
        focalX.value = e.focalX - halfW - offX.value;
        focalY.value = e.focalY - halfH - offY.value;
      })
      .onUpdate((e) => {
        scale.value = e.scale;
      })
      .onEnd((e) => {
        pending.value = true;
        runOnJS(commit)(offX.value, offY.value, e.scale, halfW + focalX.value + offX.value, halfH + focalY.value + offY.value);
      });
    const tap = Gesture.Tap()
      .maxDistance(10)
      .onEnd((e, success) => {
        if (success) runOnJS(handleTap)(e.x, e.y);
      });
    return Gesture.Simultaneous(pan, pinch, tap);
  }, [size.width, size.height, unitsPerPx, box, aspect, commit, handleTap, offX, offY, scale, focalX, focalY, lastPanX, lastPanY, pending]);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: offX.value + focalX.value * (1 - scale.value) },
      { translateY: offY.value + focalY.value * (1 - scale.value) },
      { scale: scale.value },
    ],
  }));

  // The rendered area: the screen plus a margin on every side.
  const render = useMemo(() => {
    if (!box || !size.width) return null;
    const u = box.w / size.width;
    const mw = marginFor(size.width);
    const mh = marginFor(size.height);
    return {
      left: -mw,
      top: -mh,
      width: size.width + 2 * mw,
      height: size.height + 2 * mh,
      x: box.x - mw * u,
      y: box.y - mh * u,
      w: box.w + 2 * mw * u,
      h: (size.height + 2 * mh) * u,
    };
  }, [box, size.width, size.height]);

  const labels = useMemo(() => {
    if (!render) return [];
    const u = render.w / render.width;
    const next = COUNTRIES.flatMap((country) => {
      const b = BOXES.get(country.id);
      const c = CENTERS.get(country.id);
      if (!b || !c || (b.maxX - b.minX) / u < LABEL_MIN_PX) return [];
      if (c.x < render.x || c.x > render.x + render.w || c.y < render.y || c.y > render.y + render.h) return [];
      const text = labelFor(country.id);
      return text ? [{ id: country.id, left: (c.x - render.x) / u, top: (c.y - render.y) / u, text }] : [];
    });
    if (sameList(labelsRef.current, next, (a, b) => a.id === b.id && a.text === b.text && a.left === b.left && a.top === b.top)) {
      return labelsRef.current;
    }
    labelsRef.current = next;
    return next;
  }, [render, labelFor]);

  const detail: Detail = !box ? 'low' : box.w > 520 ? 'low' : box.w > 160 ? 'mid' : 'full';
  const visibleKey = useMemo(() => {
    if (!render) return '';
    const mx = render.w * 0.05;
    const my = render.h * 0.05;
    let key = '';
    for (const e of EXTENTS) {
      key += e.maxX < render.x - mx || e.minX > render.x + render.w + mx || e.maxY < render.y - my || e.minY > render.y + render.h + my ? '0' : '1';
    }
    return key;
  }, [render]);
  const visible = useMemo(() => Array.from(visibleKey, (c) => c === '1'), [visibleKey]);

  const selectedPath = useMemo(() => COUNTRIES.find((c) => c.id === selectedId)?.path ?? null, [selectedId]);

  return (
    <View style={[styles.fill, { backgroundColor: SEA }]} onLayout={onLayout}>
      {render ? (
        <GestureDetector gesture={gesture}>
          <View style={styles.fill}>
            <Animated.View
              style={[
                styles.layer,
                { left: render.left, top: render.top, width: render.width, height: render.height },
                animatedStyle,
              ]}
              renderToHardwareTextureAndroid={Platform.OS === 'android'}
            >
              <Svg width={render.width} height={render.height} viewBox={`${render.x} ${render.y} ${render.w} ${render.h}`}>
                <Countries fills={fills} detail={detail} visible={visible} />
                {selectedPath ? (
                  <Path d={selectedPath} fill="none" stroke="#FFFFFF" strokeWidth={2.2} vectorEffect="non-scaling-stroke" />
                ) : null}
                {overlay?.(unitsPerPx)}
              </Svg>
              <View pointerEvents="none" style={StyleSheet.absoluteFill}>
                <Labels labels={labels} />
              </View>
            </Animated.View>
          </View>
        </GestureDetector>
      ) : null}
      <View style={styles.zoomControls}>
        <Pressable style={styles.zoomButton} onPress={() => zoomAt(1.6)} accessibilityLabel="تكبير">
          <Ionicons name="add" size={20} color="#FFFFFF" />
        </Pressable>
        <Pressable style={styles.zoomButton} onPress={() => zoomAt(1 / 1.6)} accessibilityLabel="تصغير">
          <Ionicons name="remove" size={20} color="#FFFFFF" />
        </Pressable>
        {homeIds?.length ? (
          <Pressable style={styles.zoomButton} onPress={() => frame(homeIds)} accessibilityLabel="دولتي">
            <Ionicons name="locate" size={18} color="#FFFFFF" />
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, overflow: 'hidden' },
  layer: { position: 'absolute' },
  label: { position: 'absolute', width: LABEL_W, alignItems: 'center' },
  labelText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '700',
    textAlign: 'center',
    textShadowColor: 'rgba(0,0,0,0.85)',
    textShadowOffset: { width: 0, height: 0 },
    textShadowRadius: 3,
  },
  zoomControls: { position: 'absolute', left: 12, bottom: 84, gap: 8 },
  zoomButton: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: 'rgba(12, 14, 18, 0.82)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
