import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, Text, View } from 'react-native';
import { Button, CATEGORY_ICONS, Glyph, Line, Pill, ProgressBar, ui } from '@/components/campaign/ui';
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
  placeName,
  say,
  tr,
  proposeTruce,
  haltOperation,
  withdrawOperation,
  truceWeeks,
  nationName,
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

/** Totals per category, e.g. all tank models summed under one armour figure. */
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
  // الطرف الآخر في جبهة هذا الإقليم بالنسبة للاعب، أياً كان المهاجم أو المحتل.
  const contester = territory.contestedBy && world.nations[territory.contestedBy]?.alive ? territory.contestedBy : null;
  const occupied = territory.ownerId !== territory.originalOwnerId;
  const other = contester === playerId ? owner.id
    : contester && owner.id === playerId ? contester
    : !mine && atWar ? owner.id
    : null;
  const otherAtWar = !!other && isAtWar(world, playerId, other);
  const truceLeft = other ? truceWeeks(world, playerId, other) : 0;
  const myOp = world.operations.find((op) => op.status === 'active' && op.attackerId === playerId && op.territoryId === territoryId);
  const otherWar = other ? world.wars.find((war) => (war.a === playerId && war.b === other) || (war.a === other && war.b === playerId)) : undefined;
  const otherDue = other && otherAtWar ? peaceReparations(world, playerId, other) : 0;
  const otherPayer = (otherWar?.initiatorId ?? otherWar?.a) === playerId;
  const recentBattle = world.battles.find((battle) => battle.defenderId === owner.id && battle.defenderLosses);

  return (
    <View style={ui.gap}>
      <View style={ui.row}>
        <View style={[styles.mark, { backgroundColor: mine ? colors.landPlayer : atWar ? colors.destructive : allied ? colors.landAlly : colors.accent }]}>
          <Ionicons name={mine ? 'flag' : atWar ? 'flame' : 'location-outline'} size={16} color="#FFFFFF" />
        </View>
        <View style={ui.flex}>
          {/* أرض مضمومة لم تعد دولة: تظهر باسم الدولة التي ضمّتها فقط. */}
          <Text style={[ui.strong, { color: colors.foreground, fontSize: 16 }]}>{occupied ? nationName(world, owner.id) : placeName(world, territoryId)}</Text>
          {!occupied && territoryId !== owner.id ? (
            <Text style={[ui.small, { color: colors.mutedForeground }]}>{nationName(world, owner.id)}</Text>
          ) : null}
        </View>
      </View>
      <View style={ui.wrap}>
        {mine ? <Pill label={tr('دولتك', 'Your nation')} color={colors.landPlayer} /> : null}
        {allied ? <Pill label={tr('حليف', 'Ally')} color={colors.landAlly} /> : null}
        {atWar ? <Pill label={tr('في حرب معك', 'At war with you')} color={colors.destructive} /> : null}
        {!mine && !allied && !atWar ? <Pill label={`${Math.round(relation)} · ${relationLabel(relation)}`} color={colors.mutedForeground} /> : null}
        <Pill label={terrain.label} color={colors.warning} />
        {terrain.river ? <Pill label={tr(`نهر ${terrain.river}`, `${terrain.river} river`)} color="#7FB3FF" /> : null}
        {chokepoint ? <Pill label={chokepoint.name} color="#7FB3FF" /> : null}
        {territory.reserves > 0 ? <Pill label={tr(`نفط ${territory.reserves.toFixed(0)} مليار برميل`, `Oil ${territory.reserves.toFixed(0)}B barrels`)} color={colors.warning} /> : null}
        {alliancesOf(world, owner.id)
          .filter((a) => a.kind === 'bloc')
          .map((a) => (
            <Pill key={a.id} label={say(a.name)} color={colors.mutedForeground} />
          ))}
      </View>

      {contester ? (
        <View style={[styles.front, { backgroundColor: colors.secondary }]}>
          {contester ? (
            <>
              <View style={ui.row}>
                <View style={[styles.dot, { backgroundColor: contester === playerId ? colors.landPlayer : colors.destructive }]} />
                <Text style={[ui.strong, ui.flex, { color: colors.foreground }]} numberOfLines={1}>
                  {nationName(world, contester)} · {percent(1 - territory.control / 100, 0)}
                </Text>
                <Text style={[ui.small, { color: colors.mutedForeground }]}>{nationName(world, owner.id)} · {percent(territory.control / 100, 0)}</Text>
                <View style={[styles.dot, { backgroundColor: mine ? colors.landPlayer : colors.mutedForeground }]} />
              </View>
              <View style={[styles.split, { backgroundColor: mine ? colors.landPlayer : colors.mutedForeground }]}>
                <View style={{ width: `${100 - territory.control}%`, backgroundColor: contester === playerId ? colors.landPlayer : colors.destructive }} />
              </View>
            </>
          ) : null}
          {truceLeft ? (
            <Text style={[ui.small, { color: colors.warning }]}>{tr(`⏸ هدنة · ${truceLeft} أسبوع`, `⏸ Truce · ${truceLeft} wk`)}</Text>
          ) : myOp?.halted ? (
            <Text style={[ui.small, { color: colors.warning }]}>{tr('⏸ قواتك تثبّت الخط', '⏸ Your troops hold the line')}</Text>
          ) : null}
          {other && otherAtWar ? (
            <View style={ui.wrap}>
              {myOp ? (
                <Button compact tone="secondary" icon={myOp.halted ? 'play' : 'pause'} label={myOp.halted ? tr('استئناف التقدم', 'Resume advance') : tr('إيقاف التقدم', 'Halt advance')}
                  onPress={() => campaign.apply(haltOperation(world, myOp.id, !myOp.halted))} />
              ) : null}
              <Button compact tone="secondary" icon="hourglass-outline" label={truceLeft ? tr(`هدنة ${truceLeft}أ`, `Truce ${truceLeft}w`) : tr('هدنة', 'Truce')} disabled={truceLeft > 0}
                onPress={() => campaign.apply(proposeTruce(world, playerId, other))} />
              <Button compact tone="success" icon="leaf-outline"
                label={otherPayer && otherDue > 0 ? tr(`سلام · ${money(otherDue)}`, `Peace · ${money(otherDue)}`) : tr('سلام', 'Peace')}
                disabled={otherPayer && otherDue > 0 && world.nations[playerId].treasury < otherDue}
                onPress={() => campaign.apply(proposePeace(world, playerId, other))} />
              {myOp ? (
                <Button compact tone="danger" icon="return-down-back-outline" label={tr('انسحاب', 'Withdraw')}
                  onPress={() => campaign.apply(withdrawOperation(world, myOp.id))} />
              ) : null}
            </View>
          ) : null}
        </View>
      ) : null}

      {mine ? (
        <View style={ui.row}>
          <View style={ui.flex}><Button compact icon="construct-outline" label={tr('تقوية الجيش', 'Strengthen army')} onPress={onStrengthen} /></View>
          <View style={ui.flex}><Button compact tone="secondary" icon="trending-up-outline" label={tr('استثمار', 'Invest')} onPress={onInvest} /></View>
        </View>
      ) : (
        <View style={ui.gap}>
          {!allied ? (
            <Button tone="danger" icon="flash" label={atWar ? tr('هجوم جديد', 'New attack') : tr('تجهيز هجوم', 'Prepare attack')} onPress={() => onAttack(territoryId)} />
          ) : null}
          <View style={ui.wrap}>
            {atWar && !(other && contester) ? (
              <Button
                compact
                tone="success"
                icon="leaf-outline"
                label={peacePayer && peaceDue > 0 ? tr(`سلام · ${money(peaceDue)}`, `Peace · ${money(peaceDue)}`) : tr('عرض سلام', 'Offer peace')}
                disabled={peacePayer && peaceDue > 0 && world.nations[playerId].treasury < peaceDue}
                onPress={() => campaign.apply(proposePeace(world, playerId, owner.id))}
              />
            ) : null}
            {!allied && !atWar ? (
              <Button compact tone="success" icon="people-outline" label={tr('تحالف', 'Alliance')} onPress={() => campaign.apply(proposeAlliance(world, playerId, owner.id))} />
            ) : null}
            {!atWar ? (
              <Button
                compact
                tone="secondary"
                icon="chatbubbles-outline"
                label={tr(`بعثة · ${money(diplomacyCost(world, playerId))}`, `Mission · ${money(diplomacyCost(world, playerId))}`)}
                onPress={() => campaign.apply(improveRelations(world, playerId, owner.id))}
              />
            ) : null}
            {!atWar && !world.nations[playerId].intelPartners.includes(owner.id) ? (
              <Button compact tone="secondary" icon="eye-outline" label={tr('تبادل معلومات', 'Share intel')} onPress={() => campaign.apply(signIntelPact(world, playerId, owner.id))} />
            ) : null}
            {!atWar ? <Button compact tone="secondary" icon="cart-outline" label={tr('شراء أسلحة', 'Buy weapons')} onPress={() => onTrade(owner.id)} /> : null}
          </View>
        </View>
      )}

      {sitesIn(territoryId).length ? (
        <View style={{ gap: 4 }}>
          <Text style={[ui.strong, { color: colors.foreground }]}>{tr('الثروات الطبيعية', 'Natural resources')}</Text>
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
      <Line label={tr('اقتصاد الدولة', 'Economy')} value={money(nationGdp(world, owner.id))} />
      <Line label={tr('القوة العسكرية', 'Military power')} value={power(militaryPower(world, owner.id))} />
      {recentBattle ? (
        <View style={{ gap: 5 }}>
          <Text style={[ui.small, { color: colors.destructive }]}>
            {tr(`آخر خسائرها · الأسبوع ${recentBattle.tick}`, `Latest losses · week ${recentBattle.tick}`)}
            {recentBattle.defenderPowerBefore !== undefined && recentBattle.defenderPowerAfter !== undefined
              ? tr(` · القوة ${power(recentBattle.defenderPowerBefore)} ← ${power(recentBattle.defenderPowerAfter)}`, ` · strength ${power(recentBattle.defenderPowerBefore)} → ${power(recentBattle.defenderPowerAfter)}`) : ''}
          </Text>
          <View style={styles.forces}>
            {forceSummary(Object.fromEntries(Object.entries(recentBattle.defenderLosses ?? {}).filter(([, n]) => (n ?? 0) > 0)) as Inventory).map(({ category, total }) => (
              <View key={category} style={[styles.force, { backgroundColor: `${colors.destructive}22` }]}>
                <Glyph name={CATEGORY_ICONS[category]} size={14} color={colors.destructive} />
                <Text style={[styles.forceValue, { color: colors.destructive }]}>−{count(total)}</Text>
              </View>
            ))}
          </View>
        </View>
      ) : null}
      <Line label={tr('دفاع التضاريس', 'Terrain defence')} value={`+${terrain.defense}%`} />
      <View style={{ gap: 4 }}>
        <Text style={[ui.small, { color: colors.mutedForeground }]}>{tr('السيطرة على الإقليم', 'Control of territory')} {percent(territory.control / 100, 0)}</Text>
        <ProgressBar value={territory.control / 100} color={territory.control < 50 ? colors.destructive : colors.success} />
      </View>

      <Text style={[ui.strong, { color: colors.foreground }]}>{mine ? tr('قواتك الحالية', 'Your forces') : tr('قواتها الحالية', 'Its forces')}</Text>
      <View style={styles.forces}>
        {forces.map(({ category, total }) => (
          <View key={category} style={[styles.force, { backgroundColor: colors.secondary }]} accessibilityLabel={CATEGORY_LABELS[category]}>
            <Glyph name={CATEGORY_ICONS[category]} size={15} color={colors.mutedForeground} />
            <Text style={[styles.forceValue, { color: colors.foreground }]}>{count(total)}</Text>
          </View>
        ))}
      </View>

    </View>
  );
}

const styles = StyleSheet.create({
  siteDot: { width: 9, height: 9, borderRadius: 5, borderWidth: 1, borderColor: '#F5C542' },
  mark: { width: 34, height: 34, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  forces: { flexDirection: 'row', flexWrap: 'wrap', gap: 5 },
  front: { borderRadius: 11, padding: 8, gap: 6 },
  dot: { width: 9, height: 9, borderRadius: 5 },
  split: { height: 6, borderRadius: 3, overflow: 'hidden', flexDirection: 'row' },
  force: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: 5, paddingHorizontal: 8, borderRadius: 9 },
  forceValue: { fontSize: 13, fontWeight: '800' },
});
