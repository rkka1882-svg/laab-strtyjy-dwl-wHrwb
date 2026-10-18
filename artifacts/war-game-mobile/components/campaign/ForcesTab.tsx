import { useEffect, useState } from 'react';
import type { ProductionOrder } from '@/engine';
import { Text, View } from 'react-native';
import {
  CATEGORY_ORDER,
  TECHS,
  UNITS,
  UNIT_IDS,
  WEEKS_PER_YEAR,
  isNavalUnit,
  nationHasCoast,
  survivability,
  alliesOf,
  annualCapacity,
  combatMultiplier,
  committedForce,
  getRelation,
  lineFee,
  newLineCapacity,
  orderLimit,
  militaryPower,
  powerStandings,
  productionRateCap,
  projectCost,
  researchBlocker,
  unitPower,
  type UnitId,
  type World,
  nationName,
  tr,
} from '@/engine';
import { UnitIcon } from '@/components/game/unitIcons';
import { useColors } from '@/hooks/useColors';
import type { Campaign } from '@/hooks/useCampaign';
import { count, money, percent, power, stars, unitKind } from './format';
import { Button, Card, Line, ProgressBar, SectionTitle, Sheet, Slider, Stat, ui } from './ui';

export function ForcesTab({ campaign, world }: { campaign: Campaign; world: World }) {
  const colors = useColors();
  const playerId = world.playerId!;
  const nation = world.nations[playerId];
  const [partnerFor, setPartnerFor] = useState<string | null>(null);
  const rank = powerStandings(world).findIndex((row) => row.id === playerId) + 1;
  const producible = UNIT_IDS.filter((unitId) => annualCapacity(world, nation, unitId) > 0);
  const coastal = nationHasCoast(world, playerId);
  const locked = UNIT_IDS.filter(
    (unitId) => !UNITS[unitId].source && annualCapacity(world, nation, unitId) <= 0 && (coastal || !isNavalUnit(unitId)),
  );
  const inventory = (Object.entries(nation.inventory) as [UnitId, number][]).sort(
    ([a], [b]) => CATEGORY_ORDER.indexOf(UNITS[a].category) - CATEGORY_ORDER.indexOf(UNITS[b].category),
  );
  const foreignProgrammes = Object.values(world.nations).flatMap((other) =>
    other.alive && other.id !== playerId
      ? other.research
          .filter((p) => !p.partnerId && TECHS[p.techId].ownerId === other.id)
          .map((p) => ({ ownerId: other.id, project: p }))
      : [],
  );
  // Sustained lines bill the treasury every week; prepaid batches were paid when ordered.
  const sustainedSpend = nation.orders.reduce(
    (sum, order) => sum + (order.rate && !order.paused ? order.rate * UNITS[order.unitId].cost : 0), 0,
  );
  const readyUnits = Object.values(nation.inventory).reduce((sum, n) => sum + (n ?? 0), 0);
  // Units paid for but not yet delivered: the number that will still arrive from open batch orders.
  const incomingUnits = nation.orders.reduce((sum, order) => sum + (order.rate ? 0 : order.remaining), 0);
  const atFronts = Object.values(committedForce(world, playerId)).reduce((sum, n) => sum + (n ?? 0), 0);
  const partners = Object.values(world.nations).filter(
    (other) =>
      other.alive &&
      other.id !== playerId &&
      (alliesOf(world, playerId).includes(other.id) || getRelation(world, playerId, other.id) >= 60),
  );

  return (
    <View style={ui.gap}>
      <View style={ui.row}>
        <Stat icon="shield-outline" label={tr('القوة العسكرية', 'Military power')} value={power(militaryPower(world, playerId))} />
        <Stat icon="podium-outline" label={tr('الترتيب العالمي', 'World rank')} value={`#${rank}`} tone={colors.primary} />
        <Stat icon="flask-outline" label={tr('الفعالية', 'Effectiveness')} value={`×${combatMultiplier(nation).toFixed(2)}`} tone={colors.success} />
      </View>
      <View style={ui.row}>
        <Stat icon="account-group" label={tr('وحدات جاهزة', 'Ready units')} value={count(readyUnits)} />
        <Stat icon="factory" label={tr('قادم من التصنيع', 'Arriving from production')} value={count(incomingUnits)} tone={incomingUnits > 0 ? colors.warning : undefined} />
        <Stat icon="sword-cross" label={tr('ملتزمة في الجبهات', 'Committed at fronts')} value={count(atFronts)} tone={atFronts > 0 ? colors.primary : undefined} />
      </View>
      <Text style={[ui.small, { color: colors.mutedForeground }]}>
        {tr(
          'القوة العسكرية = مجموع قوة وحداتك × الفعالية. الوحدات المشتراة تدخل ترسانتك أسبوعياً تدريجياً، وليس فور الدفع — راقب رقم «قادم» يقل والترسانة تزيد. قارن قوتك بقوة أي خصم من لوحة بلده.',
          'Military power = all your units’ strength × effectiveness. Purchased units join the arsenal gradually, week by week — not instantly — watch "arriving" shrink as the arsenal grows. Compare your power with any enemy from their country panel.',
        )}
      </Text>

      <SectionTitle title={tr('الترسانة', 'Arsenal')} subtitle={tr('كل الوحدات تحت قيادتك', 'Every unit under your command')} />
      <Card>
        {inventory.length ? (
          inventory.map(([unitId, n]) => (
            <View key={unitId} style={[ui.row, { gap: 8 }]}>
              <UnitIcon unitId={unitId} size={22} color={colors.primary} />
              <View style={ui.flex}>
                <Line
                  label={`${UNITS[unitId].name} · ${unitKind(unitId)} · ${stars(survivability(unitId))}`}
                  value={tr(`${count(n)} · قوة ${power(unitPower(UNITS[unitId]) * n)}`, `${count(n)} · power ${power(unitPower(UNITS[unitId]) * n)}`)}
                />
              </View>
            </View>
          ))
        ) : (
          <Text style={[ui.text, { color: colors.mutedForeground }]}>{tr('لا قوات متبقية.', 'No forces left.')}</Text>
        )}
      </Card>

      <SectionTitle title={tr('خطوط الإنتاج', 'Production lines')} subtitle={tr('ما تستطيع تصنيعه أو تجنيده محلياً', 'What you can build or recruit at home')} />
      {nation.orders.length ? (
        <Card>
          <Text style={[ui.strong, { color: colors.foreground }]}>{tr('قيد التصنيع', 'In production')}</Text>
          {nation.orders.map((order) => (
            <OrderStatus key={`${order.unitId}-${order.rate ? 'rate' : 'batch'}`} world={world} order={order} showName />
          ))}
          {sustainedSpend > 0 ? (
            <Line
              label={tr('مجموع ما يستهلكه الإنتاج المستمر', 'Total sustained production spend')}
              value={tr(`${money(sustainedSpend)} / أسبوع`, `${money(sustainedSpend)} / wk`)}
              tone={colors.warning}
            />
          ) : null}
        </Card>
      ) : null}
      <Card>
        {producible.map((unitId) => (
          <ProductionRow key={unitId} campaign={campaign} world={world} unitId={unitId} />
        ))}
      </Card>

      <SectionTitle title={tr('أسلحة بلا خط إنتاج', 'Weapons without a line')} subtitle={tr('افتح خط إنتاج محلياً مقابل رسوم تأسيس، أو اشترها من السوق', 'Open a local line for a set-up fee, or buy on the market')} />
      <Card>
        {locked.map((unitId) => (
          <View key={unitId} style={[ui.row, { minHeight: 40, gap: 8 }]}>
            <UnitIcon unitId={unitId} size={22} color={colors.mutedForeground} />
            <View style={ui.flex}>
              <Text style={[ui.strong, { color: colors.foreground, fontSize: 11 }]}>{UNITS[unitId].name}</Text>
              <Text style={[ui.small, { color: colors.mutedForeground }]}>
                {tr(`${unitKind(unitId)} · ${money(UNITS[unitId].cost)} للوحدة · ${newLineCapacity(unitId)} سنوياً بعد الفتح`, `${unitKind(unitId)} · ${money(UNITS[unitId].cost)} each · ${newLineCapacity(unitId)} a year once open`)}
              </Text>
            </View>
            <Button
              compact
              tone="secondary"
              icon="lock-open-outline"
              label={tr(`فتح · ${money(lineFee(unitId))}`, `Open · ${money(lineFee(unitId))}`)}
              disabled={nation.treasury < lineFee(unitId)}
              onPress={() => campaign.act('openProductionLine', unitId)}
            />
          </View>
        ))}
      </Card>

      <SectionTitle title={tr('البحث والتطوير', 'Research & development')} subtitle={tr('برامج تفتح خطوط إنتاج جديدة أو ترفع الفعالية', 'Programmes that open new lines or raise effectiveness')} />
      {nation.research.map((project) => (
        <Card key={project.techId}>
          <Text style={[ui.strong, { color: colors.foreground }]}>{TECHS[project.techId].name}</Text>
          <Text style={[ui.small, { color: colors.mutedForeground }]}>
            {project.partnerId ? tr(`بالشراكة مع ${nationName(world, project.partnerId)}`, `With ${nationName(world, project.partnerId)}`) : tr('برنامج وطني', 'National programme')} · {percent(project.progress, 0)}
          </Text>
          <ProgressBar value={project.progress} color={colors.success} />
        </Card>
      ))}
      <Card>
        {Object.values(TECHS).map((tech) => {
          const blocker = researchBlocker(world, nation, tech);
          if (tech.ownerId && tech.ownerId !== playerId) return null;
          return (
            <View key={tech.id} style={{ gap: 6, paddingVertical: 4 }}>
              <Text style={[ui.strong, { color: colors.foreground, fontSize: 11 }]}>
                {tech.name}
                {tech.doctrine ? tr(` (المستوى ${nation.techLevel + 1})`, ` (level ${nation.techLevel + 1})`) : ''}
              </Text>
              <Text style={[ui.small, { color: colors.mutedForeground }]}>
                {tech.description} · {money(projectCost(tech, nation))} · {tr(`${tech.weeks} أسبوع`, `${tech.weeks} wk`)}
                {blocker ? ` · ${blocker}` : ''}
              </Text>
              {!blocker ? (
                <View style={ui.wrap}>
                  <Button compact tone="secondary" icon="flask-outline" label={tr('تطوير وطني', 'Develop alone')} onPress={() => campaign.act('startResearch', tech.id)} />
                  {!tech.doctrine ? (
                    <Button compact tone="success" icon="git-merge-outline" label={tr('تطوير مشترك', 'Joint development')} onPress={() => setPartnerFor(tech.id)} />
                  ) : null}
                </View>
              ) : null}
            </View>
          );
        })}
        {foreignProgrammes.map(({ ownerId, project }) => (
          <View key={`${ownerId}-${project.techId}`} style={{ gap: 6, paddingVertical: 4 }}>
            <Text style={[ui.strong, { color: colors.foreground, fontSize: 11 }]}>
              {TECHS[project.techId].name} · {nationName(world, ownerId)}
            </Text>
            <Text style={[ui.small, { color: colors.mutedForeground }]}>
              {tr(`انضم كشريك: تتقاسمان الكلفة وتحصل على خط الإنتاج عند الاكتمال (${percent(project.progress, 0)}).`, `Join as a partner: share the cost and get the production line on completion (${percent(project.progress, 0)}).`)}
            </Text>
            <Button compact tone="success" icon="enter-outline" label={tr('الانضمام للبرنامج', 'Join programme')} onPress={() => campaign.act('joinProgramme', ownerId, project.techId)} />
          </View>
        ))}
      </Card>

      <Sheet visible={!!partnerFor} title={tr('اختر شريك التطوير', 'Choose a partner')} onClose={() => setPartnerFor(null)}>
        {partners.length ? (
          partners.map((partner) => (
            <Button
              key={partner.id}
              tone="secondary"
              label={tr(`${nationName(world, partner.id)} · خزينة ${money(partner.treasury)}`, `${nationName(world, partner.id)} · treasury ${money(partner.treasury)}`)}
              onPress={() => {
                if (partnerFor) campaign.act('startResearch', partnerFor, partner.id);
                setPartnerFor(null);
              }}
            />
          ))
        ) : (
          <Text style={[ui.text, { color: colors.mutedForeground }]}>{tr('لا حلفاء أو دول بعلاقات ممتازة (60+) للشراكة بعد.', 'No allies or nations with excellent relations (60+) to partner with yet.')}</Text>
        )}
      </Sheet>
    </View>
  );
}

