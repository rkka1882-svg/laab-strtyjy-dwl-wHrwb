import { bi, say, tr } from './i18n';
import { committedForce, declareWar, performAttack, previewBattle, resolveLaunch, validateForce } from './combat';
import { UNITS, isAirUnit, isNavalUnit, isOccupyingUnit } from './data/units';
import { inventoryPower } from './power';
import { assessCommand, chooseStrategy, commandExplanation } from './commander';
import { cloneWorld, isAtWar, isHuman, logEvent, nationName, placeName, truceWeeks } from './world';
import type { ActionResult, AttackPlan, CombatOperation, Inventory, UnitId, World } from './types';

/** Estimated campaign weeks, not a timer guaranteeing victory. Similar armies can fight for years. */
export function operationWeeks(ratio: number, ground: boolean): number {
  return Math.max(1, Math.min(ground ? 260 : 12, Math.ceil((ground ? 104 : 4) / Math.max(0.05, ratio) ** 1.4)));
}

/** One nation may open this many fronts at the same time, against the same enemy or several. */
export const MAX_CONCURRENT_OPERATIONS = 3;

function addLosses(a: Inventory, b: Inventory): Inventory {
  const sum = { ...a };
  for (const [id, count] of Object.entries(b) as [UnitId, number][]) sum[id] = (sum[id] ?? 0) + count;
  return sum;
}

export function queueOperation(
  world: World, attackerId: string, territoryId: string, force: Inventory, plan: AttackPlan = {},
): CombatOperation | string {
  world.operations ??= [];
  const active = world.operations.filter((op) => op.attackerId === attackerId && op.status === 'active');
  if (active.length >= MAX_CONCURRENT_OPERATIONS) {
    return tr(`بلغت الحد الأقصى من الجبهات المفتوحة (${MAX_CONCURRENT_OPERATIONS}). انتظر انتهاء إحدى العمليات قبل فتح جبهة جديدة.`, `Front limit reached (${MAX_CONCURRENT_OPERATIONS}). Wait for an operation to end before opening another.`);
  }
  if (active.some((op) => op.territoryId === territoryId)) {
    return tr('توجد عملية قائمة على هذا الإقليم بالفعل. لإنزال قوات جديدة إليه اضغط «تعزيز» في لوحة الإقليم، أو انتظر نتيجة العملية.', 'An operation is already under way here. To send fresh troops, use "Reinforce" on the territory panel, or wait for it to end.');
  }
  const defender = world.territories[territoryId]?.ownerId;
  if (defender && truceWeeks(world, attackerId, defender) > 0) {
    return tr(`هدنة سارية مع ${nationName(world, defender)} لمدة ${truceWeeks(world, attackerId, defender)} أسبوع.`, `Truce with ${nationName(world, defender)} for another ${truceWeeks(world, attackerId, defender)} weeks.`);
  }
  const launch = resolveLaunch(world, attackerId, territoryId, plan);
  if (typeof launch === 'string') return launch;
  const error = validateForce(world, attackerId, territoryId, force, launch.mode);
  if (error) return error;
  const defenderId = world.territories[territoryId].ownerId;
  const preview = previewBattle(world, attackerId, territoryId, force, plan);
  const entries = Object.entries(force) as [UnitId, number][];
  const ground = entries.some(([id, count]) => count > 0 && isOccupyingUnit(id));
  const id = `op-${world.nextId++}`;
  const op: CombatOperation = {
    initialPower: inventoryPower(force),
    id, attackerId, defenderId, territoryId, force: { ...force }, plan: { ...plan },
    startedTick: world.tick, estimatedWeeks: operationWeeks(preview.ratio, ground), status: 'active',
    visual: {
      id, operationId: id, tick: world.tick, territoryId, fromId: launch.fromId, pin: plan.pin ?? null, attackerId, defenderId,
      attackerWon: false, captured: false, controlLeft: world.territories[territoryId].control,
      strategy: plan.strategy ?? 'standard', target: plan.target ?? 'front',
      air: entries.some(([unit, count]) => count > 0 && isAirUnit(unit)),
      attackingAircraft: entries.reduce((n, [unit, count]) => n + (isAirUnit(unit) ? count : 0), 0),
      defendingFighters: (Object.entries(preview.defenderForce) as [UnitId, number][]).reduce(
        (n, [unit, count]) => n + (UNITS[unit].category === 'fighter' ? count : 0), 0),
      defendingAirDefense: (Object.entries(preview.defenderForce) as [UnitId, number][]).reduce(
        (n, [unit, count]) => n + (UNITS[unit].category === 'airDefense' ? count : 0), 0),
      armor: entries.some(([unit, count]) => count > 0 && UNITS[unit].category === 'armor'),
      ships: entries.reduce((n, [unit, count]) => n + (isNavalUnit(unit) ? count : 0), 0),
      defendingShips: (Object.entries(preview.defenderForce) as [UnitId, number][]).reduce(
        (n, [unit, count]) => n + (isNavalUnit(unit) ? count : 0), 0),
      seaControl: preview.seaControl,
      civilians: 0, damage: 0,
    },
  };
  declareWar(world, attackerId, defenderId);
  world.operations.unshift(op);
  // Never discard active operations, but bound the archived summaries.
  world.operations = [...world.operations.filter((row) => row.status === 'active'), ...world.operations.filter((row) => row.status !== 'active').slice(0, 40)];
  logEvent(world, 'war', () => tr(
    `بدأت ${nationName(world, attackerId)} عملية في ${placeName(world, territoryId)}؛ المدة المقدرة ${op.estimatedWeeks} أسبوعاً، وتتغير حسب المقاومة والخسائر.`,
    `${nationName(world, attackerId)} launched an operation in ${placeName(world, territoryId)}; estimated ${op.estimatedWeeks} weeks, depending on resistance and losses.`,
  ), [attackerId, defenderId]);
  return op;
}

