import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { dateLabel, type EventKind, type World } from '@/engine';
import { useColors } from '@/hooks/useColors';
import { Chip, Empty, ui } from './ui';

type Filter = 'mine' | 'all' | EventKind;
const FILTERS: { key: Filter; label: string }[] = [
  { key: 'mine', label: 'تخصني' },
  { key: 'all', label: 'الكل' },
  { key: 'war', label: 'حروب' },
  { key: 'diplomacy', label: 'دبلوماسية' },
  { key: 'market', label: 'سوق السلاح' },
  { key: 'research', label: 'تقنية' },
  { key: 'economy', label: 'اقتصاد' },
];

export function ChronicleTab({ world }: { world: World }) {
  const colors = useColors();
  const [filter, setFilter] = useState<Filter>('mine');
  const tone: Record<EventKind, string> = {
    war: colors.destructive,
    diplomacy: colors.success,
    market: colors.primary,
    research: colors.accentForeground,
    economy: colors.warning,
    system: colors.mutedForeground,
  };
  const events = world.events.filter((event) => {
    if (filter === 'all') return true;
    if (filter === 'mine') return event.kind === 'system' || event.actors.includes(world.playerId ?? '');
    return event.kind === filter;
  });

  return (
    <View style={ui.gap}>
      <View style={ui.wrap}>
        {FILTERS.map((item) => (
          <Chip key={item.key} label={item.label} active={filter === item.key} onPress={() => setFilter(item.key)} />
        ))}
      </View>
      {events.length ? (
        events.map((event, index) => (
          <View key={`${event.tick}-${index}`} style={styles.row}>
            <View style={styles.rail}>
              <View style={[styles.dot, { backgroundColor: tone[event.kind] }]} />
              {index < events.length - 1 ? <View style={[styles.line, { backgroundColor: colors.border }]} /> : null}
            </View>
            <View style={[styles.card, { backgroundColor: colors.card }]}>
              <Text style={[styles.date, { color: tone[event.kind] }]}>{dateLabel(event.tick)}</Text>
              <Text style={[ui.text, { color: colors.foreground }]}>{event.text}</Text>
            </View>
          </View>
        ))
      ) : (
        <Empty icon="time-outline" title="لا أحداث بعد" subtitle="سيظهر هنا سجل قراراتك وأحداث العالم." />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row-reverse', gap: 10 },
  rail: { width: 12, alignItems: 'center' },
  dot: { width: 8, height: 8, borderRadius: 4, marginTop: 14 },
  line: { flex: 1, width: 1, marginTop: 4 },
  card: { flex: 1, borderRadius: 12, padding: 10, marginBottom: 6 },
  date: { fontSize: 9, fontWeight: '800', textAlign: 'right', marginBottom: 3, writingDirection: 'rtl' },
});
