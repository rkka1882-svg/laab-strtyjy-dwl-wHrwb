import { Text, View } from 'react-native';
import {
  VICTORY_SHARE,
  alliancesOf,
  answerPeace,
  answerRepairClaim,
  dateLabel,
  joinBloc,
  leaveAlliance,
  MOBILIZATION_WEEKS,
  mobilizationBlocker,
  mobilizationSize,
  mobilize,
  nationName,
  powerStandings,
  proposePeace,
  peaceReparations,
  type World,
} from '@/engine';
import { useColors } from '@/hooks/useColors';
import type { Campaign } from '@/hooks/useCampaign';
import { count, money, percent, power } from './format';
import { Button, Card, Chip, Empty, Line, ProgressBar, SectionTitle, ui } from './ui';

const DIFFICULTY_LABEL = { easy: 'سهل', normal: 'متوسط', hard: 'صعب' };

export function WorldTab({ campaign, world, onExit }: { campaign: Campaign; world: World; onExit: () => void }) {
  const colors = useColors();
  const playerId = world.playerId!;
  const standings = powerStandings(world);
  const mine = standings.find((row) => row.id === playerId);
  const leader = standings[0];
  const myWars = world.wars.filter((war) => war.a === playerId || war.b === playerId);
  const otherWars = world.wars.filter((war) => war.a !== playerId && war.b !== playerId);
  const proposals = world.proposals.filter((p) => p.toId === playerId);
  const repairClaims = world.repairClaims.filter((claim) => claim.recipientId === playerId && claim.status === 'pending');
  const myAlliances = alliancesOf(world, playerId);
  const blocs = world.alliances.filter((a) => a.kind === 'bloc' && !a.members.includes(playerId));

  return (
    <View style={ui.gap}>
      <SectionTitle title="سباق الهيمنة" subtitle="تفوز الدولة التي تبلغ 60٪ من القوة العالمية (نصفها اقتصاد ونصفها قوة عسكرية)" />
      <Card>
        <Line label="حصتك من قوة العالم" value={mine ? percent(mine.share) : '0٪'} tone={colors.primary} />
        <ProgressBar value={(mine?.share ?? 0) / VICTORY_SHARE} />
        <Text style={[ui.small, { color: colors.mutedForeground }]}>
          المتصدر: {nationName(world, leader.id)} بـ {percent(leader.share)} · الهدف {percent(VICTORY_SHARE, 0)}
        </Text>
        {standings.slice(0, 10).map((row, index) => (
          <View key={row.id} style={{ gap: 4, paddingTop: 6 }}>
            <View style={[ui.row, { justifyContent: 'space-between' }]}>
              <Text style={[ui.text, { color: row.id === playerId ? colors.primary : colors.foreground, fontWeight: '700' }]}>
                {index + 1}. {nationName(world, row.id)}
              </Text>
              <Text style={[ui.small, { color: colors.mutedForeground }]}>
                {money(row.gdp)} · عسكري {power(row.military)} · {percent(row.share)}
              </Text>
            </View>
            <ProgressBar value={row.share / VICTORY_SHARE} color={row.id === playerId ? colors.primary : colors.accentForeground} />
          </View>
        ))}
      </Card>

      {proposals.length ? (
        <>
          <SectionTitle title="عروض سلام" />
          {proposals.map((proposal) => (
            <Card key={proposal.id}>
              <Text style={[ui.text, { color: colors.foreground }]}>
                {nationName(world, proposal.fromId)} تعرض إنهاء الحرب ({dateLabel(proposal.createdTick)}).
              </Text>
              {peaceReparations(world, proposal.fromId, proposal.toId) > 0 ? (
                <Text style={[ui.small, { color: colors.warning }]}>
                  يتطلب السلام دفع تعويضات قدرها {money(peaceReparations(world, proposal.fromId, proposal.toId))}.
                </Text>
              ) : null}
              <View style={ui.wrap}>
                <Button
                  compact tone="success" icon="leaf-outline"
                  label="قبول السلام ودفع التعويضات"
                  disabled={(world.wars.find((war) => (war.a === proposal.fromId && war.b === proposal.toId) || (war.a === proposal.toId && war.b === proposal.fromId))?.initiatorId ?? proposal.fromId) === playerId
                    && world.nations[playerId].treasury < peaceReparations(world, proposal.fromId, proposal.toId)}
                  onPress={() => campaign.apply(answerPeace(world, proposal.id, true))}
                />
                <Button compact tone="danger" icon="flame-outline" label="مواصلة الحرب" onPress={() => campaign.apply(answerPeace(world, proposal.id, false))} />
              </View>
            </Card>
          ))}
        </>
      ) : null}

      {repairClaims.length ? (
        <>
          <SectionTitle title="رسائل تعويض أضرار الحرب" subtitle="اقبل عرض التعويض ليُحوّل المبلغ وتُعاد بناء الأضرار التي ما زالت تحت سيطرتك." />
          {repairClaims.slice(0, 8).map((claim) => (
            <Card key={claim.id}>
              <Text style={[ui.strong, { color: colors.foreground }]}>
                {nationName(world, claim.payerId)} تعرض تعويض خسائر {world.territories[claim.territoryId]?.name ?? 'الإقليم'}.
              </Text>
              <Text style={[ui.small, { color: colors.mutedForeground }]}>
                مبلغ التعويض: {money(claim.amount)} · يشمل إصلاح {money(claim.gdpDamage)} من الضرر الاقتصادي
                {Object.values(claim.assets).some((levels) => (levels ?? 0) > 0) ? ' وإعادة مستويات المنشآت المتضررة' : ''}.
              </Text>
              <View style={ui.wrap}>
                <Button compact tone="success" icon="checkmark" label={`قبول واستلام ${money(claim.amount)}`} onPress={() => campaign.apply(answerRepairClaim(world, claim.id, true))} />
                <Button compact tone="danger" icon="close" label="رفض العرض" onPress={() => campaign.apply(answerRepairClaim(world, claim.id, false))} />
              </View>
            </Card>
          ))}
          {repairClaims.length > 8 ? (
            <Text style={[ui.small, { color: colors.mutedForeground }]}>
              توجد {repairClaims.length - 8} رسائل أخرى؛ جميعها محفوظة في السجل.
            </Text>
          ) : null}
        </>
      ) : null}

      <SectionTitle title="حروبك" />
      {myWars.length ? (
        <Card>
          <Text style={[ui.strong, { color: colors.foreground }]}>التعبئة العامة</Text>
          <Text style={[ui.small, { color: colors.mutedForeground }]}>
            تجنيد إجباري لنحو {count(mobilizationSize(world, world.nations[playerId]))} مواطن فوراً للدفع بهم إلى الجبهة. يتباطأ الاقتصاد {MOBILIZATION_WEEKS} أسبوعاً، ومرة واحدة كل سنة.
          </Text>
          <Button
            tone="danger"
            icon="megaphone-outline"
            label={mobilizationBlocker(world, world.nations[playerId]) ?? 'إعلان التعبئة العامة'}
            disabled={!!mobilizationBlocker(world, world.nations[playerId])}
            onPress={() => campaign.apply(mobilize(world, playerId))}
          />
        </Card>
      ) : null}
      {myWars.length ? (
        myWars.map((war) => {
          const enemy = war.a === playerId ? war.b : war.a;
          const due = peaceReparations(world, playerId, enemy);
          const initiator = war.initiatorId ?? war.a;
          const mustPay = initiator === playerId;
          const canAfford = world.nations[playerId].treasury >= due;
          return (
            <Card key={`${war.a}-${war.b}`}>
              <View style={[ui.row, { justifyContent: 'space-between' }]}>
                <Text style={[ui.strong, { color: colors.destructive }]}>ضد {nationName(world, enemy)}</Text>
                <Button compact tone="success" icon="leaf-outline"
                  label={mustPay && due > 0 ? `سلام · دفع ${money(due)}` : 'عرض سلام'}
                  disabled={mustPay && due > 0 && !canAfford}
                  onPress={() => campaign.apply(proposePeace(world, playerId, enemy))}
                />
              </View>
              <Text style={[ui.small, { color: colors.mutedForeground }]}>منذ {dateLabel(war.startTick)} · {world.tick - war.startTick} أسبوع</Text>
              {due > 0 ? (
                <Text style={[ui.small, { color: mustPay && !canAfford ? colors.destructive : colors.warning }]}>
                  {mustPay
                    ? `تعويض السلام المطلوب للطرف المتضرر: ${money(due)}${canAfford ? '' : ' · الخزينة لا تكفي بعد'}`
                    : `${nationName(world, initiator)} تدفع ${money(due)} تعويضات عند إبرام السلام.`}
                </Text>
              ) : null}
            </Card>
          );
        })
      ) : (
        <Empty icon="shield-checkmark-outline" title="لا حروب مع دولتك" />
      )}

      <SectionTitle title="تحالفاتك" subtitle="الحلفاء يرسلون دعماً جوياً عند مهاجمتك، وقوات برية إن جاوروا الجبهة" />
      {myAlliances.length ? (
        myAlliances.map((alliance) => (
          <Card key={alliance.id}>
            <View style={[ui.row, { justifyContent: 'space-between' }]}>
              <Text style={[ui.strong, { color: colors.success }]}>{alliance.name}</Text>
              <Button compact tone="secondary" label="انسحاب" onPress={() => campaign.apply(leaveAlliance(world, playerId, alliance.id))} />
            </View>
            <Text style={[ui.small, { color: colors.mutedForeground }]}>
              {alliance.members.filter((id) => id !== playerId).map((id) => nationName(world, id)).join('، ')}
            </Text>
          </Card>
        ))
      ) : (
        <Empty icon="people-outline" title="بلا تحالفات" subtitle="اقترح تحالفاً من بطاقة أي دولة على الخريطة." />
      )}
      {blocs.map((bloc) => (
        <Card key={bloc.id}>
          <View style={[ui.row, { justifyContent: 'space-between' }]}>
            <Text style={[ui.strong, { color: colors.foreground }]}>{bloc.name}</Text>
            <Button compact tone="success" label="طلب الانضمام" onPress={() => campaign.apply(joinBloc(world, playerId, bloc.id))} />
          </View>
          <Text style={[ui.small, { color: colors.mutedForeground }]}>{bloc.members.length} دولة عضو</Text>
        </Card>
      ))}

      <SectionTitle title="صراعات العالم" />
      {otherWars.length ? (
        <Card>
          {otherWars.map((war) => (
            <Line key={`${war.a}-${war.b}`} label={`${nationName(world, war.a)} ضد ${nationName(world, war.b)}`} value={`${world.tick - war.startTick} أسبوع`} tone={colors.destructive} />
          ))}
        </Card>
      ) : (
        <Empty icon="globe-outline" title="العالم في سلام حالياً" />
      )}

      <SectionTitle title="إعدادات الحملة" />
      <Card>
        <Text style={[ui.small, { color: colors.mutedForeground }]}>
          الوقت الحقيقي: يتقدم العالم أسبوعاً كل 15 دقيقة حتى والتطبيق مغلق (حتى يوم كامل من الغياب). اليدوي: تتقدم بنفسك.
        </Text>
        <View style={ui.wrap}>
          <Chip label="وقت حقيقي" active={world.clock === 'realtime'} onPress={() => campaign.setClock('realtime')} />
          <Chip label="يدوي" active={world.clock === 'manual'} onPress={() => campaign.setClock('manual')} />
        </View>
        <Line label="مستوى الصعوبة" value={DIFFICULTY_LABEL[world.difficulty]} />
        <Button tone="secondary" icon="home-outline" label="القائمة الرئيسية" onPress={onExit} />
      </Card>
    </View>
  );
}