export function startOperation(world: World, attackerId: string, territoryId: string, force: Inventory, plan: AttackPlan = {}): ActionResult<CombatOperation> {
  const next = cloneWorld(world);
  const result = queueOperation(next, attackerId, territoryId, force, plan);
  return typeof result === 'string'
    ? { world, ok: false, message: result }
    : { world: next, ok: true, message: next.events[0]?.text ?? '', data: result };
}

/**
 * Send freshly trained units to a front the player already has open. The units stay in the
 * home inventory (weekly combat clamps the deployed force to surviving stock) but are reserved
 * for this front like any other committed unit, so they fight from the next weekly engagement.
 */
export function reinforceOperation(world: World, operationId: string, units: Inventory): ActionResult<CombatOperation> {
  const next = cloneWorld(world);
  const op = next.operations.find((row) => row.id === operationId && row.attackerId === next.playerId && row.status === 'active');
  if (!op) return { world, ok: false, message: tr('لا توجد عملية قائمة تخصك بهذا الرقم.', 'You have no active operation with that id.') };
  const added = (Object.entries(units) as [UnitId, number][]).filter(([, n]) => n > 0);
  if (!added.length) return { world, ok: false, message: tr('اختر وحدات لتعزيز الجبهة.', 'Choose units to reinforce the front.') };
  const committed = committedForce(next, op.attackerId, op.id);
  for (const [unitId, n] of added) {
    const available = (next.nations[op.attackerId].inventory[unitId] ?? 0) - (committed[unitId] ?? 0);
    if (n > available) {
      return { world, ok: false, message: (committed[unitId] ?? 0) > 0
        ? tr(`المتاح من ${UNITS[unitId].name} للتعزيز ${available} فقط؛ الباقي ملتزم بجبهات أخرى.`, `Only ${available} ${UNITS[unitId].name} are free for reinforcement; the rest are committed to other fronts.`)
        : tr(`لا تملك هذا العدد من ${UNITS[unitId].name}.`, `You don't have that many ${UNITS[unitId].name}.`) };
    }
  }
  for (const [unitId, n] of added) op.force[unitId] = (op.force[unitId] ?? 0) + n;
  const preview = previewBattle(next, op.attackerId, op.territoryId, op.force, op.plan);
  const ground = (Object.entries(op.force) as [UnitId, number][]).some(([id, n]) => n > 0 && isOccupyingUnit(id));
  const elapsed = next.tick - op.startedTick;
  op.estimatedWeeks = Math.max(elapsed + 1, operationWeeks(preview.ratio, ground));
  const totalAdded = added.reduce((sum, [, n]) => sum + n, 0);
  const totalForce = Object.values(op.force).reduce((sum, n) => sum + (n ?? 0), 0);
  logEvent(next, 'war', () => tr(
    `عزّزت ${nationName(next, op.attackerId)} جبهة ${placeName(next, op.territoryId)} بـ${totalAdded} وحدة؛ مجموع قواتها هناك الآن ${totalForce}.`,
    `${nationName(next, op.attackerId)} reinforced the front in ${placeName(next, op.territoryId)} with ${totalAdded} units; its force there is now ${totalForce}.`,
  ), [op.attackerId, op.defenderId]);
  return { world: next, ok: true, message: next.events[0]?.text ?? '', data: op };
}

function finish(world: World, op: CombatOperation, reason: string, cancelled = false): void {
  op.status = cancelled ? 'cancelled' : 'completed';
  op.finishedTick = world.tick;
  op.reason = reason;
  if (op.report) {
    op.report.durationWeeks = world.tick - op.startedTick;
    op.report.conclusion = reason;
  }
  logEvent(world, 'war', () => tr(
    `${nationName(world, op.attackerId)}: ${say(reason)} في ${placeName(world, op.territoryId)} بعد ${world.tick - op.startedTick} أسبوعاً.`,
    `${nationName(world, op.attackerId)}: ${say(reason)} in ${placeName(world, op.territoryId)} after ${world.tick - op.startedTick} weeks.`,
  ), [op.attackerId, op.defenderId]);
}

