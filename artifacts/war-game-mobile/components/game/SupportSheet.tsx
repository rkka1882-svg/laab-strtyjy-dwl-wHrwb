import { useMemo, useState } from 'react';
import { Text, View } from 'react-native';
import { Button, Card, Chip, Line, Sheet, Slider, ui } from '@/components/campaign/ui';
import { count, money, percent } from '@/components/campaign/format';
import {
  MONEY_WEEKS,
  SUPPORT_LABELS,
  TROOP_WEEKS,
  ARMS_TRACE_WEEKS,
  UNITS,
  enemiesOf,
  exposureChance,
  joinWar,
  nationName,
  sendSupport,
  spareUnits,
  supportBlocker,
  tr,
  type SupportKind,
  type UnitId,
  type World,
} from '@/engine';
import { useColors } from '@/hooks/useColors';
import type { Campaign } from '@/hooks/useCampaign';

type Choice = SupportKind | 'join';

/** Back one side of someone else's war: money, arms, volunteers, or joining in, openly or in secret. */
export function SupportSheet({ campaign, world, recipientId, onClose }: {
  campaign: Campaign;
  world: World;
  recipientId: string | null;
  onClose: () => void;
}) {
  const colors = useColors();
  const playerId = world.playerId!;
  const enemies = recipientId ? enemiesOf(world, recipientId).filter((id) => id !== playerId) : [];
  const [enemyPick, setEnemyPick] = useState<string | null>(null);
  const [choice, setChoice] = useState<Choice>('money');
  const [covert, setCovert] = useState(true);
  const [share, setShare] = useState(0.25);
  const [unitPick, setUnitPick] = useState<UnitId | null>(null);
  const enemyId = enemyPick && enemies.includes(enemyPick) ? enemyPick : enemies[0] ?? null;
  const spare = useMemo(() => spareUnits(world, playerId), [world, playerId]);
  if (!recipientId || !enemyId) return null;

  const treasury = world.nations[playerId].treasury;
  const units = (Object.entries(spare) as [UnitId, number][])
    .filter(([unitId]) => choice === 'arms'
      ? UNITS[unitId].source !== 'population' && UNITS[unitId].export !== 'never'
      : choice === 'troops')
    .sort(([a], [b]) => UNITS[b].cost * (spare[b] ?? 0) - UNITS[a].cost * (spare[a] ?? 0));
  const unitId = unitPick && units.some(([id]) => id === unitPick) ? unitPick : units[0]?.[0] ?? null;
  const available = unitId ? spare[unitId] ?? 0 : 0;
  const quantity = Math.round(share * available);
  const weekly = Math.round((share * treasury) / MONEY_WEEKS);
  const kind: SupportKind | null = choice === 'join' ? null : choice;
  const draft = kind ? {
    supporterId: playerId,
    recipientId,
    enemyId,
    kind,
    covert,
    weekly: kind === 'money' ? weekly : undefined,
    units: kind !== 'money' && unitId && quantity > 0 ? { [unitId]: quantity } : undefined,
  } : null;
  const weeks = kind === 'money' ? MONEY_WEEKS : kind === 'arms' ? ARMS_TRACE_WEEKS : TROOP_WEEKS;
  const risk = draft && covert ? exposureChance(world, { ...draft, startTick: world.tick, untilTick: world.tick + weeks }) : 0;
  const overall = 1 - (1 - risk) ** weeks;
  const blocker = supportBlocker(world, playerId, recipientId, enemyId);
  const enemyStarted = world.wars.find((w) => (w.a === enemyId && w.b === recipientId) || (w.b === enemyId && w.a === recipientId))?.initiatorId === enemyId;

  function submit() {
    if (choice === 'join') {
      if (campaign.apply(joinWar(world, playerId, recipientId!, enemyId!)).ok) onClose();
      return;
    }
    if (draft && campaign.apply(sendSupport(world, draft)).ok) onClose();
  }

  return (
    <Sheet visible title={tr(`دعم ${nationName(world, recipientId)}`, `Support ${nationName(world, recipientId)}`)} onClose={onClose}>
      <Card>
        {enemies.length > 1 ? (
          <>
            <Text style={[ui.small, { color: colors.mutedForeground }]}>{tr('ضد', 'Against')}</Text>
            <View style={ui.wrap}>
              {enemies.map((id) => <Chip key={id} label={nationName(world, id)} active={id === enemyId} onPress={() => setEnemyPick(id)} />)}
            </View>
          </>
        ) : (
          <Line label={tr('ضد', 'Against')} value={nationName(world, enemyId)} />
        )}
        <View style={ui.wrap}>
          {(['money', 'arms', 'troops'] as SupportKind[]).map((k) => (
            <Chip key={k} label={SUPPORT_LABELS[k]} active={choice === k} onPress={() => { setChoice(k); setShare(0.25); }} />
          ))}
          <Chip label={tr('دخول الحرب', 'Join the war')} active={choice === 'join'} onPress={() => setChoice('join')} />
        </View>
        {choice !== 'join' ? (
          <View style={ui.wrap}>
            <Chip label={tr('سري', 'Covert')} active={covert} onPress={() => setCovert(true)} />
            <Chip label={tr('علني', 'Open')} active={!covert} onPress={() => setCovert(false)} />
          </View>
        ) : null}
      </Card>

      {choice === 'money' ? (
        <Card>
          <Line label={tr('أسبوعياً', 'Weekly')} value={money(weekly)} tone={colors.primary} />
          <Slider value={share} onChange={setShare} />
          <Text style={[ui.small, { color: colors.mutedForeground }]}>
            {tr(`لمدة ${MONEY_WEEKS} أسبوعاً (${money(weekly * MONEY_WEEKS)})؛ تستخدمها الدولة لشراء السلاح من دول أخرى وتمويل جيشها.`,
              `For ${MONEY_WEEKS} weeks (${money(weekly * MONEY_WEEKS)}); the recipient uses it to buy weapons abroad and fund its army.`)}
          </Text>
        </Card>
      ) : null}

      {choice === 'arms' || choice === 'troops' ? (
        <Card>
          {units.length ? (
            <>
              <View style={ui.wrap}>
                {units.slice(0, 12).map(([id, n]) => (
                  <Chip key={id} label={`${UNITS[id].name} (${count(n)})`} active={id === unitId} onPress={() => { setUnitPick(id); setShare(0.25); }} />
                ))}
              </View>
              <Line label={tr('الكمية', 'Quantity')} value={`${count(quantity)} / ${count(available)}`} tone={colors.primary} />
              <Slider value={share} step={available ? 1 / Math.min(available, 100) : 0.05} onChange={setShare} />
              <Text style={[ui.small, { color: colors.mutedForeground }]}>
                {choice === 'arms'
                  ? tr('تنتقل الأسلحة إلى جيش الدولة فوراً وتبقى معها.', 'The weapons join their army at once and stay there.')
                  : tr(`تقاتل القوات إلى جانبها دفاعاً وهجوماً حتى ${TROOP_WEEKS} أسبوعاً أو نهاية الحرب، وخسائرها من جيشك. يمكنك سحبها في أي وقت.`,
                    `The troops fight alongside them in defence and attack for up to ${TROOP_WEEKS} weeks or the end of the war, and their losses come out of your army. You can recall them any time.`)}
              </Text>
            </>
          ) : (
            <Text style={[ui.text, { color: colors.mutedForeground }]}>{tr('لا وحدات غير ملتزمة لديك.', 'You have no uncommitted units.')}</Text>
          )}
        </Card>
      ) : null}

      <Card>
        {choice === 'join' ? (
          <Text style={[ui.small, { color: colors.warning }]}>
            {enemyStarted
              ? tr(`تعلن الحرب على ${nationName(world, enemyId)} دفاعاً عن ضحيتها؛ لن تُعامل كمعتدٍ ولن تُفرض عليك عقوبات.`, `You declare war on ${nationName(world, enemyId)} in the victim's defence; you are not treated as an aggressor and face no sanctions.`)
              : tr(`تنضم إلى حرب بدأها ${nationName(world, recipientId)}؛ ستُعامل كمعتدٍ وقد تواجه عقوبات.`, `You join a war ${nationName(world, recipientId)} started; you count as an aggressor and may face sanctions.`)}
          </Text>
        ) : covert ? (
          <>
            <Line label={tr('خطر الانكشاف أسبوعياً', 'Weekly exposure risk')} value={percent(risk, 0)} tone={risk > 0.06 ? colors.destructive : colors.warning} />
            <Line label={tr('خلال كامل المدة', 'Over the whole programme')} value={percent(overall, 0)} />
            <Text style={[ui.small, { color: colors.mutedForeground }]}>
              {tr(`لا تتغير علاقتك بـ${nationName(world, enemyId)} ما دام الأمر سراً. إن انكشف: −25 علاقة، غضب حلفائها، وقد ترد باحتجاج أو عقوبات أو حرب. القوات المتطوعة التي تُقتل أو تُؤسر تكشف الدعم غالباً.`,
                `Relations with ${nationName(world, enemyId)} stay unchanged while it is secret. If exposed: −25 relations, its allies are angered, and it may answer with a protest, sanctions or war. Volunteers killed or captured usually give it away.`)}
            </Text>
          </>
        ) : (
          <Text style={[ui.small, { color: colors.mutedForeground }]}>
            {tr(`دعم معلن: −15 علاقة مع ${nationName(world, enemyId)} فوراً، +8 مع ${nationName(world, recipientId)}، ولها أن ترد.`,
              `Open support: −15 relations with ${nationName(world, enemyId)} at once, +8 with ${nationName(world, recipientId)}, and it may respond.`)}
          </Text>
        )}
        {blocker && choice !== 'join' ? <Text style={[ui.small, { color: colors.destructive }]}>{blocker}</Text> : null}
        <Button
          icon={choice === 'join' ? 'flash' : 'send'}
          tone={choice === 'join' ? 'danger' : 'primary'}
          label={choice === 'join' ? tr('إعلان الحرب', 'Declare war') : covert ? tr('إرسال سراً', 'Send covertly') : tr('إرسال علناً', 'Send openly')}
          disabled={choice !== 'join' && (!!blocker || (choice === 'money' ? weekly <= 0 : quantity <= 0))}
          onPress={submit}
        />
      </Card>
    </Sheet>
  );
}
