import { useState } from 'react';
import { Text, View } from 'react-native';
import {
  VICTORY_SHARE,
  alliancesOf,
  dateLabel,
  MOBILIZATION_WEEKS,
  mobilizationBlocker,
  mobilizationSize,
  nationName,
  powerStandings,
  peaceReparations,
  type World,
  labels,
  placeName,
  say,
  tr,
} from '@/engine';
import { useColors } from '@/hooks/useColors';
import type { Campaign } from '@/hooks/useCampaign';
import { count, money, percent, power, proposalTitle } from './format';
import { Button, Card, Chip, Empty, Line, ProgressBar, SectionTitle, ui } from './ui';

const DIFFICULTY_LABEL = labels({ easy: ['سهل', 'Easy'], normal: ['متوسط', 'Normal'], hard: ['صعب', 'Hard'] });

export function WorldTab({ campaign, world, onExit }: { campaign: Campaign; world: World; onExit: () => void }) {
  const colors = useColors();
  const playerId = world.playerId!;
  const [surrenderTo, setSurrenderTo] = useState<string | null>(null);
  const standings = powerStandings(world);
  const mine = standings.find((row) => row.id === playerId);
  const leader = standings[0];
  const myWars = world.wars.filter((war) => war.a === playerId || war.b === playerId);
  const otherWars = world.wars.filter((war) => war.a !== playerId && war.b !== playerId);
  const proposals = world.proposals.filter((p) => p.toId === playerId);
  const [leaving, setLeaving] = useState(false);
  const { online } = campaign;
  const repairClaims = world.repairClaims.filter((claim) => claim.recipientId === playerId && claim.status === 'pending');
  const myAlliances = alliancesOf(world, playerId);
  const blocs = world.alliances.filter((a) => a.kind === 'bloc' && !a.members.includes(playerId));

  return (
    <View style={ui.gap}>
      <SectionTitle title={tr('سباق الهيمنة', 'Race for dominance')} subtitle={tr('تفوز الدولة التي تبلغ 60٪ من القوة العالمية (نصفها اقتصاد ونصفها قوة عسكرية)', 'The first nation to hold 60% of world power wins (half economy, half military)')} />
      <Card>
        <Line label={tr('حصتك من قوة العالم', 'Your share of world power')} value={mine ? percent(mine.share) : percent(0)} tone={colors.primary} />
        <ProgressBar value={(mine?.share ?? 0) / VICTORY_SHARE} />
        <Text style={[ui.small, { color: colors.mutedForeground }]}>
          {tr(`المتصدر: ${nationName(world, leader.id)} بـ ${percent(leader.share)} · الهدف ${percent(VICTORY_SHARE, 0)}`, `Leader: ${nationName(world, leader.id)} at ${percent(leader.share)} · goal ${percent(VICTORY_SHARE, 0)}`)}
        </Text>
        {standings.slice(0, 10).map((row, index) => (
          <View key={row.id} style={{ gap: 4, paddingTop: 6 }}>
            <View style={[ui.row, { justifyContent: 'space-between' }]}>
              <Text style={[ui.text, { color: row.id === playerId ? colors.primary : colors.foreground, fontWeight: '700' }]}>
                {index + 1}. {nationName(world, row.id)}
              </Text>
              <Text style={[ui.small, { color: colors.mutedForeground }]}>
                {money(row.gdp)} · {tr('عسكري', 'military')} {power(row.military)} · {percent(row.share)}
              </Text>
            </View>
            <ProgressBar value={row.share / VICTORY_SHARE} color={row.id === playerId ? colors.primary : colors.accentForeground} />
          </View>
        ))}
      </Card>

      {proposals.length ? (
        <>
          <SectionTitle title={tr('عروض بانتظار ردك', 'Offers awaiting your answer')} />
          {proposals.map((proposal) => proposal.kind !== 'peace' ? (
            <Card key={proposal.id}>
              <Text style={[ui.text, { color: colors.foreground }]}>{proposalTitle(world, proposal)} ({dateLabel(proposal.createdTick)}).</Text>
              <View style={ui.wrap}>
                <Button compact tone="success" icon="checkmark" label={tr('قبول', 'Accept')} onPress={() => campaign.act('answerPeace', proposal.id, true)} />
                <Button compact tone="danger" icon="close" label={tr('رفض', 'Decline')} onPress={() => campaign.act('answerPeace', proposal.id, false)} />
              </View>
            </Card>
          ) : (
            <Card key={proposal.id}>
              <Text style={[ui.text, { color: colors.foreground }]}>
                {tr(`${nationName(world, proposal.fromId)} تعرض إنهاء الحرب (${dateLabel(proposal.createdTick)}).`, `${nationName(world, proposal.fromId)} offers to end the war (${dateLabel(proposal.createdTick)}).`)}
              </Text>
              {peaceReparations(world, proposal.fromId, proposal.toId) > 0 ? (
                <Text style={[ui.small, { color: colors.warning }]}>
                  {tr(`يتطلب السلام دفع تعويضات قدرها ${money(peaceReparations(world, proposal.fromId, proposal.toId))}.`, `Peace requires paying ${money(peaceReparations(world, proposal.fromId, proposal.toId))} in compensation.`)}
                </Text>
              ) : null}
              <View style={ui.wrap}>
                <Button
                  compact tone="success" icon="leaf-outline"
                  label={tr('قبول السلام ودفع التعويضات', 'Accept peace & pay')}
                  disabled={(world.wars.find((war) => (war.a === proposal.fromId && war.b === proposal.toId) || (war.a === proposal.toId && war.b === proposal.fromId))?.initiatorId ?? proposal.fromId) === playerId
                    && world.nations[playerId].treasury < peaceReparations(world, proposal.fromId, proposal.toId)}
                  onPress={() => campaign.act('answerPeace', proposal.id, true)}
                />
                <Button compact tone="danger" icon="flame-outline" label={tr('مواصلة الحرب', 'Fight on')} onPress={() => campaign.act('answerPeace', proposal.id, false)} />
              </View>
            </Card>
          ))}
        </>
      ) : null}

      {repairClaims.length ? (
        <>
          <SectionTitle title={tr('رسائل تعويض أضرار الحرب', 'War damage compensation')} subtitle={tr('اقبل عرض التعويض ليُحوّل المبلغ وتُعاد بناء الأضرار التي ما زالت تحت سيطرتك.', 'Accept to receive the money and rebuild damage on land you still hold.')} />
          {repairClaims.slice(0, 8).map((claim) => (
            <Card key={claim.id}>
              <Text style={[ui.strong, { color: colors.foreground }]}>
                {tr(`${nationName(world, claim.payerId)} تعرض تعويض خسائر ${world.territories[claim.territoryId] ? placeName(world, claim.territoryId) : 'الإقليم'}.`, `${nationName(world, claim.payerId)} offers compensation for damage in ${world.territories[claim.territoryId] ? placeName(world, claim.territoryId) : 'the territory'}.`)}
              </Text>
              <Text style={[ui.small, { color: colors.mutedForeground }]}>
                {tr(`مبلغ التعويض: ${money(claim.amount)} · يشمل إصلاح ${money(claim.gdpDamage)} من الضرر الاقتصادي`, `Amount: ${money(claim.amount)} · repairs ${money(claim.gdpDamage)} of economic damage`)}
                {Object.values(claim.assets).some((levels) => (levels ?? 0) > 0) ? tr(' وإعادة مستويات المنشآت المتضررة', ' and restores damaged facility levels') : ''}.
              </Text>
              <View style={ui.wrap}>
                <Button compact tone="success" icon="checkmark" label={tr(`قبول واستلام ${money(claim.amount)}`, `Accept ${money(claim.amount)}`)} onPress={() => campaign.act('answerRepairClaim', claim.id, true)} />
                <Button compact tone="danger" icon="close" label={tr('رفض العرض', 'Reject')} onPress={() => campaign.act('answerRepairClaim', claim.id, false)} />
              </View>
            </Card>
          ))}
          {repairClaims.length > 8 ? (
            <Text style={[ui.small, { color: colors.mutedForeground }]}>
              {tr(`توجد ${repairClaims.length - 8} رسائل أخرى؛ جميعها محفوظة في السجل.`, `${repairClaims.length - 8} more messages; all are kept in the log.`)}
            </Text>
          ) : null}
        </>
      ) : null}

      <SectionTitle title={tr('حروبك', 'Your wars')} />
      {myWars.length ? (
        <Card>
          <Text style={[ui.strong, { color: colors.foreground }]}>{tr('التعبئة العامة', 'General mobilization')}</Text>
          <Text style={[ui.small, { color: colors.mutedForeground }]}>
            {tr(`تجنيد إجباري لنحو ${count(mobilizationSize(world, world.nations[playerId]))} مواطن فوراً للدفع بهم إلى الجبهة. يتباطأ الاقتصاد ${MOBILIZATION_WEEKS} أسبوعاً، ومرة واحدة كل سنة.`, `Conscript about ${count(mobilizationSize(world, world.nations[playerId]))} citizens at once for the front. The economy slows for ${MOBILIZATION_WEEKS} weeks; once a year.`)}
          </Text>
          <Button
            tone="danger"
            icon="megaphone-outline"
            label={mobilizationBlocker(world, world.nations[playerId]) ?? tr('إعلان التعبئة العامة', 'Declare general mobilization')}
            disabled={!!mobilizationBlocker(world, world.nations[playerId])}
            onPress={() => campaign.act('mobilize')}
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
                <Text style={[ui.strong, { color: colors.destructive }]}>{tr(`ضد ${nationName(world, enemy)}`, `vs ${nationName(world, enemy)}`)}</Text>
                <View style={ui.wrap}>
                  <Button compact tone="success" icon="leaf-outline"
                    label={mustPay && due > 0 ? tr(`سلام · دفع ${money(due)}`, `Peace · pay ${money(due)}`) : tr('عرض سلام', 'Offer peace')}
                    disabled={mustPay && due > 0 && !canAfford}
                    onPress={() => campaign.act('proposePeace', enemy)}
                  />
                  <Button
                    compact
                    tone="danger"
                    icon="flag-outline"
                    label={surrenderTo === enemy ? tr('تأكيد الاستسلام', 'Confirm surrender') : tr('استسلام غير مشروط', 'Unconditional surrender')}
                    onPress={() => {
                      if (surrenderTo !== enemy) {
                        setSurrenderTo(enemy);
                        return;
                      }
                      setSurrenderTo(null);
                      campaign.act('surrender', enemy);
                    }}
                  />
                </View>
              </View>
              {surrenderTo === enemy ? (
                <Text style={[ui.small, { color: colors.destructive }]}>
                  {tr(`استسلام فوري: تدفع ${money(Math.round(world.nations[playerId].treasury * 0.5))} غنيمة حرب (نصف خزينتك)، وتُسقط جميع مطالبات التعويض المتبادلة، وتنتهي الحرب دون شروط. اضغط مرة أخرى للتأكيد.`, `Immediate surrender: you pay ${money(Math.round(world.nations[playerId].treasury * 0.5))} in spoils (half your treasury), all mutual claims are dropped and the war ends unconditionally. Tap again to confirm.`)}
                </Text>
              ) : null}
              <Text style={[ui.small, { color: colors.mutedForeground }]}>{tr(`منذ ${dateLabel(war.startTick)} · ${world.tick - war.startTick} أسبوع`, `Since ${dateLabel(war.startTick)} · ${world.tick - war.startTick} wk`)}</Text>
              {due > 0 ? (
                <Text style={[ui.small, { color: mustPay && !canAfford ? colors.destructive : colors.warning }]}>
                  {mustPay
                    ? tr(`تعويض السلام المطلوب للطرف المتضرر: ${money(due)}${canAfford ? '' : ' · الخزينة لا تكفي بعد'}`, `Peace compensation owed to the injured side: ${money(due)}${canAfford ? '' : ' · not enough treasury yet'}`)
                    : tr(`${nationName(world, initiator)} تدفع ${money(due)} تعويضات عند إبرام السلام.`, `${nationName(world, initiator)} pays ${money(due)} in compensation when peace is made.`)}
                </Text>
              ) : null}
            </Card>
          );
        })
      ) : (
        <Empty icon="shield-checkmark-outline" title={tr('لا حروب مع دولتك', 'You are not at war')} />
      )}

      <SectionTitle title={tr('تحالفاتك', 'Your alliances')} subtitle={tr('الحلفاء يرسلون دعماً جوياً عند مهاجمتك، وقوات برية إن جاوروا الجبهة', 'Allies send air support when you are attacked, and ground troops if they border the front')} />
      {myAlliances.length ? (
        myAlliances.map((alliance) => (
          <Card key={alliance.id}>
            <View style={[ui.row, { justifyContent: 'space-between' }]}>
              <Text style={[ui.strong, { color: colors.success }]}>{say(alliance.name)}</Text>
              <Button compact tone="secondary" label={tr('انسحاب', 'Leave')} onPress={() => campaign.act('leaveAlliance', alliance.id)} />
            </View>
            <Text style={[ui.small, { color: colors.mutedForeground }]}>
              {alliance.members.filter((id) => id !== playerId).map((id) => nationName(world, id)).join(tr('، ', ', '))}
            </Text>
          </Card>
        ))
      ) : (
        <Empty icon="people-outline" title={tr('بلا تحالفات', 'No alliances')} subtitle={tr('اقترح تحالفاً من بطاقة أي دولة على الخريطة.', 'Propose an alliance from any nation\'s card on the map.')} />
      )}
      {blocs.map((bloc) => (
        <Card key={bloc.id}>
          <View style={[ui.row, { justifyContent: 'space-between' }]}>
            <Text style={[ui.strong, { color: colors.foreground }]}>{say(bloc.name)}</Text>
            <Button compact tone="success" label={tr('طلب الانضمام', 'Ask to join')} onPress={() => campaign.act('joinBloc', bloc.id)} />
          </View>
          <Text style={[ui.small, { color: colors.mutedForeground }]}>{tr(`${bloc.members.length} دولة عضو`, `${bloc.members.length} member nations`)}</Text>
        </Card>
      ))}

      <SectionTitle title={tr('صراعات العالم', 'World conflicts')} />
      {otherWars.length ? (
        <Card>
          {otherWars.map((war) => (
            <Line key={`${war.a}-${war.b}`} label={tr(`${nationName(world, war.a)} ضد ${nationName(world, war.b)}`, `${nationName(world, war.a)} vs ${nationName(world, war.b)}`)} value={tr(`${world.tick - war.startTick} أسبوع`, `${world.tick - war.startTick} wk`)} tone={colors.destructive} />
          ))}
        </Card>
      ) : (
        <Empty icon="globe-outline" title={tr('العالم في سلام حالياً', 'The world is at peace')} />
      )}

      {online ? (
        <>
          <SectionTitle title={tr('المباراة الأونلاين', 'Online match')} subtitle={tr(`أسبوع كل ${Math.round(online.weekMs / 1000)} ثوانٍ للجميع · الكمبيوتر يقود دولة أي قائد يغيب`, `One week every ${Math.round(online.weekMs / 1000)} s for everyone · the computer runs the nation of any absent commander`)} />
          <Card>
            {online.players.map((player) => (
              <Line
                key={player.id}
                label={`${player.displayName}${player.team === online.myTeam ? tr(' (أنت)', ' (you)') : ''}`}
                value={player.eliminated
                  ? tr('خرج', 'Out')
                  : `${player.countryId && world.nations[player.countryId] ? nationName(world, player.countryId) : '—'}${player.away ? tr(' · غائب', ' · away') : ''}`}
                tone={player.eliminated ? colors.destructive : player.team === online.myTeam ? colors.primary : undefined}
              />
            ))}
            {!online.finished ? (
              <>
                <Button
                  tone="danger"
                  icon="flag-outline"
                  label={leaving ? tr('تأكيد الانسحاب من المباراة', 'Confirm leaving the match') : tr('الانسحاب من المباراة', 'Leave the match')}
                  onPress={() => {
                    if (!leaving) {
                      setLeaving(true);
                      return;
                    }
                    setLeaving(false);
                    online.forfeit();
                  }}
                />
                {leaving ? (
                  <Text style={[ui.small, { color: colors.destructive }]}>
                    {tr('الانسحاب خسارة: تخرج من المباراة ويتولى الكمبيوتر دولتك. اضغط مرة أخرى للتأكيد.', 'Leaving counts as a loss: you are out and the computer takes your nation. Tap again to confirm.')}
                  </Text>
                ) : null}
              </>
            ) : null}
            <Button tone="secondary" icon="home-outline" label={tr('القائمة الرئيسية (المباراة تستمر)', 'Main menu (the match goes on)')} onPress={onExit} />
          </Card>
        </>
      ) : null}

      {online ? null : (
      <>
      <SectionTitle title={tr('إعدادات الحملة', 'Campaign settings')} />
      <Card>
        <Text style={[ui.small, { color: colors.mutedForeground }]}>
          {tr('الوقت الحقيقي: يتقدم العالم أسبوعاً كل 15 دقيقة حتى والتطبيق مغلق (حتى يوم كامل من الغياب). اليدوي: تتقدم بنفسك.', 'Real time: the world advances a week every 15 minutes, even with the app closed (up to a day away). Manual: you advance it yourself.')}
        </Text>
        <View style={ui.wrap}>
          <Chip label={tr('وقت حقيقي', 'Real time')} active={world.clock === 'realtime'} onPress={() => campaign.setClock('realtime')} />
          <Chip label={tr('يدوي', 'Manual')} active={world.clock === 'manual'} onPress={() => campaign.setClock('manual')} />
        </View>
        <Line label={tr('مستوى الصعوبة', 'Difficulty')} value={DIFFICULTY_LABEL[world.difficulty]} />
        <Button tone="secondary" icon="home-outline" label={tr('القائمة الرئيسية', 'Main menu')} onPress={onExit} />
      </Card>
      </>
      )}
    </View>
  );
}