export function withdrawOperation(world: World, operationId: string): ActionResult {
  const next = cloneWorld(world);
  const op = next.operations.find((row) => row.id === operationId && row.attackerId === next.playerId && row.status === 'active');
  if (!op) return { world, ok: false, message: tr('لا توجد عملية مستمرة تخصك بهذا الرقم.', 'You have no ongoing operation with that id.') };
  finish(next, op, bi(() => tr('انسحبت القوات الباقية؛ لم يتحقق نصر نهائي', 'The remaining troops withdrew; no final victory')), true);
  return { world: next, ok: true, message: tr('تم سحب القوات الباقية. الحرب لا تنتهي بالانسحاب؛ السلام يحتاج اتفاقاً وتعويضات.', 'Remaining troops withdrawn. Withdrawal does not end the war; peace needs an agreement and compensation.') };
}

/** Weekly engagements use surviving deployed units, never the original force repeatedly. */
export function advanceOperations(world: World): void {
  for (const op of world.operations ?? []) {
    if (op.status !== 'active') continue;
    // The land came to us without a final battle (the enemy surrendered and ceded it).
    if (world.territories[op.territoryId]?.ownerId === op.attackerId) {
      finish(world, op, bi(() => tr('انتهت العملية بالسيطرة على الإقليم', 'Operation ended with the territory taken')));
      continue;
    }
    if (!world.nations[op.attackerId]?.alive || !world.nations[op.defenderId]?.alive ||
        world.territories[op.territoryId]?.ownerId !== op.defenderId || !isAtWar(world, op.attackerId, op.defenderId)) {
      finish(world, op, bi(() => tr('توقفت العملية بسبب انتهاء الحرب أو تغير السيطرة', 'Operation stopped: the war ended or control changed')), true);
      continue;
    }
    for (const [id, count] of Object.entries(op.force) as [UnitId, number][]) {
      op.force[id] = Math.min(count, world.nations[op.attackerId].inventory[id] ?? 0);
    }
    // Player orders and treaties take priority over the automatic commander.
    if (op.halted || truceWeeks(world, op.attackerId, op.defenderId) > 0) continue;
    if (inventoryPower(op.force) < 1) { finish(world, op, bi(() => tr('فشل الهجوم بعد نفاد القوات', 'The assault failed: no troops left'))); continue; }
    const automatic = !isHuman(world, op.attackerId) || op.autoCommand;
    const oldCommand = op.command;
    const oldStrategy = op.plan.strategy;
    if (automatic && (world.tick - op.startedTick) % 4 === 0) {
      op.plan.strategy = chooseStrategy(world, op.attackerId, op.territoryId, op.force, op.plan, op.id);
    }
    op.initialPower ??= inventoryPower(op.force) + inventoryPower(op.report?.attackerLosses ?? {});
    op.command = assessCommand(world, op.attackerId, op.territoryId, op.force, op.plan, {
      operationId: op.id, initialPower: op.initialPower, stalledWeeks: op.stalledWeeks,
    });
    if (automatic) {
      if (oldCommand?.reason !== op.command.reason || oldStrategy !== op.plan.strategy) {
        logEvent(world, 'war', () => tr(
          `القائد المحلي لـ${nationName(world, op.attackerId)} في ${placeName(world, op.territoryId)}: ${commandExplanation(op.command!)}`,
          `${nationName(world, op.attackerId)} local commander in ${placeName(world, op.territoryId)}: ${commandExplanation(op.command!)}`,
        ), [op.attackerId, op.defenderId]);
      }
      if (op.command.action === 'withdraw') {
        finish(world, op, bi(() => commandExplanation(op.command!)), true);
        continue;
      }
      if (op.command.action === 'hold') {
        op.commanderHoldSince ??= world.tick;
        if (world.tick - op.commanderHoldSince >= 4) {
          finish(world, op, bi(() => tr('سحب القائد القوات بعد تعذر استئناف الهجوم', 'Commander withdrew after failing to restore offensive capability')), true);
        }
        continue;
      }
    }
    op.commanderHoldSince = undefined;
    const report = performAttack(world, op.attackerId, op.territoryId, op.force, op.plan, true, op.id);
    if (typeof report === 'string') { finish(world, op, report, true); continue; }
    report.command = op.command;
    op.stalledWeeks = (report.progress ?? 0) + (report.pushedBack ?? 0) < 0.08 ? (op.stalledWeeks ?? 0) + 1 : 0;
    const last = world.battles[0];
    last.operationId = op.id;
    op.visual = { ...last, id: op.id };
    for (const [id, count] of Object.entries(report.attackerLosses) as [UnitId, number][]) {
      op.force[id] = Math.max(0, (op.force[id] ?? 0) - count);
    }
    const previous = op.report;
    op.report = {
      ...report,
      attackerLosses: addLosses(previous?.attackerLosses ?? {}, report.attackerLosses),
      defenderLosses: addLosses(previous?.defenderLosses ?? {}, report.defenderLosses),
      economicDamage: (previous?.economicDamage ?? 0) + report.economicDamage,
      civilians: (previous?.civilians ?? 0) + report.civilians,
      controlDamage: (previous?.controlDamage ?? 0) + report.controlDamage,
      progress: (previous?.progress ?? 0) + (report.progress ?? 0),
      defenderPowerBefore: previous?.defenderPowerBefore ?? report.defenderPowerBefore,
      destroyed: report.destroyed ?? previous?.destroyed ?? null,
    };
    const losses = (Object.entries(report.defenderLosses) as [UnitId, number][]).filter(([, lost]) => lost > 0);
    if (losses.length) logEvent(world, 'war',
      () => tr(
        `خسائر ${nationName(world, op.defenderId)} وحلفائها في آخر اشتباك: ${losses.slice(0, 4).map(([unit, lost]) => `${UNITS[unit].name}: ${lost}`).join('، ')}. قوة الدولة تراجعت من ${Math.round(report.defenderPowerBefore ?? 0)} إلى ${Math.round(report.defenderPowerAfter ?? 0)}.`,
        `${nationName(world, op.defenderId)} and allies lost in the latest clash: ${losses.slice(0, 4).map(([unit, lost]) => `${UNITS[unit].name}: ${lost}`).join(', ')}. Its strength fell from ${Math.round(report.defenderPowerBefore ?? 0)} to ${Math.round(report.defenderPowerAfter ?? 0)}.`,
      ),
      [op.attackerId, op.defenderId]);
    const elapsed = world.tick - op.startedTick;
    if (report.captured) finish(world, op, report.eliminated ? bi(() => tr('انتصار كامل وسقوط حكومة الخصم', 'Total victory: the enemy government fell')) : bi(() => tr('انتهت العملية بالسيطرة على الإقليم', 'Operation ended with the territory taken')));
    else if (report.strikeOnly && elapsed >= op.estimatedWeeks) finish(world, op, bi(() => tr('انتهت الغارات؛ نتيجة الضربات لا تعني احتلال الدولة', 'Raids over; strikes alone do not occupy a country')));
    else if (elapsed >= 312) finish(world, op, bi(() => tr('انتهت الحملة دون حسم بعد حرب استنزاف طويلة', 'Campaign ended undecided after a long war of attrition')));
    else if (inventoryPower(op.force) < 1) finish(world, op, bi(() => tr('فشل الهجوم بعد نفاد القوات', 'The assault failed: no troops left')));
  }
}

