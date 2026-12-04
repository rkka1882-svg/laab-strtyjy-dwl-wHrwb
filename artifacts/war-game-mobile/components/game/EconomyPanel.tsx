import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Chip, Glyph, ProgressBar, SKINS, skinStyle, ui, type GlyphName } from '@/components/campaign/ui';
import { money, percent } from '@/components/campaign/format';
import {
  INVESTMENT_LABELS,
  MAX_LEVEL,
  OIL,
  UNITS,
  allianceTrade,
  enemiesOf,
  assetIncome,
  investmentBlocker,
  investmentCost,
  miningBase,
  nationName,
  nationAssetIncome,
  nationGdp,
  placeName,
  tr,
  territoriesOf,
  weeklyIncome,
  weeklyUpkeep,
  weeklyWarCost,
  inflationOf,
  warBondsAmount,
  warBondsBlocker,
  type InvestmentKind,
  type World,
} from '@/engine';
import { useColors } from '@/hooks/useColors';
import { GrowthFactors } from './GrowthFactors';
import type { Campaign } from '@/hooks/useCampaign';

const SPENDING = [0.01, 0.02, 0.035, 0.05, 0.08, 0.12];
const KIND_ICONS: Record<InvestmentKind, GlyphName> = {
  airport: 'airport',
  port: 'anchor',
  extraction: 'oil',
  mining: 'pickaxe',
};

/** A labelled number box: value on top, its name underneath. */
function Stat({ value, label, tone }: { value: string; label: string; tone?: string }) {
  const colors = useColors();
  return (
    <View style={[styles.stat, { backgroundColor: colors.secondary }]} accessibilityLabel={`${label} ${value}`}>
      <Text style={[styles.statValue, { color: tone ?? colors.foreground }]} numberOfLines={1} adjustsFontSizeToFit>{value}</Text>
      <Text style={[styles.statLabel, { color: colors.mutedForeground }]} numberOfLines={1}>{label}</Text>
    </View>
  );
}

/** One line of the weekly statement: name, a bar sized against the largest line, and the amount. */
function FlowRow({ icon, label, value, largest, tone }: { icon: GlyphName; label: string; value: number; largest: number; tone: string }) {
  const colors = useColors();
  return (
    <View style={styles.flowRow}>
      <Glyph name={icon} size={14} color={tone} />
      <Text style={[styles.flowLabel, { color: colors.foreground }]} numberOfLines={1}>{label}</Text>
      <View style={[styles.track, { backgroundColor: `${colors.mutedForeground}22` }]}>
        <View style={[styles.bar, { width: `${Math.max(3, (Math.abs(value) / Math.max(1e-6, largest)) * 100)}%`, backgroundColor: tone }]} />
      </View>
      <Text style={[styles.flowValue, { color: tone }]} numberOfLines={1}>{value < 0 ? '−' : '+'}{money(Math.abs(value))}</Text>
    </View>
  );
}

/** Level pips: filled for built levels, hollow for what is left. */
function Levels({ level }: { level: number }) {
  const colors = useColors();
  return (
    <View style={styles.pips}>
      {Array.from({ length: MAX_LEVEL }, (_, i) => (
        <View key={i} style={[styles.pip, { backgroundColor: i < level ? colors.primary : colors.secondary }]} />
      ))}
    </View>
  );
}

