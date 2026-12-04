import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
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
  isOccupyingUnit,
  isArabic,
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
import { Button, CATEGORY_ICONS, Glyph, NAVY, Pill, Slider, Sheet, WIDE_FILL, ui, type GlyphName } from './ui';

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

// The war room sits on the navy window (see NAVY in ui.tsx).
const { brass: BRASS, glass: GLASS, edge: GLASS_EDGE, tint: BRASS_TINT, tintEdge: BRASS_EDGE, soft: SOFT } = NAVY;

/** Icon option: one tap, no reading needed. Brass when chosen, a tick or cross for how it suits here. */
function IconOption({ icon, label, active, onPress, tone, fit = 'normal' }: {
  icon: GlyphName; label: string; active: boolean; onPress: () => void; tone?: string; fit?: StrategyFit;
}) {
  const colors = useColors();
  const badge = fit === 'good' ? colors.success : fit === 'poor' ? colors.destructive : null;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ selected: active }}
      accessibilityLabel={fit === 'good' ? `${label} · ${tr('مناسبة هنا', 'suits here')}` : fit === 'poor' ? `${label} · ${tr('ضعيفة هنا', 'poor here')}` : label}
      style={({ pressed }) => [
        styles.option,
        { backgroundColor: active ? BRASS_TINT : GLASS, borderColor: active ? BRASS : GLASS_EDGE },
        pressed && !active && styles.pressed,
        fit === 'poor' && !active ? { opacity: 0.5 } : null,
      ]}
    >
      {badge ? (
        <View style={[styles.fitBadge, { backgroundColor: badge }]}>
          <Glyph name={fit === 'good' ? 'check-bold' : 'close-thick'} size={7} color="#FFFFFF" />
        </View>
      ) : null}
      <Glyph name={icon} size={16} color={active ? BRASS : tone ?? colors.foreground} />
      <Text style={[styles.optionLabel, { color: active ? BRASS : SOFT }]} numberOfLines={1}>{label}</Text>
    </Pressable>
  );
}

/** One model inside an opened family: icon, name, "chosen / free", and its own slider. */
function UnitSliderRow({ unitId, free, value, committed = 0, onChange }: {
  unitId: UnitId; free: number; value: number; committed?: number; onChange: (count: number) => void;
}) {
  const colors = useColors();
  const def = UNITS[unitId];
  const active = value > 0;
  return (
    <View style={styles.modelRow}>
      <View style={ui.row}>
        <UnitIcon unitId={unitId} size={20} color={active ? BRASS : SOFT} />
        <View style={ui.flex}>
          <Text style={[styles.modelName, { color: colors.foreground }]} numberOfLines={1}>{def.name}</Text>
          <Text style={[styles.caption, { color: SOFT }]} numberOfLines={1}>
            {unitKind(unitId)}
            {committed > 0 ? tr(` · في الجبهة ${count(committed)}`, ` · ${count(committed)} at the front`) : ''}
          </Text>
        </View>
        <Text style={[styles.count, { color: active ? colors.foreground : SOFT }]}>
          {count(value)}<Text style={[styles.countOf, { color: SOFT }]}> / {count(free)}</Text>
        </Text>
      </View>
      {/* Exact units for small stocks, 0.5% steps for large ones. */}
      <View style={styles.sliderInset}>
        <Slider slim value={free ? value / free : 0} color={BRASS} step={1 / Math.max(1, Math.min(free, 200))} onChange={(v) => onChange(Math.round(v * free))} />
      </View>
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

/** One of the commander's suggested forces: how long it takes and how much of the army it sends. */
function PlanCard({ plan, active, onPress }: { plan: ForcePlan; active: boolean; onPress: () => void }) {
  const colors = useColors();
  const title = PLAN_TITLES[plan.key];
  // A sliver of a large army would round to "0%"; it still sends real units.
  const sharePart = plan.share > 0 && plan.share < 0.01 ? '<1%' : percent(plan.share, 0);
  const extra = plan.winChance < 0.9
    ? tr(` · فرصة ${percent(plan.winChance, 0)}`, ` · ${percent(plan.winChance, 0)} odds`)
    : '';
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ selected: active }}
      accessibilityLabel={`${title}: ${PLAN_HINTS[plan.key]}`}
      style={({ pressed }) => [
        styles.planCard,
        { borderColor: active ? BRASS : GLASS_EDGE, backgroundColor: active ? BRASS_TINT : GLASS },
        pressed && !active && styles.pressed,
      ]}
    >
      <View style={styles.planHead}>
        <Glyph name={PLAN_ICONS[plan.key]} size={12} color={active ? BRASS : SOFT} />
        <Text style={[styles.planTitle, { color: active ? BRASS : SOFT }]} numberOfLines={1}>{title}</Text>
      </View>
      <Text style={[styles.planBig, { color: plan.reached ? colors.foreground : colors.warning }]} numberOfLines={1}>
        {plan.weeks ? tr(`~${count(plan.weeks)} أسبوع`, `~${count(plan.weeks)} wk`) : tr('ضربة', 'Strike')}
      </Text>
      <Text style={[styles.caption, { color: plan.reached ? SOFT : colors.warning }]} numberOfLines={1}>
        {plan.reached ? tr(`يرسل ${sharePart}${extra}`, `Sends ${sharePart}${extra}`) : tr('أقصى ما لديك', 'All you can spare')}
      </Text>
    </Pressable>
  );
}