/**
 * One production line: drag the bar to set how many (up to what you can pay for, or three years
 * of output), then one tap on the button places the order. No extra window, no typing.
 */
function ProductionRow({ campaign, world, unitId }: { campaign: Campaign; world: World; unitId: UnitId }) {
  const colors = useColors();
  const [share, setShare] = useState(0.25);
  const [rateShare, setRateShare] = useState(0.25);
  // The map's toast sits under the menu window, so the result shows on the row itself.
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  useEffect(() => {
    if (!note) return;
    const timer = setTimeout(() => setNote(null), 4000);
    return () => clearTimeout(timer);
  }, [note]);
  const nation = world.nations[world.playerId!];
  const def = UNITS[unitId];
  const capacity = annualCapacity(world, nation, unitId);
  const max = orderLimit(world, nation, unitId);
  const amount = Math.round(share * max);
  const weeks = Math.ceil((amount / Math.max(1, capacity)) * WEEKS_PER_YEAR);
  // موازنة السلاح: معدل أسبوعي ثابت يُسلّم تدريجياً ويُدفع ثمن كل وحدة عند تسليمها.
  const rateCap = productionRateCap(world, nation, unitId);
  const rateOrder = nation.orders.find((order) => order.unitId === unitId && order.rate);
  const batch = nation.orders.find((order) => order.unitId === unitId && !order.rate);
  const owned = nation.inventory[unitId] ?? 0;
  const incoming = batch?.remaining ?? 0;
  const targetRate = Number((rateShare * rateCap).toFixed(2));
  return (
    <View style={{ gap: 4, paddingVertical: 4 }}>
      <View style={[ui.row, { gap: 8 }]}>
        <UnitIcon unitId={unitId} size={24} color={colors.primary} />
        <View style={ui.flex}>
          <Text style={[ui.strong, { color: colors.foreground, fontSize: 11 }]} numberOfLines={1}>{def.name}</Text>
          <Text style={[ui.small, { color: colors.mutedForeground }]} numberOfLines={1}>
            {tr('معك ', 'You have ')}
            <Text style={{ color: colors.foreground, fontWeight: '800' }}>{count(owned)}</Text>
            {incoming > 0 ? (
              <Text style={{ color: colors.warning, fontWeight: '800' }}>
                {tr(` · قادم ${count(incoming)}`, ` · ${count(incoming)} coming`)}
              </Text>
            ) : null}
            {tr(` · ${money(def.cost)} للوحدة · ${count(capacity)} سنوياً`, ` · ${money(def.cost)} each · ${count(capacity)} a year`)}
          </Text>
        </View>
        <Button
          compact
          tone={amount ? 'primary' : 'secondary'}
          icon="construct-outline"
          label={amount ? `+${count(amount)} · ${money(amount * def.cost)}` : max ? '0'
            : nation.treasury < def.cost ? tr('لا رصيد', 'No funds')
            : def.source === 'population' ? tr('لا مجندين', 'No recruits')
            : tr('الخط ممتلئ', 'Line full')}
          disabled={amount <= 0}
          onPress={() => {
            const result = campaign.act('queueProduction', unitId, amount);
            const total = (batch?.remaining ?? 0) + amount;
            setNote({
              ok: result.ok,
              text: result.ok
                ? tr(`دُفع ${money(amount * def.cost)} · أُضيف ${count(amount)} للطلب · تبقى ${count(total)} تصل تدريجياً`, `Paid ${money(amount * def.cost)} · ${count(amount)} added · ${count(total)} left, arriving weekly`)
                : result.message,
            });
            if (result.ok) setShare(0.25);
          }}
        />
      </View>
      <Slider value={share} step={max ? 1 / Math.min(max, 100) : 0.05} onChange={setShare} />
      {amount ? (
        <Text style={[ui.small, { color: colors.mutedForeground }]} numberOfLines={2}>
          {tr(
            `دفعة واحدة: تُدفع ${money(amount * def.cost)} الآن، ثم تصل ${count(amount)} وحدة على ~${weeks} أسبوع${batch ? ` (تُضاف إلى ${count(batch.remaining)} في الطلب)` : ''}.`,
            `One-off: ${money(amount * def.cost)} paid now, then ${count(amount)} units arrive over ~${weeks} wk${batch ? ` (added to ${count(batch.remaining)} already queued)` : ''}.`,
          )}
        </Text>
      ) : null}
      {batch ? <OrderStatus world={world} order={batch} /> : null}
      {rateCap > 0 ? (
        <>
          <View style={ui.row}>
            <Text style={[ui.small, ui.flex, { color: colors.mutedForeground }]} numberOfLines={1}>
              {rateOrder
                ? tr('إنتاج مستمر يعمل', 'Sustained output running')
                : tr(`معدل مستمر: ${rateText(targetRate)}/أسبوع`, `Sustained rate: ${rateText(targetRate)}/wk`)}
            </Text>
            <Button
              compact
              tone={rateOrder ? 'danger' : 'secondary'}
              icon={rateOrder ? 'stop-outline' : 'sync-outline'}
              label={rateOrder ? tr('إيقاف المعدل', 'Stop rate') : tr('ضبط المعدل', 'Set rate')}
              disabled={!rateOrder && targetRate <= 0}
              onPress={() => {
                if (rateOrder) {
                  const result = campaign.act('setProductionRate', unitId, 0);
                  setNote({ ok: result.ok, text: result.message });
                  setRateShare(0.25);
                } else {
                  const result = campaign.act('setProductionRate', unitId, targetRate);
                  setNote({
                    ok: result.ok,
                    text: result.ok
                      ? tr(`أُعدّ الخط على ${rateText(targetRate)} وحدة أسبوعياً`, `Line set to ${rateText(targetRate)} units a week`)
                      : result.message,
                  });
                }
              }}
            />
          </View>
          {rateOrder ? (
            <OrderStatus world={world} order={rateOrder} />
          ) : (
            <>
              <Slider value={rateShare} step={rateCap >= 1 ? 1 / Math.min(Math.ceil(rateCap), 100) : 0.05} onChange={setRateShare} />
              {targetRate > 0 ? <SpendBox cost={targetRate * def.cost} preview /> : null}
            </>
          )}
        </>
      ) : null}
      {note ? <Text style={[ui.small, { color: note.ok ? colors.success : colors.destructive }]} numberOfLines={1}>{note.text}</Text> : null}
    </View>
  );
}

