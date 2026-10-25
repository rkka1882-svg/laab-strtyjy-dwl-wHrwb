import { isArabic, tr } from '@/engine/i18n';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useMemo, useRef, useState, type ReactNode } from 'react';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import {
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
  type ViewInstance,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { UnitCategory } from '@/engine';
import { useColors } from '@/hooks/useColors';

export type IconName = keyof typeof Ionicons.glyphMap;
export type GlyphName = keyof typeof MaterialCommunityIcons.glyphMap;

/** One recognisable icon per weapon family, so forces read at a glance without text. */
export const CATEGORY_ICONS: Record<UnitCategory, GlyphName> = {
  infantry: 'account-group',
  heavyInfantry: 'shield-account',
  special: 'ninja',
  mortar: 'bullseye-arrow',
  artillery: 'rocket-launch',
  armor: 'tank',
  airDefense: 'shield-airplane',
  drone: 'quadcopter',
  fighter: 'airplane',
  bomber: 'airplane-takeoff',
  warship: 'ship-wheel',
  submarine: 'submarine',
  carrier: 'ferry',
};

export function Glyph({ name, size = 16, color }: { name: GlyphName; size?: number; color: string }) {
  return <MaterialCommunityIcons name={name} size={size} color={color} />;
}
type Tone = 'primary' | 'danger' | 'secondary' | 'success';

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const colors = useColors();
  return (
    <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }, style]}>
      {children}
    </View>
  );
}

export function SectionTitle({
  title,
  subtitle,
  right,
}: {
  title: string;
  subtitle?: string;
  right?: ReactNode;
}) {
  const colors = useColors();
  return (
    <View style={styles.sectionTitle}>
      <View style={styles.flex}>
        <Text style={[styles.title, { color: colors.foreground }]}>{title}</Text>
        {subtitle ? (
          <Text style={[styles.subtitle, { color: colors.mutedForeground }]}>{subtitle}</Text>
        ) : null}
      </View>
      {right}
    </View>
  );
}

export function Button({
  label,
  icon,
  onPress,
  tone = 'primary',
  disabled = false,
  compact = false,
}: {
  label: string;
  icon?: IconName;
  onPress: () => void;
  tone?: Tone;
  disabled?: boolean;
  compact?: boolean;
}) {
  const colors = useColors();
  const palette: Record<Tone, [string, string]> = {
    primary: [colors.primary, colors.primaryForeground],
    danger: [colors.destructive, colors.destructiveForeground],
    secondary: [colors.secondary, colors.secondaryForeground],
    success: [colors.accent, colors.accentForeground],
  };
  const [background, foreground] = palette[tone];
  return (
    <Pressable
      onPress={() => {
        void Haptics.selectionAsync();
        onPress();
      }}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [
        compact ? styles.buttonCompact : styles.button,
        { backgroundColor: background },
        disabled && styles.disabled,
        pressed && !disabled && styles.pressed,
      ]}
    >
      {icon ? <Ionicons name={icon} size={compact ? 13 : 16} color={foreground} /> : null}
      <Text style={[compact ? styles.buttonTextCompact : styles.buttonText, { color: foreground }]}>
        {label}
      </Text>
    </Pressable>
  );
}

export function Chip({
  label,
  active,
  onPress,
}: {
  label: string;
  active: boolean;
  onPress: () => void;
}) {
  const colors = useColors();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      style={[
        styles.chip,
        {
          backgroundColor: active ? colors.accent : colors.secondary,
          borderColor: active ? colors.primary : colors.border,
        },
      ]}
    >
      <Text style={[styles.chipText, { color: active ? colors.accentForeground : colors.mutedForeground }]}>
        {label}
      </Text>
    </Pressable>
  );
}

export function Stat({
  icon,
  label,
  value,
  tone,
}: {
  icon: IconName;
  label: string;
  value: string;
  tone?: string;
}) {
  const colors = useColors();
  return (
    <View style={[styles.stat, { backgroundColor: colors.card, borderColor: colors.border }]}>
      <View style={styles.statTop}>
        <Ionicons name={icon} size={12} color={tone ?? colors.primary} />
        <Text style={[styles.statLabel, { color: colors.mutedForeground }]} numberOfLines={1}>
          {label}
        </Text>
      </View>
      <Text style={[styles.statValue, { color: tone ?? colors.foreground }]} numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </Text>
    </View>
  );
}

