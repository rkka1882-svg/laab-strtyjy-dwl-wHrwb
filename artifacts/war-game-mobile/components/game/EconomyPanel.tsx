import { Text, View } from 'react-native';
import { Button, Card, Chip, Line, ProgressBar, SectionTitle, ui } from '@/components/campaign/ui';
import { money, percent } from '@/components/campaign/format';
import {
  CHOKEPOINTS,
  HUBS,
  INVESTMENT_LABELS,
  MAX_LEVEL,
  OIL,
  assetIncome,
  invest,
  investmentBlocker,
  investmentCost,
  miningBase,
  sitesIn,
  nationAssetIncome,
  nationGdp,
  oilOutput,
  setMilitarySpending,
  territoriesOf,
  weeklyIncome,
  weeklyUpkeep,
  type InvestmentKind,
  type Territory,
  type World,
} from '@/engine';
import { useColors } from '@/hooks/useColors';
import type { Campaign } from '@/hooks/useCampaign';

const SPENDING = [0.01, 0.02, 0.035, 0.05, 0.08, 0.12];
const KIND_HINT: Record<InvestmentKind, (t: Territory) => string> = {
  airport: (t) =>
    `رسوم هبوط الطائرات وعبورها. ${(HUBS[t.id] ?? 1) > 1 ? `موقع محوري ×${HUBS[t.id]}` : 'حركة إقليمية'}.`,
  port: (t) =>
    CHOKEPOINTS[t.id] ? `رسوم عبور ${CHOKEPOINTS[t.id].name}؛ كل مستوى يرفعها 30٪.` : 'موانئ تجارية وخدمات شحن.',
  extraction: (t) =>
    `${oilOutput(t).toFixed(2)} مليون برميل يومياً. الاحتياطي محدود: الاستخراج الأسرع يستنزفه أسرع.`,
  mining: (t) =>
    `${sitesIn(t.id).filter((s) => s.value).map((s) => s.name).join('، ')}. كل مستوى يرفع الإنتاج 30٪.`,
};

export function EconomyPanel({ campaign, world, focusId }: { campaign: Campaign; world: World; focusId?: string }) {
  const colors = useColors();
  const playerId = world.playerId!;
  const nation = world.nations[playerId];
  const assets = nationAssetIncome(world, playerId);
  const income = weeklyIncome(world, nation);
  const upkeep = weeklyUpkeep(nation.inventory);
  const territories = territoriesOf(world, playerId).sort((a, b) =>
    a.id === focusId ? -1 : b.id === focusId ? 1 : b.gdp - a.gdp,
  );

  return (
    <View style={ui.gap}>
      <Card>
        <Line label="الناتج المحلي" value={money(nationGdp(world, playerId))} />
        <Line label="سعر النفط" value={`${world.oilPrice.toFixed(1)} $ للبرميل`} tone={colors.warning} />
        <Line label="دخل الميزانية الدفاعية أسبوعياً" value={money(income)} tone={colors.success} />
        <Line label="إيرادات النفط أسبوعياً" value={money(assets.oil)} tone={colors.success} />
        <Line label="إيرادات المطارات أسبوعياً" value={money(assets.airport)} tone={colors.success} />
        <Line label="إيرادات الموانئ والممرات أسبوعياً" value={money(assets.port)} tone={colors.success} />
        <Line label="إيرادات الذهب والمعادن أسبوعياً" value={money(assets.mining)} tone={colors.success} />
        <Line label="صيانة المعدات أسبوعياً" value={money(upkeep)} tone={colors.destructive} />
        <Line label="الصافي أسبوعياً" value={money(income + assets.total - upkeep)} tone={colors.primary} />
      </Card>

      <SectionTitle title="الإنفاق العسكري" subtitle="نسبة من الناتج؛ فوق 3٪ يبطئ النمو" />
      <View style={ui.wrap}>
        {SPENDING.map((share) => (
          <Chip
            key={share}
            label={percent(share, Number.isInteger(share * 100) ? 0 : 1)}
            active={Math.abs(nation.milShare - share) < 0.001}
            onPress={() => campaign.apply(setMilitarySpending(world, playerId, share))}
          />
        ))}
      </View>

      <SectionTitle title="الاستثمارات" subtitle="تبقى مع الأرض: من يحتل الإقليم يحصد عوائدها" />
      {territories.map((territory) => {
        const yields = assetIncome(world, territory);
        const kinds = (['airport', 'port', 'extraction', 'mining'] as InvestmentKind[]).filter(
          (kind) =>
            (kind !== 'extraction' || OIL[territory.id] || territory.extraction > 0) &&
            (kind !== 'mining' || miningBase(territory.id) > 0),
        );
        return (
          <Card key={territory.id}>
            <View style={[ui.row, { justifyContent: 'space-between' }]}>
              <Text style={[ui.strong, { color: colors.foreground }]}>{territory.name}</Text>
              <Text style={[ui.small, { color: colors.success }]}>+{money(yields.total)} أسبوعياً</Text>
            </View>
            {territory.reserves > 0 || OIL[territory.id] ? (
              <View style={{ gap: 3 }}>
                <Text style={[ui.small, { color: colors.mutedForeground }]}>
                  احتياطي النفط {territory.reserves.toFixed(1)} مليار برميل من {OIL[territory.id]?.[1] ?? 0}
                </Text>
                <ProgressBar value={territory.reserves / Math.max(1, OIL[territory.id]?.[1] ?? 1)} color={colors.warning} />
              </View>
            ) : null}
            {kinds.map((kind) => {
              const blocker = investmentBlocker(territory, kind);
              return (
                <View key={kind} style={{ gap: 4, paddingTop: 4 }}>
                  <View style={[ui.row, { justifyContent: 'space-between' }]}>
                    <Text style={[ui.text, { color: colors.foreground, fontWeight: '700' }]}>
                      {INVESTMENT_LABELS[kind]} · {territory[kind]}/{MAX_LEVEL}
                    </Text>
                    <Button
                      compact
                      tone={blocker ? 'secondary' : 'primary'}
                      icon="arrow-up-circle-outline"
                      label={blocker ?? `تطوير · ${money(investmentCost(territory, kind))}`}
                      disabled={!!blocker || nation.treasury < investmentCost(territory, kind)}
                      onPress={() => campaign.apply(invest(world, playerId, territory.id, kind))}
                    />
                  </View>
                  <Text style={[ui.small, { color: colors.mutedForeground }]}>{KIND_HINT[kind](territory)}</Text>
                </View>
              );
            })}
          </Card>
        );
      })}
    </View>
  );
}
