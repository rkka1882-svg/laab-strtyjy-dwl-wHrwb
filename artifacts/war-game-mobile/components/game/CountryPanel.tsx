import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, Text, View } from 'react-native';
import { Button, Line, Pill, ProgressBar, ui } from '@/components/campaign/ui';
import { count, money, percent, power, relationLabel } from '@/components/campaign/format';
import {
  CATEGORY_LABELS,
  CATEGORY_ORDER,
  CHOKEPOINTS,
  RESOURCE_LABELS,
  sitesIn,
  type ResourceKind,
  UNITS,
  alliancesOf,
  areAllied,
  diplomacyCost,
  getRelation,
  improveRelations,
  isAtWar,
  militaryPower,
  nationGdp,
  peaceReparations,
  proposeAlliance,
  proposePeace,
  signIntelPact,
  terrainOf,
  type Inventory,
  type UnitCategory,
  type UnitId,
  type World,
} from '@/engine';
import { useColors } from '@/hooks/useColors';
import type { Campaign } from '@/hooks/useCampaign';

const SITE_COLORS: Record<ResourceKind, string> = { oil: '#111111', gas: '#7FD1FF', gold: '#F5C542', minerals: '#B8C4CC' };

/** Totals per category, e.g. all tank models summed under "مدرعات". */
export function forceSummary(inventory: Inventory): { category: UnitCategory; total: number }[] {
  const totals = new Map<UnitCategory, number>();
  for (const [unitId, n] of Object.entries(inventory) as [UnitId, number][]) {
    const category = UNITS[unitId].category;
    totals.set(category, (totals.get(category) ?? 0) + n);
  }
  return CATEGORY_ORDER.filter((c) => totals.get(c)).map((category) => ({ category, total: totals.get(category)! }));
}

type Props = {
  campaign: Campaign;
  world: World;
  territoryId: string;
  onAttack: (territoryId: string) => void;
  onTrade: (nationId: string) => void;
  onStrengthen: () => void;
  onInvest: () => void;
};