export function Line({ label, value, tone }: { label: string; value: string; tone?: string }) {
  const colors = useColors();
  return (
    <View style={[styles.line, { borderColor: colors.border }]}>
      <Text style={[styles.lineLabel, { color: colors.mutedForeground }]}>{label}</Text>
      <Text style={[styles.lineValue, { color: tone ?? colors.foreground }]} numberOfLines={1}>
        {value}
      </Text>
    </View>
  );
}

export function ProgressBar({ value, color, marker }: { value: number; color?: string; marker?: number }) {
  const colors = useColors();
  return (
    <View style={[styles.bar, { backgroundColor: colors.muted }]}>
      <View
        style={[
          styles.barFill,
          { width: `${Math.max(0, Math.min(1, value)) * 100}%`, backgroundColor: color ?? colors.primary },
        ]}
      />
      {marker != null ? (
        <View style={[styles.barMarker, { right: `${marker * 100}%`, backgroundColor: colors.foreground }]} />
      ) : null}
    </View>
  );
}

export function QuantityInput({
  value,
  max,
  onChange,
  step = 1,
}: {
  value: number;
  max: number;
  onChange: (value: number) => void;
  step?: number;
}) {
  const colors = useColors();
  const clamp = (next: number) => Math.max(0, Math.min(max, Math.round(next)));
  return (
    <View style={styles.quantity}>
      <Pressable
        onPress={() => onChange(clamp(value + step))}
        style={[styles.quantityButton, { backgroundColor: colors.secondary }]}
        accessibilityLabel={tr('زيادة', 'Increase')}
      >
        <Ionicons name="add" size={15} color={colors.foreground} />
      </Pressable>
      <TextInput
        value={String(value)}
        onChangeText={(text) => onChange(clamp(Number(text.replace(/[^0-9]/g, '')) || 0))}
        keyboardType="number-pad"
        style={[styles.quantityInput, { color: colors.foreground, borderColor: colors.border }]}
      />
      <Pressable
        onPress={() => onChange(clamp(value - step))}
        style={[styles.quantityButton, { backgroundColor: colors.secondary }]}
        accessibilityLabel={tr('إنقاص', 'Decrease')}
      >
        <Ionicons name="remove" size={15} color={colors.foreground} />
      </Pressable>
    </View>
  );
}

export function Empty({ icon, title, subtitle }: { icon: IconName; title: string; subtitle?: string }) {
  const colors = useColors();
  return (
    <Card style={styles.empty}>
      <Ionicons name={icon} size={26} color={colors.mutedForeground} />
      <Text style={[styles.emptyTitle, { color: colors.foreground }]}>{title}</Text>
      {subtitle ? (
        <Text style={[styles.emptySub, { color: colors.mutedForeground }]}>{subtitle}</Text>
      ) : null}
    </Card>
  );
}

/** Main-menu window: navy blue, contents drawn a little smaller than elsewhere. */
export const WIDE_FILL = '#0E2747';
export const WIDE_BORDER = '#2C5C92';
const WIDE_SCALE = 0.86;

