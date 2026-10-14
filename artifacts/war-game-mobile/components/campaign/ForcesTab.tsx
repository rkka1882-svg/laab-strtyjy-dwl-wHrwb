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
  militaryPower,
  nationGdp,
  powerStandings,
  projectCost,
  queueProduction,
  researchBlocker,
  setMilitarySpending,
  startResearch,
  unitPower,
  weeklyIncome,
  weeklyUpkeep,
  type UnitId,
  type World,
} from '@/engine';
import { useColors } from '@/hooks/useColors';
import type { Campaign } from '@/hooks/useCampaign';
import { count, money, percent, power } from './format';
import { Button, Card, Chip, Line, ProgressBar, QuantityInput, SectionTitle, Sheet, Stat, ui } from './ui';

const SPENDING = [0.01, 0.02, 0.035, 0.05, 0.08, 0.12];

export function ForcesTab({ campaign, world }: { campaign: Campaign; world: World }) {
  const colors = useColors();
  const playerId = world.playerId!;
  const nation = world.nations[playerId];
  const [building, setBuilding] = useState<UnitId | null>(null);
  const [partnerFor, setPartnerFor] = useState<string | null>(null);
  const rank = powerStandings(world).findIndex((row) => row.id === playerId) + 1;
  const income = weeklyIncome(world, nation);
  const upkeep = weeklyUpkeep(nation.inventory);
  const producible = UNIT_IDS.filter((unitId) => annualCapacity(world, nation, unitId) > 0);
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
        <Stat icon="shield-outline" label="القوة العسكرية" value={power(militaryPower(world, playerId))} />
        <Stat icon="podium-outline" label="الترتيب العالمي" value={`#${rank}`} tone={colors.primary} />
        <Stat icon="flask-outline" label="الفعالية" value={`×${combatMultiplier(nation).toFixed(2)}`} tone={colors.success} />
      </View>

      <SectionTitle title="الميزانية الدفاعية" subtitle={`ناتجك ${money(nationGdp(world, playerId))} سنوياً`} />
      <Card>
        <Text style={[ui.small, { color: colors.mutedForeground }]}>
          نسبة الإنفاق العسكري من الناتج. الإنفاق فوق 3٪ يبطئ نمو الاقتصاد.
        </Text>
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
        <Line label="الإنفاق الحالي" value={percent(nation.milShare)} />
        <Line label="دخل المشتريات الأسبوعي" value={money(income)} tone={colors.success} />
        <Line label="صيانة المعدات أسبوعياً" value={money(upkeep)} tone={colors.destructive} />
        <Line label="صافي أسبوعي" value={money(income - upkeep)} tone={income >= upkeep ? colors.success : colors.destructive} />
        <Line label="الخزينة الحربية" value={money(nation.treasury)} tone={colors.primary} />
      </Card>

      <SectionTitle title="الترسانة" subtitle="كل الوحدات تحت قيادتك" />
      <Card>
        {inventory.length ? (
          inventory.map(([unitId, n]) => (
            <Line
              key={unitId}
              label={`${UNITS[unitId].name} · ${CATEGORY_LABELS[UNITS[unitId].category]}`}
              value={`${count(n)} · قوة ${power(unitPower(UNITS[unitId]) * n)}`}
            />
          ))
        ) : (
          <Text style={[ui.text, { color: colors.mutedForeground }]}>لا قوات متبقية.</Text>
        )}
      </Card>

      <SectionTitle title="خطوط الإنتاج" subtitle="ما تستطيع تصنيعه أو تجنيده محلياً" />
      {nation.orders.length ? (
        <Card>
          <Text style={[ui.strong, { color: colors.foreground }]}>قيد التصنيع</Text>
          {nation.orders.map((order) => {
            const weeks = Math.ceil(
              (order.remaining / Math.max(1, annualCapacity(world, nation, order.unitId))) * WEEKS_PER_YEAR,
            );
            return <Line key={order.unitId} label={UNITS[order.unitId].name} value={`${count(order.remaining)} متبقية · ~${weeks} أسبوع`} />;
          })}
        </Card>
      ) : null}
      <Card>
        {producible.map((unitId) => (
          <View key={unitId} style={[ui.row, { minHeight: 40 }]}>
            <View style={ui.flex}>
              <Text style={[ui.strong, { color: colors.foreground, fontSize: 11 }]}>{UNITS[unitId].name}</Text>
              <Text style={[ui.small, { color: colors.mutedForeground }]}>
                {money(UNITS[unitId].cost)} للوحدة · {count(annualCapacity(world, nation, unitId))} سنوياً
              </Text>
            </View>
            <Button compact tone="secondary" icon="construct-outline" label="إنتاج" onPress={() => setBuilding(unitId)} />
          </View>
        ))}
      </Card>

      <SectionTitle title="البحث والتطوير" subtitle="برامج تفتح خطوط إنتاج جديدة أو ترفع الفعالية" />
      {nation.research.map((project) => (
        <Card key={project.techId}>
          <Text style={[ui.strong, { color: colors.foreground }]}>{TECHS[project.techId].name}</Text>
          <Text style={[ui.small, { color: colors.mutedForeground }]}>
            {project.partnerId ? `بالشراكة مع ${world.nations[project.partnerId]?.name}` : 'برنامج وطني'} · {percent(project.progress, 0)}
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
                {tech.doctrine ? ` (المستوى ${nation.techLevel + 1})` : ''}
              </Text>
              <Text style={[ui.small, { color: colors.mutedForeground }]}>
                {tech.description} · {money(projectCost(tech, nation))} · {tech.weeks} أسبوع
                {blocker ? ` · ${blocker}` : ''}
              </Text>
              {!blocker ? (
                <View style={ui.wrap}>
                  <Button compact tone="secondary" icon="flask-outline" label="تطوير وطني" onPress={() => campaign.apply(startResearch(world, playerId, tech.id))} />
                  {!tech.doctrine ? (
                    <Button compact tone="success" icon="git-merge-outline" label="تطوير مشترك" onPress={() => setPartnerFor(tech.id)} />
                  ) : null}
                </View>
              ) : null}
            </View>
          );
        })}
        {foreignProgrammes.map(({ ownerId, project }) => (
          <View key={`${ownerId}-${project.techId}`} style={{ gap: 6, paddingVertical: 4 }}>
            <Text style={[ui.strong, { color: colors.foreground, fontSize: 11 }]}>
              {TECHS[project.techId].name} · {world.nations[ownerId].name}
            </Text>
            <Text style={[ui.small, { color: colors.mutedForeground }]}>
              انضم كشريك: تتقاسمان الكلفة وتحصل على خط الإنتاج عند الاكتمال ({percent(project.progress, 0)}).
            </Text>
            <Button compact tone="success" icon="enter-outline" label="الانضمام للبرنامج" onPress={() => campaign.apply(joinProgramme(world, playerId, ownerId, project.techId))} />
          </View>
        ))}
      </Card>

      <ProductionSheet campaign={campaign} world={world} unitId={building} onClose={() => setBuilding(null)} />
      <Sheet visible={!!partnerFor} title="اختر شريك التطوير" onClose={() => setPartnerFor(null)}>
        {partners.length ? (
          partners.map((partner) => (
            <Button
              key={partner.id}
              tone="secondary"
              label={`${partner.name} · خزينة ${money(partner.treasury)}`}
              onPress={() => {
                if (partnerFor) campaign.apply(startResearch(world, playerId, partnerFor, partner.id));
                setPartnerFor(null);
              }}
            />
          ))
        ) : (
          <Text style={[ui.text, { color: colors.mutedForeground }]}>لا حلفاء أو دول بعلاقات ممتازة (60+) للشراكة بعد.</Text>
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
    <Sheet visible title={`إنتاج ${def.name}`} onClose={onClose}>
      <Card>
        <Line label="سعر الوحدة" value={money(def.cost)} />
        <Line label="الطاقة السنوية" value={count(capacity)} />
        <Line label="هجوم / دفاع / جو" value={`${def.ground} / ${def.defense} / ${def.air}`} />
        {def.stealth ? <Line label="الشبحية" value={percent(def.stealth, 0)} /> : null}
        <View style={[ui.row, { justifyContent: 'space-between' }]}>
          <Text style={[ui.text, { color: colors.mutedForeground }]}>الكمية</Text>
          <QuantityInput value={amount} max={max} step={Math.max(1, Math.round(capacity / 12))} onChange={setQuantity} />
        </View>
        <Line label="الكلفة الإجمالية" value={money(amount * def.cost)} tone={colors.primary} />
        <Line label="مدة التسليم" value={`~${Math.ceil((amount / Math.max(1, capacity)) * WEEKS_PER_YEAR)} أسبوع`} />
      </Card>
      <Button
        label="اعتماد الطلب"
        icon="checkmark-outline"
        disabled={amount <= 0}
        onPress={() => {
          if (campaign.apply(queueProduction(world, world.playerId!, unitId, amount)).ok) onClose();
        }}
      />
    </Sheet>
  );
}
