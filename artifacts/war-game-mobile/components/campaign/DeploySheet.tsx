import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import {
  CATEGORY_LABELS,
  CATEGORY_ORDER,
  UNITS,
  STRATEGIES,
  MAX_CONCURRENT_OPERATIONS,
  availableTargets,
  canDeployOverseas,
  carrierCover,
  combatMultiplier,
  backlashPreview,
  BREAK_ALLIANCE_AT,
  ARM_VICTIM_AT,
  corpsEdge,
  corpsView,
  landingLoad,
  landingSlot,
  seaLift,
  xpRank,
  areAllied,
  hasCoast,
  inventoryPower,
  isNavalUnit,
  strategyFit,
  committedForce,
  launchOptions,
  isAtWar,
  nationName,
  labels,
  placeName,
  say,
  tr,
  previewBattle,
  assessCommand,
  commandExplanation,
  terrainOf,
  categoryFit,
  planForces,
  FORCE_PLAN_ORDER,
  type AttackPlan,
  type ForcePlan,
  type ForcePlanKey,
  type BattleCondition,
  type BattleLogistics,
  type BattleReport,
  type CombatOperation,
  type Strategy,
  type StrategyFit,
  type StrikeTarget,
  type Inventory,
  type MapPoint,
  type UnitCategory,
  type UnitId,
  type World,
} from '@/engine';
import { UnitIcon } from '@/components/game/unitIcons';
import { useColors } from '@/hooks/useColors';
import { count, money, percent, power, unitKind } from './format';
import { Button, CATEGORY_ICONS, Chip, Glyph, Pill, SKINS, Slider, ProgressBar, Sheet, ui, type GlyphName } from './ui';

const MODE_LABEL = labels({
  direct: ['عبر حدودك', 'Across your border'],
  allied: ['من أرض حليف −10٪', 'From allied land −10%'],
  overseas: ['إنزال جوي وبحري', 'Air & sea landing'],
});

const TARGET_ICONS: Record<StrikeTarget, GlyphName> = {
  front: 'sword-cross',
  capital: 'city',
  airport: 'airport',
  port: 'anchor',
  oil: 'oil',
  mines: 'pickaxe',
};

const TARGET_SHORT: Record<StrikeTarget, string> = labels({
  front: ['الجبهة', 'Front'],
  capital: ['العاصمة', 'Capital'],
  airport: ['المطارات', 'Airports'],
  port: ['الموانئ', 'Ports'],
  oil: ['النفط', 'Oil'],
  mines: ['المناجم', 'Mines'],
});

const STRATEGY_ICONS: Record<Strategy, GlyphName> = {
  standard: 'chess-knight',
  blitz: 'lightning-bolt',
  siege: 'castle',
  air: 'airplane',
  flank: 'arrow-decision',
};

const CONDITION_ICONS: Record<BattleCondition, { icon: GlyphName; good: boolean }> = {
  combined: { icon: 'puzzle', good: true },
  unbalanced: { icon: 'puzzle', good: false },
  entrenched: { icon: 'wall', good: false },
  fatigue: { icon: 'battery-low', good: false },
  urban: { icon: 'city-variant', good: false },
  winter: { icon: 'snowflake', good: false },
  mud: { icon: 'water', good: false },
  supply: { icon: 'truck-alert', good: false },
  collapse: { icon: 'flag-outline', good: true },
  mobilized: { icon: 'account-group', good: false },
  pressure: { icon: 'shield-alert', good: false },
};


/** Where the assault sets out from: a launch territory and the exact pinned spot inside it. */
export type LaunchPin = { fromId: string | null; point: MapPoint };

type Props = {
  world: World;
  territoryId: string | null;
  /** Current rally point (the player's pin, or the default border point). */
  pin: LaunchPin | null;
  /** Temporarily hides the sheet so the player can tap a rally point on the map. */
  hidden?: boolean;
  onPickPin: () => void;
  onClose: () => void;
  onLaunch: (force: Inventory, plan: AttackPlan) => void;
  /** Send extra units to a front this player already has open on the territory. */
  onReinforce?: (operationId: string, units: Inventory) => void;
};

const STRATEGY_ORDER: Strategy[] = ['standard', 'blitz', 'siege', 'air', 'flank'];

/** Square icon option: one tap, no reading needed. */
function IconOption({ icon, label, active, onPress, tone, fit = 'normal' }: {
  icon: GlyphName; label: string; active: boolean; onPress: () => void; tone?: string; fit?: StrategyFit;
}) {
  const colors = useColors();
  const color = active ? colors.primaryForeground : tone ?? colors.foreground;
  const badge = fit === 'good' ? colors.success : fit === 'poor' ? colors.destructive : null;
  return (
    <Pressable
      onPress={onPress}
      style={[
        styles.option,
        { backgroundColor: active ? colors.primary : colors.secondary, borderColor: badge ?? (active ? colors.primary : colors.border) },
        fit === 'poor' && !active ? { opacity: 0.55 } : null,
      ]}
      accessibilityLabel={label}
    >
      {badge ? (
        <View style={[styles.fitBadge, { backgroundColor: badge }]}>
          <Glyph name={fit === 'good' ? 'check-bold' : 'close-thick'} size={8} color="#FFFFFF" />
        </View>
      ) : null}
      <Glyph name={icon} size={18} color={color} />
      <Text style={[styles.optionLabel, { color }]} numberOfLines={1}>{label}</Text>
    </Pressable>
  );
}

/** One weapon: icon, name, live "chosen / available", and a drag slider — no +/− buttons, no typing. */
function UnitSliderRow({ unitId, free, value, committed = 0, onChange, nested = false }: {
  unitId: UnitId; free: number; value: number; committed?: number; onChange: (count: number) => void; nested?: boolean;
}) {
  const colors = useColors();
  const def = UNITS[unitId];
  const active = value > 0;
  return (
    <View style={nested ? styles.modelRow : [styles.unitRow, { backgroundColor: colors.card, borderColor: active ? colors.primary : colors.border }]}>
      <View style={ui.row}>
        <UnitIcon unitId={unitId} size={24} color={active ? colors.primary : colors.mutedForeground} />
        <View style={ui.flex}>
          <Text style={[ui.strong, { color: colors.foreground }]} numberOfLines={1}>{def.name}</Text>
          <Text style={[styles.tileLabel, { color: colors.mutedForeground }]} numberOfLines={1}>
            {unitKind(unitId)}
            {committed > 0 ? tr(` · في الجبهة ${count(committed)}`, ` · ${count(committed)} at the front`) : ''}
          </Text>
        </View>
        <Text style={[styles.tileCount, { color: active ? colors.success : colors.mutedForeground }]}>
          {count(value)}<Text style={{ color: colors.mutedForeground, fontWeight: '600' }}> / {count(free)}</Text>
        </Text>
      </View>
      {/* Exact units for small stocks, 0.5% steps for large ones. */}
      <Slider value={free ? value / free : 0} step={1 / Math.min(free, 200)} onChange={(v) => onChange(Math.round(v * free))} />
    </View>
  );
}

