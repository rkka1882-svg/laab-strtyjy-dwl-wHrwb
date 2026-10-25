import { memo, useEffect, useState } from 'react';
import type { ProductionOrder, UnitCategory } from '@/engine';
import { Pressable, StyleSheet, Text, View } from 'react-native';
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
  PACES,
  PACE_PREMIUM,
  paceOf,
  paceUnitCost,
  militaryPower,
  powerStandings,
  productionRateCap,
  weeklyOutput,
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
import { count, money, percent, power, shipCapacity, stars, unitKind } from './format';
import { FleetCard } from './FleetCard';
import { StaffCard } from './StaffCard';
import { Button, Card, Chip, Line, ProgressBar, SectionTitle, Sheet, Slider, Stat, ui } from './ui';

/** Production is split by branch so only one short list of weapon cards is drawn at a time. */
type Group = 'land' | 'air' | 'airDefense' | 'sea';
const GROUPS: { key: Group; label: () => string; categories: UnitCategory[] }[] = [
  { key: 'land', label: () => tr('برية', 'Land'), categories: ['special', 'infantry', 'heavyInfantry', 'mortar', 'artillery', 'armor'] },
  { key: 'air', label: () => tr('جوية', 'Air'), categories: ['drone', 'fighter', 'bomber'] },
  { key: 'airDefense', label: () => tr('دفاع جوي', 'Air defence'), categories: ['airDefense'] },
  { key: 'sea', label: () => tr('بحرية', 'Naval'), categories: ['warship', 'submarine', 'carrier'] },
];
const groupOf = (unitId: UnitId): Group => GROUPS.find((g) => g.categories.includes(UNITS[unitId].category))!.key;

