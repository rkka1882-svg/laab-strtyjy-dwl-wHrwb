import { memo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import {
  CATEGORY_ORDER,
  UNITS,
  committedForce,
  isNavalUnit,
  nationHasCoast,
  navalRole,
  seaLift,
  tr,
  type Inventory,
  type UnitId,
  type World,
} from '@/engine';
import { UnitIcon } from '@/components/game/unitIcons';
import { useColors } from '@/hooks/useColors';
import { count, shipCapacity, unitKind } from './format';
import { Glyph, ui } from './ui';

/**
 * The navy at a glance: every ship class with what it really carries (aircraft, marines, tanks,
 * crew), the combined lift for a sea landing, and how many fighters the carriers can take to sea.
 */
export const FleetCard = memo(function FleetCard({ world }: { world: World }) {
  const colors = useColors();
  const playerId = world.playerId!;
  const nation = world.nations[playerId];
  if (!nationHasCoast(world, playerId)) return null;
  const committed = committedForce(world, playerId);
  const ships = (Object.entries(nation.inventory) as [UnitId, number][])
    .filter(([unitId, n]) => n > 0 && isNavalUnit(unitId))
    .sort(([a], [b]) => CATEGORY_ORDER.indexOf(UNITS[b].category) - CATEGORY_ORDER.indexOf(UNITS[a].category) || UNITS[b].cost - UNITS[a].cost);
  const free: Inventory = Object.fromEntries(ships.map(([unitId, n]) => [unitId, Math.max(0, n - (committed[unitId] ?? 0))]));
  const lift = seaLift(free);
  const fighters = (Object.entries(nation.inventory) as [UnitId, number][])
    .reduce((n, [unitId, c]) => n + (UNITS[unitId].category === 'fighter' ? c ?? 0 : 0), 0);
  const submarines = ships.filter(([unitId]) => navalRole(unitId) === 'submarine').reduce((n, [, c]) => n + c, 0);

  return (
    <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
      <View style={[ui.row, { gap: 8 }]}>
        <Glyph name="anchor" size={18} color={colors.primary} />
        <Text style={[ui.strong, ui.flex, { color: colors.foreground }]}>{tr('الأسطول والحاملات', 'Fleet & carriers')}</Text>
      </View>
      <View style={styles.totals}>
        <Total icon="airplane-landing" value={`${count(lift.wing)}`} label={tr(`مقاعد طائرات على الحاملات · مقاتلاتك ${count(fighters)}`, `carrier aircraft slots · your fighters ${count(fighters)}`)} />
        <Total icon="account-group" value={count(lift.troops)} label={tr('جندي يمكن إنزالهم بحراً', 'troops the fleet can land')} />
        <Total icon="tank" value={count(lift.vehicles)} label={tr('دبابة ومدفع للإنزال', 'tanks & guns to land')} />
      </View>
      <Text style={[ui.small, { color: colors.mutedForeground }]}>
        {tr('في هجوم عبر البحر: الجنود والدبابات يركبون السفن المرسلة معهم بقدر سعتها، والمقاتلات على الحاملات تقاتل بكامل قوتها بينما تضعف المقاتلات القادمة من قواعد بعيدة.',
          'Across the sea, soldiers and tanks ride the ships sent with them up to their capacity, and fighters on carrier decks fight at full strength while those flying from distant bases are weakened.')}
      </Text>
      {ships.length ? ships.map(([unitId, n]) => (
        <View key={unitId} style={[ui.row, { gap: 8, alignItems: 'flex-start' }]}>
          <UnitIcon unitId={unitId} size={22} color={colors.primary} />
          <View style={ui.flex}>
            <Text style={[ui.strong, { color: colors.foreground, fontSize: 11 }]} numberOfLines={1}>
              {UNITS[unitId].name} × {count(n)}
              {committed[unitId] ? tr(` · ${count(committed[unitId]!)} في الجبهات`, ` · ${count(committed[unitId]!)} at the fronts`) : ''}
            </Text>
            <Text style={[ui.small, { color: colors.mutedForeground }]} numberOfLines={2}>
              {unitKind(unitId)}{shipCapacity(unitId) ? ` · ${shipCapacity(unitId)}` : ''}
            </Text>
          </View>
        </View>
      )) : (
        <Text style={[ui.small, { color: colors.mutedForeground }]}>{tr('لا سفن بعد.', 'No ships yet.')}</Text>
      )}
      <View style={[styles.subs, { backgroundColor: colors.secondary }]}>
        <Glyph name="submarine" size={16} color={submarines ? colors.success : colors.mutedForeground} />
        <Text style={[ui.small, ui.flex, { color: colors.foreground }]}>
          {submarines
            ? tr(`${count(submarines)} غواصة: مخفية عن خريطة العدو، تصطاد سفنه وتضرب ساحله بالصواريخ وتنزل القوات الخاصة. فرقاطات مكافحة الغواصات وحدها تطاردها.`,
              `${count(submarines)} submarines: hidden from the enemy's map, they hunt ships, strike the coast with missiles and land special forces. Only anti-submarine frigates hunt them.`)
            : tr('لا تملك غواصات. اشترِها من السوق (كيلو، 214، سكوربين) أو افتح خط إنتاج من «بحرية» أدناه: تصطاد سفن العدو وتحاصر موانئه وهي مخفية.',
              'No submarines. Buy them on the market (Kilo, Type 214, Scorpène) or open a line under "Naval" below: hidden hunters of enemy ships and ports.')}
        </Text>
      </View>
    </View>
  );
});

function Total({ icon, value, label }: { icon: 'airplane-landing' | 'account-group' | 'tank'; value: string; label: string }) {
  const colors = useColors();
  return (
    <View style={[styles.total, { backgroundColor: colors.secondary }]}>
      <View style={[ui.row, { gap: 5 }]}>
        <Glyph name={icon} size={14} color={colors.primary} />
        <Text style={[ui.strong, { color: colors.foreground }]}>{value}</Text>
      </View>
      <Text style={[ui.small, { color: colors.mutedForeground, fontSize: 9 }]} numberOfLines={2}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: 14, padding: 11, gap: 8 },
  totals: { flexDirection: 'row', gap: 5 },
  total: { flex: 1, borderRadius: 9, padding: 7, gap: 2 },
  subs: { flexDirection: 'row', gap: 8, alignItems: 'center', borderRadius: 9, padding: 8 },
});