const PLAN_ICONS: Record<ForcePlanKey, GlyphName> = { lean: 'shield-home', decisive: 'star-four-points', overwhelming: 'lightning-bolt' };
const PLAN_TITLES = labels<ForcePlanKey>({
  lean: ['اقتصادي', 'Lean'],
  decisive: ['موصى به', 'Recommended'],
  overwhelming: ['ساحق', 'Crushing'],
});
const PLAN_HINTS = labels<ForcePlanKey>({
  lean: ['أقل قوة تكفي للفوز، والباقي يبقى للدفاع عن أرضك', 'Least force that wins; the rest stays home to defend'],
  decisive: ['تقدم ثابت وخسائر قليلة', 'Steady advance, few losses'],
  overwhelming: ['أسرع سقوط للإقليم', 'Fastest fall of the territory'],
});

/** One of the commander's suggested forces: how long it takes, what it costs, how much it sends. */
function PlanCard({ plan, active, onPress }: { plan: ForcePlan; active: boolean; onPress: () => void }) {
  const colors = useColors();
  const title = PLAN_TITLES[plan.key];
  const gold = SKINS.primary.fill;
  const tone = !plan.reached ? colors.warning : active ? gold : colors.foreground;
  // A sliver of a large army would round to "0%"; it still sends real units.
  const sharePart = plan.share > 0 && plan.share < 0.01 ? '<1%' : percent(plan.share, 0);
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      accessibilityLabel={`${title}: ${PLAN_HINTS[plan.key]}`}
      style={({ pressed }) => [
        styles.planCard,
        { borderColor: active ? gold : colors.border, backgroundColor: active ? 'rgba(221,174,85,0.10)' : colors.card },
        pressed && !active && { backgroundColor: 'rgba(255,255,255,0.06)' },
      ]}
    >
      <View style={styles.planHead}>
        <Glyph name={PLAN_ICONS[plan.key]} size={13} color={active ? gold : colors.mutedForeground} />
        <Text style={[styles.planTitle, { color: active ? gold : colors.foreground }]} numberOfLines={1}>{title}</Text>
      </View>
      <Text style={[styles.planBig, { color: tone }]} numberOfLines={1}>
        {plan.weeks ? tr(`~${count(plan.weeks)} أسبوع`, `~${count(plan.weeks)} wk`) : tr('ضربة', 'Strike')}
      </Text>
      <Text style={[styles.planLine, { color: colors.mutedForeground }]} numberOfLines={1}>
        {tr(`يرسل ${sharePart} من الجيش`, `Sends ${sharePart} of army`)}
      </Text>
      <Text style={[styles.planLine, { color: plan.reached ? colors.mutedForeground : colors.warning }]} numberOfLines={1}>
        {plan.reached
          ? plan.winChance < 0.9
            ? tr(`فرصة ${percent(plan.winChance, 0)}`, `${percent(plan.winChance, 0)} odds`)
            : tr(`خسائر ${percent(plan.weeklyLoss, 1)}/أسبوع`, `Loses ${percent(plan.weeklyLoss, 1)}/wk`)
          : tr('أقصى ما لديك', 'All you can spare')}
      </Text>
    </Pressable>
  );
}

/**
 * One weapon family (all tank models, all fighters…) on a single slider, with how well it suits
 * this ground and plan. Tap the row to set each model on its own.
 */
function FamilyRow({ category, units, free, chosen, fit, expanded, onToggle, onChange, children }: {
  category: UnitCategory; units: UnitId[]; free: number; chosen: number; fit: number;
  expanded: boolean; onToggle: () => void; onChange: (share: number) => void; children?: ReactNode;
}) {
  const colors = useColors();
  const active = chosen > 0;
  const strong = fit >= 1.1;
  // A river alone takes every land unit to ×0.85; only a clear mismatch with the ground is flagged.
  const weak = fit <= 0.8;
  const canExpand = units.length > 1;
  return (
    <View style={[styles.unitRow, { backgroundColor: colors.card, borderColor: active ? 'rgba(221,174,85,0.45)' : colors.border }]}>
      <Pressable onPress={canExpand ? onToggle : undefined} disabled={!canExpand} style={ui.row}
        accessibilityRole={canExpand ? 'button' : undefined}
        accessibilityState={canExpand ? { expanded } : undefined}
        accessibilityLabel={CATEGORY_LABELS[category]}>
        <Glyph name={CATEGORY_ICONS[category]} size={22} color={active ? colors.foreground : colors.mutedForeground} />
        <View style={ui.flex}>
          <Text style={[ui.strong, { color: colors.foreground }]} numberOfLines={1}>{CATEGORY_LABELS[category]}</Text>
          <Text style={[styles.tileLabel, { color: colors.mutedForeground }]} numberOfLines={1}>
            {canExpand ? tr(`${units.length} طرازات · اضغط للتفصيل`, `${units.length} models · tap for each`) : UNITS[units[0]].name}
          </Text>
        </View>
        {strong || weak ? (
          <View style={[styles.fitTag, { borderColor: strong ? `${colors.success}88` : `${colors.destructive}88` }]}>
            <Glyph name={strong ? 'arrow-up-bold' : 'arrow-down-bold'} size={10} color={strong ? colors.success : colors.destructive} />
            <Text style={[styles.fitText, { color: strong ? colors.success : colors.destructive }]}>
              {strong ? tr('قوي هنا', 'Strong here') : tr('ضعيف هنا', 'Weak here')} ×{fit.toFixed(2)}
            </Text>
          </View>
        ) : null}
        <Text style={[styles.tileCount, { color: active ? colors.success : colors.mutedForeground }]}>
          {count(chosen)}<Text style={{ color: colors.mutedForeground, fontWeight: '600' }}> / {count(free)}</Text>
        </Text>
        {canExpand ? <Glyph name={expanded ? 'chevron-up' : 'chevron-down'} size={16} color={colors.mutedForeground} /> : null}
      </Pressable>
      <Slider value={free ? chosen / free : 0} step={1 / Math.max(1, Math.min(free, 200))} onChange={onChange} />
      {expanded ? <View style={styles.familyModels}>{children}</View> : null}
    </View>
  );
}

