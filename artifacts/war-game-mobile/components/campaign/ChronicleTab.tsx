import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { answerRepairClaim, dateLabel, nationName, withdrawOperation, type BattleReport, type EventKind, type World } from '@/engine';
import { BattleReportSheet } from './DeploySheet';
import { useColors } from '@/hooks/useColors';
import type { Campaign } from '@/hooks/useCampaign';
import { Button, Card, Chip, Empty, SectionTitle, ui } from './ui';
import { money } from './format';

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

export function ChronicleTab({ world, campaign }: { world: World; campaign: Campaign }) {
  const colors = useColors();
  const [filter, setFilter] = useState<Filter>('mine');
  const [claimLimit, setClaimLimit] = useState(20);
  const [operationLimit, setOperationLimit] = useState(12);
  const [operationReport, setOperationReport] = useState<BattleReport | null>(null);
  const operations = world.operations.filter((op) => op.attackerId === world.playerId || op.defenderId === world.playerId);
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
  const claims = world.repairClaims.filter(
    (claim) => claim.payerId === world.playerId || claim.recipientId === world.playerId,
  );

  return (
    <View style={ui.gap}>
      {operations.length ? (
        <>
          <SectionTitle title="العمليات العسكرية وتقاريرها" subtitle="الاشتباكات مستمرة حسب زمن اللعبة. لا يُعلن النصر إلا عند الحسم." />
          {operations.slice(0, operationLimit).map((op) => (
            <Card key={op.id}>
              <Text style={[ui.strong, { color: op.status === 'active' ? colors.warning : colors.foreground }]}>
                {world.territories[op.territoryId]?.name} · {op.status === 'active' ? 'اشتباك مستمر' : op.status === 'cancelled' ? 'عملية متوقفة' : 'انتهت العملية'}
              </Text>
              <Text style={[ui.small, { color: colors.mutedForeground }]}>
                المدة: {(op.finishedTick ?? world.tick) - op.startedTick} أسبوعاً · التقدير الأولي: {op.estimatedWeeks} أسبوعاً
              </Text>
              {op.reason ? <Text style={[ui.text, { color: colors.foreground }]}>{op.reason}</Text> : null}
              {op.status === 'active' && op.attackerId === world.playerId ? (
                <Button label="سحب القوات الباقية" tone="secondary" onPress={() => campaign.apply(withdrawOperation(world, op.id))} />
              ) : null}
              {op.report && op.status !== 'active' ? <Button label="عرض تقرير العملية والخسائر" tone="secondary" onPress={() => setOperationReport(op.report!)} /> : null}
            </Card>
          ))}
          {operations.length > operationLimit ? <Button label="عرض عمليات وتقارير أقدم" tone="secondary" onPress={() => setOperationLimit((limit) => limit + 12)} /> : null}
        </>
      ) : null}
      <BattleReportSheet world={world} report={operationReport} onClose={() => setOperationReport(null)} />
      {claims.length ? (
        <>
          <SectionTitle title="ملف التعويضات والإصلاح" subtitle="مطالبات الخسائر وقرارات دفعها محفوظة هنا." />
          {claims.slice(0, claimLimit).map((claim) => (
            <Card key={claim.id}>
              <Text style={[ui.strong, { color: colors.foreground }]}>
                {claim.recipientId === world.playerId ? 'تعويض وارد من' : 'تعويض إلى'}{' '}
                {nationName(world, claim.recipientId === world.playerId ? claim.payerId : claim.recipientId)}
              </Text>
              <Text style={[ui.small, { color: colors.mutedForeground }]}>
                {world.territories[claim.territoryId]?.name ?? 'إقليم'} · {money(claim.amount)} · {dateLabel(claim.createdTick)}
              </Text>
              <Text style={[ui.small, { color: claim.status === 'paid' ? colors.success : claim.status === 'pending' ? colors.warning : colors.destructive }]}>
                {claim.status === 'paid' ? 'دُفع التعويض وأُعيد إصلاح الخسائر' : claim.status === 'pending' ? 'بانتظار قرار الدولة المتضررة' : 'رُفض العرض؛ ويبقى المبلغ مستحقاً عند السلام'}
              </Text>
              {claim.status === 'pending' && claim.recipientId === world.playerId ? (
                <View style={ui.wrap}>
                  <Button compact tone="success" icon="checkmark" label={`قبول واستلام ${money(claim.amount)}`} onPress={() => campaign.apply(answerRepairClaim(world, claim.id, true))} />
                  <Button compact tone="danger" icon="close" label="رفض التعويض" onPress={() => campaign.apply(answerRepairClaim(world, claim.id, false))} />
                </View>
              ) : null}
            </Card>
          ))}
          {claims.length > claimLimit ? (
            <Button compact tone="secondary" icon="chevron-down" label={`عرض ${Math.min(20, claims.length - claimLimit)} مطالبات أقدم`} onPress={() => setClaimLimit((limit) => limit + 20)} />
          ) : null}
        </>
      ) : null}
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