export function EconomyPanel({ campaign, world, focusId }: { campaign: Campaign; world: World; focusId?: string }) {
  const colors = useColors();
  const playerId = world.playerId!;
  const nation = world.nations[playerId];
  const assets = nationAssetIncome(world, playerId);
  const income = weeklyIncome(world, nation);
  const upkeep = weeklyUpkeep(world, nation);
  const trade = allianceTrade(world, playerId);
  // Sustained production lines are billed every week as units come off the line.
  const production = nation.orders.reduce(
    (sum, order) => sum + (order.rate && !order.paused ? order.rate * UNITS[order.unitId].cost : 0), 0,
  );
  const earnings = [
    { key: 'budget', icon: 'cash-plus' as GlyphName, label: tr('ميزانية الدفاع', 'Defence budget'), value: income },
    { key: 'oil', icon: 'barrel' as GlyphName, label: tr('النفط', 'Oil'), value: assets.oil },
    { key: 'airport', icon: 'airport' as GlyphName, label: tr('المطارات', 'Airports'), value: assets.airport },
    { key: 'port', icon: 'anchor' as GlyphName, label: tr('الموانئ', 'Ports'), value: assets.port },
    { key: 'mining', icon: 'pickaxe' as GlyphName, label: tr('المناجم', 'Mines'), value: assets.mining },
    { key: 'trade', icon: 'handshake' as GlyphName, label: tr('تجارة الحلفاء', 'Ally trade'), value: trade.weekly },
  ].filter((row) => row.key === 'budget' || row.value > 0);
  const spending = [
    { key: 'army', icon: 'wrench' as GlyphName, label: tr('صيانة الجيش', 'Army upkeep'), value: -upkeep.total },
    { key: 'war', icon: 'sword-cross' as GlyphName, label: tr('تكاليف الحرب', 'War costs'), value: -weeklyWarCost(world, nation) },
    { key: 'production', icon: 'factory' as GlyphName, label: tr('إنتاج مستمر', 'Sustained production'), value: -production },
  ].filter((row) => row.key === 'army' || row.value < 0);
  const gained = earnings.reduce((sum, row) => sum + row.value, 0);
  const spent = spending.reduce((sum, row) => sum + row.value, 0);
  // The treasury never drops below zero, so the week can take at most what is in it.
  const net = Math.max(gained + spent, -nation.treasury);
  const largest = Math.max(...earnings.map((row) => row.value), ...spending.map((row) => -row.value));
  const netTone = net >= 0 ? colors.success : colors.destructive;
  const inflation = inflationOf(nation);
  const territories = territoriesOf(world, playerId).sort((a, b) =>
    a.id === focusId ? -1 : b.id === focusId ? 1 : b.gdp - a.gdp,
  );

  return (
    <View style={{ gap: 10 }}>
      {/* الخزينة وما يتغير فيها كل أسبوع: أهم رقمين أولاً. */}
      <View style={[styles.hero, { backgroundColor: colors.secondary, borderColor: netTone }]}>
        <View style={ui.flex}>
          <Text style={[styles.heroLabel, { color: colors.mutedForeground }]}>{tr('الخزينة', 'Treasury')}</Text>
          <Text style={[styles.heroValue, { color: colors.foreground }]}>{money(nation.treasury)}</Text>
        </View>
        <View style={{ alignItems: 'flex-end' }}>
          <Text style={[styles.heroLabel, { color: colors.mutedForeground }]}>{tr('كل أسبوع', 'Every week')}</Text>
          <Text style={[styles.heroValue, { color: netTone }]}>{net >= 0 ? '+' : '−'}{money(Math.abs(net))}</Text>
        </View>
      </View>

      <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
        <Text style={[styles.cardTitle, { color: colors.success }]}>{tr('الدخل الأسبوعي', 'Weekly income')} · +{money(gained)}</Text>
        {earnings.map((row) => <FlowRow key={row.key} icon={row.icon} label={row.label} value={row.value} largest={largest} tone={colors.success} />)}
        <View style={[styles.divider, { backgroundColor: colors.border }]} />
        <Text style={[styles.cardTitle, { color: colors.destructive }]}>{tr('المصاريف الأسبوعية', 'Weekly costs')} · −{money(-spent)}</Text>
        {spending.map((row) => <FlowRow key={row.key} icon={row.icon} label={row.label} value={row.value} largest={largest} tone={colors.destructive} />)}
        <Text style={[ui.small, { color: colors.mutedForeground }]}>
          {tr('صيانة الجيش تكبر كلما زادت وحداتك، والحرب تقتطع من دخلك. الخزينة لا تنزل تحت الصفر، لكن إن نفدت تقل جاهزية الجيش.', 'Army upkeep grows with your arsenal and war eats into your income. The treasury never goes below zero, but if it runs dry, readiness falls.')}
        </Text>
      </View>

      <View style={styles.grid}>
        <Stat value={money(nationGdp(world, playerId))} label={tr('الناتج المحلي', 'GDP')} />
        <Stat value={`${world.oilPrice.toFixed(0)}$`} label={tr('سعر البرميل', 'Oil price')} tone={colors.warning} />
        <Stat value={percent(inflation, 1)} label={tr('التضخم', 'Inflation')} tone={inflation > 0.06 ? colors.destructive : inflation > 0.035 ? colors.warning : colors.success} />
        {nation.sanctions ? <Stat value={percent(nation.sanctions, 0)} label={tr('عقوبات', 'Sanctions')} tone={colors.destructive} /> : null}
        {nation.blockade ? <Stat value={percent(nation.blockade, 0)} label={tr('حصار بحري', 'Blockade')} tone={colors.destructive} /> : null}
        {nation.bondDebt ? <Stat value={money(nation.bondDebt)} label={tr('سندات مستحقة', 'Bonds owed')} tone={colors.warning} /> : null}
      </View>

      <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
        <GrowthFactors world={world} nationId={playerId} />
      </View>

      {/* الإنفاق العسكري: ما يعنيه كل خيار مكتوب بجانبه. */}
      <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
        <Text style={[styles.cardTitle, { color: colors.foreground }]}>{tr('الإنفاق العسكري من الناتج', 'Military spending (share of GDP)')}</Text>
        <Text style={[ui.small, { color: colors.mutedForeground }]}>
          {tr('نسبة أعلى = ميزانية أكبر لشراء وتصنيع السلاح، لكن نمو الاقتصاد يبطؤ.', 'Higher = a bigger budget for weapons, but slower economic growth.')}
        </Text>
        <View style={[ui.wrap, { gap: 4 }]}>
          {SPENDING.map((share) => (
            <Chip
              key={share}
              label={percent(share, Number.isInteger(share * 100) ? 0 : 1)}
              active={Math.abs(nation.milShare - share) < 0.001}
              onPress={() => campaign.act('setMilitarySpending', share)}
            />
          ))}
        </View>
      </View>

      {enemiesOf(world, playerId).length ? (
        <View style={[styles.trade, { backgroundColor: colors.secondary }]}>
          <Glyph name="file-document-outline" size={14} color={colors.warning} />
          <Text style={[styles.tradeText, { color: colors.foreground }]} numberOfLines={3}>
            {warBondsBlocker(world, nation) ?? tr(
              `سندات حرب: +${money(warBondsAmount(world, playerId))} فوراً، تُسدَّد ${money(warBondsAmount(world, playerId) * 1.2)} على سنوات، وترفع التضخم.`,
              `War bonds: +${money(warBondsAmount(world, playerId))} now, ${money(warBondsAmount(world, playerId) * 1.2)} repaid over years; raises inflation.`,
            )}
          </Text>
          <Pressable
            disabled={!!warBondsBlocker(world, nation)}
            onPress={() => campaign.act('issueWarBonds')}
            style={[styles.upgrade, { backgroundColor: warBondsBlocker(world, nation) ? colors.secondary : colors.warning, opacity: warBondsBlocker(world, nation) ? 0.55 : 1 }]}
            accessibilityLabel={tr('طرح سندات حرب', 'Issue war bonds')}
          >
            <Text style={[styles.upgradeText, { color: colors.primaryForeground }]}>{tr('طرح', 'Issue')}</Text>
          </Pressable>
        </View>
      ) : null}

      {trade.partners.length ? (
        <View style={[styles.trade, { backgroundColor: colors.secondary }]}>
          <Glyph name="handshake" size={14} color={colors.success} />
          <Text style={[styles.tradeText, { color: colors.foreground }]} numberOfLines={2}>
            {trade.partners.slice(0, 4).map((row) => `${nationName(world, row.id)} +${money(row.weekly)}`).join(' · ')}
            {trade.partners.length > 4 ? ` · +${trade.partners.length - 4}` : ''}
          </Text>
          <Text style={[styles.upgradeText, { color: colors.success }]}>{tr('نمو', 'growth')} +{(trade.growth * 100).toFixed(1)}%</Text>
        </View>
      ) : null}

      <Text style={[styles.cardTitle, { color: colors.foreground }]}>{tr('استثمر في أراضيك', 'Invest in your land')}</Text>
      <Text style={[ui.small, { color: colors.mutedForeground, marginTop: -6 }]}>
        {tr('كل تطوير يُدفع مرة واحدة ويزيد دخلك الأسبوعي إلى الأبد.', 'Each upgrade is paid once and raises your weekly income for good.')}
      </Text>
      {territories.map((territory) => {
        const yields = assetIncome(world, territory);
        const kinds = (['airport', 'port', 'extraction', 'mining'] as InvestmentKind[]).filter(
          (kind) =>
            (kind !== 'extraction' || OIL[territory.id] || territory.extraction > 0) &&
            (kind !== 'mining' || miningBase(territory.id) > 0),
        );
        const reserveMax = OIL[territory.id]?.[1] ?? 0;
        return (
          <View key={territory.id} style={[styles.place, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <View style={ui.row}>
              <Text style={[ui.strong, ui.flex, { color: colors.foreground }]} numberOfLines={1}>{placeName(world, territory.id)}</Text>
              <Text style={[styles.upgradeText, { color: colors.success }]}>{tr(`يدر +${money(yields.total)} أسبوعياً`, `+${money(yields.total)} a week`)}</Text>
            </View>
            {reserveMax > 0 ? (
              <View style={[ui.row, { gap: 6 }]}>
                <Text style={[styles.kindLabel, { color: colors.mutedForeground }]}>{tr('احتياطي النفط', 'Oil reserve')}</Text>
                <View style={ui.flex}><ProgressBar value={territory.reserves / Math.max(1, reserveMax)} color={colors.warning} /></View>
              </View>
            ) : null}
            {kinds.map((kind) => {
              const blocker = investmentBlocker(territory, kind);
              const cost = investmentCost(territory, kind);
              const disabled = !!blocker || nation.treasury < cost;
              const level = territory[kind];
              return (
                <View key={kind} style={[ui.row, { gap: 7 }]} accessibilityLabel={INVESTMENT_LABELS[kind]}>
                  <Glyph name={KIND_ICONS[kind]} size={16} color={colors.mutedForeground} />
                  <View style={ui.flex}>
                    <Text style={[styles.kindLabel, { color: colors.foreground }]} numberOfLines={1}>
                      {INVESTMENT_LABELS[kind]} · {tr(`مستوى ${level}/${MAX_LEVEL}`, `level ${level}/${MAX_LEVEL}`)}
                    </Text>
                    <Levels level={level} />
                  </View>
                  <Pressable
                    disabled={disabled}
                    onPress={() => campaign.act('invest', territory.id, kind)}
                    style={({ pressed }) => [
                      styles.upgrade,
                      disabled ? styles.upgradeOff : [skinStyle(SKINS.primary, pressed), pressed && styles.upgradeSunk],
                    ]}
                    accessibilityLabel={blocker ?? tr(`تطوير ${INVESTMENT_LABELS[kind]}`, `Upgrade ${INVESTMENT_LABELS[kind]}`)}
                  >
                    {level >= MAX_LEVEL ? (
                      <Text style={[styles.upgradeText, { color: colors.success }]}>{tr('مكتمل', 'Done')}</Text>
                    ) : (
                      <Text style={[styles.upgradeText, { color: disabled ? colors.mutedForeground : SKINS.primary.text }]}>
                        {tr(`طوّر · ${money(cost)}`, `Upgrade · ${money(cost)}`)}
                      </Text>
                    )}
                  </Pressable>
                </View>
              );
            })}
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  hero: { flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10 },
  heroLabel: { fontSize: 10, fontWeight: '700', textAlign: 'auto' },
  heroValue: { fontSize: 20, fontWeight: '800', textAlign: 'auto' },
  card: { borderWidth: 1, borderRadius: 12, padding: 10, gap: 7 },
  cardTitle: { fontSize: 12, fontWeight: '800', textAlign: 'auto' },
  divider: { height: 1, marginVertical: 2 },
  flowRow: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  flowLabel: { width: 96, fontSize: 11, fontWeight: '700', textAlign: 'auto' },
  flowValue: { width: 70, fontSize: 11, fontWeight: '800', textAlign: 'right' },
  track: { flex: 1, height: 8, borderRadius: 4, overflow: 'hidden' },
  bar: { height: 8, borderRadius: 4 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 5 },
  stat: { flexBasis: '30%', flexGrow: 1, borderRadius: 9, paddingVertical: 6, paddingHorizontal: 8 },
  statValue: { fontSize: 13, fontWeight: '800', textAlign: 'auto' },
  statLabel: { fontSize: 9, fontWeight: '700', textAlign: 'auto', marginTop: 1 },
  trade: { flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 9, paddingVertical: 6, paddingHorizontal: 8 },
  tradeText: { flex: 1, fontSize: 10, fontWeight: '700', textAlign: 'auto' },
  place: { borderWidth: 1, borderRadius: 11, padding: 9, gap: 8 },
  kindLabel: { fontSize: 10, fontWeight: '700', textAlign: 'auto', marginBottom: 3 },
  pips: { flexDirection: 'row', gap: 3 },
  pip: { flex: 1, maxWidth: 16, height: 6, borderRadius: 3 },
  upgrade: { flexDirection: 'row', alignItems: 'center', gap: 3, minWidth: 74, height: 28, borderRadius: 6, borderWidth: 1, borderBottomWidth: 2, paddingHorizontal: 8, justifyContent: 'center' },
  upgradeSunk: { borderBottomWidth: 1, paddingTop: 1 },
  upgradeOff: { backgroundColor: 'rgba(255,255,255,0.04)', borderColor: 'rgba(255,255,255,0.07)', borderBottomWidth: 1 },
  upgradeText: { fontSize: 10, fontWeight: '700' },
});