/** Shrinks the soldiers and vehicles in a sea landing to what the chosen ships can carry. */
function fitAboard(force: Inventory): Inventory {
  const lift = seaLift(force);
  const load = landingLoad(force);
  const scale = { troops: load.troops > lift.troops ? lift.troops / load.troops : 1, vehicles: load.vehicles > lift.vehicles ? lift.vehicles / load.vehicles : 1 };
  if (scale.troops === 1 && scale.vehicles === 1) return force;
  const out: Inventory = {};
  for (const [unitId, n] of Object.entries(force) as [UnitId, number][]) {
    const slot = landingSlot(unitId);
    const amount = slot ? Math.floor(n * scale[slot]) : n;
    if (amount > 0) out[unitId] = amount;
  }
  return out;
}

export function DeploySheet({ world, territoryId, pin, hidden, onPickPin, onClose, onLaunch, onReinforce }: Props) {
  const colors = useColors();
  const playerId = world.playerId!;
  const nation = world.nations[playerId];
  // null = untouched: half of every usable unit is ready, so attacking takes one tap.
  const [force, setForce] = useState<Inventory | null>(null);
  // Which commander plan drives the force: null = the default pick, 'manual' = the player's sliders.
  const [choice, setChoice] = useState<ForcePlanKey | 'manual' | null>(null);
  const [strategy, setStrategy] = useState<Strategy>('standard');
  const [target, setTarget] = useState<StrikeTarget>('front');
  const [openFamily, setOpenFamily] = useState<UnitCategory | null>(null);
  const [details, setDetails] = useState(false);
  const launches = useMemo(
    () => (territoryId ? launchOptions(world, playerId, territoryId) : []),
    [world, playerId, territoryId],
  );
  // A front this player is already fighting on this territory: the sheet switches to reinforcement.
  const existingOp = useMemo(
    () =>
      (world.operations ?? []).find(
        (op) => op.status === 'active' && op.attackerId === playerId && op.territoryId === territoryId,
      ) ?? null,
    [world, playerId, territoryId],
  );
  const reinforcing = !!existingOp;

  useEffect(() => {
    setForce(null);
    setChoice(null);
    setOpenFamily(null);
    setStrategy('standard');
    setTarget('front');
  }, [territoryId]);

  const chosenLaunch = launches.find((option) => option.id === pin?.fromId) ?? launches[0];
  const plan: AttackPlan = { fromId: chosenLaunch?.id ?? null, pin: pin?.point ?? null, strategy, target };
  const mode = chosenLaunch?.mode ?? 'overseas';
  const committed = useMemo(() => committedForce(world, playerId), [world, playerId]);
  const activeFronts = (world.operations ?? []).filter(
    (op) => op.attackerId === playerId && op.status === 'active',
  ).length;
  const atCap = activeFronts >= MAX_CONCURRENT_OPERATIONS;
  const available = useMemo(
    () =>
      (Object.entries(nation.inventory) as [UnitId, number][])
        .filter(([unitId, n]) => n > 0 && UNITS[unitId].category !== 'airDefense')
        .map(
          ([unitId, total]) =>
            [unitId, total, Math.max(0, total - (committed[unitId] ?? 0))] as [UnitId, number, number],
        )
        .sort(
          ([a], [b]) =>
            CATEGORY_ORDER.indexOf(UNITS[a].category) - CATEGORY_ORDER.indexOf(UNITS[b].category),
        ),
    [nation.inventory, committed],
  );
  // Ships reach only a coast. Across the sea, soldiers and tanks go only aboard ships with room
  // for them; aircraft, ships and commandos reach on their own.
  const coast = !!territoryId && hasCoast(territoryId);
  const fleetLift = useMemo(
    () => seaLift(Object.fromEntries(available.map(([unitId, , free]) => [unitId, free])) as Inventory),
    [available],
  );
  const usable = (unitId: UnitId) => {
    if (isNavalUnit(unitId)) return coast;
    if (mode !== 'overseas' || canDeployOverseas(unitId)) return true;
    const slot = landingSlot(unitId);
    return coast && !!slot && fleetLift[slot] > 0;
  };
  // The commander's three suggested forces, worked out with the real battle forecast.
  const plans = useMemo(() => {
    if (!territoryId || reinforcing) return null;
    const pool = available.filter(([unitId, , free]) => free > 0 && usable(unitId)).map(([unitId, , free]) => [unitId, free] as [UnitId, number]);
    return planForces(world, playerId, territoryId, pool, plan, mode === 'overseas' ? fitAboard : undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [world, playerId, territoryId, reinforcing, available, mode, strategy, target, chosenLaunch?.id, pin?.point.x, pin?.point.y]);
  // Opening the sheet picks the recommended plan when the army can reach it, else the lean one.
  const defaultPlan: ForcePlanKey | null = plans ? (plans.decisive.reached ? 'decisive' : plans.lean.reached ? 'lean' : null) : null;
  const activePlan = choice === 'manual' ? null : choice ?? defaultPlan;
  const planned = plans && activePlan ? plans[activePlan].force : null;
  const clampedForce = useMemo(() => {
    let next: Inventory = {};
    if (planned) {
      next = { ...planned };
    } else if (!force) {
      // Reinforcing sends every free unit that can reach (the new army); attacking sends half.
      for (const [unitId, , free] of available) {
        const amount = usable(unitId) ? Math.floor(free * (reinforcing ? 1 : 0.5)) : 0;
        if (amount > 0) next[unitId] = amount;
      }
    } else {
      for (const [unitId, n] of Object.entries(force) as [UnitId, number][]) {
        const free = available.find(([id]) => id === unitId)?.[2] ?? 0;
        if (n > 0) next[unitId] = Math.min(n, free);
      }
    }
    if (mode === 'overseas') next = fitAboard(next);
    return next;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [planned, force, available, mode, territoryId, reinforcing]);
  /** Any hand edit leaves the commander's plans: the sliders now decide. */
  function editForce(next: Inventory) {
    setChoice('manual');
    setForce(next);
  }
  const categories = useMemo(() => {
    const rows = new Map<UnitCategory, { free: number; units: UnitId[] }>();
    for (const [unitId, , free] of available) {
      if (!usable(unitId) || free <= 0) continue;
      const row = rows.get(UNITS[unitId].category) ?? { free: 0, units: [] };
      row.free += free;
      row.units.push(unitId);
      rows.set(UNITS[unitId].category, row);
    }
    return CATEGORY_ORDER.filter((c) => rows.has(c)).map((category) => ({ category, ...rows.get(category)! }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [available, mode, territoryId]);
  // On an existing front the forecast covers the whole committed force, old units plus the new.
  const previewForce = useMemo(() => {
    if (!existingOp) return clampedForce;
    const merged: Inventory = { ...existingOp.force };
    for (const [unitId, n] of Object.entries(clampedForce) as [UnitId, number][]) {
      merged[unitId] = (merged[unitId] ?? 0) + n;
    }
    return merged;
  }, [existingOp, clampedForce]);
  const preview = territoryId ? previewBattle(world, playerId, territoryId, previewForce, plan) : null;
  const defenderId = territoryId ? world.territories[territoryId].ownerId : null;
  const declaresWar = !!defenderId && !isAtWar(world, playerId, defenderId);
  const deployed = Object.values(clampedForce).some((n) => (n ?? 0) > 0);
  const freeTotal = categories.reduce((n, row) => n + row.free, 0);
  // Measured in fighting power, like the plans: a tank counts for more than a rifleman.
  const freePower = inventoryPower(Object.fromEntries(categories.flatMap((row) => row.units.map((id) => [id, available.find(([u]) => u === id)?.[2] ?? 0]))) as Inventory);
  const armyShare = freePower ? Math.min(1, inventoryPower(clampedForce) / freePower) : 0;
  const chosenTotal = Object.values(clampedForce).reduce((n, v) => n + (v ?? 0), 0);
  // A plain reading of strength: your effective power against theirs, before the player wonders.
  const defenderNation = defenderId ? world.nations[defenderId] : null;
  const attackerStrength = inventoryPower(previewForce) * (combatMultiplier(nation) || 1);
  const defenderStrength = preview && defenderNation ? inventoryPower(preview.defenderForce) * (combatMultiplier(defenderNation) || 1) : 0;

  const lift = seaLift(clampedForce);
  const load = landingLoad(clampedForce);
  const fighters = Object.entries(clampedForce).reduce((n, [unitId, c]) => n + (UNITS[unitId as UnitId].category === 'fighter' ? c ?? 0 : 0), 0);
  const backlash = defenderId && !reinforcing ? backlashPreview(world, playerId, defenderId) : [];
  const corps = corpsView(nation);

  function preset(share: number, filter: (unitId: UnitId) => boolean = () => true) {
    const next: Inventory = {};
    for (const [unitId, , free] of available) {
      if (usable(unitId) && filter(unitId)) {
        const amount = Math.floor(free * share);
        if (amount > 0) next[unitId] = amount;
      }
    }
    editForce(next);
  }

  function setFamily(category: UnitCategory, share: number) {
    const next: Inventory = { ...clampedForce };
    for (const [unitId, , free] of available) {
      if (UNITS[unitId].category !== category || !usable(unitId)) continue;
      const amount = Math.round(free * share);
      if (amount > 0) next[unitId] = amount;
      else delete next[unitId];
    }
    editForce(next);
  }

  function launch() {
    onLaunch(clampedForce, plan);
  }

  function reinforce() {
    if (existingOp) onReinforce?.(existingOp.id, clampedForce);
  }

  if (!territoryId || !preview || !defenderId) return null;
  const terrain = terrainOf(territoryId);
  const chanceTone = preview.winChance >= 0.6 ? colors.success : preview.winChance >= 0.4 ? colors.warning : colors.destructive;
  const command = assessCommand(world, playerId, territoryId, previewForce, plan, { preview });
  const verdict = preview.ratio >= 1.5
    ? { text: tr('قواتك أقوى بوضوح', 'Clearly stronger'), tone: colors.success }
    : preview.ratio >= 1.05
      ? { text: tr('أنت الأقوى قليلاً', 'Slight edge for you'), tone: colors.success }
      : preview.ratio >= 0.95
        ? { text: tr('القوى متكافئة تماماً', 'Evenly matched'), tone: colors.warning }
        : preview.ratio >= 0.66
          ? { text: tr('الخصم أقوى قليلاً — عزّز أو غيّر الخطة', 'Enemy slightly stronger — reinforce or change plan'), tone: colors.warning }
          : { text: tr('الخصم أقوى بكثير — الهجوم خطر', 'Much stronger enemy — attacking is risky'), tone: colors.destructive };

  const footer = (
    <>
      <View style={styles.stats}>
        <View style={styles.stat} accessibilityLabel={tr('قوة قواتك', 'Your force strength')}>
          <Glyph name="sword-cross" size={14} color={colors.success} />
          <Text style={[styles.statValue, { color: colors.success }]}>{power(attackerStrength)}</Text>
        </View>
        <View style={styles.stat} accessibilityLabel={tr('قوة خصمك وحلفائه', 'Enemy and allied strength')}>
          <Glyph name="shield-half-full" size={14} color={colors.destructive} />
          <Text style={[styles.statValue, { color: colors.destructive }]}>{power(defenderStrength)}</Text>
        </View>
        <View style={[styles.stat, { flex: 1.4 }]}>
          <Glyph name="flag-variant" size={14} color={chanceTone} />
          <Text style={[styles.statValue, { color: chanceTone }]}>
            {preview.winChance > 0 ? percent(preview.winChance, 0) : tr('ضربة', 'Strike')}
          </Text>
          <View style={ui.flex}><ProgressBar value={preview.winChance} color={chanceTone} /></View>
        </View>
        <View style={styles.stat}>
          <Glyph name="airplane" size={14} color={colors.mutedForeground} />
          <Text style={[styles.statValue, { color: colors.foreground }]}>{percent(preview.airSuperiority, 0)}</Text>
        </View>
        {Object.entries(clampedForce).some(([unitId, n]) => (n ?? 0) > 0 && isNavalUnit(unitId as UnitId)) ? (
          // Ships committed: how much of the sea off that coast the fleet will hold.
          <View style={styles.stat} accessibilityLabel={tr('السيطرة البحرية', 'Sea control')}>
            <Glyph name="ferry" size={14} color={colors.mutedForeground} />
            <Text style={[styles.statValue, { color: colors.foreground }]}>{percent(preview.seaControl, 0)}</Text>
          </View>
        ) : null}
        <View style={styles.stat}>
          <Glyph name="scale-balance" size={14} color={colors.mutedForeground} />
          <Text style={[styles.statValue, { color: colors.foreground }]}>{preview.ratio.toFixed(1)}:1</Text>
        </View>
        {deployed ? preview.conditions.map((condition) => (
          <View key={condition} style={[styles.condition, { backgroundColor: CONDITION_ICONS[condition].good ? `${colors.success}33` : `${colors.destructive}33` }]}>
            <Glyph name={CONDITION_ICONS[condition].icon} size={13} color={CONDITION_ICONS[condition].good ? colors.success : colors.destructive} />
          </View>
        )) : null}
      </View>
      {deployed ? (
        <Text style={[ui.small, { color: verdict.tone, fontWeight: '700' }]} numberOfLines={2}>
          {verdict.text}
          {reinforcing ? tr(' (بعد التعزيز)', ' (after reinforcement)') : ''}
        </Text>
      ) : null}
      {reinforcing ? (
        <Button
          label={deployed
            ? tr(`أرسل ${count(chosenTotal)} وحدة جديدة إلى الجبهة`, `Send ${count(chosenTotal)} new units to the front`)
            : freeTotal ? tr('اختر الوحدات الجديدة أدناه', 'Choose the new units below')
            : tr('لا وحدات جديدة متاحة — صنّع أو اشترِ أسلحة', 'No new units free — build or buy weapons')}
          icon="add"
          tone="primary"
          disabled={!deployed}
          onPress={reinforce}
        />
      ) : (
        <>
          {declaresWar || atCap ? (
            <Text style={[ui.small, { color: atCap ? colors.warning : colors.destructive }]} numberOfLines={2}>
              {atCap
                ? tr(`بلغت حد الجبهات (${MAX_CONCURRENT_OPERATIONS}). انتظر انتهاء عملية أو اسحب قواتها.`, `Front limit reached (${MAX_CONCURRENT_OPERATIONS}). Wait for an operation to end or withdraw one.`)
                : tr(
                  `إعلان حرب على ${nationName(world, defenderId)}${preview.alliedDefenders.length ? ` وسيتدخل ${preview.alliedDefenders.map((id) => nationName(world, id)).slice(0, 2).join('، ')}` : ''}.`,
                  `Declares war on ${nationName(world, defenderId)}${preview.alliedDefenders.length ? `; ${preview.alliedDefenders.map((id) => nationName(world, id)).slice(0, 2).join(', ')} will step in` : ''}.`,
                )}
            </Text>
          ) : null}
          <Button
            label={atCap ? tr('الجبهات ممتلئة', 'Fronts full') : declaresWar && deployed ? tr('إعلان الحرب والهجوم', 'Declare war & attack') : deployed ? tr('هجوم', 'Attack') : tr('اختر القوات', 'Choose forces')}
            icon="flash-outline"
            tone="danger"
            disabled={!deployed || atCap}
            onPress={launch}
          />
        </>
      )}
    </>
  );

  return (
    <Sheet centered visible={!!territoryId && !hidden}
      title={reinforcing ? tr(`تعزيز جبهة ${placeName(world, territoryId)}`, `Reinforce the front in ${placeName(world, territoryId)}`) : tr(`هجوم على ${placeName(world, territoryId)}`, `Attack ${placeName(world, territoryId)}`)}
      onClose={onClose} footer={footer}>
      {backlash.length ? (
        <View style={[styles.frontBox, { backgroundColor: colors.secondary, borderColor: colors.warning }]}>
          <View style={ui.row}>
            <Glyph name="account-alert" size={15} color={colors.warning} />
            <Text style={[ui.strong, ui.flex, { color: colors.warning }]} numberOfLines={1}>{tr('غضب الحلفاء', 'Allies will be angered')}</Text>
          </View>
          {backlash.slice(0, 3).map((row) => (
            <Text key={row.nationId} style={[ui.small, { color: colors.foreground }]}>
              {tr(
                `${nationName(world, row.nationId)} ${row.bond === 'ally' ? 'حليفة' : 'صديقة'} ${nationName(world, defenderId)}${areAllied(world, playerId, row.nationId) ? ' وحليفتك' : ''}: العلاقة معك ${Math.round(row.relation)} ← ${Math.round(row.after)}، وتهبط كل أسبوع قتال.${row.breaks ? ' ستنسحب من تحالفكما فوراً.' : ''}`,
                `${nationName(world, row.nationId)} is ${row.bond === 'ally' ? 'an ally' : 'a friend'} of ${nationName(world, defenderId)}${areAllied(world, playerId, row.nationId) ? ' and your ally' : ''}: relations ${Math.round(row.relation)} → ${Math.round(row.after)}, falling every week of fighting.${row.breaks ? ' It leaves your alliance at once.' : ''}`,
              )}
            </Text>
          ))}
          <Text style={[ui.small, { color: colors.mutedForeground }]}>
            {tr(`تحت ${BREAK_ALLIANCE_AT} تنسحب من التحالف، وتحت ${ARM_VICTIM_AT} تدعم خصمك بالمال والسلاح، وإن انهارت العلاقة تماماً قد تدخل الحرب ضدك.`,
              `Below ${BREAK_ALLIANCE_AT} it leaves your alliance, below ${ARM_VICTIM_AT} it arms your enemy, and if relations collapse it may join the war against you.`)}
          </Text>
        </View>
      ) : null}

      {reinforcing && existingOp ? (
        <View style={[styles.frontBox, { backgroundColor: colors.secondary, borderColor: colors.primary }]}>
          <View style={ui.row}>
            <Glyph name="fire" size={14} color={colors.warning} />
            <Text style={[ui.strong, { color: colors.foreground }]} numberOfLines={1}>
              {tr(`تقاتل على هذا الإقليم منذ ${world.tick - existingOp.startedTick} أسبوع`, `Fighting here for ${world.tick - existingOp.startedTick} weeks`)}
            </Text>
          </View>
          <View style={ui.wrap}>
            {(Object.entries(existingOp.force) as [UnitId, number][]).filter(([, n]) => n > 0).map(([unitId, n]) => (
              <Pill key={unitId} label={`${UNITS[unitId].name} ${count(n)}`} color={colors.primary} />
            ))}
          </View>
          <Text style={[ui.small, { color: colors.mutedForeground }]} numberOfLines={2}>
            {tr('هذه قواتك التي تقاتل هنا الآن. الوحدات الجديدة (من التصنيع أو الشراء أو الدعم) مختارة أدناه تلقائياً؛ اضغط «أرسل» فتنضم للهجوم من الأسبوع القادم.',
              'These units are fighting here now. Your new units (built, bought or donated) are pre-selected below; press "Send" and they join the assault next week.')}
          </Text>
        </View>
      ) : null}

      {plans ? (
        <View style={{ gap: 6 }}>
          <View style={ui.row}>
            <Glyph name="lightbulb-on-outline" size={15} color={SKINS.primary.fill} />
            <Text style={[ui.strong, ui.flex, { color: colors.foreground }]}>{tr('خطط القائد', "Commander's plans")}</Text>
            <Text style={[ui.small, { color: activePlan ? colors.mutedForeground : SKINS.primary.fill }]}>
              {activePlan ? tr('محسوبة لهذه الأرض والخطة', 'Worked out for this ground and plan') : tr('اختيار يدوي', 'Manual choice')}
            </Text>
          </View>
          <View style={styles.planRow}>
            {FORCE_PLAN_ORDER
              // Two plans the army cannot reach would show the same capped force: keep one.
              .filter((key) => key !== 'overwhelming' || plans.decisive.reached)
              .map((key) => (
                <PlanCard key={key} plan={plans[key]} active={activePlan === key} onPress={() => { setChoice(key); setForce(null); }} />
              ))}
          </View>
          <Text style={[ui.small, { color: colors.mutedForeground }]} numberOfLines={2}>
            {activePlan
              ? PLAN_HINTS[activePlan]
              : tr('عدّلت القوات بيدك. اضغط أي خطة للعودة لاقتراح القائد.', 'You set the forces by hand. Tap a plan to go back to the commander\'s pick.')}
          </Text>
        </View>
      ) : null}

      {!reinforcing ? (
        <>
          <View style={styles.options}>
            {availableTargets(world, territoryId).map((key) => (
              <IconOption key={key} icon={TARGET_ICONS[key]} label={TARGET_SHORT[key]} active={target === key}
                tone={key === 'capital' ? colors.destructive : undefined} onPress={() => setTarget(key)} />
            ))}
          </View>
          <View style={styles.options}>
            {STRATEGY_ORDER.map((key) => (
              <IconOption key={key} icon={STRATEGY_ICONS[key]} label={STRATEGIES[key].name} active={strategy === key}
                fit={strategyFit(world, playerId, territoryId, key)} onPress={() => setStrategy(key)} />
            ))}
          </View>
        </>
      ) : null}

      <View style={[styles.master, { backgroundColor: colors.secondary }]}>
        <View style={ui.row}>
          <Glyph name="account-group" size={16} color={colors.foreground} />
          <Text style={[ui.strong, ui.flex, { color: colors.foreground }]}>{tr('نسبة الجيش المرسلة', 'Share of army sent')}</Text>
          <Text style={[styles.tileCount, { color: colors.primary }]}>{percent(armyShare, 0)}</Text>
        </View>
        <Slider value={armyShare} onChange={(v) => preset(v)} />
        <Text style={[ui.small, { color: colors.mutedForeground }]}>{tr('الباقي يبقى للدفاع عن أرضك', 'The rest stays home to defend')}</Text>
      </View>

      <View style={styles.presets}>
        <Chip label={tr('تصفير', 'Reset')} active={!deployed} onPress={() => editForce({})} />
        <Chip label={tr('الأنسب للأرض', 'Best for this ground')} active={false}
          onPress={() => preset(0.5, (id) => !isNavalUnit(id) && categoryFit(world, playerId, territoryId, strategy, UNITS[id].category) >= 1)} />
        <Chip label={tr('جوي فقط', 'Air only')} active={false} onPress={() => preset(0.5, (id) => ['drone', 'fighter', 'bomber'].includes(UNITS[id].category))} />
        {available.some(([unitId, , free]) => free > 0 && isNavalUnit(unitId) && usable(unitId)) ? (
          <Chip label={tr('بحري فقط', 'Navy only')} active={false} onPress={() => preset(0.5, isNavalUnit)} />
        ) : null}
      </View>

      {categories.length ? (
        <View style={{ gap: 6 }}>
          {categories.map(({ category, free, units }) => (
            <FamilyRow
              key={category}
              category={category}
              units={units}
              free={free}
              chosen={units.reduce((n, id) => n + (clampedForce[id] ?? 0), 0)}
              fit={categoryFit(world, playerId, territoryId, strategy, category)}
              expanded={openFamily === category}
              onToggle={() => setOpenFamily(openFamily === category ? null : category)}
              onChange={(share) => setFamily(category, share)}
            >
              {units.map((unitId) => (
                <UnitSliderRow
                  key={unitId}
                  nested
                  unitId={unitId}
                  free={available.find(([id]) => id === unitId)?.[2] ?? 0}
                  committed={existingOp?.force[unitId] ?? 0}
                  value={clampedForce[unitId] ?? 0}
                  onChange={(n) => editForce({ ...clampedForce, [unitId]: n })}
                />
              ))}
            </FamilyRow>
          ))}
        </View>
      ) : (
        <Text style={[ui.small, { color: colors.destructive }]}>{tr('لا قوات متاحة تصل إلى هذا الإقليم.', 'No available forces can reach this territory.')}</Text>
      )}

      {!reinforcing ? (
      <Pressable onPress={onPickPin} style={[styles.pinRow, { backgroundColor: colors.secondary, borderColor: colors.border }]}
        accessibilityLabel={tr('تحديد نقطة الانطلاق على الخريطة', 'Pick the launch point on the map')}>
        <Glyph name="map-marker-radius" size={20} color={colors.warning} />
        <View style={ui.flex}>
          <Text style={[ui.strong, { color: colors.foreground }]} numberOfLines={1}>
            {chosenLaunch ? placeName(world, chosenLaunch.id) : tr('إنزال جوي', 'Airdrop')}
            {chosenLaunch?.mode === 'allied' ? tr(' · أرض حليف', ' · allied land') : ''}
          </Text>
          <Text style={[ui.small, { color: colors.mutedForeground }]}>{tr('نقطة الانطلاق', 'Launch point')}</Text>
        </View>
        <Glyph name="gesture-tap" size={18} color={colors.primary} />
      </Pressable>
      ) : null}

      {mode === 'overseas' && coast ? (
        <View style={[styles.frontBox, { backgroundColor: colors.secondary, borderColor: colors.border }]}>
          <View style={ui.row}>
            <Glyph name="ferry" size={15} color={colors.primary} />
            <Text style={[ui.strong, ui.flex, { color: colors.foreground }]} numberOfLines={1}>{tr('إنزال بحري', 'Sea landing')}</Text>
          </View>
          <Text style={[ui.small, { color: load.troops >= lift.troops && lift.troops > 0 ? colors.warning : colors.foreground }]}>
            {tr(`جنود على السفن ${count(load.troops)} / ${count(lift.troops)} · دبابات ومدافع ${count(load.vehicles)} / ${count(lift.vehicles)}`,
              `Troops aboard ${count(load.troops)} / ${count(lift.troops)} · tanks & guns ${count(load.vehicles)} / ${count(lift.vehicles)}`)}
          </Text>
          {fighters ? (
            <Text style={[ui.small, { color: carrierCover(clampedForce) >= 1 ? colors.success : colors.warning }]}>
              {tr(`مقاتلات على الحاملات ${count(Math.min(fighters, lift.wing))} / ${count(fighters)}؛ الباقي يطير من قواعد بعيدة بقوة أقل.`,
                `Fighters on carriers ${count(Math.min(fighters, lift.wing))} / ${count(fighters)}; the rest fly from distant bases, weaker.`)}
            </Text>
          ) : null}
          <Text style={[ui.small, { color: colors.mutedForeground }]}>
            {fleetLift.troops > 0
              ? tr('أضف سفن إنزال (ميسترال، خوان كارلوس، واسب) لتحمل جنوداً ودبابات أكثر. قوة الإنزال تتبع سيطرتك على البحر.',
                'Add landing ships (Mistral, Juan Carlos, Wasp) to carry more troops and tanks. The landing is as strong as your hold on the sea.')
              : tr('لا سفن لديك تحمل جنوداً: الطيران والسفن والكوماندوز فقط.', 'None of your ships can carry troops: aircraft, ships and commandos only.')}
          </Text>
        </View>
      ) : null}

      <View style={ui.wrap}>
        <Pill label={nationName(world, defenderId)} color={colors.destructive} />
        <Pill label={`${terrain.label} +${terrain.defense}%${terrain.river ? tr(' · نهر', ' · river') : ''}`} color={colors.warning} />
        <Pill label={MODE_LABEL[preview.mode]} color={colors.mutedForeground} />
        <Pill label={tr(`جبهات ${activeFronts}/${MAX_CONCURRENT_OPERATIONS}`, `Fronts ${activeFronts}/${MAX_CONCURRENT_OPERATIONS}`)} color={colors.mutedForeground} />
        <Pill label={tr(`برّي: ${xpRank(corps.land.xp)} ×${corpsEdge(corps.land).toFixed(2)}`, `Land: ${xpRank(corps.land.xp)} ×${corpsEdge(corps.land).toFixed(2)}`)}
          color={corpsEdge(corps.land) >= 1 ? colors.success : colors.destructive} />
        <Pill label={tr(`جوي: ${xpRank(corps.air.xp)} ×${corpsEdge(corps.air).toFixed(2)}`, `Air: ${xpRank(corps.air.xp)} ×${corpsEdge(corps.air).toFixed(2)}`)}
          color={corpsEdge(corps.air) >= 1 ? colors.success : colors.destructive} />
      </View>

      {deployed ? (
        <Pressable onPress={() => setDetails(!details)} style={[styles.pinRow, { backgroundColor: colors.secondary, borderColor: colors.border }]}
          accessibilityRole="button" accessibilityState={{ expanded: details }}>
          <Glyph name="clipboard-text-search-outline" size={16} color={colors.mutedForeground} />
          <Text style={[ui.strong, ui.flex, { color: colors.foreground }]}>{tr('تفاصيل المعركة المتوقعة', 'Expected battle details')}</Text>
          <Glyph name={details ? 'chevron-up' : 'chevron-down'} size={16} color={colors.mutedForeground} />
        </Pressable>
      ) : null}
      {deployed && details ? (
        <>
        <LogisticsSummary
          logistics={preview.logistics}
          attackerLabel={tr('إمداد قواتك', 'Your forces')}
          defenderLabel={tr(`إمداد ${nationName(world, defenderId)}`, `${nationName(world, defenderId)} forces`)}
        />
        <View style={[styles.logisticsBox, { backgroundColor: colors.secondary }]}>
          <Text style={[ui.strong, { color: command.action === 'withdraw' ? colors.destructive : colors.foreground }]}>
            {tr('تقييم القائد المحلي', 'Local commander assessment')}
          </Text>
          <Text style={[ui.small, { color: colors.foreground }]}>{commandExplanation(command)}</Text>
          <Text style={[ui.small, { color: colors.mutedForeground }]}>
            {tr('توقع أسبوع اشتباك واحد، وليس موعداً للنصر. تتغير النتائج مع الخسائر والإمداد.',
              'One week of fighting, not a victory deadline. Results change with casualties and supply.')}
          </Text>
          <Text style={[ui.small, { color: colors.foreground }]}>
            {tr('تغير السيطرة المتوقع', 'Expected control change')}: {preview.forecast.progress.toFixed(1)}%
          </Text>
          <Losses title={tr('قواتك المتوقعة', 'your forces (expected)')} losses={preview.forecast.attackerLosses} expected />
          <Losses title={tr('الخصم المتوقعة', 'enemy (expected)')} losses={preview.forecast.defenderLosses} expected />
          <Text style={[ui.small, { color: colors.mutedForeground }]}>
            {tr('بعد بدء العملية يمكنك تفعيل القائد الآلي من زر القائد على الجبهة. يمكنه التوقف أو الانسحاب.',
              'After launch, enable automatic command using the commander button on the front. It may hold or withdraw.')}
          </Text>
        </View>
        </>
      ) : null}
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
    ? tr(`سقط ${placeName(world, report.territoryId)}`, `${placeName(world, report.territoryId)} has fallen`)
    : report.strikeOnly
      ? tr('نتيجة الضربة الجوية', 'Air strike result')
      : report.conclusion
        ? tr('تقرير نهاية العملية', 'Operation final report')
      : report.attackerWon
        ? tr('تقدم ميداني', 'Ground gained')
        : tr('صُدّ الهجوم', 'Assault repelled');
  const tone = won ? colors.success : colors.destructive;
  return (
    <Sheet visible title={title} onClose={onClose} footer={<Button label={tr('العودة للخريطة', 'Back to map')} tone="secondary" onPress={onClose} />}>
      <Text style={[ui.strong, { color: tone }]} numberOfLines={2}>
        {report.conclusion ? `${say(report.conclusion)} · ` : ''}
        {report.captured
          ? tr(`السيطرة لـ${nationName(world, report.attackerId)}`, `Control passes to ${nationName(world, report.attackerId)}`)
          : report.attackerWon
            ? tr(`سيطرة المدافع ${Math.round(report.controlLeft)}٪ (−${Math.round(report.controlDamage)})`, `Defender control ${Math.round(report.controlLeft)}% (−${Math.round(report.controlDamage)})`)
            : tr('لم يحقق الهجوم أهدافه', 'The assault missed its objectives')}
        {report.eliminated ? tr(` · سقطت حكومة ${nationName(world, report.defenderId)}`, ` · ${nationName(world, report.defenderId)}'s government fell`) : ''}
      </Text>
      <View style={styles.reportGrid}>
        <ReportStat icon="sword-cross" value={TARGET_SHORT[report.target]} />
        {report.durationWeeks !== undefined ? <ReportStat icon="progress-clock" value={tr(`${report.durationWeeks} أسبوع`, `${report.durationWeeks} wk`)} /> : null}
        <ReportStat icon="scale-balance" value={`${report.ratio.toFixed(1)}:1`} />
        <ReportStat icon="airplane" value={percent(report.airSuperiority, 0)} />
        <ReportStat icon="factory" value={money(report.economicDamage)} tone={colors.destructive} />
        <ReportStat icon="account-multiple" value={count(report.civilians)} tone={colors.destructive} />
        {report.defenderPowerBefore !== undefined && report.defenderPowerAfter !== undefined ? (
          <ReportStat icon="shield-half-full" value={`${power(report.defenderPowerBefore)} ← ${power(report.defenderPowerAfter)}`} />
        ) : null}
      </View>
      {report.logistics ? (
        <LogisticsSummary
          logistics={report.logistics}
          attackerLabel={nationName(world, report.attackerId)}
          defenderLabel={nationName(world, report.defenderId)}
        />
      ) : null}
      {report.destroyed ? <Text style={[ui.small, { color: colors.warning }]}>{tr('دُمّر:', 'Destroyed:')} {say(report.destroyed)}</Text> : null}
      {report.command ? (
        <Text style={[ui.small, { color: colors.foreground }]}>
          {tr('التقييم الأخير للقائد المحلي: ', 'Last local commander assessment: ')}{commandExplanation(report.command)}
        </Text>
      ) : null}
      <Losses title={nationName(world, report.attackerId)} losses={report.attackerLosses} />
      <Losses title={`${nationName(world, report.defenderId)}${report.alliedDefenders.length ? tr(' وحلفاؤها', ' & allies') : ''}`} losses={report.defenderLosses} />
    </Sheet>
  );
}

function LogisticsSummary({
  logistics,
  attackerLabel,
  defenderLabel,
}: {
  logistics: BattleLogistics;
  attackerLabel: string;
  defenderLabel: string;
}) {
  const colors = useColors();
  const lineLabel: Record<BattleLogistics['attacker']['line'], string> = labels({
    land: ['بري', 'land'],
    allied: ['عبر حليف', 'via ally'],
    sea: ['بحري', 'sea'],
    air: ['جوي', 'airlift'],
    cut: ['مقطوع', 'cut off'],
  });
  const row = (title: string, readiness: BattleLogistics['attacker']) => {
    const tone = readiness.quality >= 0.9
      ? colors.success
      : readiness.quality >= 0.75
        ? colors.warning
        : colors.destructive;
    const distance = readiness.distance > 0
      ? tr(` · ${readiness.distance} حدود`, ` · ${readiness.distance} hops`)
      : '';
    return (
      <View key={title} style={styles.logisticsRow}>
        <Text style={[ui.small, { color: tone, fontWeight: '800' }]} numberOfLines={1}>
          {title} · {tr('جاهزية', 'readiness')} {percent(readiness.quality, 0)}
        </Text>
        <Text style={[ui.small, { color: colors.mutedForeground }]} numberOfLines={2}>
          {tr(`وقود ${percent(readiness.fuel, 0)} · ذخيرة ${percent(readiness.ammunition, 0)} · ${lineLabel[readiness.line]}${distance}`,
            `Fuel ${percent(readiness.fuel, 0)} · ammo ${percent(readiness.ammunition, 0)} · ${lineLabel[readiness.line]}${distance}`)}
        </Text>
      </View>
    );
  };
  return (
    <View style={[styles.logisticsBox, { backgroundColor: colors.secondary }]}>
      {row(attackerLabel, logistics.attacker)}
      {row(defenderLabel, logistics.defender)}
    </View>
  );
}

function ReportStat({ icon, value, tone }: { icon: GlyphName; value: string; tone?: string }) {
  const colors = useColors();
  return (
    <View style={[styles.reportStat, { backgroundColor: colors.secondary }]}>
      <Glyph name={icon} size={14} color={tone ?? colors.mutedForeground} />
      <Text style={[styles.reportValue, { color: tone ?? colors.foreground }]} numberOfLines={1}>{value}</Text>
    </View>
  );
}

/** Losses grouped by weapon family as icon chips: tanks, planes, troops at a glance. */
function Losses({ title, losses, expected = false }: { title: string; losses: Inventory; expected?: boolean }) {
  const colors = useColors();
  const totals = new Map<UnitCategory, number>();
  for (const [unitId, n] of Object.entries(losses) as [UnitId, number][]) {
    if (n > 0) totals.set(UNITS[unitId].category, (totals.get(UNITS[unitId].category) ?? 0) + n);
  }
  const rows = CATEGORY_ORDER.filter((c) => totals.has(c));
  return (
    <View style={{ gap: 5 }}>
      <Text style={[ui.small, { color: colors.mutedForeground }]}>{tr(`خسائر ${title}`, `${title} losses`)}</Text>
      <View style={styles.reportGrid}>
        {rows.length ? (
          rows.map((category) => (
            <ReportStat key={category} icon={CATEGORY_ICONS[category]}
              value={expected
                ? (totals.get(category)! < 1 ? '<1' : `≈${count(Math.round(totals.get(category)!))}`)
                : `−${count(totals.get(category)!)}`} tone={colors.destructive} />
          ))
        ) : (
          <Text style={[ui.small, { color: colors.mutedForeground }]}>{tr('بلا خسائر تُذكر', 'No notable losses')}</Text>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  options: { flexDirection: 'row', gap: 5 },
  option: { flex: 1, minHeight: 46, borderRadius: 10, borderWidth: 1, alignItems: 'center', justifyContent: 'center', gap: 2, paddingHorizontal: 2 },
  fitBadge: { position: 'absolute', top: 3, left: 3, width: 12, height: 12, borderRadius: 6, alignItems: 'center', justifyContent: 'center' },
  optionLabel: { fontSize: 9, fontWeight: '700' },
  presets: { flexDirection: 'row', flexWrap: 'wrap', gap: 5 },
  tileCount: { fontSize: 13, fontWeight: '800', textAlign: 'auto' },
  tileLabel: { fontSize: 9, textAlign: 'auto' },
  pinRow: { flexDirection: 'row', alignItems: 'center', gap: 8, borderWidth: 1, borderRadius: 11, paddingHorizontal: 10, paddingVertical: 7 },
  frontBox: { borderWidth: 1, borderRadius: 11, paddingHorizontal: 10, paddingVertical: 8, gap: 6 },
  master: { borderRadius: 11, padding: 9, gap: 2 },
  reportGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 5 },
  logisticsBox: { borderRadius: 10, paddingHorizontal: 9, paddingVertical: 7, gap: 6 },
  logisticsRow: { gap: 1 },
  reportStat: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 5, borderRadius: 8 },
  reportValue: { fontSize: 11, fontWeight: '800' },
  unitRow: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 10, paddingTop: 7, paddingBottom: 2 },
  modelRow: { paddingTop: 6 },
  familyModels: { borderTopWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(255,255,255,0.12)', marginTop: 2, paddingBottom: 4 },
  fitTag: { flexDirection: 'row', alignItems: 'center', gap: 2, borderWidth: 1, borderRadius: 4, paddingHorizontal: 4, paddingVertical: 1 },
  fitText: { fontSize: 8, fontWeight: '700' },
  planRow: { flexDirection: 'row', gap: 6 },
  planCard: { flex: 1, borderWidth: 1, borderRadius: 9, paddingHorizontal: 8, paddingVertical: 7, gap: 2 },
  planHead: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  planTitle: { fontSize: 10, fontWeight: '700', flexShrink: 1 },
  planBig: { fontSize: 15, fontWeight: '800', fontVariant: ['tabular-nums'] },
  planLine: { fontSize: 9 },
  stats: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' },
  condition: { width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  stat: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  statValue: { fontSize: 13, fontWeight: '800' },
});