/**
 * One weapon family (all tank models, all fighters…) as a compact tile: name, how it suits this
 * ground, "chosen / free", and one slider. Tap the name to set each model on its own.
 */
function FamilyTile({ category, units, free, chosen, fit, expanded, wide, onToggle, onChange, children }: {
  category: UnitCategory; units: UnitId[]; free: number; chosen: number; fit: number;
  expanded: boolean; wide: boolean; onToggle: () => void; onChange: (share: number) => void; children?: ReactNode;
}) {
  const colors = useColors();
  const active = chosen > 0;
  const strong = fit >= 1.1;
  // A river alone takes every land unit to ×0.85; only a clear mismatch with the ground is flagged.
  const weak = fit <= 0.8;
  const fitTone = strong ? colors.success : colors.destructive;
  const canExpand = units.length > 1;
  return (
    <View style={[
      styles.family,
      { flexBasis: expanded || wide ? '100%' : '47%' },
      { backgroundColor: GLASS, borderColor: expanded ? BRASS_EDGE : GLASS_EDGE },
    ]}>
      <Pressable
        onPress={canExpand ? onToggle : undefined}
        disabled={!canExpand}
        style={styles.familyHead}
        accessibilityRole={canExpand ? 'button' : undefined}
        accessibilityState={canExpand ? { expanded } : undefined}
        accessibilityLabel={`${CATEGORY_LABELS[category]}${strong ? tr(' · قوية هنا', ' · strong here') : weak ? tr(' · ضعيفة هنا', ' · weak here') : ''}`}
      >
        <Glyph name={CATEGORY_ICONS[category]} size={18} color={active ? BRASS : SOFT} />
        {/* Name on its own line, the count under it: long counts never squeeze the name away. */}
        <View style={styles.familyCopy}>
          <View style={styles.familyTitle}>
            <Text style={[styles.familyName, { color: colors.foreground }]} numberOfLines={1}>{CATEGORY_LABELS[category]}</Text>
            {strong || weak ? (
              <View style={styles.fitMark}>
                <Glyph name={strong ? 'arrow-up-bold' : 'arrow-down-bold'} size={9} color={fitTone} />
                <Text style={[styles.fitText, { color: fitTone }]}>×{fit.toFixed(1)}</Text>
              </View>
            ) : null}
          </View>
          <Text style={[styles.count, { color: active ? colors.foreground : SOFT }]} numberOfLines={1}>
            {count(chosen)}<Text style={[styles.countOf, { color: SOFT }]}> / {count(free)}</Text>
          </Text>
        </View>
        {canExpand ? <Glyph name={expanded ? 'chevron-up' : 'chevron-down'} size={14} color={SOFT} /> : null}
      </Pressable>
      <View style={styles.sliderInset}>
        <Slider slim value={free ? chosen / free : 0} color={BRASS} step={1 / Math.max(1, Math.min(free, 200))} onChange={onChange} />
      </View>
      {expanded ? <View style={styles.familyModels}>{children}</View> : null}
    </View>
  );
}

/** Small text action ("Reset", "Air only"…) that sets the whole force in one tap. */
function QuickChip({ label, onPress, active = false }: { label: string; onPress: () => void; active?: boolean }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => [styles.quick, active && styles.quickOn, pressed && styles.pressed]}
    >
      <Text style={[styles.quickText, { color: active ? BRASS : SOFT }]} numberOfLines={1}>{label}</Text>
    </Pressable>
  );
}

/** A section caption: icon, title, and a note on the far side. */
function Heading({ icon, title, note, noteTone, children }: { icon: GlyphName; title: string; note?: string; noteTone?: string; children?: ReactNode }) {
  const colors = useColors();
  return (
    <View style={styles.heading}>
      <Glyph name={icon} size={13} color={BRASS} />
      <Text style={[styles.headingText, { color: colors.foreground }]} numberOfLines={1}>{title}</Text>
      <View style={ui.flex} />
      {note ? <Text style={[styles.caption, { color: noteTone ?? SOFT }]} numberOfLines={1}>{note}</Text> : null}
      {children}
    </View>
  );
}