const rateText = (rate: number) => (rate >= 1 ? (Number.isInteger(rate) ? String(rate) : rate.toFixed(1)) : rate.toFixed(2));

/** What a sustained line takes from the treasury, shown beside it so the drain is never hidden. */
function SpendBox({ cost, preview, paused }: { cost: number; preview?: boolean; paused?: boolean }) {
  const colors = useColors();
  const tone = paused ? colors.destructive : colors.warning;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, padding: 8, borderRadius: 8, borderWidth: 1, borderColor: tone }}>
      <View style={ui.flex}>
        <Text style={[ui.small, { color: colors.mutedForeground }]}>
          {preview ? tr('سيستهلك من الخزينة', 'Will draw from the treasury') : tr('يستهلك من الخزينة', 'Drawing from the treasury')}
        </Text>
        <Text style={[ui.strong, { color: tone }]}>{tr(`${money(cost)} / أسبوع`, `${money(cost)} / week`)}</Text>
      </View>
      <Text style={[ui.small, { color: colors.mutedForeground }]}>{tr(`≈ ${money(cost * WEEKS_PER_YEAR)} سنوياً`, `≈ ${money(cost * WEEKS_PER_YEAR)} a year`)}</Text>
    </View>
  );
}

/**
 * Progress of one order. A prepaid batch is paid in full when ordered and counts down as units
 * reach the arsenal each week; a sustained line charges per unit as it delivers.
 */