export function Sheet({
  visible,
  title,
  onClose,
  children,
  footer,
  centered = false,
  wide = false,
  tabs,
}: {
  visible: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
  /** Always-visible actions pinned under the scrolling body (e.g. the launch button). */
  footer?: ReactNode;
  /** Floating window in the middle of the screen over a dimmed map, instead of a bottom sheet. */
  centered?: boolean;
  /** Wide window in the middle of the screen with a fixed height, for the main menus. */
  wide?: boolean;
  /** Fixed row of options under the title (does not scroll with the body). */
  tabs?: ReactNode;
}) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const landscape = width > height;
  // In landscape every sheet floats in the middle instead of a tall strip on the side.
  const floating = centered || wide || landscape;
  const usable = height - insets.top - insets.bottom - 24;
  const wideWidth = Math.min(landscape ? 540 : 380, width - (landscape ? 24 : 40));
  const wideHeight = Math.min(usable, height * (landscape ? 0.58 : 0.44));
  const content = (
    <>
      <View style={styles.sheetHeader}>
        <Pressable onPress={onClose} style={[styles.close, { backgroundColor: wide ? 'rgba(255,255,255,0.1)' : colors.secondary }]} accessibilityLabel={tr('إغلاق', 'Close')}>
          <Ionicons name="close" size={16} color={colors.mutedForeground} />
        </Pressable>
        <Text style={[styles.sheetTitle, { color: colors.foreground }]}>{title}</Text>
      </View>
      {tabs}
      {/* No maintainVisibleContentPosition: on native it anchors to the next card below the fold
          and re-scrolls on every weekly re-render, so the list kept jumping under the finger and
          taps landed on the wrong button. Panels grow below the control being used instead. */}
      <ScrollView style={wide ? styles.flex : styles.sheetScroll} contentContainerStyle={styles.sheetBody} keyboardShouldPersistTaps="handled">
        {children}
      </ScrollView>
      {footer ? <View style={[styles.sheetFooter, { borderColor: colors.border }]}>{footer}</View> : null}
    </>
  );
  return (
    <Modal
      visible={visible}
      transparent
      animationType={floating ? 'fade' : 'slide'}
      supportedOrientations={['portrait', 'landscape']}
      onRequestClose={onClose}
    >
      {/* A Modal is its own native root: it does not inherit the app's layout direction. */}
      <GestureHandlerRootView
        style={[
          styles.backdrop,
          floating && styles.backdropCenter,
          // Sits low on the screen, under the top bar and over the lower part of the map.
          wide && [styles.backdropLight, { justifyContent: 'flex-end', paddingBottom: insets.bottom + (landscape ? 10 : height * 0.06) }],
          Platform.OS === 'web' ? null : { direction: isArabic() ? 'rtl' : 'ltr' },
        ]}
      >
        <Pressable style={floating ? StyleSheet.absoluteFill : styles.flex} onPress={onClose} accessibilityLabel={tr('إغلاق', 'Close')} />
        <View
          style={[
            floating ? styles.floating : styles.sheet,
            wide
              ? {
                  backgroundColor: WIDE_FILL,
                  borderColor: WIDE_BORDER,
                  // Small window low on the screen so most of the map stays in view.
                  width: wideWidth,
                  height: wideHeight,
                  paddingTop: 0,
                }
              : floating
              ? {
                  backgroundColor: WIDE_FILL,
                  borderColor: WIDE_BORDER,
                  width: Math.min(centered ? 420 : 560, width - 24),
                  maxHeight: usable,
                  paddingBottom: 10,
                }
              : {
                  backgroundColor: colors.background,
                  borderColor: colors.border,
                  paddingBottom: insets.bottom + 8,
                },
          ]}
        >
          {floating ? null : <View style={[styles.grabber, { backgroundColor: colors.border }]} />}
          {wide ? (
            // Everything inside is laid out larger and shrunk as one piece, so the contents look smaller.
            <View
              style={{
                position: 'absolute',
                width: wideWidth / WIDE_SCALE,
                height: wideHeight / WIDE_SCALE,
                left: (wideWidth - wideWidth / WIDE_SCALE) / 2,
                top: (wideHeight - wideHeight / WIDE_SCALE) / 2,
                paddingTop: 6,
                paddingBottom: 6,
                transform: [{ scale: WIDE_SCALE }],
              }}
            >
              {content}
            </View>
          ) : (
            content
          )}
        </View>
      </GestureHandlerRootView>
    </Modal>
  );
}

/**
 * Drag (or tap) slider, 0…1: drag right to send more, left to send less. Snaps to `step`.
 * Activates on horizontal drags only, so it never fights the panel's vertical scroll.
 */
