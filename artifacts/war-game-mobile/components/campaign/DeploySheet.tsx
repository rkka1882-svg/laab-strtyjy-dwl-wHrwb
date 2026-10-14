import { useEffect, useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import {
  CATEGORY_LABELS,
  CATEGORY_ORDER,
  UNITS,
  STRATEGIES,
  TARGET_HINTS,
  TARGET_LABELS,
  availableTargets,
  canDeployOverseas,
  launchOptions,
  isAtWar,
  nationName,
  previewBattle,
  terrainOf,
  type AttackPlan,
  type BattleReport,
  type Strategy,
  type StrikeTarget,
  type Inventory,
  type UnitId,
  type World,
} from '@/engine';
import { useColors } from '@/hooks/useColors';
import { count, money, percent, power } from './format';
import { Button, Card, Chip, Line, ProgressBar, QuantityInput, Sheet, ui } from './ui';

const MODE_LABEL = {
  direct: 'هجوم بري عبر حدودك',
  allied: 'عبور من أراضي حليف (−10٪ للقوات البرية)',
  overseas: 'إنزال جوي وكوماندوز فقط: لا حدود برية',
};

type Props = {
  world: World;
  territoryId: string | null;
  onClose: () => void;
  onLaunch: (force: Inventory, plan: AttackPlan) => void;
};

const STRATEGY_ORDER: Strategy[] = ['standard', 'blitz', 'siege', 'air', 'flank'];

export function DeploySheet({ world, territoryId, onClose, onLaunch }: Props) {
  const colors = useColors();
  const playerId = world.playerId!;
  const nation = world.nations[playerId];
  const [force, setForce] = useState<Inventory>({});
  const [confirmWar, setConfirmWar] = useState(false);
  const [strategy, setStrategy] = useState<Strategy>('standard');
  const [fromId, setFromId] = useState<string | null>(null);
  const [target, setTarget] = useState<StrikeTarget>('front');
  const launches = useMemo(
    () => (territoryId ? launchOptions(world, playerId, territoryId) : []),
    [world, playerId, territoryId],
  );

  useEffect(() => {
    setForce({});
    setConfirmWar(false);
    setStrategy('standard');
    setFromId(null);
    setTarget('front');
  }, [territoryId]);

  const chosenLaunch = launches.find((option) => option.id === fromId) ?? launches[0];
  const plan: AttackPlan = { fromId: chosenLaunch?.id ?? null, strategy, target };
  const mode = chosenLaunch?.mode ?? 'overseas';
  const available = useMemo(
    () =>
      (Object.entries(nation.inventory) as [UnitId, number][])
        .filter(([unitId, n]) => n > 0 && UNITS[unitId].category !== 'airDefense')
        .sort(
          ([a], [b]) =>
            CATEGORY_ORDER.indexOf(UNITS[a].category) - CATEGORY_ORDER.indexOf(UNITS[b].category),
        ),
    [nation.inventory],
  );
  const usable = (unitId: UnitId) => mode !== 'overseas' || canDeployOverseas(unitId);
  const preview = territoryId ? previewBattle(world, playerId, territoryId, force, plan) : null;
  const defenderId = territoryId ? world.territories[territoryId].ownerId : null;
  const declaresWar = !!defenderId && !isAtWar(world, playerId, defenderId);
  const deployed = Object.values(force).some((n) => (n ?? 0) > 0);

  function preset(share: number, filter: (unitId: UnitId) => boolean = () => true) {
    const next: Inventory = {};
    for (const [unitId, n] of available) {
      if (usable(unitId) && filter(unitId)) {
        const amount = Math.floor(n * share);
        if (amount > 0) next[unitId] = amount;
      }
    }
    setForce(next);
  }

  function launch() {
    if (declaresWar && !confirmWar) {
      setConfirmWar(true);
      return;
    }
    onLaunch(force, plan);
  }

  if (!territoryId || !preview || !defenderId) return null;
  const terrain = terrainOf(territoryId);
  const defenders = Object.entries(preview.defenderForce) as [UnitId, number][];

  return (
    <Sheet visible={!!territoryId} title={`تجهيز الهجوم على ${world.territories[territoryId].name}`} onClose={onClose}>
      <Card>
        <Text style={[ui.text, { color: colors.mutedForeground }]}>{MODE_LABEL[preview.mode]}</Text>
        <Text style={[ui.text, { color: colors.mutedForeground }]}>
          {terrain.label}: دفاع +{terrain.defense}٪{terrain.river ? ` · عبور نهر ${terrain.river} يبطئ القوات البرية` : ''}.
          الجبال والأدغال تعيق الدبابات وتمنح الهاون والمدفعية المدافعة ميزة الكمين.
        </Text>
        <Text style={[ui.strong, { color: colors.foreground }]}>نقطة الانطلاق</Text>
        <View style={ui.wrap}>
          {launches.length ? (
            launches.map((option) => (
              <Chip
                key={option.id}
                label={`${world.territories[option.id].name}${option.mode === 'allied' ? ' (أرض حليف)' : ''}`}
                active={chosenLaunch?.id === option.id}
                onPress={() => setFromId(option.id)}
              />
            ))
          ) : (
            <Chip label="إنزال جوي وبحري" active onPress={() => undefined} />
          )}
        </View>
        <Text style={[ui.strong, { color: colors.foreground }]}>الهدف</Text>
        <View style={ui.wrap}>
          {availableTargets(world, territoryId!).map((key) => (
            <Chip key={key} label={TARGET_LABELS[key]} active={target === key} onPress={() => setTarget(key)} />
          ))}
        </View>
        <Text style={[ui.small, { color: target === 'capital' ? colors.destructive : colors.warning }]}>{TARGET_HINTS[target]}</Text>
        <Text style={[ui.strong, { color: colors.foreground }]}>خطة الهجوم</Text>
        <View style={ui.wrap}>
          {STRATEGY_ORDER.map((key) => (
            <Chip key={key} label={STRATEGIES[key].name} active={strategy === key} onPress={() => setStrategy(key)} />
          ))}
        </View>
        <Text style={[ui.small, { color: colors.warning }]}>{STRATEGIES[strategy].description}</Text>
        <Text style={[ui.strong, { color: colors.foreground }]}>القوات</Text>
        <View style={ui.wrap}>
          <Chip label="تصفير" active={!deployed} onPress={() => setForce({})} />
          <Chip label="ربع القوات" active={false} onPress={() => preset(0.25)} />
          <Chip label="نصف القوات" active={false} onPress={() => preset(0.5)} />
          <Chip label="جوي فقط" active={false} onPress={() => preset(0.5, (id) => ['drone', 'fighter', 'bomber'].includes(UNITS[id].category))} />
        </View>
      </Card>

      {available.map(([unitId, total]) => {
        const def = UNITS[unitId];
        const value = force[unitId] ?? 0;
        const allowed = usable(unitId);
        return (
          <Card key={unitId} style={!allowed ? styles.blocked : undefined}>
            <View style={ui.row}>
              <View style={ui.flex}>
                <Text style={[ui.strong, { color: colors.foreground }]}>{def.name}</Text>
                <Text style={[ui.small, { color: colors.mutedForeground }]}>
                  {CATEGORY_LABELS[def.category]} · متاح {count(total)}
                  {!allowed ? ' · لا يصل لهذا الإقليم' : ''}
                </Text>
              </View>
              {allowed ? (
                <QuantityInput
                  value={value}
                  max={total}
                  step={Math.max(1, Math.round(total / 20))}
                  onChange={(n) => setForce((current) => ({ ...current, [unitId]: n }))}
                />
              ) : null}
            </View>
          </Card>
        );
      })}

      <Card>
        <Text style={[ui.strong, { color: colors.foreground }]}>تقدير الاستخبارات</Text>
        <Line
          label="فرصة السيطرة"
          value={preview.winChance > 0 ? percent(preview.winChance, 0) : 'ضربة فقط: لا قوات احتلال'}
          tone={preview.winChance >= 0.6 ? colors.success : preview.winChance >= 0.4 ? colors.warning : colors.destructive}
        />
        <ProgressBar value={preview.winChance} color={preview.winChance >= 0.6 ? colors.success : colors.destructive} />
        <Line label="التفوق الجوي" value={percent(preview.airSuperiority, 0)} />
        <Line label="ميزان القوى" value={`${preview.ratio.toFixed(2)} : 1`} />
        <Line label="المدافع" value={nationName(world, defenderId)} />
        {preview.alliedDefenders.length ? (
          <Line label="حلفاء سيتدخلون" value={preview.alliedDefenders.map((id) => nationName(world, id)).slice(0, 4).join('، ')} tone={colors.warning} />
        ) : null}
        <Text style={[ui.small, { color: colors.mutedForeground }]}>
          الحامية المتوقعة: {defenders.slice(0, 6).map(([id, n]) => `${UNITS[id].name} ${count(n)}`).join(' · ') || 'لا شيء'}
        </Text>
      </Card>

      {confirmWar ? (
        <Card style={{ borderColor: colors.destructive }}>
          <Text style={[ui.text, { color: colors.foreground }]}>
            هذا الهجوم يعني إعلان الحرب على {nationName(world, defenderId)}، وستسوء علاقاتك مع حلفائها. اضغط مرة أخرى للتأكيد.
          </Text>
        </Card>
      ) : null}
      <Button
        label={confirmWar ? 'تأكيد إعلان الحرب والهجوم' : 'إصدار أمر الهجوم'}
        icon="flash-outline"
        tone="danger"
        disabled={!deployed}
        onPress={launch}
      />
    </Sheet>
  );
}

export function BattleReportSheet({
  world,
  report,
  onClose,
}: {
  world: World;
  report: BattleReport | null;
  onClose: () => void;
}) {
  const colors = useColors();
  if (!report) return null;
  const playerAttacked = report.attackerId === world.playerId;
  const operationWon = report.conclusion && !report.strikeOnly ? report.captured : report.attackerWon;
  const won = playerAttacked ? operationWon : !operationWon;
  const title = report.captured
    ? `سقط ${world.territories[report.territoryId].name}`
    : report.strikeOnly
      ? 'نتيجة الضربة الجوية'
      : report.conclusion
        ? 'تقرير نهاية العملية'
      : report.attackerWon
        ? 'تقدم ميداني'
        : 'صُدّ الهجوم';
  return (
    <Sheet visible title={title} onClose={onClose}>
      <Card style={{ borderColor: won ? colors.success : colors.destructive }}>
        {report.conclusion ? <Text style={[ui.strong, { color: colors.foreground }]}>{report.conclusion}</Text> : null}
        {report.durationWeeks !== undefined ? <Line label="مدة العملية" value={`${report.durationWeeks} أسبوعاً داخل اللعبة`} /> : null}
        {report.defenderPowerBefore !== undefined ? <Line label="قوة العدو قبل العملية" value={power(report.defenderPowerBefore)} /> : null}
        {report.defenderPowerAfter !== undefined ? <Line label="قوة العدو بعد العملية" value={power(report.defenderPowerAfter)} /> : null}
        <Text style={[ui.strong, { color: won ? colors.success : colors.destructive }]}>
          {report.captured
            ? `انتقلت السيطرة إلى ${nationName(world, report.attackerId)}.`
            : report.attackerWon
              ? `تراجعت سيطرة المدافع إلى ${report.controlLeft}٪ (−${report.controlDamage}).`
              : 'لم يحقق الهجوم أهدافه.'}
        </Text>
        {report.eliminated ? (
          <Text style={[ui.text, { color: colors.foreground }]}>سقطت حكومة {nationName(world, report.defenderId)} بالكامل.</Text>
        ) : null}
        <Line label="الخطة" value={STRATEGIES[report.strategy].name} />
        <Line label="الهدف" value={TARGET_LABELS[report.target]} />
        <Line label="خسائر اقتصادية للمدافع" value={money(report.economicDamage)} tone={colors.destructive} />
        <Line label="ضحايا مدنيون" value={count(report.civilians)} tone={colors.destructive} />
        {report.destroyed ? <Line label="منشآت مدمرة" value={report.destroyed} tone={colors.warning} /> : null}
        {report.fromId ? <Line label="انطلق الهجوم من" value={world.territories[report.fromId]?.name ?? ''} /> : null}
        <Line label="ميزان القوى" value={`${report.ratio.toFixed(2)} : 1`} />
        <Line label="التفوق الجوي" value={percent(report.airSuperiority, 0)} />
        <Line label="التضاريس" value={`${report.terrain.label}${report.terrain.river ? ` · نهر ${report.terrain.river}` : ''}`} />
        {report.alliedDefenders.length ? (
          <Line label="تدخل حلفاء المدافع" value={report.alliedDefenders.map((id) => nationName(world, id)).slice(0, 4).join('، ')} />
        ) : null}
      </Card>
      <Losses title={`خسائر ${nationName(world, report.attackerId)}`} losses={report.attackerLosses} />
      <Losses title={`خسائر ${nationName(world, report.defenderId)} وحلفائها`} losses={report.defenderLosses} />
      <Button label="العودة للخريطة" tone="secondary" onPress={onClose} />
    </Sheet>
  );
}

function Losses({ title, losses }: { title: string; losses: Inventory }) {
  const colors = useColors();
  const rows = Object.entries(losses) as [UnitId, number][];
  return (
    <Card>
      <Text style={[ui.strong, { color: colors.foreground }]}>{title}</Text>
      {rows.length ? (
        rows.map(([unitId, n]) => <Line key={unitId} label={UNITS[unitId].name} value={count(n)} tone={colors.destructive} />)
      ) : (
        <Text style={[ui.small, { color: colors.mutedForeground }]}>بلا خسائر تُذكر.</Text>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  blocked: { opacity: 0.5 },
});
