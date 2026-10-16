import { StyleSheet, Text, View } from 'react-native';
import { GROWTH_FACTOR_LABELS, growthFactors, tr, type World } from '@/engine';
import { useColors } from '@/hooks/useColors';

function signed(value: number): string {
  const sign = value > 0 ? '+' : value < 0 ? '−' : '';
  return `${sign}${(Math.abs(value) * 100).toFixed(1)}%`;
}

/** Why the economy grows or shrinks: every factor with its signed share of annual growth. */
export function GrowthFactors({ world, nationId }: { world: World; nationId: string }) {
  const colors = useColors();
  const nation = world.nations[nationId];
  if (!nation) return null;
  const rows = growthFactors(world, nation).filter((row) => Math.abs(row.value) >= 0.0005);
  const total = rows.reduce((sum, row) => sum + row.value, 0);
  return (
    <View style={styles.box}>
      <View style={styles.head}>
        <Text style={[styles.title, { color: colors.mutedForeground }]}>{tr('عوامل النمو السنوي', 'Annual growth drivers')}</Text>
        <Text style={[styles.total, { color: total >= 0 ? colors.success : colors.destructive }]}>{signed(total)}</Text>
      </View>
      <View style={styles.list}>
        {rows.map((row) => {
          const tone = row.value >= 0 ? colors.success : colors.destructive;
          return (
            <View key={row.key} style={[styles.chip, { borderColor: `${tone}55`, backgroundColor: `${tone}18` }]}>
              <Text style={[styles.label, { color: colors.foreground }]} numberOfLines={1}>{GROWTH_FACTOR_LABELS[row.key]}</Text>
              <Text style={[styles.value, { color: tone }]}>{signed(row.value)}</Text>
            </View>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { gap: 5 },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { fontSize: 11, fontWeight: '800' },
  total: { fontSize: 12, fontWeight: '800' },
  list: { flexDirection: 'row', flexWrap: 'wrap', gap: 4 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 4, borderWidth: 1, borderRadius: 8, paddingHorizontal: 6, paddingVertical: 2 },
  label: { fontSize: 10, fontWeight: '700' },
  value: { fontSize: 10, fontWeight: '800' },
});
