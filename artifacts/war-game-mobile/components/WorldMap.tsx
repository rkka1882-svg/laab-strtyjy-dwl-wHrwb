import { tr } from '@/engine/i18n';
import { NATION_NAMES } from '@/engine/data/fiction';
import { memo, useCallback, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';
import { useColors } from '@/hooks/useColors';
import {
  COUNTRIES,
  type Country,
  getTerrainColor,
} from '@/constants/game';
import lowDetail from '@/data/world-map-low.json';
import midDetail from '@/data/world-map-mid.json';

type Props = {
  mode: 'political' | 'terrain';
  selectedId: string;
  playerId: string | null;
  heldIds: string[];
  allyIds: string[];
  hasCampaign: boolean;
  onSelect: (country: Country) => void;
};

type Detail = 'low' | 'mid' | 'full';

const MAX_SCALE = 8;
const LOW_PATHS = new Map((lowDetail as { id: string; path: string }[]).map((c) => [c.id, c.path]));
const MID_PATHS = new Map((midDetail as { id: string; path: string }[]).map((c) => [c.id, c.path]));

function detailFor(scale: number): Detail {
  if (scale < 2) return 'low';
  if (scale < 4.5) return 'mid';
  return 'full';
}

type CountryShapeProps = {
  country: Country;
  d: string;
  fill: string;
  stroke: string;
  strokeWidth: number;
  selected: boolean;
  onSelect: (country: Country) => void;
};

const CountryShape = memo(function CountryShape({
  country,
  d,
  fill,
  stroke,
  strokeWidth,
  selected,
  onSelect,
}: CountryShapeProps) {
  return (
    <Path
      d={d}
      fill={fill}
      fillOpacity={selected ? 1 : 0.92}
      stroke={stroke}
      strokeWidth={strokeWidth}
      onPress={() => onSelect(country)}
      accessibilityLabel={NATION_NAMES[country.id] ? tr(...NATION_NAMES[country.id]) : undefined}
    />
  );
});

export function WorldMap({
  mode,
  selectedId,
  playerId,
  heldIds,
  allyIds,
  hasCampaign,
  onSelect,
}: Props) {
  const colors = useColors();
  const palette = colors as typeof colors & Record<string, string>;
  const owned = useMemo(() => new Set(heldIds), [heldIds]);
  const allies = useMemo(() => new Set(allyIds), [allyIds]);

  const [detail, setDetail] = useState<Detail>('low');
  const [zoomLevel, setZoomLevel] = useState(1);
  const [panEnabled, setPanEnabled] = useState(false);

  const scale = useSharedValue(1);
  const savedScale = useSharedValue(1);
  const tx = useSharedValue(0);
  const ty = useSharedValue(0);
  const savedTx = useSharedValue(0);
  const savedTy = useSharedValue(0);
  const width = useSharedValue(1);
  const height = useSharedValue(1);

  const commitZoom = useCallback((value: number) => {
    setZoomLevel(value);
    setDetail(detailFor(value));
    setPanEnabled(value > 1.02);
  }, []);

  const onLayout = (event: LayoutChangeEvent) => {
    width.value = event.nativeEvent.layout.width;
    height.value = event.nativeEvent.layout.height;
  };

  const pinch = Gesture.Pinch()
    .onStart(() => {
      savedScale.value = scale.value;
      savedTx.value = tx.value;
      savedTy.value = ty.value;
    })
    .onUpdate((event) => {
      const next = Math.min(MAX_SCALE, Math.max(1, savedScale.value * event.scale));
      scale.value = next;
      const maxX = ((next - 1) * width.value) / 2;
      const maxY = ((next - 1) * height.value) / 2;
      tx.value = Math.min(maxX, Math.max(-maxX, savedTx.value));
      ty.value = Math.min(maxY, Math.max(-maxY, savedTy.value));
    })
    .onEnd(() => {
      if (scale.value < 1.02) {
        scale.value = withTiming(1);
        tx.value = withTiming(0);
        ty.value = withTiming(0);
      }
      savedScale.value = scale.value;
      savedTx.value = tx.value;
      savedTy.value = ty.value;
      runOnJS(commitZoom)(scale.value);
    });

  const pan = Gesture.Pan()
    .enabled(panEnabled)
    .minDistance(6)
    .onStart(() => {
      savedTx.value = tx.value;
      savedTy.value = ty.value;
    })
    .onUpdate((event) => {
      const maxX = ((scale.value - 1) * width.value) / 2;
      const maxY = ((scale.value - 1) * height.value) / 2;
      tx.value = Math.min(maxX, Math.max(-maxX, savedTx.value + event.translationX));
      ty.value = Math.min(maxY, Math.max(-maxY, savedTy.value + event.translationY));
    });

  const doubleTap = Gesture.Tap()
    .numberOfTaps(2)
    .onEnd(() => {
      const target = scale.value > 1.5 ? 1 : 3;
      scale.value = withTiming(target, { duration: 180 });
      if (target === 1) {
        tx.value = withTiming(0, { duration: 180 });
        ty.value = withTiming(0, { duration: 180 });
      }
      savedScale.value = target;
      runOnJS(commitZoom)(target);
    });

  const gesture = Gesture.Simultaneous(pinch, pan, doubleTap);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: tx.value },
      { translateY: ty.value },
      { scale: scale.value },
    ],
  }));

  function zoomBy(factor: number) {
    const next = Math.min(MAX_SCALE, Math.max(1, scale.value * factor));
    scale.value = withTiming(next, { duration: 160 });
    if (next === 1) {
      tx.value = withTiming(0, { duration: 160 });
      ty.value = withTiming(0, { duration: 160 });
    } else {
      const maxX = ((next - 1) * width.value) / 2;
      const maxY = ((next - 1) * height.value) / 2;
      tx.value = withTiming(Math.min(maxX, Math.max(-maxX, tx.value)), { duration: 160 });
      ty.value = withTiming(Math.min(maxY, Math.max(-maxY, ty.value)), { duration: 160 });
    }
    savedScale.value = next;
    commitZoom(next);
  }

  const fills = useMemo(() => {
    const result = new Map<string, string>();
    for (const country of COUNTRIES) {
      const isOwned =
        hasCampaign && (country.id === playerId || owned.has(country.id));
      const isAlly = hasCampaign && allies.has(country.id);
      const isAdjacent =
        hasCampaign &&
        !isOwned &&
        !isAlly &&
        heldIds.some((id) => country.neighbors.includes(id));

      let fill = colors.land;
      if (mode === 'terrain') {
        fill = getTerrainColor(country.id, palette);
      } else if (isOwned) {
        fill = colors.landPlayer;
      } else if (isAlly) {
        fill = colors.landAlly;
      } else if (isAdjacent) {
        fill = colors.landTarget;
      }
      result.set(country.id, fill);
    }
    return result;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, playerId, owned, allies, heldIds, hasCampaign, colors]);

  const select = useCallback((country: Country) => onSelect(country), [onSelect]);
  const baseStroke = 0.78 / Math.sqrt(zoomLevel);

  return (
    <View style={[styles.wrap, { backgroundColor: colors.sea }]} onLayout={onLayout}>
      <GestureDetector gesture={gesture}>
        <Animated.View style={[StyleSheet.absoluteFill, animatedStyle]}>
          <Svg
            width="100%"
            height="100%"
            viewBox="0 0 1000 520"
            preserveAspectRatio="xMidYMid meet"
            accessibilityLabel={tr('خريطة العالم السياسية', 'Political world map')}
          >
            {COUNTRIES.map((country) => {
              const d =
                detail === 'full'
                  ? country.path
                  : detail === 'mid'
                    ? (MID_PATHS.get(country.id) ?? country.path)
                    : (LOW_PATHS.get(country.id) ?? country.path);
              const isSelected = selectedId === country.id;
              return (
                <CountryShape
                  key={country.id}
                  country={country}
                  d={d}
                  fill={isSelected ? colors.landSelected : (fills.get(country.id) ?? colors.land)}
                  stroke={colors.mapStroke}
                  strokeWidth={isSelected ? baseStroke * 1.9 : baseStroke}
                  selected={isSelected}
                  onSelect={select}
                />
              );
            })}
          </Svg>
        </Animated.View>
      </GestureDetector>
      <View style={styles.controls}>
        <Pressable onPress={() => zoomBy(1.8)} style={styles.zoomButton} accessibilityLabel={tr('تكبير', 'Zoom in')}>
          <Ionicons name="add" size={18} color="#E8EEE9" />
        </Pressable>
        <Pressable onPress={() => zoomBy(1 / 1.8)} style={styles.zoomButton} accessibilityLabel={tr('تصغير', 'Zoom out')}>
          <Ionicons name="remove" size={18} color="#E8EEE9" />
        </Pressable>
      </View>
      <View pointerEvents="none" style={styles.mapStamp}>
        <Text style={[styles.stampText, { color: colors.mutedForeground }]}>
          {zoomLevel > 1.05 ? `×${zoomLevel.toFixed(1)}` : 'EARTH · 1:50M'}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    aspectRatio: 1000 / 520,
    width: '100%',
    overflow: 'hidden',
    borderRadius: 17,
  },
  controls: {
    position: 'absolute',
    top: 8,
    left: 8,
    gap: 6,
  },
  zoomButton: {
    width: 32,
    height: 32,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(5, 16, 14, 0.78)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
  },
  mapStamp: {
    position: 'absolute',
    bottom: 9,
    left: 11,
    paddingHorizontal: 7,
    paddingVertical: 4,
    backgroundColor: 'rgba(5, 16, 14, 0.72)',
    borderRadius: 5,
  },
  stampText: {
    fontSize: 8,
    letterSpacing: 1.3,
    fontWeight: '700',
  },
});