export function ForcesTab({ campaign, world }: { campaign: Campaign; world: World }) {
  const colors = useColors();
  const playerId = world.playerId!;
  const nation = world.nations[playerId];
  const [partnerFor, setPartnerFor] = useState<string | null>(null);
  const [group, setGroup] = useState<Group>('land');
  const [showResearch, setShowResearch] = useState(false);
  const rank = powerStandings(world).findIndex((row) => row.id === playerId) + 1;
  const coastal = nationHasCoast(world, playerId);
  const groups = GROUPS.filter((g) => coastal || g.key !== 'sea');
  const producible = UNIT_IDS.filter((unitId) => groupOf(unitId) === group && annualCapacity(world, nation, unitId) > 0);
  const locked = UNIT_IDS.filter(
    (unitId) => groupOf(unitId) === group && !UNITS[unitId].source && annualCapacity(world, nation, unitId) <= 0 && (coastal || !isNavalUnit(unitId)),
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

  // A fragment, not a wrapper View: each card is then a direct child of the sheet's scroll view,
  // which keeps the card under the finger in place when one above it changes height.
  return (
    <>
      <View style={ui.row}>
        <Stat icon="shield-outline" label={tr('القوة العسكرية', 'Military power')} value={power(militaryPower(world, playerId))} />
        <Stat icon="podium-outline" label={tr('الترتيب العالمي', 'World rank')} value={`#${rank}`} tone={colors.primary} />
        <Stat icon="flask-outline" label={tr('الفعالية', 'Effectiveness')} value={`×${combatMultiplier(nation).toFixed(2)}`} tone={colors.success} />
      </View>
      <View style={ui.row}>
        <Stat icon="people-outline" label={tr('وحدات جاهزة', 'Ready units')} value={count(readyUnits)} />
        <Stat icon="construct-outline" label={tr('قادم من التصنيع', 'Arriving from production')} value={count(incomingUnits)} tone={incomingUnits > 0 ? colors.warning : undefined} />
        <Stat icon="flash-outline" label={tr('في الجبهات', 'At the fronts')} value={count(atFronts)} tone={atFronts > 0 ? colors.primary : undefined} />
      </View>

      <StaffCard campaign={campaign} world={world} />
      <FleetCard world={world} />

      <SectionTitle title={tr('صنّع أسلحة', 'Build weapons')} subtitle={tr('ادفع فتبدأ المصانع؛ كل أسبوع تصل دفعة إلى جيشك', 'Pay and the factories start; a batch joins your army every week')} />
      <View style={ui.wrap}>
        {groups.map((g) => <Chip key={g.key} label={g.label()} active={group === g.key} onPress={() => setGroup(g.key)} />)}
      </View>
      {producible.map((unitId) => (
        <ProductionRow key={unitId} campaign={campaign} world={world} unitId={unitId} sig={rowSignature(world, unitId)} />
      ))}
      {!producible.length ? (
        <Text style={[ui.small, { color: colors.mutedForeground }]}>{tr('لا خطوط إنتاج في هذا الفرع بعد؛ افتح خطاً أدناه أو اشترِ من السوق.', 'No lines in this branch yet; open one below or buy on the market.')}</Text>
      ) : null}
      {sustainedSpend > 0 ? (
        <Line
          label={tr('مجموع ما يستهلكه الإنتاج المستمر', 'Total sustained production spend')}
          value={tr(`${money(sustainedSpend)} / أسبوع`, `${money(sustainedSpend)} / wk`)}
          tone={colors.warning}
        />
      ) : null}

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

      <SectionTitle title={tr('أسلحة بلا خط إنتاج', 'Weapons without a line')} subtitle={tr('افتح خط إنتاج محلياً مقابل رسوم تأسيس، أو اشترها من السوق', 'Open a local line for a set-up fee, or buy on the market')} />
      <Card>
        {!locked.length ? <Text style={[ui.small, { color: colors.mutedForeground }]}>{tr('كل أسلحة هذا الفرع لها خطوط إنتاج لديك.', 'You have lines for every weapon in this branch.')}</Text> : null}
        {locked.map((unitId) => (
          <View key={unitId} style={[ui.row, { minHeight: 40, gap: 8 }]}>
            <UnitIcon unitId={unitId} size={22} color={colors.mutedForeground} />
            <View style={ui.flex}>
              <Text style={[ui.strong, { color: colors.foreground, fontSize: 11 }]}>{UNITS[unitId].name}</Text>
              <Text style={[ui.small, { color: colors.mutedForeground }]}>
                {tr(`${unitKind(unitId)} · ${money(UNITS[unitId].cost)} للوحدة · ${newLineCapacity(unitId)} سنوياً بعد الفتح`, `${unitKind(unitId)} · ${money(UNITS[unitId].cost)} each · ${newLineCapacity(unitId)} a year once open`)}
                {shipCapacity(unitId) ? `\n${shipCapacity(unitId)}` : ''}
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

      <SectionTitle title={tr('البحث والتطوير', 'Research & development')} subtitle={tr('برامج تفتح خطوط إنتاج جديدة أو ترفع الفعالية', 'Programmes that open new lines or raise effectiveness')}
        right={<Chip label={showResearch ? tr('إخفاء', 'Hide') : tr(`عرض البرامج (${nation.research.length})`, `Show (${nation.research.length})`)} active={showResearch} onPress={() => setShowResearch(!showResearch)} />} />
      {showResearch ? <>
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
      </> : null}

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
    </>
  );
}

const QUICK = [0.25, 0.5, 1];

/**
 * One weapon card: how many you have and how many are coming, then a choice between a one-off
 * batch (pay now, units arrive week by week) and a sustained line (a fixed number every week,
 * paid as delivered). One big button places the order and says exactly what it buys.
 */
/**
 * Everything a weapon card shows, as one string: the card redraws only when one of these changes,
 * not every week the world ticks or another card places an order.
 */
function rowSignature(world: World, unitId: UnitId): string {
  const nation = world.nations[world.playerId!];
  const batch = nation.orders.find((order) => order.unitId === unitId && !order.rate);
  const line = nation.orders.find((order) => order.unitId === unitId && order.rate);
  return [
    nation.inventory[unitId] ?? 0, orderLimit(world, nation, unitId), weeklyOutput(world, nation, unitId).toFixed(3),
    paceOf(nation, unitId), nation.treasury >= UNITS[unitId].cost, batch?.remaining, batch?.ordered,
    line?.rate, line?.delivered, line?.paused, productionRateCap(world, nation, unitId).toFixed(3),
  ].join('|');
}

const ProductionRow = memo(ProductionCard, (a, b) => a.sig === b.sig && a.unitId === b.unitId && a.campaign.act === b.campaign.act);

function ProductionCard({ campaign, world, unitId }: { campaign: Campaign; world: World; unitId: UnitId; sig: string }) {
  const colors = useColors();
  const [share, setShare] = useState(0.25);
  const [rateShare, setRateShare] = useState(0.25);
  const [mode, setMode] = useState<'batch' | 'rate'>('batch');
  // The map's toast sits under the menu window, so the result shows on the card itself.
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  useEffect(() => {
    if (!note) return;
    const timer = setTimeout(() => setNote(null), 4000);
    return () => clearTimeout(timer);
  }, [note]);
  const nation = world.nations[world.playerId!];
  const def = UNITS[unitId];
  const pace = paceOf(nation, unitId);
  const capacity = annualCapacity(world, nation, unitId) * pace;
  const max = orderLimit(world, nation, unitId);
  const amount = Math.round(share * max);
  const perWeek = weeklyOutput(world, nation, unitId);
  const weeks = Math.ceil(amount / Math.max(1 / WEEKS_PER_YEAR, perWeek));
  const premium = PACE_PREMIUM[pace] ?? 0;
  const rateCap = productionRateCap(world, nation, unitId);
  const rateOrder = nation.orders.find((order) => order.unitId === unitId && order.rate);
  const batch = nation.orders.find((order) => order.unitId === unitId && !order.rate);
  const owned = nation.inventory[unitId] ?? 0;
  const incoming = batch?.remaining ?? 0;
  const targetRate = Number((rateShare * rateCap).toFixed(2));
  const blocked = !max
    ? nation.treasury < def.cost ? tr('الخزينة لا تكفي لوحدة واحدة', 'Not enough money for one unit')
      : def.source === 'population' ? tr('لا مجندين متاحين الآن', 'No recruits available now')
      : tr('المصنع محجوز بالكامل لثلاث سنوات', 'The line is fully booked for three years')
    : null;
  const active = mode === 'batch' ? colors.primary : colors.warning;

  return (
    <View style={[forceStyles.card, { backgroundColor: colors.card, borderColor: incoming || rateOrder ? colors.warning : colors.border }]}>
      <View style={[ui.row, { gap: 10 }]}>
        <View style={[forceStyles.icon, { backgroundColor: colors.secondary }]}>
          <UnitIcon unitId={unitId} size={26} color={colors.primary} />
        </View>
        <View style={ui.flex}>
          <Text style={[ui.strong, { color: colors.foreground }]} numberOfLines={1}>{def.name}</Text>
          <Text style={[ui.small, { color: colors.mutedForeground }]} numberOfLines={1}>
            {unitKind(unitId)} · {tr(`${money(def.cost)} للوحدة`, `${money(def.cost)} each`)}
          </Text>
          {shipCapacity(unitId) ? (
            <Text style={[ui.small, { color: colors.primary }]} numberOfLines={2}>{shipCapacity(unitId)}</Text>
          ) : null}
        </View>
        <View style={{ alignItems: 'flex-end' }}>
          <Text style={[forceStyles.big, { color: colors.foreground }]}>{count(owned)}</Text>
          <Text style={[ui.small, { color: colors.mutedForeground }]}>{tr('في جيشك', 'in your army')}</Text>
        </View>
      </View>

      <View style={[forceStyles.segment, { backgroundColor: colors.secondary }]}>
        {(['batch', 'rate'] as const).filter((key) => key === 'batch' || rateCap > 0).map((key) => (
          <Pressable key={key} onPress={() => setMode(key)}
            style={[forceStyles.segmentItem, mode === key && { backgroundColor: key === 'batch' ? colors.primary : colors.warning }]}>
            <Text style={[forceStyles.segmentText, { color: mode === key ? colors.primaryForeground : colors.mutedForeground }]}>
              {key === 'batch' ? tr('دفعة واحدة', 'One batch') : tr('إنتاج أسبوعي مستمر', 'Weekly line')}
            </Text>
          </Pressable>
        ))}
      </View>

      {/* Overtime: the same line delivers ×2 or ×4 faster, each unit costing a premium. */}
      <View style={[ui.row, { gap: 6 }]}>
        <Text style={[ui.small, { color: colors.mutedForeground }]}>{tr('سرعة التصنيع', 'Build speed')}</Text>
        {PACES.map((level) => (
          <Pressable key={level}
            onPress={() => {
              if (level === pace) return;
              const result = campaign.act('setProductionPace', unitId, level);
              setNote({ ok: result.ok, text: result.message });
            }}
            style={[forceStyles.quick, ui.flex, { alignItems: 'center', borderColor: level === pace ? colors.warning : colors.border, backgroundColor: level === pace ? `${colors.warning}22` : 'transparent' }]}>
            <Text style={[ui.small, { color: colors.foreground, fontWeight: '800' }]} numberOfLines={1}>
              {level === 1 ? tr('عادي', 'Normal') : `×${level} · +${Math.round(PACE_PREMIUM[level] * 100)}%`}
            </Text>
          </Pressable>
        ))}
      </View>

      {mode === 'batch' ? (
        // The controls keep their place even when nothing can be ordered: a card that shrank
        // whenever the treasury dipped would shift the whole list under the player's finger.
        <>
            <View style={[ui.row, { gap: 8 }]}>
              <Text style={[ui.small, ui.flex, { color: blocked ? colors.destructive : colors.mutedForeground }]} numberOfLines={1}>
                {blocked ?? tr('الكمية', 'Quantity')}
              </Text>
              <Text style={[forceStyles.big, { color: active }]}>{count(amount)}</Text>
            </View>
            <Slider value={share} step={1 / Math.max(1, Math.min(max, 100))} onChange={setShare} color={active} />
            <View style={ui.wrap}>
              {QUICK.map((q) => (
                <Pressable key={q} onPress={() => setShare(q)} disabled={!!blocked}
                  style={[forceStyles.quick, { borderColor: Math.abs(share - q) < 1e-6 ? active : colors.border }]}>
                  <Text style={[ui.small, { color: colors.foreground, fontWeight: '800' }]}>
                    {q === 1 ? tr(`الأقصى ${count(max)}`, `Max ${count(max)}`) : count(Math.round(q * max))}
                  </Text>
                </Pressable>
              ))}
            </View>
            <View style={forceStyles.facts}>
              {/* Only the list price is taken now; the overtime premium is billed week by week on delivery. */}
              <Fact label={premium ? tr(`يُخصم الآن · +${money(amount * def.cost * premium)} استعجال أسبوعياً`, `Paid now · +${money(amount * def.cost * premium)} rush, weekly`) : tr('يُخصم الآن', 'Paid now')} value={money(amount * def.cost)} />
              <Fact label={tr('مدة الوصول', 'Delivery')} value={tr(`~${weeks} أسبوع`, `~${weeks} wk`)} />
              <Fact label={tr('جيشك بعدها', 'Army after')} value={count(owned + incoming + amount)} tone={colors.success} />
            </View>
            <Button
              tone="primary"
              icon="construct-outline"
              label={amount ? tr(`صنّع ${count(amount)} ${def.name}`, `Build ${count(amount)} ${def.name}`) : tr('اختر الكمية', 'Choose a quantity')}
              disabled={amount <= 0}
              onPress={() => {
                const result = campaign.act('queueProduction', unitId, amount);
                setNote({
                  ok: result.ok,
                  text: result.ok
                    ? tr(`تم! تصل ~${rateText(perWeek)} وحدة كل أسبوع حتى تكتمل ${count(incoming + amount)}.`, `Done! ~${rateText(perWeek)} arrive each week until all ${count(incoming + amount)} are in.`)
                    : result.message,
                });
                if (result.ok) setShare(0.25);
              }}
            />
        </>
      ) : rateOrder ? (
        <Button tone="danger" icon="stop-outline" label={tr('أوقف الإنتاج الأسبوعي', 'Stop the weekly line')}
          onPress={() => {
            const result = campaign.act('setProductionRate', unitId, 0);
            setNote({ ok: result.ok, text: result.message });
            setRateShare(0.25);
          }} />
      ) : (
        <>
          <View style={[ui.row, { gap: 8 }]}>
            <Text style={[ui.small, ui.flex, { color: colors.mutedForeground }]}>{tr('عدد الوحدات كل أسبوع', 'Units every week')}</Text>
            <Text style={[forceStyles.big, { color: active }]}>{rateText(targetRate)}</Text>
          </View>
          <Slider value={rateShare} step={rateCap >= 1 ? 1 / Math.min(Math.ceil(rateCap), 100) : 0.05} onChange={setRateShare} color={active} />
          {targetRate > 0 ? <SpendBox cost={targetRate * paceUnitCost(nation, unitId)} preview /> : null}
          <Text style={[ui.small, { color: colors.mutedForeground }]}>
            {tr('لا تدفع مقدماً: تُخصم قيمة كل وحدة عند وصولها، ويستمر الإنتاج حتى توقفه.', 'Nothing up front: each unit is paid as it arrives, and the line runs until you stop it.')}
          </Text>
          <Button tone="secondary" icon="sync-outline" label={tr('ابدأ الإنتاج الأسبوعي', 'Start the weekly line')}
            disabled={targetRate <= 0}
            onPress={() => {
              const result = campaign.act('setProductionRate', unitId, targetRate);
              setNote({
                ok: result.ok,
                text: result.ok
                  ? tr(`بدأ الخط: ${rateText(targetRate)} وحدة تنضم لجيشك كل أسبوع.`, `Line started: ${rateText(targetRate)} units join your army every week.`)
                  : result.message,
              });
            }} />
        </>
      )}
      {note ? <Text style={[ui.small, { color: note.ok ? colors.success : colors.destructive, fontWeight: '700' }]} numberOfLines={2}>{note.text}</Text> : null}
      {/* Under the button, so a new order grows the card below the finger instead of pushing it away. */}
      {batch ? <OrderStatus world={world} order={batch} /> : null}
      {rateOrder ? <OrderStatus world={world} order={rateOrder} /> : null}
    </View>
  );
}

function Fact({ label, value, tone }: { label: string; value: string; tone?: string }) {
  const colors = useColors();
  return (
    <View style={[forceStyles.fact, { backgroundColor: colors.secondary }]}>
      <Text style={[ui.strong, { color: tone ?? colors.foreground, fontSize: 12 }]} numberOfLines={1} adjustsFontSizeToFit>{value}</Text>
      <Text style={[ui.small, { color: colors.mutedForeground, fontSize: 9 }]} numberOfLines={2}>{label}</Text>
    </View>
  );
}

const forceStyles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: 14, padding: 11, gap: 9 },
  icon: { width: 42, height: 42, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  big: { fontSize: 18, fontWeight: '800' },
  segment: { flexDirection: 'row', borderRadius: 10, padding: 3, gap: 3 },
  segmentItem: { flex: 1, borderRadius: 8, paddingVertical: 6, alignItems: 'center' },
  segmentText: { fontSize: 11, fontWeight: '800' },
  quick: { borderWidth: 1, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 5 },
  facts: { flexDirection: 'row', gap: 5 },
  fact: { flex: 1, borderRadius: 9, paddingHorizontal: 8, paddingVertical: 6 },
  step: { width: 18, height: 18, borderRadius: 9, alignItems: 'center', justifyContent: 'center', marginTop: 1 },
  stepText: { fontSize: 10, fontWeight: '800' },
});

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
        <SpendBox cost={order.rate * paceUnitCost(nation, order.unitId)} paused={order.paused} />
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
  const perWeek = weeklyOutput(world, nation, order.unitId);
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
