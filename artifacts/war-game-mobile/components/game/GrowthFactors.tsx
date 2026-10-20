import { StyleSheet, Text, View } from 'react-native';
import { GROWTH_FACTOR_LABELS, growthFactors, tr, type World } from '@/engine';
import { useColors } from '@/hooks/useColors';

function signed(value: number): string {
  const sign = value > 0 ? '+' : value < 0 ? '−' : '';
  return `${sign}${(Math.abs(value) * 100).toFixed(1)}%`;
}

/**
 * Why the economy grows or shrinks: one row per factor, biggest first, with a bar sized by its
 * effect. Green pushes growth up, red pulls it down; the total is the expected yearly growth.
 */
export function GrowthFactors({ world, nationId }: { world: World; nationId: string }) {
  const colors = useColors();
  const nation = world.nations[nationId];
  if (!nation) return null;
  const rows = growthFactors(world, nation)
    .filter((row) => Math.abs(row.value) >= 0.0005)
    .sort((a, b) => Math.abs(b.value) - Math.abs(a.value));
  const total = rows.reduce((sum, row) => sum + row.value, 0);
  const largest = Math.max(0.001, ...rows.map((row) => Math.abs(row.value)));
  return (
    <View style={styles.box}>
      <View style={styles.head}>
        <Text style={[styles.title, { color: colors.foreground }]}>{tr('لماذا يتغير الاقتصاد؟', 'Why the economy changes')}</Text>
        <Text style={[styles.total, { color: total >= 0 ? colors.success : colors.destructive }]}>
          {tr('المجموع', 'Total')} {signed(total)}{tr(' سنوياً', ' a year')}
        </Text>
      </View>
      {rows.map((row) => {
        const tone = row.value >= 0 ? colors.success : colors.destructive;
        return (
          <View key={row.key} style={styles.row}>
            <Text style={[styles.label, { color: colors.foreground }]} numberOfLines={1}>{GROWTH_FACTOR_LABELS[row.key]}</Text>
            <View style={[styles.track, { backgroundColor: `${colors.mutedForeground}22` }]}>
              <View style={[styles.bar, { width: `${Math.max(4, (Math.abs(row.value) / largest) * 100)}%`, backgroundColor: tone }]} />
            </View>
            <Text style={[styles.value, { color: tone }]}>{signed(row.value)}</Text>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { gap: 5 },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  title: { fontSize: 12, fontWeight: '800' },
  total: { fontSize: 11, fontWeight: '800' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  label: { width: 110, fontSize: 10, fontWeight: '700', textAlign: 'auto' },
  track: { flex: 1, height: 7, borderRadius: 4, overflow: 'hidden' },
  bar: { height: 7, borderRadius: 4 },
  value: { width: 48, fontSize: 10, fontWeight: '800', textAlign: 'right' },
});
