import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Chip, Glyph, ProgressBar, ui, type GlyphName } from '@/components/campaign/ui';
import { money, percent } from '@/components/campaign/format';
import {
  COMMAND_GDP_SHARE,
  INVESTMENT_LABELS,
  MAX_LEVEL,
  OIL,
  allianceTrade,
  assetIncome,
  invest,
  investmentBlocker,
  investmentCost,
  miningBase,
  nationName,
  nationAssetIncome,
  nationGdp,
  placeName,
  tr,
  setMilitarySpending,
  territoriesOf,
  weeklyIncome,
  weeklyUpkeep,
  inflationOf,
  issueWarBonds,
  warBondsAmount,
  warBondsBlocker,
  type InvestmentKind,
  type World,
} from '@/engine';
import { useColors } from '@/hooks/useColors';
import { GrowthFactors } from './GrowthFactors';
import type { Campaign } from '@/hooks/useCampaign';

function GrowthFactorsBox({ world, nationId }: { world: World; nationId: string }) {
  return <View style={{ flex: 1 }}><GrowthFactors world={world} nationId={nationId} /></View>;
}

const SPENDING = [0.01, 0.02, 0.035, 0.05, 0.08, 0.12];
const KIND_ICONS: Record<InvestmentKind, GlyphName> = {
  airport: 'airport',
  port: 'anchor',
  extraction: 'oil',
  mining: 'pickaxe',
};

