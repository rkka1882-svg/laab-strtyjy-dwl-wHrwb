import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import type { ReactNode } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useColors } from '@/hooks/useColors';

export type IconName = keyof typeof Ionicons.glyphMap;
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
        accessibilityLabel="زيادة"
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
        accessibilityLabel="إنقاص"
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

export function Sheet({
  visible,
  title,
  onClose,
  children,
}: {
  visible: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const landscape = width > height;
  return (
    <Modal
      visible={visible}
      transparent
      animationType={landscape ? 'fade' : 'slide'}
      supportedOrientations={['portrait', 'landscape']}
      onRequestClose={onClose}
    >
      <View style={[styles.backdrop, landscape && styles.backdropSide]}>
        <Pressable style={styles.flex} onPress={onClose} accessibilityLabel="إغلاق" />
        <View
          style={[
            landscape ? styles.sidePanel : styles.sheet,
            {
              backgroundColor: colors.background,
              borderColor: colors.border,
              paddingBottom: landscape ? 8 : insets.bottom + 16,
              paddingTop: landscape ? Math.max(8, insets.top) : 0,
              width: landscape ? Math.min(440, width * 0.48) : undefined,
            },
          ]}
        >
          <View style={styles.sheetHeader}>
            <Pressable onPress={onClose} style={[styles.close, { backgroundColor: colors.secondary }]} accessibilityLabel="إغلاق">
              <Ionicons name="close" size={16} color={colors.mutedForeground} />
            </Pressable>
            <Text style={[styles.sheetTitle, { color: colors.foreground }]}>{title}</Text>
          </View>
          <ScrollView contentContainerStyle={styles.sheetBody} keyboardShouldPersistTaps="handled">
            {children}
          </ScrollView>
        </View>
      </View>
    </Modal>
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
  text: { fontSize: 11, lineHeight: 18, textAlign: 'right', writingDirection: 'rtl' },
  small: { fontSize: 9, lineHeight: 15, textAlign: 'right', writingDirection: 'rtl' },
  strong: { fontSize: 12, fontWeight: '800', textAlign: 'right', writingDirection: 'rtl' },
  row: { flexDirection: 'row-reverse', alignItems: 'center', gap: 8 },
  wrap: { flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 6 },
  gap: { gap: 10 },
  flex: { flex: 1 },
});

const styles = StyleSheet.create({
  flex: { flex: 1 },
  card: { borderWidth: 1, borderRadius: 16, padding: 13, gap: 9 },
  sectionTitle: { flexDirection: 'row-reverse', alignItems: 'flex-end', gap: 10, marginTop: 6 },
  title: { fontSize: 15, fontWeight: '800', textAlign: 'right', writingDirection: 'rtl' },
  subtitle: { fontSize: 10, marginTop: 2, textAlign: 'right', writingDirection: 'rtl' },
  button: {
    minHeight: 44,
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    paddingHorizontal: 12,
    borderRadius: 12,
  },
  buttonCompact: {
    minHeight: 34,
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingHorizontal: 10,
    borderRadius: 10,
  },
  buttonText: { fontSize: 12, fontWeight: '800', writingDirection: 'rtl' },
  buttonTextCompact: { fontSize: 10, fontWeight: '800', writingDirection: 'rtl' },
  chip: { paddingHorizontal: 10, paddingVertical: 7, borderRadius: 9, borderWidth: 1 },
  chipText: { fontSize: 10, fontWeight: '700', writingDirection: 'rtl' },
  stat: { flex: 1, minHeight: 58, padding: 9, borderRadius: 12, borderWidth: 1 },
  statTop: { flexDirection: 'row-reverse', gap: 4, alignItems: 'center' },
  statLabel: { fontSize: 9, writingDirection: 'rtl', flexShrink: 1 },
  statValue: { fontSize: 14, fontWeight: '800', marginTop: 6, textAlign: 'right' },
  line: {
    minHeight: 34,
    borderTopWidth: 1,
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  lineLabel: { fontSize: 10, writingDirection: 'rtl' },
  lineValue: { fontSize: 11, fontWeight: '800', writingDirection: 'rtl', flexShrink: 1 },
  bar: { height: 7, borderRadius: 4, overflow: 'hidden', flexDirection: 'row-reverse' },
  barFill: { height: '100%', borderRadius: 4 },
  barMarker: { position: 'absolute', top: 0, bottom: 0, width: 2 },
  quantity: { flexDirection: 'row-reverse', alignItems: 'center', gap: 5 },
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
  emptyTitle: { fontSize: 13, fontWeight: '700', writingDirection: 'rtl' },
  emptySub: { fontSize: 10, textAlign: 'center', writingDirection: 'rtl', lineHeight: 16 },
  backdrop: { flex: 1, backgroundColor: 'rgba(0, 0, 0, 0.7)' },
  backdropSide: { flexDirection: 'row', backgroundColor: 'rgba(0, 0, 0, 0.35)' },
  sidePanel: { height: '100%', borderLeftWidth: 1 },
  sheet: { maxHeight: '88%', borderTopLeftRadius: 22, borderTopRightRadius: 22, borderWidth: 1 },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 8,
  },
  sheetTitle: { fontSize: 15, fontWeight: '800', writingDirection: 'rtl', flex: 1, textAlign: 'right' },
  close: { width: 30, height: 30, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  sheetBody: { paddingHorizontal: 16, paddingBottom: 12, gap: 10 },
  pill: { paddingHorizontal: 7, paddingVertical: 3, borderRadius: 7, borderWidth: 1 },
  pillText: { fontSize: 9, fontWeight: '700', writingDirection: 'rtl' },
  disabled: { opacity: 0.45 },
  pressed: { opacity: 0.8, transform: [{ scale: 0.98 }] },
});