/** Your strength against theirs as one bar: the split shows the balance before any number. */
function PowerBar({ mine, theirs }: { mine: number; theirs: number }) {
  const colors = useColors();
  const total = mine + theirs;
  const share = total > 0 ? Math.max(0.04, Math.min(0.96, mine / total)) : 0.5;
  return (
    <View style={{ gap: 4 }} accessibilityLabel={tr(`قوتك ${power(mine)} مقابل ${power(theirs)}`, `Your strength ${power(mine)} against ${power(theirs)}`)}>
      <View style={styles.powerLabels}>
        <View style={styles.powerSide}>
          <Glyph name="sword-cross" size={12} color={colors.success} />
          <Text style={[styles.powerValue, { color: colors.success }]}>{power(mine)}</Text>
        </View>
        <View style={styles.powerSide}>
          <Text style={[styles.powerValue, { color: colors.destructive }]}>{power(theirs)}</Text>
          <Glyph name="shield-half-full" size={12} color={colors.destructive} />
        </View>
      </View>
      <View style={styles.powerTrack}>
        <View style={{ flex: share, backgroundColor: colors.success }} />
        <View style={styles.powerGap} />
        <View style={{ flex: 1 - share, backgroundColor: colors.destructive }} />
      </View>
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
  const { width: screenWidth } = useWindowDimensions();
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

  const control = world.territories[territoryId]?.control ?? 100;
  const pace = preview.forecast.progress;
  // Only soldiers and vehicles take ground; aircraft and ships alone make it a strike.
  const hasOccupier = Object.entries(previewForce).some(([unitId, n]) => (n ?? 0) > 0 && isOccupyingUnit(unitId as UnitId));
  const weeksToTake = pace > 0 && hasOccupier ? Math.max(1, Math.ceil(control / pace)) : null;
  const sendsShips = Object.entries(clampedForce).some(([unitId, n]) => (n ?? 0) > 0 && isNavalUnit(unitId as UnitId));
  // Two panes side by side when the window is wide enough (the game is played in landscape).
  const twoPane = screenWidth >= 640;
  const navalChoice = available.some(([unitId, , free]) => free > 0 && isNavalUnit(unitId) && usable(unitId));

  // ——— Forces: the commander's plans, then every weapon family as a compact tile ———
  const forcesView = (
    <>
      {reinforcing && existingOp ? (
        <View style={styles.box}>
          <View style={ui.row}>
            <Glyph name="fire" size={14} color={colors.warning} />
            <Text style={[styles.boxTitle, ui.flex, { color: colors.foreground }]} numberOfLines={1}>
              {tr(`تقاتل هنا منذ ${world.tick - existingOp.startedTick} أسبوع`, `Fighting here for ${world.tick - existingOp.startedTick} weeks`)}
            </Text>
          </View>
          <Text style={[styles.caption, { color: SOFT }]} numberOfLines={2}>
            {tr('وحداتك الجديدة (من التصنيع أو الشراء أو الدعم) مختارة أدناه؛ اضغط «أرسل» فتنضم للهجوم من الأسبوع القادم.',
              'Your new units (built, bought or donated) are chosen below; press "Send" and they join the assault next week.')}
          </Text>
        </View>
      ) : null}

      {plans ? (
        <View style={styles.block}>
          <Heading
            icon="lightbulb-on-outline"
            title={tr('خطط القائد', "Commander's plans")}
            note={activePlan ? PLAN_HINTS[activePlan] : tr('اختيار يدوي · اضغط خطة للعودة', 'Manual · tap a plan to go back')}
            noteTone={activePlan ? SOFT : BRASS}
          />
          <View style={styles.planRow}>
            {FORCE_PLAN_ORDER
              // Two plans the army cannot reach would show the same capped force: keep one.
              .filter((key) => key !== 'overwhelming' || plans.decisive.reached)
              .map((key) => (
                <PlanCard key={key} plan={plans[key]} active={activePlan === key} onPress={() => { setChoice(key); setForce(null); }} />
              ))}
          </View>
        </View>
      ) : null}

      <View style={styles.block}>
        <Heading icon="tank" title={reinforcing ? tr('الوحدات الجديدة', 'New units') : tr('الأسلحة', 'Weapons')}>
          <View style={styles.quickRow}>
            <QuickChip label={tr('تصفير', 'Reset')} active={!deployed} onPress={() => editForce({})} />
            {!reinforcing ? (
              <QuickChip label={tr('الأنسب للأرض', 'Best for ground')}
                onPress={() => preset(0.5, (id) => !isNavalUnit(id) && categoryFit(world, playerId, territoryId, strategy, UNITS[id].category) >= 1)} />
            ) : null}
            <QuickChip label={tr('جوي فقط', 'Air only')} onPress={() => preset(0.5, (id) => ['drone', 'fighter', 'bomber'].includes(UNITS[id].category))} />
            {navalChoice ? <QuickChip label={tr('بحري فقط', 'Navy only')} onPress={() => preset(0.5, isNavalUnit)} /> : null}
          </View>
        </Heading>
        {categories.length ? (
          <>
            <View style={styles.master}>
              <Text style={[styles.caption, { color: SOFT }]} numberOfLines={1}>{tr('من الجيش', 'Of army')}</Text>
              <View style={[ui.flex, styles.sliderInset]}><Slider slim value={armyShare} color={BRASS} onChange={(v) => preset(v)} /></View>
              <Text style={[styles.masterValue, { color: colors.foreground }]}>{percent(armyShare, 0)}</Text>
            </View>
            <View style={styles.familyGrid}>
              {categories.map(({ category, free, units }) => (
                <FamilyTile
                  key={category}
                  category={category}
                  units={units}
                  free={free}
                  wide={!twoPane && screenWidth < 420}
                  chosen={units.reduce((n, id) => n + (clampedForce[id] ?? 0), 0)}
                  fit={categoryFit(world, playerId, territoryId, strategy, category)}
                  expanded={openFamily === category}
                  onToggle={() => setOpenFamily(openFamily === category ? null : category)}
                  onChange={(share) => setFamily(category, share)}
                >
                  {units.map((unitId) => (
                    <UnitSliderRow
                      key={unitId}
                      unitId={unitId}
                      free={available.find(([id]) => id === unitId)?.[2] ?? 0}
                      committed={existingOp?.force[unitId] ?? 0}
                      value={clampedForce[unitId] ?? 0}
                      onChange={(n) => editForce({ ...clampedForce, [unitId]: n })}
                    />
                  ))}
                </FamilyTile>
              ))}
            </View>
          </>
        ) : (
          <Text style={[ui.small, { color: colors.destructive }]}>
            {reinforcing
              ? tr('لا وحدات جديدة متاحة — صنّع أو اشترِ أسلحة.', 'No new units free — build or buy weapons.')
              : tr('لا قوات متاحة تصل إلى هذا الإقليم.', 'No available forces can reach this territory.')}
          </Text>
        )}
      </View>

      {mode === 'overseas' && coast ? (
        <View style={styles.box}>
          <View style={ui.row}>
            <Glyph name="ferry" size={14} color={BRASS} />
            <Text style={[styles.boxTitle, ui.flex, { color: colors.foreground }]} numberOfLines={1}>{tr('إنزال بحري', 'Sea landing')}</Text>
          </View>
          <Text style={[styles.caption, { color: load.troops >= lift.troops && lift.troops > 0 ? colors.warning : colors.foreground }]}>
            {tr(`جنود على السفن ${count(load.troops)} / ${count(lift.troops)} · دبابات ومدافع ${count(load.vehicles)} / ${count(lift.vehicles)}`,
              `Troops aboard ${count(load.troops)} / ${count(lift.troops)} · tanks & guns ${count(load.vehicles)} / ${count(lift.vehicles)}`)}
          </Text>
          {fighters ? (
            <Text style={[styles.caption, { color: carrierCover(clampedForce) >= 1 ? colors.success : colors.warning }]}>
              {tr(`مقاتلات على الحاملات ${count(Math.min(fighters, lift.wing))} / ${count(fighters)}؛ الباقي يطير من قواعد بعيدة بقوة أقل.`,
                `Fighters on carriers ${count(Math.min(fighters, lift.wing))} / ${count(fighters)}; the rest fly from distant bases, weaker.`)}
            </Text>
          ) : null}
          <Text style={[styles.caption, { color: SOFT }]}>
            {fleetLift.troops > 0
              ? tr('أضف سفن إنزال (ميسترال، خوان كارلوس، واسب) لتحمل جنوداً ودبابات أكثر. قوة الإنزال تتبع سيطرتك على البحر.',
                'Add landing ships (Mistral, Juan Carlos, Wasp) to carry more troops and tanks. The landing is as strong as your hold on the sea.')
              : tr('لا سفن لديك تحمل جنوداً: الطيران والسفن والكوماندوز فقط.', 'None of your ships can carry troops: aircraft, ships and commandos only.')}
          </Text>
        </View>
      ) : null}
    </>
  );

  // ——— Details: everything behind the forecast, one tap away instead of always in the way ———
  const detailsView = (
    <>
      <Pressable onPress={() => setDetails(false)} style={({ pressed }) => [styles.back, pressed && styles.pressed]} accessibilityRole="button">
        <Glyph name={isArabic() ? 'arrow-right' : 'arrow-left'} size={14} color={BRASS} />
        <Text style={[styles.backText, { color: BRASS }]}>{tr('العودة إلى القوات', 'Back to forces')}</Text>
      </Pressable>
      {backlash.length ? (
        <View style={[styles.box, { borderColor: `${colors.warning}88` }]}>
          <View style={ui.row}>
            <Glyph name="account-alert" size={14} color={colors.warning} />
            <Text style={[styles.boxTitle, ui.flex, { color: colors.warning }]} numberOfLines={1}>{tr('غضب الحلفاء', 'Allies will be angered')}</Text>
          </View>
          {backlash.slice(0, 3).map((row) => (
            <Text key={row.nationId} style={[styles.caption, { color: colors.foreground }]}>
              {tr(
                `${nationName(world, row.nationId)} ${row.bond === 'ally' ? 'حليفة' : 'صديقة'} ${nationName(world, defenderId)}${areAllied(world, playerId, row.nationId) ? ' وحليفتك' : ''}: العلاقة معك ${Math.round(row.relation)} ← ${Math.round(row.after)}، وتهبط كل أسبوع قتال.${row.breaks ? ' ستنسحب من تحالفكما فوراً.' : ''}`,
                `${nationName(world, row.nationId)} is ${row.bond === 'ally' ? 'an ally' : 'a friend'} of ${nationName(world, defenderId)}${areAllied(world, playerId, row.nationId) ? ' and your ally' : ''}: relations ${Math.round(row.relation)} → ${Math.round(row.after)}, falling every week of fighting.${row.breaks ? ' It leaves your alliance at once.' : ''}`,
              )}
            </Text>
          ))}
          <Text style={[styles.caption, { color: SOFT }]}>
            {tr(`تحت ${BREAK_ALLIANCE_AT} تنسحب من التحالف، وتحت ${ARM_VICTIM_AT} تدعم خصمك بالمال والسلاح، وإن انهارت العلاقة تماماً قد تدخل الحرب ضدك.`,
              `Below ${BREAK_ALLIANCE_AT} it leaves your alliance, below ${ARM_VICTIM_AT} it arms your enemy, and if relations collapse it may join the war against you.`)}
          </Text>
        </View>
      ) : null}
      {reinforcing && existingOp ? (
        <View style={styles.box}>
          <Text style={[styles.boxTitle, { color: colors.foreground }]}>{tr('القوات في الجبهة الآن', 'At the front now')}</Text>
          <View style={ui.wrap}>
            {(Object.entries(existingOp.force) as [UnitId, number][]).filter(([, n]) => n > 0).map(([unitId, n]) => (
              <Pill key={unitId} label={`${UNITS[unitId].name} ${count(n)}`} color={BRASS} />
            ))}
          </View>
        </View>
      ) : null}
      <View style={ui.wrap}>
        <Pill label={nationName(world, defenderId)} color={colors.destructive} />
        <Pill label={`${terrain.label} +${terrain.defense}%${terrain.river ? tr(' · نهر', ' · river') : ''}`} color={colors.warning} />
        <Pill label={MODE_LABEL[preview.mode]} color={SOFT} />
        <Pill label={tr(`جبهات ${activeFronts}/${MAX_CONCURRENT_OPERATIONS}`, `Fronts ${activeFronts}/${MAX_CONCURRENT_OPERATIONS}`)} color={SOFT} />
        <Pill label={tr(`برّي: ${xpRank(corps.land.xp)} ×${corpsEdge(corps.land).toFixed(2)}`, `Land: ${xpRank(corps.land.xp)} ×${corpsEdge(corps.land).toFixed(2)}`)}
          color={corpsEdge(corps.land) >= 1 ? colors.success : colors.destructive} />
        <Pill label={tr(`جوي: ${xpRank(corps.air.xp)} ×${corpsEdge(corps.air).toFixed(2)}`, `Air: ${xpRank(corps.air.xp)} ×${corpsEdge(corps.air).toFixed(2)}`)}
          color={corpsEdge(corps.air) >= 1 ? colors.success : colors.destructive} />
      </View>
      <LogisticsSummary
        logistics={preview.logistics}
        attackerLabel={tr('إمداد قواتك', 'Your forces')}
        defenderLabel={tr(`إمداد ${nationName(world, defenderId)}`, `${nationName(world, defenderId)} forces`)}
      />
      <View style={styles.box}>
        <Text style={[styles.boxTitle, { color: command.action === 'withdraw' ? colors.destructive : colors.foreground }]}>
          {tr('تقييم القائد المحلي', 'Local commander assessment')}
        </Text>
        <Text style={[styles.caption, { color: colors.foreground }]}>{commandExplanation(command)}</Text>
        <Text style={[styles.caption, { color: colors.foreground }]}>
          {tr('تغير السيطرة المتوقع في أسبوع', 'Expected control change per week')}: {preview.forecast.progress.toFixed(1)}%
        </Text>
        <Losses title={tr('قواتك المتوقعة', 'your forces (expected)')} losses={preview.forecast.attackerLosses} expected />
        <Losses title={tr('الخصم المتوقعة', 'enemy (expected)')} losses={preview.forecast.defenderLosses} expected />
        <Text style={[styles.caption, { color: SOFT }]}>
          {tr('توقع أسبوع اشتباك واحد، ويتغير مع الخسائر والإمداد. بعد البدء يمكنك تفعيل القائد الآلي من زر القائد على الجبهة.',
            'One week of fighting; it changes with casualties and supply. After launch, enable automatic command from the commander button on the front.')}
        </Text>
      </View>
    </>
  );

  // ——— Decision: the forecast first, then what to strike and how, and where from ———
  const decisionView = (
    <>
      <View style={styles.forecast}>
        <View style={styles.forecastTop}>
          <View style={styles.forecastMain}>
            <Text style={[styles.chance, { color: chanceTone }]}>
              {preview.winChance > 0 ? percent(preview.winChance, 0) : tr('ضربة', 'Strike')}
            </Text>
            <Text style={[styles.caption, { color: SOFT }]}>{tr('فرصة النصر', 'Chance of victory')}</Text>
          </View>
          <View style={styles.forecastSide}>
            <Text style={[styles.verdict, { color: deployed ? verdict.tone : SOFT }]} numberOfLines={2}>
              {deployed ? `${verdict.text}${reinforcing ? tr(' (بعد التعزيز)', ' (after reinforcement)') : ''}` : tr('لم تختر قوات بعد', 'No forces chosen yet')}
            </Text>
            <Text style={[styles.caption, { color: SOFT }]} numberOfLines={1}>
              {weeksToTake ? tr(`السقوط خلال ~${count(weeksToTake)} أسبوع`, `Falls in ~${count(weeksToTake)} wk`) : preview.winChance > 0 ? tr('لا تقدم متوقع', 'No advance expected') : tr('ضربة بلا احتلال', 'Strike, no occupation')}
            </Text>
            <Pressable onPress={() => setDetails(!details)} hitSlop={8} style={({ pressed }) => [styles.detailsLink, pressed && styles.pressed]}
              accessibilityRole="button" accessibilityState={{ expanded: details }}>
              {backlash.length ? (
                <View style={[styles.alertDot, { backgroundColor: colors.warning }]} accessibilityLabel={tr('تحذير: غضب الحلفاء', 'Warning: allies angered')} />
              ) : null}
              <Text style={[styles.detailsText, { color: BRASS }]}>{details ? tr('إخفاء التفاصيل', 'Hide details') : tr('التفاصيل', 'Details')}</Text>
              <Glyph name={details ? 'close' : isArabic() ? 'chevron-left' : 'chevron-right'} size={13} color={BRASS} />
            </Pressable>
          </View>
        </View>
        <PowerBar mine={attackerStrength} theirs={defenderStrength} />
        <View style={styles.facts}>
          <View style={styles.fact}>
            <Glyph name="scale-balance" size={12} color={SOFT} />
            <Text style={[styles.factText, { color: colors.foreground }]}>{preview.ratio.toFixed(1)}:1</Text>
          </View>
          <View style={styles.fact}>
            <Glyph name="airplane" size={12} color={SOFT} />
            <Text style={[styles.factText, { color: colors.foreground }]}>{percent(preview.airSuperiority, 0)}</Text>
          </View>
          {sendsShips ? (
            // Ships committed: how much of the sea off that coast the fleet will hold.
            <View style={styles.fact} accessibilityLabel={tr('السيطرة البحرية', 'Sea control')}>
              <Glyph name="ferry" size={12} color={SOFT} />
              <Text style={[styles.factText, { color: colors.foreground }]}>{percent(preview.seaControl, 0)}</Text>
            </View>
          ) : null}
          {deployed ? preview.conditions.map((condition) => (
            <View key={condition} style={[styles.condition, { backgroundColor: CONDITION_ICONS[condition].good ? `${colors.success}33` : `${colors.destructive}33` }]}>
              <Glyph name={CONDITION_ICONS[condition].icon} size={11} color={CONDITION_ICONS[condition].good ? colors.success : colors.destructive} />
            </View>
          )) : null}
        </View>
      </View>

      {!reinforcing ? (
        <>
          <View style={styles.block}>
            <Heading icon="crosshairs-gps" title={tr('الهدف', 'Objective')} />
            <View style={styles.options}>
              {availableTargets(world, territoryId).map((key) => (
                <IconOption key={key} icon={TARGET_ICONS[key]} label={TARGET_SHORT[key]} active={target === key}
                  tone={key === 'capital' ? colors.destructive : undefined} onPress={() => setTarget(key)} />
              ))}
            </View>
          </View>
          <View style={styles.block}>
            <Heading icon="chess-knight" title={tr('الأسلوب', 'Approach')} note={STRATEGIES[strategy].name} />
            <View style={styles.options}>
              {STRATEGY_ORDER.map((key) => (
                <IconOption key={key} icon={STRATEGY_ICONS[key]} label={STRATEGIES[key].name} active={strategy === key}
                  fit={strategyFit(world, playerId, territoryId, key)} onPress={() => setStrategy(key)} />
              ))}
            </View>
          </View>
        </>
      ) : null}
    </>
  );

  // ——— The decision itself, always in view ———
  const actionBar = (
    <View style={styles.actionBar}>
      {!reinforcing && (atCap || (declaresWar && preview.alliedDefenders.length > 0)) ? (
        <Text style={[styles.caption, { color: atCap ? colors.warning : colors.destructive }]} numberOfLines={2}>
          {atCap
            ? tr(`بلغت حد الجبهات (${MAX_CONCURRENT_OPERATIONS}). انتظر انتهاء عملية أو اسحب قواتها.`, `Front limit reached (${MAX_CONCURRENT_OPERATIONS}). Wait for an operation to end or withdraw one.`)
            : tr(
              `إعلان حرب على ${nationName(world, defenderId)}${preview.alliedDefenders.length ? ` وسيتدخل ${preview.alliedDefenders.map((id) => nationName(world, id)).slice(0, 2).join('، ')}` : ''}.`,
              `Declares war on ${nationName(world, defenderId)}${preview.alliedDefenders.length ? `; ${preview.alliedDefenders.map((id) => nationName(world, id)).slice(0, 2).join(', ')} will step in` : ''}.`,
            )}
        </Text>
      ) : null}
      <View style={styles.actionRow}>
      {!reinforcing ? (
        <Pressable onPress={onPickPin} style={({ pressed }) => [styles.launch, pressed && styles.pressed]}
          accessibilityRole="button" accessibilityLabel={tr('تحديد نقطة الانطلاق على الخريطة', 'Pick the launch point on the map')}>
          <Glyph name="map-marker-radius" size={16} color={BRASS} />
          <View style={styles.launchCopy}>
            <Text style={[styles.launchPlace, { color: colors.foreground }]} numberOfLines={1}>
              {chosenLaunch ? placeName(world, chosenLaunch.id) : tr('إنزال جوي', 'Airdrop')}
            </Text>
            <Text style={[styles.caption, { color: SOFT }]} numberOfLines={1}>{tr('الانطلاق · تغيير', 'Launch · change')}</Text>
          </View>
        </Pressable>
      ) : null}
      <View style={ui.flex}>
      {reinforcing ? (
        <Button
          label={deployed
            ? tr(`أرسل ${count(chosenTotal)} وحدة جديدة إلى الجبهة`, `Send ${count(chosenTotal)} new units to the front`)
            : freeTotal ? tr('اختر الوحدات الجديدة', 'Choose the new units')
            : tr('لا وحدات جديدة متاحة', 'No new units free')}
          icon="add"
          tone="primary"
          disabled={!deployed}
          onPress={reinforce}
        />
      ) : (
        <Button
          label={atCap ? tr('الجبهات ممتلئة', 'Fronts full') : declaresWar && deployed ? tr('إعلان الحرب والهجوم', 'Declare war & attack') : deployed ? tr('هجوم', 'Attack') : tr('اختر القوات', 'Choose forces')}
          icon="flash-outline"
          tone="danger"
          haptic="impact"
          disabled={!deployed || atCap}
          onPress={launch}
        />
      )}
      </View>
      </View>
    </View>
  );

  const forcesPane = details ? detailsView : forcesView;
  return (
    <Sheet large bare visible={!!territoryId && !hidden}
      title={reinforcing ? tr(`تعزيز جبهة ${placeName(world, territoryId)}`, `Reinforce the front in ${placeName(world, territoryId)}`) : tr(`هجوم على ${placeName(world, territoryId)}`, `Attack ${placeName(world, territoryId)}`)}
      onClose={onClose}>
      {twoPane ? (
        <View style={styles.panes}>
          <ScrollView style={styles.paneForces} contentContainerStyle={styles.paneBody} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
            {forcesPane}
          </ScrollView>
          <View style={styles.paneRule} />
          <View style={styles.paneDecision}>
            <ScrollView style={ui.flex} contentContainerStyle={styles.paneBody} showsVerticalScrollIndicator={false}>
              {decisionView}
            </ScrollView>
            {actionBar}
          </View>
        </View>
      ) : (
        <View style={ui.flex}>
          <ScrollView style={ui.flex} contentContainerStyle={styles.paneBody} keyboardShouldPersistTaps="handled">
            {decisionView}
            {forcesPane}
          </ScrollView>
          {actionBar}
        </View>
      )}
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
    <View style={styles.logisticsBox}>
      {row(attackerLabel, logistics.attacker)}
      {row(defenderLabel, logistics.defender)}
    </View>
  );
}

function ReportStat({ icon, value, tone }: { icon: GlyphName; value: string; tone?: string }) {
  const colors = useColors();
  return (
    <View style={styles.reportStat}>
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
  panes: { flex: 1, flexDirection: 'row' },
  paneForces: { flex: 1.25 },
  paneDecision: { flex: 1 },
  paneRule: { width: StyleSheet.hairlineWidth, backgroundColor: 'rgba(255,255,255,0.12)', marginVertical: 10 },
  paneBody: { paddingHorizontal: 12, paddingTop: 2, paddingBottom: 10, gap: 10 },
  pressed: { backgroundColor: 'rgba(255,255,255,0.09)' },
  caption: { fontSize: 9, lineHeight: 14, textAlign: 'auto' },

  block: { gap: 5 },
  heading: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 16 },
  headingText: { fontSize: 10.5, fontWeight: '800', textAlign: 'auto' },

  box: { borderWidth: 1, borderColor: GLASS_EDGE, backgroundColor: GLASS, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 8, gap: 5 },
  boxTitle: { fontSize: 11, fontWeight: '800', textAlign: 'auto' },

  planRow: { flexDirection: 'row', gap: 6 },
  planCard: { flex: 1, borderWidth: 1, borderRadius: 9, paddingHorizontal: 8, paddingVertical: 6, gap: 1 },
  planHead: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  planTitle: { fontSize: 9, fontWeight: '800', flexShrink: 1 },
  planBig: { fontSize: 15, fontWeight: '800', fontVariant: ['tabular-nums'], textAlign: 'auto' },

  quickRow: { flexDirection: 'row', gap: 4 },
  quick: { borderRadius: 5, borderWidth: 1, borderColor: GLASS_EDGE, paddingHorizontal: 7, paddingVertical: 3 },
  quickOn: { borderColor: BRASS_EDGE, backgroundColor: BRASS_TINT },
  quickText: { fontSize: 9, fontWeight: '700' },

  master: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 2 },
  masterValue: { fontSize: 12, fontWeight: '800', minWidth: 34, textAlign: 'center', fontVariant: ['tabular-nums'] },

  familyGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  family: { flexGrow: 1, borderWidth: 1, borderRadius: 9, paddingHorizontal: 9, paddingTop: 6, paddingBottom: 1 },
  familyHead: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 22 },
  familyCopy: { flex: 1, alignItems: 'flex-start' },
  familyTitle: { flexDirection: 'row', alignItems: 'center', gap: 4, maxWidth: '100%' },
  familyName: { fontSize: 11, fontWeight: '800', flexShrink: 1, textAlign: 'auto' },
  familyModels: { borderTopWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(255,255,255,0.12)', marginTop: 2, paddingBottom: 4 },
  fitMark: { flexDirection: 'row', alignItems: 'center', gap: 1 },
  fitText: { fontSize: 8, fontWeight: '800' },
  count: { fontSize: 10.5, fontWeight: '800', fontVariant: ['tabular-nums'] },
  countOf: { fontSize: 9, fontWeight: '600' },
  modelRow: { paddingTop: 6 },
  sliderInset: { paddingHorizontal: 6 },
  modelName: { fontSize: 10, fontWeight: '700', textAlign: 'auto' },

  forecast: { borderWidth: 1, borderColor: GLASS_EDGE, backgroundColor: 'rgba(0,0,0,0.18)', borderRadius: 11, paddingHorizontal: 10, paddingVertical: 8, gap: 6 },
  forecastTop: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  forecastMain: { alignItems: 'flex-start' },
  forecastSide: { flex: 1, alignItems: 'flex-end', gap: 1 },
  chance: { fontSize: 24, lineHeight: 28, fontWeight: '800', fontVariant: ['tabular-nums'], textAlign: 'auto' },
  powerLabels: { flexDirection: 'row', justifyContent: 'space-between' },
  powerSide: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  powerValue: { fontSize: 11, fontWeight: '800', fontVariant: ['tabular-nums'] },
  powerTrack: { flexDirection: 'row', height: 6, borderRadius: 3, overflow: 'hidden' },
  powerGap: { width: 2, backgroundColor: WIDE_FILL },
  verdict: { fontSize: 10, fontWeight: '700', textAlign: 'auto' },
  facts: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 10 },
  fact: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  factText: { fontSize: 10, fontWeight: '700', fontVariant: ['tabular-nums'] },
  condition: { width: 20, height: 20, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  detailsLink: { flexDirection: 'row', alignItems: 'center', gap: 4, borderRadius: 6, paddingVertical: 1, paddingHorizontal: 2, marginTop: 1 },
  detailsText: { fontSize: 10, fontWeight: '800' },
  alertDot: { width: 6, height: 6, borderRadius: 3 },

  options: { flexDirection: 'row', gap: 4 },
  option: { flex: 1, minHeight: 38, borderRadius: 8, borderWidth: 1, alignItems: 'center', justifyContent: 'center', gap: 2, paddingHorizontal: 2 },
  fitBadge: { position: 'absolute', top: 3, left: 3, width: 11, height: 11, borderRadius: 6, alignItems: 'center', justifyContent: 'center' },
  optionLabel: { fontSize: 8, fontWeight: '700' },

  actionRow: { flexDirection: 'row', alignItems: 'stretch', gap: 8 },
  launch: { flexDirection: 'row', alignItems: 'center', gap: 7, maxWidth: '42%', borderWidth: 1, borderColor: GLASS_EDGE, backgroundColor: GLASS, borderRadius: 8, paddingHorizontal: 9 },
  launchCopy: { flexShrink: 1 },
  launchPlace: { fontSize: 11, fontWeight: '800', textAlign: 'auto' },
  back: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', borderRadius: 6, paddingVertical: 3, paddingHorizontal: 2 },
  backText: { fontSize: 11, fontWeight: '800' },

  actionBar: { borderTopWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(255,255,255,0.12)', paddingHorizontal: 12, paddingVertical: 8, gap: 5 },

  reportGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 5 },
  logisticsBox: { borderRadius: 10, paddingHorizontal: 9, paddingVertical: 7, gap: 6, backgroundColor: GLASS, borderWidth: 1, borderColor: GLASS_EDGE },
  logisticsRow: { gap: 1 },
  reportStat: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 5, borderRadius: 8, backgroundColor: GLASS },
  reportValue: { fontSize: 11, fontWeight: '800' },
});
