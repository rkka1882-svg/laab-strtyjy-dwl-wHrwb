import { declareWar, performAttack, previewBattle, resolveLaunch, validateForce } from './combat';
import { UNITS, isAirUnit, isOccupyingUnit } from './data/units';
import { inventoryPower } from './power';
import { cloneWorld, isAtWar, logEvent, nationName } from './world';
import type { ActionResult, AttackPlan, CombatOperation, Inventory, UnitId, World } from './types';

/** Estimated campaign weeks, not a timer guaranteeing victory. Similar armies can fight for years. */
export function operationWeeks(ratio: number, ground: boolean): number {
  return Math.max(1, Math.min(ground ? 260 : 12, Math.ceil((ground ? 104 : 4) / Math.max(0.05, ratio) ** 1.4)));
}

function addLosses(a: Inventory, b: Inventory): Inventory {
  const sum = { ...a };
  for (const [id, count] of Object.entries(b) as [UnitId, number][]) sum[id] = (sum[id] ?? 0) + count;
  return sum;
}

export function queueOperation(
  world: World, attackerId: string, territoryId: string, force: Inventory, plan: AttackPlan = {},
): CombatOperation | string {
  world.operations ??= [];
  if (world.operations.some((op) => op.attackerId === attackerId && op.status === 'active')) {
    return 'لديك عملية مستمرة؛ انتظر نتيجتها قبل إرسال قوات إلى عملية أخرى.';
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
    id, attackerId, defenderId, territoryId, force: { ...force }, plan: { ...plan },
    startedTick: world.tick, estimatedWeeks: operationWeeks(preview.ratio, ground), status: 'active',
    visual: {
      id, operationId: id, tick: world.tick, territoryId, fromId: launch.fromId, attackerId, defenderId,
      attackerWon: false, captured: false, controlLeft: world.territories[territoryId].control,
      strategy: plan.strategy ?? 'standard', target: plan.target ?? 'front',
      air: entries.some(([unit, count]) => count > 0 && isAirUnit(unit)),
      attackingAircraft: entries.reduce((n, [unit, count]) => n + (isAirUnit(unit) ? count : 0), 0),
      defendingFighters: (Object.entries(preview.defenderForce) as [UnitId, number][]).reduce(
        (n, [unit, count]) => n + (UNITS[unit].category === 'fighter' ? count : 0), 0),
      armor: entries.some(([unit, count]) => count > 0 && UNITS[unit].category === 'armor'),
      civilians: 0, damage: 0,
    },
  };
  declareWar(world, attackerId, defenderId);
  world.operations.unshift(op);
  // Never discard active operations, but bound the archived summaries.
  world.operations = [...world.operations.filter((row) => row.status === 'active'), ...world.operations.filter((row) => row.status !== 'active').slice(0, 40)];
  logEvent(world, 'war', `بدأت ${nationName(world, attackerId)} عملية في ${world.territories[territoryId].name}؛ المدة المقدرة ${op.estimatedWeeks} أسبوعاً، وتتغير حسب المقاومة والخسائر.`, [attackerId, defenderId]);
  return op;
}

export function startOperation(world: World, attackerId: string, territoryId: string, force: Inventory, plan: AttackPlan = {}): ActionResult<CombatOperation> {
  const next = cloneWorld(world);
  const result = queueOperation(next, attackerId, territoryId, force, plan);
  return typeof result === 'string'
    ? { world, ok: false, message: result }
    : { world: next, ok: true, message: next.events[0]?.text ?? '', data: result };
}

function finish(world: World, op: CombatOperation, reason: string, cancelled = false): void {
  op.status = cancelled ? 'cancelled' : 'completed';
  op.finishedTick = world.tick;
  op.reason = reason;
  if (op.report) {
    op.report.durationWeeks = world.tick - op.startedTick;
    op.report.conclusion = reason;
  }
  logEvent(world, 'war', `${nationName(world, op.attackerId)}: ${reason} في ${world.territories[op.territoryId]?.name ?? ''} بعد ${world.tick - op.startedTick} أسبوعاً.`, [op.attackerId, op.defenderId]);
}

export function withdrawOperation(world: World, operationId: string): ActionResult {
  const next = cloneWorld(world);
  const op = next.operations.find((row) => row.id === operationId && row.attackerId === next.playerId && row.status === 'active');
  if (!op) return { world, ok: false, message: 'لا توجد عملية مستمرة تخصك بهذا الرقم.' };
  finish(next, op, 'انسحبت القوات الباقية؛ لم يتحقق نصر نهائي', true);
  return { world: next, ok: true, message: 'تم سحب القوات الباقية. الحرب لا تنتهي بالانسحاب؛ السلام يحتاج اتفاقاً وتعويضات.' };
}

/** Weekly engagements use surviving deployed units, never the original force repeatedly. */
export function advanceOperations(world: World): void {
  for (const op of world.operations ?? []) {
    if (op.status !== 'active') continue;
    if (!world.nations[op.attackerId]?.alive || !world.nations[op.defenderId]?.alive ||
        world.territories[op.territoryId]?.ownerId !== op.defenderId || !isAtWar(world, op.attackerId, op.defenderId)) {
      finish(world, op, 'توقفت العملية بسبب انتهاء الحرب أو تغير السيطرة', true);
      continue;
    }
    for (const [id, count] of Object.entries(op.force) as [UnitId, number][]) {
      op.force[id] = Math.min(count, world.nations[op.attackerId].inventory[id] ?? 0);
    }
    if (inventoryPower(op.force) < 1) { finish(world, op, 'فشل الهجوم بعد نفاد القوات'); continue; }
    const report = performAttack(world, op.attackerId, op.territoryId, op.force, op.plan, true);
    if (typeof report === 'string') { finish(world, op, report, true); continue; }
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
      defenderPowerBefore: previous?.defenderPowerBefore ?? report.defenderPowerBefore,
      destroyed: report.destroyed ?? previous?.destroyed ?? null,
    };
    const losses = (Object.entries(report.defenderLosses) as [UnitId, number][]).filter(([, lost]) => lost > 0);
    if (losses.length) logEvent(world, 'war',
      `خسائر ${nationName(world, op.defenderId)} وحلفائها في آخر اشتباك: ${losses.slice(0, 4).map(([unit, lost]) => `${UNITS[unit].name}: ${lost}`).join('، ')}. قوة الدولة تراجعت من ${Math.round(report.defenderPowerBefore ?? 0)} إلى ${Math.round(report.defenderPowerAfter ?? 0)}.`,
      [op.attackerId, op.defenderId]);
    const elapsed = world.tick - op.startedTick;
    if (report.captured) finish(world, op, report.eliminated ? 'انتصار كامل وسقوط حكومة الخصم' : 'انتهت العملية بالسيطرة على الإقليم');
    else if (report.strikeOnly && elapsed >= op.estimatedWeeks) finish(world, op, 'انتهت الغارات؛ نتيجة الضربات لا تعني احتلال الدولة');
    else if (elapsed >= 312) finish(world, op, 'انتهت الحملة دون حسم بعد حرب استنزاف طويلة');
    else if (inventoryPower(op.force) < 1) finish(world, op, 'فشل الهجوم بعد نفاد القوات');
  }
}