export function Slider({ value, onChange, color, step = 0.05 }: {
  value: number; onChange: (value: number) => void; color?: string; step?: number;
}) {
  const colors = useColors();
  const width = useRef(0);
  const last = useRef(value);
  const hit = useRef<ViewInstance>(null);
  // The handlers read the latest props through refs, so the gesture is built once and the
  // native recognisers are not torn down and re-attached on every render of a long list.
  const latest = useRef({ onChange, step });
  latest.current = { onChange, step };
  last.current = value;
  const gesture = useMemo(() => {
    // The menu window is drawn shrunk; on the web the touch point comes in screen pixels, so read
    // the bar's on-screen box there. Native touch points are already in the bar's own space.
    const fraction = (e: { x: number; absoluteX: number }) => {
      const node = hit.current as unknown as { getBoundingClientRect?: () => DOMRect } | null;
      if (Platform.OS === 'web' && node?.getBoundingClientRect) {
        const box = node.getBoundingClientRect();
        return box.width ? (e.absoluteX - box.left) / box.width : 0;
      }
      return width.current ? e.x / width.current : 0;
    };
    const pick = (e: { x: number; absoluteX: number }) => {
      if (!width.current) return;
      const { step: unit, onChange: report } = latest.current;
      const raw = Math.max(0, Math.min(1, fraction(e)));
      const snapped = Math.min(1, Math.round(raw / unit) * unit);
      if (Math.abs(snapped - last.current) < 1e-9) return;
      // A light tick every tenth of the bar, not on every unit.
      if (Math.floor(snapped * 10) !== Math.floor(last.current * 10)) void Haptics.selectionAsync();
      last.current = snapped;
      report(snapped);
    };
    return Gesture.Exclusive(
      Gesture.Pan().activeOffsetX([-6, 6]).failOffsetY([-12, 12]).runOnJS(true)
        .onStart(pick).onUpdate(pick),
      Gesture.Tap().runOnJS(true).onEnd(pick),
    );
  }, []);
  const tint = color ?? colors.primary;
  return (
    <GestureDetector gesture={gesture}>
      {/* Always left-to-right, also in Arabic: otherwise the fill grows from the right while the
          thumb follows the finger from the left, and the bar seems to run against the dot. */}
      <View ref={hit} style={styles.sliderHit} onLayout={(e) => { width.current = e.nativeEvent.layout.width; }} accessibilityRole="adjustable"
        accessibilityValue={{ min: 0, max: 100, now: Math.round(value * 100) }}>
        <View style={[styles.sliderTrack, { backgroundColor: 'rgba(255,255,255,0.1)' }]}>
          <View style={[styles.sliderFill, { width: `${value * 100}%`, backgroundColor: tint }]} />
        </View>
        {[0.25, 0.5, 0.75].map((mark) => (
          <View key={mark} pointerEvents="none" style={[styles.sliderTick, { left: `${mark * 100}%`, backgroundColor: value >= mark ? 'rgba(255,255,255,0.55)' : 'rgba(255,255,255,0.18)' }]} />
        ))}
        <View pointerEvents="none" style={[styles.sliderThumb, { left: `${value * 100}%`, borderColor: tint, shadowColor: tint }]}>
          <View style={[styles.sliderCore, { backgroundColor: tint }]} />
        </View>
      </View>
    </GestureDetector>
  );
}

export function Pill({ label, color }: { label: string; color: string }) {
  return (
    <View style={[styles.pill, { backgroundColor: `${color}22`, borderColor: `${color}55` }]}>
      <Text style={[styles.pillText, { color }]}>{label}</Text>
    </View>
  );
}

