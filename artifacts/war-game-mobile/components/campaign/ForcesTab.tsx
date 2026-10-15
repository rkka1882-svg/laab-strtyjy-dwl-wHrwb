import { useState } from 'react';
import { Text, View } from 'react-native';
import {
  CATEGORY_LABELS,
  CATEGORY_ORDER,
  TECHS,
  UNITS,
  UNIT_IDS,
  WEEKS_PER_YEAR,
  alliesOf,
  annualCapacity,
  combatMultiplier,
  getRelation,
  joinProgramme,
  lineFee,
  newLineCapacity,
  openProductionLine,
  militaryPower,
  powerStandings,
  projectCost,
  queueProduction,
  researchBlocker,
  startResearch,
  unitPower,
  type UnitId,
  type World,
  nationName,
  tr,
} from '@/engine';
import { useColors } from '@/hooks/useColors';
import type { Campaign } from '@/hooks/useCampaign';
import { count, money, percent, power } from './format';
import { Button, Card, Line, ProgressBar, QuantityInput, SectionTitle, Sheet, Stat, ui } from './ui';

export function ForcesTab({ campaign, world }: { campaign: Campaign; world: World }) {
  const colors = useColors();
  const playerId = world.playerId!;
  const nation = world.nations[playerId];
  const [building, setBuilding] = useState<UnitId | null>(null);
  const [partnerFor, setPartnerFor] = useState<string | null>(null);
  const rank = powerStandings(world).findIndex((row) => row.id === playerId) + 1;
  const producible = UNIT_IDS.filter((unitId) => annualCapacity(world, nation, unitId) > 0);
  const locked = UNIT_IDS.filter((unitId) => !UNITS[unitId].source && annualCapacity(world, nation, unitId) <= 0);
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

      <SectionTitle title={tr('الترسانة', 'Arsenal')} subtitle={tr('كل الوحدات تحت قيادتك', 'Every unit under your command')} />
      <Card>
        {inventory.length ? (
          inventory.map(([unitId, n]) => (
            <Line
              key={unitId}
              label={`${UNITS[unitId].name} · ${CATEGORY_LABELS[UNITS[unitId].category]}`}
              value={tr(`${count(n)} · قوة ${power(unitPower(UNITS[unitId]) * n)}`, `${count(n)} · power ${power(unitPower(UNITS[unitId]) * n)}`)}
            />
          ))
        ) : (
          <Text style={[ui.text, { color: colors.mutedForeground }]}>{tr('لا قوات متبقية.', 'No forces left.')}</Text>
        )}
      </Card>

      <SectionTitle title={tr('خطوط الإنتاج', 'Production lines')} subtitle={tr('ما تستطيع تصنيعه أو تجنيده محلياً', 'What you can build or recruit at home')} />
      {nation.orders.length ? (
        <Card>
          <Text style={[ui.strong, { color: colors.foreground }]}>{tr('قيد التصنيع', 'In production')}</Text>
          {nation.orders.map((order) => {
            const weeks = Math.ceil(
              (order.remaining / Math.max(1, annualCapacity(world, nation, order.unitId))) * WEEKS_PER_YEAR,
            );
            return <Line key={order.unitId} label={UNITS[order.unitId].name} value={tr(`${count(order.remaining)} متبقية · ~${weeks} أسبوع`, `${count(order.remaining)} left · ~${weeks} wk`)} />;
          })}
        </Card>
      ) : null}
      <Card>
        {producible.map((unitId) => (
          <View key={unitId} style={[ui.row, { minHeight: 40 }]}>
            <View style={ui.flex}>
              <Text style={[ui.strong, { color: colors.foreground, fontSize: 11 }]}>{UNITS[unitId].name}</Text>
              <Text style={[ui.small, { color: colors.mutedForeground }]}>
                {tr(`${money(UNITS[unitId].cost)} للوحدة · ${count(annualCapacity(world, nation, unitId))} سنوياً`, `${money(UNITS[unitId].cost)} each · ${count(annualCapacity(world, nation, unitId))} a year`)}
              </Text>
            </View>
            <Button compact tone="secondary" icon="construct-outline" label={tr('إنتاج', 'Build')} onPress={() => setBuilding(unitId)} />
          </View>
        ))}
      </Card>

      <SectionTitle title={tr('أسلحة بلا خط إنتاج', 'Weapons without a line')} subtitle={tr('افتح خط إنتاج محلياً مقابل رسوم تأسيس، أو اشترها من السوق', 'Open a local line for a set-up fee, or buy on the market')} />
      <Card>
        {locked.map((unitId) => (
          <View key={unitId} style={[ui.row, { minHeight: 40 }]}>
            <View style={ui.flex}>
              <Text style={[ui.strong, { color: colors.foreground, fontSize: 11 }]}>{UNITS[unitId].name}</Text>
              <Text style={[ui.small, { color: colors.mutedForeground }]}>
                {tr(`${CATEGORY_LABELS[UNITS[unitId].category]} · ${money(UNITS[unitId].cost)} للوحدة · ${newLineCapacity(unitId)} سنوياً بعد الفتح`, `${CATEGORY_LABELS[UNITS[unitId].category]} · ${money(UNITS[unitId].cost)} each · ${newLineCapacity(unitId)} a year once open`)}
              </Text>
            </View>
            <Button
              compact
              tone="secondary"
              icon="lock-open-outline"
              label={tr(`فتح · ${money(lineFee(unitId))}`, `Open · ${money(lineFee(unitId))}`)}
              disabled={nation.treasury < lineFee(unitId)}
              onPress={() => campaign.apply(openProductionLine(world, playerId, unitId))}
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
                  <Button compact tone="secondary" icon="flask-outline" label={tr('تطوير وطني', 'Develop alone')} onPress={() => campaign.apply(startResearch(world, playerId, tech.id))} />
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
            <Button compact tone="success" icon="enter-outline" label={tr('الانضمام للبرنامج', 'Join programme')} onPress={() => campaign.apply(joinProgramme(world, playerId, ownerId, project.techId))} />
          </View>
        ))}
      </Card>

      <ProductionSheet campaign={campaign} world={world} unitId={building} onClose={() => setBuilding(null)} />
      <Sheet visible={!!partnerFor} title={tr('اختر شريك التطوير', 'Choose a partner')} onClose={() => setPartnerFor(null)}>
        {partners.length ? (
          partners.map((partner) => (
            <Button
              key={partner.id}
              tone="secondary"
              label={tr(`${nationName(world, partner.id)} · خزينة ${money(partner.treasury)}`, `${nationName(world, partner.id)} · treasury ${money(partner.treasury)}`)}
              onPress={() => {
                if (partnerFor) campaign.apply(startResearch(world, playerId, partnerFor, partner.id));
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

function ProductionSheet({
  campaign,
  world,
  unitId,
  onClose,
}: {
  campaign: Campaign;
  world: World;
  unitId: UnitId | null;
  onClose: () => void;
}) {
  const colors = useColors();
  const [quantity, setQuantity] = useState(10);
  if (!unitId) return null;
  const nation = world.nations[world.playerId!];
  const def = UNITS[unitId];
  const capacity = annualCapacity(world, nation, unitId);
  const affordable = Math.floor(nation.treasury / def.cost);
  const max = Math.max(0, Math.min(affordable, capacity * 3));
  const amount = Math.min(quantity, max);
  return (
    <Sheet visible title={tr(`إنتاج ${def.name}`, `Build ${def.name}`)} onClose={onClose}>
      <Card>
        <Line label={tr('سعر الوحدة', 'Unit price')} value={money(def.cost)} />
        <Line label={tr('الطاقة السنوية', 'Annual capacity')} value={count(capacity)} />
        <Line label={tr('هجوم / دفاع / جو', 'Attack / defence / air')} value={`${def.ground} / ${def.defense} / ${def.air}`} />
        {def.stealth ? <Line label={tr('الشبحية', 'Stealth')} value={percent(def.stealth, 0)} /> : null}
        <View style={[ui.row, { justifyContent: 'space-between' }]}>
          <Text style={[ui.text, { color: colors.mutedForeground }]}>{tr('الكمية', 'Quantity')}</Text>
          <QuantityInput value={amount} max={max} step={Math.max(1, Math.round(capacity / 12))} onChange={setQuantity} />
        </View>
        <Line label={tr('الكلفة الإجمالية', 'Total cost')} value={money(amount * def.cost)} tone={colors.primary} />
        <Line label={tr('مدة التسليم', 'Delivery')} value={tr(`~${Math.ceil((amount / Math.max(1, capacity)) * WEEKS_PER_YEAR)} أسبوع`, `~${Math.ceil((amount / Math.max(1, capacity)) * WEEKS_PER_YEAR)} wk`)} />
      </Card>
      <Button
        label={tr('اعتماد الطلب', 'Place order')}
        icon="checkmark-outline"
        disabled={amount <= 0}
        onPress={() => {
          if (campaign.apply(queueProduction(world, world.playerId!, unitId, amount)).ok) onClose();
        }}
      />
    </Sheet>
  );
}
