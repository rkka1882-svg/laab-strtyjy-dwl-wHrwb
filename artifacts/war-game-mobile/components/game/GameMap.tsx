import { Ionicons } from '@expo/vector-icons';
import { memo, useCallback, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { runOnJS, useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import Svg, { G, Path, Text as SvgText } from 'react-native-svg';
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

function clampBox(box: ViewBox, aspect: number): ViewBox {
  const w = Math.max(MIN_W, Math.min(MAX_W, box.w));
  const h = w * aspect;
  const x = Math.max(-w * 0.3, Math.min(MAP_W - w * 0.7, box.x));
  const y = Math.max(-h * 0.3, Math.min(MAP_H - h * 0.7, box.y));
  return { x, y, w };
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

type Label = { id: string; x: number; y: number; text: string };

const Labels = memo(function Labels({ labels, px }: { labels: Label[]; px: number }) {
  return (
    <G>
      {labels.map((label) => (
        <G key={label.id}>
          <SvgText
            x={label.x}
            y={label.y}
            fontSize={11 * px}
            fontWeight="700"
            fill="none"
            stroke="#000000"
            strokeOpacity={0.55}
            strokeWidth={2.6 * px}
            textAnchor="middle"
          >
            {label.text}
          </SvgText>
          <SvgText x={label.x} y={label.y} fontSize={11 * px} fontWeight="700" fill="#FFFFFF" textAnchor="middle">
            {label.text}
          </SvgText>
        </G>
      ))}
    </G>
  );
});

/**
 * Full-screen world map. Pan and pinch run on the UI thread as a transform; on release the
 * move is committed to the SVG viewBox so borders redraw crisply at the new zoom.
 */
export function GameMap({ fillFor, selectedId, onSelect, labelFor, overlay, focusIds, focusKey, homeIds }: Props) {
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [box, setBox] = useState<ViewBox | null>(null);
  const tx = useSharedValue(0);
  const ty = useSharedValue(0);
  const scale = useSharedValue(1);
  const focalX = useSharedValue(0);
  const focalY = useSharedValue(0);
  const lastGesture = useRef(0);
  const lastFocus = useRef<string | undefined>(undefined);
  const fillsRef = useRef<string[]>([]);
  const aspect = size.width ? size.height / size.width : MAP_H / MAP_W;

  const fills = useMemo(() => {
    const next = COUNTRIES.map((country) => fillFor(country.id));
    const previous = fillsRef.current;
    if (previous.length === next.length && previous.every((fill, i) => fill === next[i])) return previous;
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

  useLayoutEffect(() => {
    tx.value = 0;
    ty.value = 0;
    scale.value = 1;
  }, [box, tx, ty, scale]);

  const unitsPerPx = box && size.width ? box.w / size.width : 1;

  const commitPan = useCallback(
    (dx: number, dy: number) => {
      lastGesture.current = Date.now();
      setBox((current) =>
        current ? clampBox({ x: current.x - dx * unitsPerPx, y: current.y - dy * unitsPerPx, w: current.w }, aspect) : current,
      );
    },
    [unitsPerPx, aspect],
  );

  const zoomAt = useCallback(
    (factor: number, px: number, py: number) => {
      lastGesture.current = Date.now();
      setBox((current) => {
        if (!current || !size.width) return current;
        const w = Math.max(MIN_W, Math.min(MAX_W, current.w / factor));
        const mx = current.x + px * (current.w / size.width);
        const my = current.y + py * (current.w / size.width);
        return clampBox({ x: mx - px * (w / size.width), y: my - py * (w / size.width), w }, aspect);
      });
    },
    [size.width, aspect],
  );

  const handleTap = useCallback(
    (x: number, y: number) => {
      if (!box || Date.now() - lastGesture.current < 250) return;
      const id = countryAt(box.x + x * unitsPerPx, box.y + y * unitsPerPx);
      if (id) onSelect(id);
    },
    [box, unitsPerPx, onSelect],
  );

  const halfW = size.width / 2;
  const halfH = size.height / 2;
  const pan = Gesture.Pan()
    .minDistance(4)
    .averageTouches(true)
    .onUpdate((e) => {
      tx.value = e.translationX;
      ty.value = e.translationY;
    })
    .onEnd((e) => {
      runOnJS(commitPan)(e.translationX, e.translationY);
    });
  const pinch = Gesture.Pinch()
    .onStart((e) => {
      focalX.value = e.focalX - halfW;
      focalY.value = e.focalY - halfH;
    })
    .onUpdate((e) => {
      scale.value = e.scale;
    })
    .onEnd((e) => {
      runOnJS(zoomAt)(e.scale, focalX.value + halfW, focalY.value + halfH);
    });
  const tap = Gesture.Tap()
    .maxDistance(10)
    .onEnd((e, success) => {
      if (success) runOnJS(handleTap)(e.x, e.y);
    });
  const gesture = Gesture.Simultaneous(pan, pinch, tap);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: tx.value + focalX.value * (1 - scale.value) },
      { translateY: ty.value + focalY.value * (1 - scale.value) },
      { scale: scale.value },
    ],
  }));

  const labels = useMemo(() => {
    if (!box || !size.width) return [];
    const px = box.w / size.width;
    return COUNTRIES.flatMap((country) => {
      const b = BOXES.get(country.id);
      const c = CENTERS.get(country.id);
      if (!b || !c || (b.maxX - b.minX) / px < LABEL_MIN_PX) return [];
      if (c.x < box.x || c.x > box.x + box.w || c.y < box.y || c.y > box.y + box.w * aspect) return [];
      const text = labelFor(country.id);
      return text ? [{ id: country.id, x: c.x, y: c.y, text }] : [];
    });
  }, [box, size.width, aspect, labelFor]);

  const detail: Detail = !box ? 'low' : box.w > 520 ? 'low' : box.w > 220 ? 'mid' : 'full';
  const visibleKey = useMemo(() => {
    if (!box) return '';
    const h = box.w * aspect;
    const mx = box.w * 0.15;
    const my = h * 0.15;
    let key = '';
    for (const e of EXTENTS) {
      key += e.maxX < box.x - mx || e.minX > box.x + box.w + mx || e.maxY < box.y - my || e.minY > box.y + h + my ? '0' : '1';
    }
    return key;
  }, [box, aspect]);
  const visible = useMemo(() => Array.from(visibleKey, (c) => c === '1'), [visibleKey]);

  const selectedPath = useMemo(() => COUNTRIES.find((c) => c.id === selectedId)?.path ?? null, [selectedId]);

  return (
    <View style={[styles.fill, { backgroundColor: SEA }]} onLayout={onLayout}>
      {box && size.width ? (
        <GestureDetector gesture={gesture}>
          <Animated.View style={[styles.fill, animatedStyle]}>
            <Svg width={size.width} height={size.height} viewBox={`${box.x} ${box.y} ${box.w} ${box.w * aspect}`}>
              <Countries fills={fills} detail={detail} visible={visible} />
              {selectedPath ? (
                <Path d={selectedPath} fill="none" stroke="#FFFFFF" strokeWidth={2.2} vectorEffect="non-scaling-stroke" />
              ) : null}
              {overlay?.(unitsPerPx)}
              <Labels labels={labels} px={unitsPerPx} />
            </Svg>
          </Animated.View>
        </GestureDetector>
      ) : null}
      <View style={styles.zoomControls}>
        <Pressable style={styles.zoomButton} onPress={() => zoomAt(1.6, size.width / 2, size.height / 2)} accessibilityLabel="تكبير">
          <Ionicons name="add" size={20} color="#FFFFFF" />
        </Pressable>
        <Pressable style={styles.zoomButton} onPress={() => zoomAt(1 / 1.6, size.width / 2, size.height / 2)} accessibilityLabel="تصغير">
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
