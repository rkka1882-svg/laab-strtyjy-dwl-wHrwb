import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { dateLabel, nationName, placeName, say, tr, PLAYER_RESPONSE_WEEKS, UNITS, type ArmsOffer, type BattleReport, type EventKind, type World } from '@/engine';
import { BattleReportSheet } from './DeploySheet';
import { useColors } from '@/hooks/useColors';
import type { Campaign } from '@/hooks/useCampaign';
import { Button, Card, Chip, Empty, SectionTitle, ui } from './ui';
import { money } from './format';

type Filter = 'all' | 'mine' | 'operations' | 'repairs' | Exclude<EventKind, 'system'>;
const FILTERS: { key: Filter; label: () => string }[] = [
  { key: 'all', label: () => tr('الكل', 'All') },
  { key: 'mine', label: () => tr('تخصني', 'Mine') },
  { key: 'war', label: () => tr('الحروب', 'Wars') },
  { key: 'operations', label: () => tr('العمليات', 'Operations') },
  { key: 'market', label: () => tr('صفقات السلاح', 'Arms deals') },
  { key: 'repairs', label: () => tr('التعويضات', 'Compensation') },
  { key: 'diplomacy', label: () => tr('دبلوماسية', 'Diplomacy') },
  { key: 'research', label: () => tr('تقنية', 'Tech') },
  { key: 'economy', label: () => tr('اقتصاد', 'Economy') },
];
/** Rows drawn at first: the log keeps 300 events and drawing all of them stalls a phone. */
const EVENT_PAGE = 40;