function OrderStatus({ world, order, showName }: { world: World; order: ProductionOrder; showName?: boolean }) {
  const colors = useColors();
  const nation = world.nations[world.playerId!];
  const def = UNITS[order.unitId];
  const name = showName ? `${def.name} · ` : '';
  if (order.rate) {
    return (
      <View style={{ gap: 4, paddingVertical: 2 }}>
        <Text style={[ui.small, { color: order.paused ? colors.destructive : colors.foreground }]}>
          {tr(
            `${name}${rateText(order.rate)} وحدة كل أسبوع · سُلّم ${count(order.delivered ?? 0)} حتى الآن`,
            `${name}${rateText(order.rate)} units a week · ${count(order.delivered ?? 0)} delivered so far`,
          )}
        </Text>
        <SpendBox cost={order.rate * def.cost} paused={order.paused} />
        {order.paused ? (
          <Text style={[ui.small, { color: colors.destructive }]}>
            {tr('متوقف مؤقتاً: الخزينة لا تغطي ثمن الوحدة، ويُستأنف عند توفر المال.', 'Paused: the treasury cannot cover the unit price; it resumes once money is available.')}
          </Text>
        ) : null}
      </View>
    );
  }
  const total = Math.max(order.ordered ?? order.remaining, order.remaining);
  const delivered = total - order.remaining;
  const perWeek = annualCapacity(world, nation, order.unitId) / WEEKS_PER_YEAR;
  const weeks = Math.ceil(order.remaining / Math.max(1e-6, perWeek));
  return (
    <View style={{ gap: 4, paddingVertical: 2 }}>
      <View style={ui.row}>
        <Text style={[ui.small, ui.flex, { color: colors.foreground }]} numberOfLines={1}>
          {tr(`${name}وصل ${count(delivered)} من ${count(total)} إلى الترسانة`, `${name}${count(delivered)} of ${count(total)} in the arsenal`)}
        </Text>
        <Text style={[ui.small, { color: colors.primary }]}>
          {tr(`تبقى ${count(order.remaining)} · ~${weeks} أسبوع`, `${count(order.remaining)} left · ~${weeks} wk`)}
        </Text>
      </View>
      <ProgressBar value={total ? delivered / total : 0} color={colors.success} />
      <Text style={[ui.small, { color: colors.mutedForeground }]}>
        {tr(
          `مدفوع مسبقاً بالكامل · تصل ~${rateText(perWeek)} وحدة كل أسبوع`,
          `Fully prepaid · ~${rateText(perWeek)} units arrive each week`,
        )}
      </Text>
    </View>
  );
}