export function setOperationCommander(world: World, operationId: string, enabled: boolean): ActionResult {
  const next = cloneWorld(world);
  const op = next.operations.find((row) => row.id === operationId && row.attackerId === next.playerId && row.status === 'active');
  if (!op) return { world, ok: false, message: tr('العملية غير متاحة.', 'Operation unavailable.') };
  op.autoCommand = enabled;
  op.commanderHoldSince = undefined;
  return { world: next, ok: true, message: enabled
    ? tr('فُعّل القائد المحلي: يمكنه تغيير الخطة والتوقف والانسحاب لحماية القوات. إيقافك اليدوي يبقى أولوية.', 'Local commander enabled: it may change plans, hold or withdraw to protect troops. Your manual hold takes priority.')
    : tr('عادت القيادة اليدوية؛ توصيات القائد تبقى ظاهرة.', 'Manual command restored; commander advice remains visible.') };
}

/** Hold the ground taken (or push on again). Troops stay deployed, so the line does not roll back. */
export function haltOperation(world: World, operationId: string, halted: boolean): ActionResult {
  const next = cloneWorld(world);
  const op = next.operations.find((row) => row.id === operationId && row.attackerId === next.playerId && row.status === 'active');
  if (!op) return { world, ok: false, message: tr('لا توجد عملية مستمرة تخصك هنا.', 'You have no ongoing operation here.') };
  op.halted = halted;
  const place = placeName(next, op.territoryId);
  return {
    world: next,
    ok: true,
    message: halted
      ? tr(`أوقفت التقدم في ${place}؛ القوات تثبّت الخط الحالي.`, `Advance halted in ${place}; troops hold the current line.`)
      : tr(`استؤنف الهجوم في ${place}.`, `Assault resumed in ${place}.`),
  };
}