export function ChronicleTab({ world, campaign }: { world: World; campaign: Campaign }) {
  const colors = useColors();
  const [filter, setFilterState] = useState<Filter>('mine');
  const [eventLimit, setEventLimit] = useState(EVENT_PAGE);
  const setFilter = (next: Filter) => {
    setFilterState(next);
    setEventLimit(EVENT_PAGE);
  };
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
  const showsEvents = filter !== 'operations' && filter !== 'repairs';
  const matching = showsEvents
    ? world.events.filter((event) => {
      if (filter === 'all') return true;
      if (filter === 'mine') return event.kind === 'system' || event.actors.includes(world.playerId ?? '');
      return event.kind === filter;
    })
    : [];
  const events = matching.slice(0, eventLimit);
  const activeOperations = operations.filter((op) => op.status === 'active').length;
  const pendingClaims = world.repairClaims.filter((claim) => claim.status === 'pending' && claim.recipientId === world.playerId).length;
  const claims = world.repairClaims.filter(
    (claim) => claim.payerId === world.playerId || claim.recipientId === world.playerId,
  );
  // Pending orders waiting on the player's answer as the seller: surface them on the matching
  // chronicle row so the deal can be approved straight from the log, like the market tab does.
  const offerByEvent = new Map<number, ArmsOffer>();
  if (world.playerId) {
    const pool = world.offers.filter((offer) => offer.status === 'pending' && offer.sellerId === world.playerId);
    events.forEach((event, index) => {
      if (event.kind !== 'market') return;
      const at = pool.findIndex(
        (offer) =>
          offer.createdTick === event.tick &&
          event.actors.includes(offer.buyerId) &&
          event.actors.includes(offer.sellerId) &&
          (event.text.includes('طلبت') || event.text.includes('ordered')) &&
          (event.text.includes(UNITS[offer.unitId].name) || event.text.includes(UNITS[offer.unitId].nameEn)),
      );
      if (at >= 0) {
        offerByEvent.set(index, pool[at]);
        pool.splice(at, 1);
      }
    });
  }

  const badge = (key: Filter) => (key === 'operations' && activeOperations ? ` (${activeOperations})` : key === 'repairs' && pendingClaims ? ` (${pendingClaims})` : '');

  return (
    <View style={ui.gap}>
      <View style={ui.wrap}>
        {FILTERS.map((item) => (
          <Chip key={item.key} label={`${item.label()}${badge(item.key)}`} active={filter === item.key} onPress={() => setFilter(item.key)} />
        ))}
      </View>
      {filter === 'operations' && !operations.length ? (
        <Empty icon="flag-outline" title={tr('لا عمليات عسكرية بعد', 'No military operations yet')} subtitle={tr('ستظهر هنا هجماتك والهجمات عليك وتقاريرها.', 'Your attacks, attacks on you and their reports appear here.')} />
      ) : null}
      {filter === 'operations' && operations.length ? (
        <>
          <SectionTitle title={tr('العمليات العسكرية وتقاريرها', 'Military operations & reports')} subtitle={tr('الاشتباكات مستمرة حسب زمن اللعبة. لا يُعلن النصر إلا عند الحسم.', 'Fighting runs on game time. Victory is declared only when decided.')} />
          {operations.slice(0, operationLimit).map((op) => (
            <Card key={op.id}>
              <Text style={[ui.strong, { color: op.status === 'active' ? colors.warning : colors.foreground }]}>
                {placeName(world, op.territoryId)} · {op.status === 'active' ? tr('اشتباك مستمر', 'Ongoing fighting') : op.status === 'cancelled' ? tr('عملية متوقفة', 'Operation stopped') : tr('انتهت العملية', 'Operation over')}
              </Text>
              <Text style={[ui.small, { color: colors.mutedForeground }]}>
                {tr(`المدة: ${(op.finishedTick ?? world.tick) - op.startedTick} أسبوعاً · التقدير الأولي: ${op.estimatedWeeks} أسبوعاً`, `Duration: ${(op.finishedTick ?? world.tick) - op.startedTick} weeks · first estimate: ${op.estimatedWeeks} weeks`)}
              </Text>
              {op.reason ? <Text style={[ui.text, { color: colors.foreground }]}>{say(op.reason)}</Text> : null}
              {op.status === 'active' && op.attackerId === world.playerId ? (
                <Button label={tr('سحب القوات الباقية', 'Withdraw remaining troops')} tone="secondary" onPress={() => campaign.act('withdrawOperation', op.id)} />
              ) : null}
              {op.report && op.status !== 'active' ? <Button label={tr('عرض تقرير العملية والخسائر', 'View operation report & losses')} tone="secondary" onPress={() => setOperationReport(op.report!)} /> : null}
            </Card>
          ))}
          {operations.length > operationLimit ? <Button label={tr('عرض عمليات وتقارير أقدم', 'Show older operations')} tone="secondary" onPress={() => setOperationLimit((limit) => limit + 12)} /> : null}
        </>
      ) : null}
      <BattleReportSheet world={world} report={operationReport} onClose={() => setOperationReport(null)} />
      {filter === 'repairs' && !claims.length ? (
        <Empty icon="construct-outline" title={tr('لا مطالبات تعويض', 'No compensation claims')} subtitle={tr('مطالبات الخسائر وقرارات دفعها تُحفظ هنا.', 'Damage claims and payment decisions are kept here.')} />
      ) : null}
      {filter === 'repairs' && claims.length ? (
        <>
          <SectionTitle title={tr('ملف التعويضات والإصلاح', 'Compensation & repairs')} subtitle={tr('مطالبات الخسائر وقرارات دفعها محفوظة هنا.', 'Damage claims and payment decisions are kept here.')} />
          {claims.slice(0, claimLimit).map((claim) => (
            <Card key={claim.id}>
              <Text style={[ui.strong, { color: colors.foreground }]}>
                {claim.recipientId === world.playerId ? tr('تعويض وارد من', 'Compensation from') : tr('تعويض إلى', 'Compensation to')}{' '}
                {nationName(world, claim.recipientId === world.playerId ? claim.payerId : claim.recipientId)}
              </Text>
              <Text style={[ui.small, { color: colors.mutedForeground }]}>
                {world.territories[claim.territoryId] ? placeName(world, claim.territoryId) : tr('إقليم', 'Territory')} · {money(claim.amount)} · {dateLabel(claim.createdTick)}
              </Text>
              <Text style={[ui.small, { color: claim.status === 'paid' ? colors.success : claim.status === 'pending' ? colors.warning : colors.destructive }]}>
                {claim.status === 'paid' ? tr('دُفع التعويض وأُعيد إصلاح الخسائر', 'Paid; the damage was repaired') : claim.status === 'pending' ? tr('بانتظار قرار الدولة المتضررة', 'Awaiting the injured nation\'s decision') : tr('رُفض العرض؛ ويبقى المبلغ مستحقاً عند السلام', 'Rejected; the amount stays owed at peace')}
              </Text>
              {claim.status === 'pending' && claim.recipientId === world.playerId ? (
                <View style={ui.wrap}>
                  <Button compact tone="success" icon="checkmark" label={tr(`قبول واستلام ${money(claim.amount)}`, `Accept ${money(claim.amount)}`)} onPress={() => campaign.act('answerRepairClaim', claim.id, true)} />
                  <Button compact tone="danger" icon="close" label={tr('رفض التعويض', 'Reject')} onPress={() => campaign.act('answerRepairClaim', claim.id, false)} />
                </View>
              ) : null}
            </Card>
          ))}
          {claims.length > claimLimit ? (
            <Button compact tone="secondary" icon="chevron-down" label={tr(`عرض ${Math.min(20, claims.length - claimLimit)} مطالبات أقدم`, `Show ${Math.min(20, claims.length - claimLimit)} older claims`)} onPress={() => setClaimLimit((limit) => limit + 20)} />
          ) : null}
        </>
      ) : null}
      {!showsEvents ? null : events.length ? (
        events.map((event, index) => {
          const offer = offerByEvent.get(index);
          return (
            <View key={`${event.tick}-${index}`} style={styles.row}>
              <View style={styles.rail}>
                <View style={[styles.dot, { backgroundColor: tone[event.kind] }]} />
                {index < events.length - 1 ? <View style={[styles.line, { backgroundColor: colors.border }]} /> : null}
              </View>
              <View style={[styles.card, { backgroundColor: colors.card }]}>
                <View style={[ui.row, { justifyContent: 'space-between' }]}>
                  <View style={ui.row}>
                    {offer ? <Ionicons name="cart-outline" size={11} color={tone[event.kind]} /> : null}
                    <Text style={[styles.date, { color: tone[event.kind] }]}>{dateLabel(event.tick)}</Text>
                  </View>
                  {offer ? (
                    <Text style={[ui.small, { color: colors.warning }]}>
                      {tr(
                        `بانتظار ردّك — يُلغى تلقائياً بعد ${PLAYER_RESPONSE_WEEKS - (world.tick - offer.createdTick)} أسابيع`,
                        `Awaiting your reply — auto-cancels in ${PLAYER_RESPONSE_WEEKS - (world.tick - offer.createdTick)} weeks`,
                      )}
                    </Text>
                  ) : null}
                </View>
                <Text style={[ui.text, { color: colors.foreground }]}>{say(event.text)}</Text>
                {offer ? (
                  <View style={ui.wrap}>
                    <Button compact tone="success" icon="checkmark" label={tr(`قبول واستلام ${money(offer.total)}`, `Accept ${money(offer.total)}`)} onPress={() => campaign.act('respondToOffer', offer.id, true)} />
                    <Button compact tone="danger" icon="close" label={tr('رفض وإعادة المبلغ', 'Decline & refund')} onPress={() => campaign.act('respondToOffer', offer.id, false)} />
                  </View>
                ) : null}
              </View>
            </View>
          );
        })
      ) : (
        <Empty icon="time-outline" title={tr('لا أحداث بعد', 'No events yet')} subtitle={tr('سيظهر هنا سجل قراراتك وأحداث العالم.', 'Your decisions and world events will appear here.')} />
      )}
      {showsEvents && matching.length > eventLimit ? (
        <Button compact tone="secondary" icon="chevron-down" label={tr(`عرض أحداث أقدم (${matching.length - eventLimit})`, `Show older events (${matching.length - eventLimit})`)} onPress={() => setEventLimit((limit) => limit + EVENT_PAGE)} />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 10 },
  rail: { width: 12, alignItems: 'center' },
  dot: { width: 8, height: 8, borderRadius: 4, marginTop: 14 },
  line: { flex: 1, width: 1, marginTop: 4 },
  card: { flex: 1, borderRadius: 12, padding: 10, marginBottom: 6 },
  date: { fontSize: 9, fontWeight: '800', textAlign: 'auto', marginBottom: 3 },
});