/** Compact icon + value tile; the word underneath is one short label, not a sentence. */
function Stat({ icon, value, label, tone }: { icon: GlyphName; value: string; label: string; tone?: string }) {
  const colors = useColors();
  return (
    <View style={[styles.stat, { backgroundColor: colors.secondary }]} accessibilityLabel={`${label} ${value}`}>
      <View style={styles.statTop}>
        <Glyph name={icon} size={14} color={tone ?? colors.mutedForeground} />
        <Text style={[styles.statValue, { color: tone ?? colors.foreground }]} numberOfLines={1}>{value}</Text>
      </View>
      <Text style={[styles.statLabel, { color: colors.mutedForeground }]} numberOfLines={1}>{label}</Text>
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
  const net = income + assets.total + trade.weekly - upkeep.total;
  const territories = territoriesOf(world, playerId).sort((a, b) =>
    a.id === focusId ? -1 : b.id === focusId ? 1 : b.gdp - a.gdp,
  );

  return (
    <View style={{ gap: 8 }}>
      <View style={[styles.net, { backgroundColor: colors.secondary, borderColor: net >= 0 ? colors.success : colors.destructive }]}>
        <Glyph name="scale-balance" size={18} color={net >= 0 ? colors.success : colors.destructive} />
        <Text style={[styles.netValue, { color: net >= 0 ? colors.success : colors.destructive }]}>
          {net >= 0 ? '+' : ''}{money(net)}
        </Text>
        <Text style={[ui.small, ui.flex, { color: colors.mutedForeground }]}>{tr('الصافي أسبوعياً', 'Net weekly')}</Text>
        <Glyph name="bank" size={14} color={colors.primary} />
        <Text style={[styles.statValue, { color: colors.primary }]}>{money(nation.treasury)}</Text>
      </View>

      <View style={styles.grid}>
        <Stat icon="chart-line" value={money(nationGdp(world, playerId))} label={tr('الناتج', 'GDP')} />
        <Stat icon="barrel" value={`${world.oilPrice.toFixed(0)}$`} label={tr('البرميل', 'Barrel')} tone={colors.warning} />
        <Stat icon="cash-plus" value={money(income)} label={tr('الميزانية', 'Budget')} tone={colors.success} />
        <Stat icon="oil" value={money(assets.oil)} label={tr('النفط', 'Oil')} tone={assets.oil ? colors.success : undefined} />
        <Stat icon="airport" value={money(assets.airport)} label={tr('المطارات', 'Airports')} tone={assets.airport ? colors.success : undefined} />
        <Stat icon="anchor" value={money(assets.port)} label={tr('الموانئ', 'Ports')} tone={assets.port ? colors.success : undefined} />
        <Stat icon="pickaxe" value={money(assets.mining)} label={tr('المناجم', 'Mines')} tone={assets.mining ? colors.success : undefined} />
        <Stat icon="handshake" value={`${trade.weekly ? '+' : ''}${money(trade.weekly)}`} label={tr('تجارة الحلفاء', 'Ally trade')} tone={trade.weekly ? colors.success : undefined} />
        <Stat icon="wrench" value={`−${money(upkeep.total)}`} label={tr('تكاليف القيادة', 'Command costs')} tone={colors.destructive} />
        <Stat icon="cash-minus" value={percent(inflationOf(nation), 1)} label={tr('التضخم', 'Inflation')} tone={inflationOf(nation) > 0.06 ? colors.destructive : inflationOf(nation) > 0.035 ? colors.warning : colors.success} />
        {nation.sanctions ? <Stat icon="cancel" value={percent(nation.sanctions, 0)} label={tr('عقوبات', 'Sanctions')} tone={colors.destructive} /> : null}
        {nation.blockade ? <Stat icon="ferry" value={percent(nation.blockade, 0)} label={tr('حصار بحري', 'Blockade')} tone={colors.destructive} /> : null}
        {nation.bondDebt ? <Stat icon="file-document-outline" value={money(nation.bondDebt)} label={tr('سندات مستحقة', 'Bonds owed')} tone={colors.warning} /> : null}
      </View>

      <View style={[styles.trade, { backgroundColor: colors.secondary }]}>
        <GrowthFactorsBox world={world} nationId={playerId} />
      </View>

      {warBondsBlocker(world, nation) !== tr('سندات الحرب تُطرح فقط أثناء الحرب.', 'War bonds can only be issued in wartime.') ? (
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
            onPress={() => campaign.apply(issueWarBonds(world, playerId))}
            style={[styles.upgrade, { backgroundColor: warBondsBlocker(world, nation) ? colors.secondary : colors.warning, opacity: warBondsBlocker(world, nation) ? 0.55 : 1 }]}
            accessibilityLabel={tr('طرح سندات حرب', 'Issue war bonds')}
          >
            <Text style={[styles.upgradeText, { color: colors.primaryForeground }]}>{tr('طرح', 'Issue')}</Text>
          </Pressable>
        </View>
      ) : null}

      <Text style={[ui.small, { color: colors.mutedForeground }]}>
        {tr(
          `تكاليف القيادة: حصة من ميزانية الدفاع تصل إلى ${percent(COMMAND_GDP_SHARE, 0)} من الناتج سنوياً (${money(upkeep.gdp)} أسبوعياً) + ${money(upkeep.units)} عن الوحدات، ويرتفع سعر الوحدة كلما كبر السلاح. إن عجزت الخزينة يبقى الجيش دون صيانة وتراجع جاهزيته.`,
          `Command costs: a share of the defence budget, up to ${percent(COMMAND_GDP_SHARE, 0)} of GDP a year (${money(upkeep.gdp)} weekly) + ${money(upkeep.units)} for the units, with the per-unit price rising as the arsenal grows. If the treasury falls short the army goes unmaintained and its readiness drops.`,
        )}
      </Text>

      {trade.partners.length ? (
        // كل حليف يفتح سوقه: تظهر حصة كل شريك من دخل التجارة ونمو الاقتصاد الإضافي.
        <View style={[styles.trade, { backgroundColor: colors.secondary }]}>
          <Glyph name="handshake" size={14} color={colors.success} />
          <Text style={[styles.tradeText, { color: colors.foreground }]} numberOfLines={2}>
            {trade.partners.slice(0, 4).map((row) => `${nationName(world, row.id)} +${money(row.weekly)}`).join(' · ')}
            {trade.partners.length > 4 ? ` · +${trade.partners.length - 4}` : ''}
          </Text>
          <Glyph name="trending-up" size={13} color={colors.success} />
          <Text style={[styles.statValue, { color: colors.success }]}>+{(trade.growth * 100).toFixed(1)}%</Text>
        </View>
      ) : null}

      <View style={[ui.row, { gap: 6 }]}>
        <Glyph name="shield-half-full" size={16} color={colors.foreground} />
        <View style={[ui.wrap, ui.flex, { gap: 4 }]}>
          {SPENDING.map((share) => (
            <Chip
              key={share}
              label={percent(share, Number.isInteger(share * 100) ? 0 : 1)}
              active={Math.abs(nation.milShare - share) < 0.001}
              onPress={() => campaign.apply(setMilitarySpending(world, playerId, share))}
            />
          ))}
        </View>
      </View>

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
              <Text style={[styles.statValue, { color: colors.success }]}>+{money(yields.total)}</Text>
            </View>
            {reserveMax > 0 ? (
              <View style={[ui.row, { gap: 6 }]}>
                <Glyph name="barrel" size={12} color={colors.warning} />
                <View style={ui.flex}><ProgressBar value={territory.reserves / Math.max(1, reserveMax)} color={colors.warning} /></View>
              </View>
            ) : null}
            {kinds.map((kind) => {
              const blocker = investmentBlocker(territory, kind);
              const cost = investmentCost(territory, kind);
              const disabled = !!blocker || nation.treasury < cost;
              return (
                <View key={kind} style={[ui.row, { gap: 7 }]} accessibilityLabel={INVESTMENT_LABELS[kind]}>
                  <Glyph name={KIND_ICONS[kind]} size={16} color={colors.mutedForeground} />
                  <View style={ui.flex}><Levels level={territory[kind]} /></View>
                  <Pressable
                    disabled={disabled}
                    onPress={() => campaign.apply(invest(world, playerId, territory.id, kind))}
                    style={[styles.upgrade, { backgroundColor: disabled ? colors.secondary : colors.primary, opacity: disabled ? 0.55 : 1 }]}
                    accessibilityLabel={blocker ?? tr(`تطوير ${INVESTMENT_LABELS[kind]}`, `Upgrade ${INVESTMENT_LABELS[kind]}`)}
                  >
                    {territory[kind] >= MAX_LEVEL ? (
                      <Glyph name="check-bold" size={13} color={colors.success} />
                    ) : (
                      <>
                        <Glyph name="arrow-up-bold" size={13} color={disabled ? colors.mutedForeground : colors.primaryForeground} />
                        <Text style={[styles.upgradeText, { color: disabled ? colors.mutedForeground : colors.primaryForeground }]}>{money(cost)}</Text>
                      </>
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
  net: { flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 1, borderRadius: 11, paddingHorizontal: 10, paddingVertical: 7 },
  netValue: { fontSize: 15, fontWeight: '800' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 5 },
  stat: { flexBasis: '23%', flexGrow: 1, borderRadius: 9, paddingVertical: 5, paddingHorizontal: 6 },
  statTop: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  statValue: { fontSize: 11, fontWeight: '800', flexShrink: 1 },
  statLabel: { fontSize: 8, textAlign: 'auto', marginTop: 1 },
  trade: { flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 9, paddingVertical: 5, paddingHorizontal: 8 },
  tradeText: { flex: 1, fontSize: 10, fontWeight: '700', textAlign: 'auto' },
  place: { borderWidth: 1, borderRadius: 11, padding: 8, gap: 6 },
  pips: { flexDirection: 'row', gap: 3 },
  pip: { flex: 1, maxWidth: 16, height: 6, borderRadius: 3 },
  upgrade: { flexDirection: 'row', alignItems: 'center', gap: 3, minWidth: 64, height: 26, borderRadius: 8, paddingHorizontal: 7, justifyContent: 'center' },
  upgradeText: { fontSize: 10, fontWeight: '800' },
});
