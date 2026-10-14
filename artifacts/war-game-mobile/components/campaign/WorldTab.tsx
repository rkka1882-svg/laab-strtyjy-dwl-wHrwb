import { Text, View } from 'react-native';
import {
  VICTORY_SHARE,
  alliancesOf,
  answerPeace,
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
              <View style={ui.wrap}>
                <Button compact tone="success" icon="leaf-outline" label="قبول السلام" onPress={() => campaign.apply(answerPeace(world, proposal.id, true))} />
                <Button compact tone="danger" icon="flame-outline" label="مواصلة الحرب" onPress={() => campaign.apply(answerPeace(world, proposal.id, false))} />
              </View>
            </Card>
          ))}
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
          return (
            <Card key={`${war.a}-${war.b}`}>
              <View style={[ui.row, { justifyContent: 'space-between' }]}>
                <Text style={[ui.strong, { color: colors.destructive }]}>ضد {nationName(world, enemy)}</Text>
                <Button compact tone="success" icon="leaf-outline" label="عرض سلام" onPress={() => campaign.apply(proposePeace(world, playerId, enemy))} />
              </View>
              <Text style={[ui.small, { color: colors.mutedForeground }]}>منذ {dateLabel(war.startTick)} · {world.tick - war.startTick} أسبوع</Text>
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