export function CountryPanel({ campaign, world, territoryId, onAttack, onTrade, onStrengthen, onInvest }: Props) {
  const colors = useColors();
  const playerId = world.playerId!;
  const territory = world.territories[territoryId];
  const owner = world.nations[territory?.ownerId ?? ''];
  if (!territory || !owner) return null;
  const terrain = terrainOf(territoryId);
  const mine = owner.id === playerId;
  const allied = !mine && areAllied(world, playerId, owner.id);
  const atWar = isAtWar(world, playerId, owner.id);
  const peaceWar = atWar ? world.wars.find((war) => (war.a === playerId && war.b === owner.id) || (war.a === owner.id && war.b === playerId)) : undefined;
  const peaceDue = atWar ? peaceReparations(world, playerId, owner.id) : 0;
  const peacePayer = (peaceWar?.initiatorId ?? peaceWar?.a) === playerId;
  const relation = getRelation(world, playerId, owner.id);
  const forces = forceSummary(owner.inventory);
  const chokepoint = CHOKEPOINTS[territoryId];
  const recentBattle = world.battles.find((battle) => battle.defenderId === owner.id && battle.defenderLosses);

  return (
    <View style={ui.gap}>
      <View style={ui.row}>
        <View style={[styles.mark, { backgroundColor: mine ? colors.landPlayer : atWar ? colors.destructive : allied ? colors.landAlly : colors.accent }]}>
          <Ionicons name={mine ? 'flag' : atWar ? 'flame' : 'location-outline'} size={16} color="#FFFFFF" />
        </View>
        <View style={ui.flex}>
          <Text style={[ui.strong, { color: colors.foreground, fontSize: 16 }]}>{territory.name}</Text>
          <Text style={[ui.small, { color: colors.mutedForeground }]}>
            {territory.ownerId !== territory.originalOwnerId ? `تحت سيطرة ${owner.name}` : owner.name}
          </Text>
        </View>
      </View>
      <View style={ui.wrap}>
        {mine ? <Pill label="دولتك" color={colors.landPlayer} /> : null}
        {allied ? <Pill label="حليف" color={colors.landAlly} /> : null}
        {atWar ? <Pill label="في حرب معك" color={colors.destructive} /> : null}
        {!mine && !allied && !atWar ? <Pill label={`${Math.round(relation)} · ${relationLabel(relation)}`} color={colors.mutedForeground} /> : null}
        <Pill label={terrain.label} color={colors.warning} />
        {terrain.river ? <Pill label={`نهر ${terrain.river}`} color="#7FB3FF" /> : null}
        {chokepoint ? <Pill label={chokepoint.name} color="#7FB3FF" /> : null}
        {territory.reserves > 0 ? <Pill label={`نفط ${territory.reserves.toFixed(0)} مليار برميل`} color={colors.warning} /> : null}
        {alliancesOf(world, owner.id)
          .filter((a) => a.kind === 'bloc')
          .map((a) => (
            <Pill key={a.id} label={a.name} color={colors.mutedForeground} />
          ))}
      </View>

      {sitesIn(territoryId).length ? (
        <View style={{ gap: 4 }}>
          <Text style={[ui.strong, { color: colors.foreground }]}>الثروات الطبيعية</Text>
          {sitesIn(territoryId).map((site, index) => (
            <View key={index} style={[ui.row, { gap: 6 }]}>
              <View style={[styles.siteDot, { backgroundColor: SITE_COLORS[site.kind] }]} />
              <Text style={[ui.small, { color: colors.mutedForeground, flex: 1 }]}>
                {RESOURCE_LABELS[site.kind]} · {site.name}
              </Text>
            </View>
          ))}
        </View>
      ) : null}
      <Line label="اقتصاد الدولة" value={money(nationGdp(world, owner.id))} />
      <Line label="القوة العسكرية" value={power(militaryPower(world, owner.id))} />
      {recentBattle ? (
        <View style={ui.gap}>
          <Text style={[ui.strong, { color: colors.destructive }]}>آخر خسائرها وحلفائها · الأسبوع {recentBattle.tick}</Text>
          {(Object.entries(recentBattle.defenderLosses ?? {}) as [UnitId, number][]).filter(([, lost]) => lost > 0).slice(0, 5).map(([unit, lost]) => (
            <Line key={unit} label={UNITS[unit].name} value={`−${count(lost)}`} tone={colors.destructive} />
          ))}
          {recentBattle.defenderPowerBefore !== undefined ? <Line label="القوة قبل آخر ضربة" value={power(recentBattle.defenderPowerBefore)} /> : null}
          {recentBattle.defenderPowerAfter !== undefined ? <Line label="القوة مباشرة بعد الضربة" value={power(recentBattle.defenderPowerAfter)} /> : null}
        </View>
      ) : null}
      <Line label="دفاع التضاريس" value={`+${terrain.defense}٪`} />
      <View style={{ gap: 4 }}>
        <Text style={[ui.small, { color: colors.mutedForeground }]}>السيطرة على الإقليم {percent(territory.control / 100, 0)}</Text>
        <ProgressBar value={territory.control / 100} color={territory.control < 50 ? colors.destructive : colors.success} />
      </View>

      <Text style={[ui.strong, { color: colors.foreground }]}>{mine ? 'قواتك الحالية' : 'قواتها الحالية'}</Text>
      <View style={styles.forces}>
        {forces.map(({ category, total }) => (
          <View key={category} style={[styles.force, { backgroundColor: colors.secondary }]}>
            <Text style={[styles.forceValue, { color: colors.foreground }]}>{count(total)}</Text>
            <Text style={[styles.forceLabel, { color: colors.mutedForeground }]}>{CATEGORY_LABELS[category]}</Text>
          </View>
        ))}
      </View>

      {mine ? (
        <View style={ui.gap}>
          <Button icon="construct-outline" label="تقوية الجيش" onPress={onStrengthen} />
          <Button tone="secondary" icon="trending-up-outline" label="استثمار في هذا الإقليم" onPress={onInvest} />
        </View>
      ) : (
        <View style={ui.gap}>
          {!allied ? (
            <Button tone="danger" icon="flash" label={atWar ? 'هجوم جديد' : 'تجهيز هجوم'} onPress={() => onAttack(territoryId)} />
          ) : null}
          <View style={ui.wrap}>
            {atWar ? (
              <Button
                compact
                tone="success"
                icon="leaf-outline"
                label={peacePayer && peaceDue > 0 ? `سلام · ${money(peaceDue)}` : 'عرض سلام'}
                disabled={peacePayer && peaceDue > 0 && world.nations[playerId].treasury < peaceDue}
                onPress={() => campaign.apply(proposePeace(world, playerId, owner.id))}
              />
            ) : null}
            {!allied && !atWar ? (
              <Button compact tone="success" icon="people-outline" label="تحالف" onPress={() => campaign.apply(proposeAlliance(world, playerId, owner.id))} />
            ) : null}
            {!atWar ? (
              <Button
                compact
                tone="secondary"
                icon="chatbubbles-outline"
                label={`بعثة · ${money(diplomacyCost(world, playerId))}`}
                onPress={() => campaign.apply(improveRelations(world, playerId, owner.id))}
              />
            ) : null}
            {!atWar && !world.nations[playerId].intelPartners.includes(owner.id) ? (
              <Button compact tone="secondary" icon="eye-outline" label="تبادل معلومات" onPress={() => campaign.apply(signIntelPact(world, playerId, owner.id))} />
            ) : null}
            {!atWar ? <Button compact tone="secondary" icon="cart-outline" label="شراء أسلحة" onPress={() => onTrade(owner.id)} /> : null}
          </View>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  siteDot: { width: 9, height: 9, borderRadius: 5, borderWidth: 1, borderColor: '#F5C542' },
  mark: { width: 34, height: 34, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  forces: { flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 6 },
  force: { minWidth: 76, flexGrow: 1, paddingVertical: 7, paddingHorizontal: 8, borderRadius: 10, alignItems: 'center' },
  forceValue: { fontSize: 13, fontWeight: '800' },
  forceLabel: { fontSize: 9, marginTop: 1, writingDirection: 'rtl' },
});