export const ui = StyleSheet.create({
  text: { fontSize: 11, lineHeight: 18, textAlign: 'auto' },
  small: { fontSize: 9, lineHeight: 15, textAlign: 'auto' },
  strong: { fontSize: 12, fontWeight: '800', textAlign: 'auto' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  gap: { gap: 10 },
  flex: { flex: 1 },
});

const styles = StyleSheet.create({
  flex: { flex: 1 },
  card: { borderWidth: 1, borderRadius: 14, padding: 10, gap: 7 },
  sectionTitle: { flexDirection: 'row', alignItems: 'flex-end', gap: 10, marginTop: 6 },
  title: { fontSize: 15, fontWeight: '800', textAlign: 'auto' },
  subtitle: { fontSize: 10, marginTop: 2, textAlign: 'auto' },
  button: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    paddingHorizontal: 12,
    borderRadius: 12,
  },
  buttonCompact: {
    minHeight: 34,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingHorizontal: 10,
    borderRadius: 10,
  },
  buttonText: { fontSize: 12, fontWeight: '800' },
  buttonTextCompact: { fontSize: 10, fontWeight: '800' },
  chip: { paddingHorizontal: 10, paddingVertical: 7, borderRadius: 9, borderWidth: 1 },
  chipText: { fontSize: 10, fontWeight: '700' },
  stat: { flex: 1, minHeight: 58, padding: 9, borderRadius: 12, borderWidth: 1 },
  statTop: { flexDirection: 'row', gap: 4, alignItems: 'center' },
  statLabel: { fontSize: 9, flexShrink: 1 },
  statValue: { fontSize: 14, fontWeight: '800', marginTop: 6, textAlign: 'auto' },
  line: {
    minHeight: 34,
    borderTopWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  lineLabel: { fontSize: 10 },
  lineValue: { fontSize: 11, fontWeight: '800', flexShrink: 1 },
  bar: { height: 7, borderRadius: 4, overflow: 'hidden', flexDirection: 'row' },
  barFill: { height: '100%', borderRadius: 4 },
  barMarker: { position: 'absolute', top: 0, bottom: 0, width: 2 },
  quantity: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  quantityButton: { width: 32, height: 32, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  quantityInput: {
    minWidth: 70,
    height: 32,
    borderWidth: 1,
    borderRadius: 9,
    textAlign: 'center',
    fontSize: 12, fontWeight: '700',
    paddingHorizontal: 6,
  },
  empty: { alignItems: 'center', paddingVertical: 24 },
  emptyTitle: { fontSize: 13, fontWeight: '700' },
  emptySub: { fontSize: 10, textAlign: 'center', lineHeight: 16 },
  backdrop: { flex: 1, backgroundColor: 'rgba(0, 0, 0, 0.28)' },
  backdropLight: { backgroundColor: 'rgba(0, 0, 0, 0.18)' },
  backdropCenter: { alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0, 0, 0, 0.55)' },
  floating: { borderRadius: 18, borderWidth: 1, paddingTop: 6, overflow: 'hidden', shadowColor: '#000', shadowOpacity: 0.6, shadowRadius: 20, shadowOffset: { width: 0, height: 8 }, elevation: 16 },
  sheet: { maxHeight: '60%', borderTopLeftRadius: 18, borderTopRightRadius: 18, borderWidth: 1 },
  sheetScroll: { flexGrow: 0, flexShrink: 1 },
  sheetFooter: { borderTopWidth: 1, paddingHorizontal: 12, paddingTop: 8, gap: 6 },
  grabber: { alignSelf: 'center', width: 38, height: 4, borderRadius: 2, marginTop: 7 },
  sheetHeader: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingTop: 6,
    paddingBottom: 6,
  },
  sheetTitle: { fontSize: 14, fontWeight: '800', flex: 1, textAlign: 'auto' },
  close: { width: 30, height: 30, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  sheetBody: { paddingHorizontal: 12, paddingBottom: 10, gap: 8 },
  pill: { paddingHorizontal: 7, paddingVertical: 3, borderRadius: 7, borderWidth: 1 },
  pillText: { fontSize: 9, fontWeight: '700' },
  disabled: { opacity: 0.45 },
  // Always left-to-right: drag right to send more, in both languages.
  // react-native-web rejects `direction` (it logs an error toast); native needs it so sliders fill left-to-right in Arabic.
  sliderHit: { height: 30, justifyContent: 'center', ...(Platform.OS === 'web' ? {} : { direction: 'ltr' as const }) },
  sliderTrack: { height: 8, borderRadius: 4, overflow: 'hidden', flexDirection: 'row', direction: 'ltr' },
  sliderFill: { height: '100%', borderRadius: 4 },
  sliderTick: { position: 'absolute', width: 2, height: 8, marginLeft: -1, top: 11, borderRadius: 1 },
  sliderThumb: {
    position: 'absolute', width: 24, height: 24, borderRadius: 12, borderWidth: 2.5, marginLeft: -12, top: 3,
    backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center',
    shadowOpacity: 0.7, shadowRadius: 6, shadowOffset: { width: 0, height: 0 }, elevation: 4,
  },
  sliderCore: { width: 8, height: 8, borderRadius: 4 },
  pressed: { opacity: 0.8, transform: [{ scale: 0.98 }] },
});
