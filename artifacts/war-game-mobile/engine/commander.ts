import { STRATEGIES, previewBattle, strategyFit, type BattlePreview } from './combat';
import { isOccupyingUnit } from './data/units';
import { tr } from './i18n';
import { inventoryPower } from './power';
import type { AttackPlan, Inventory, Strategy, UnitId, World } from './types';

export type CommandDecision = {
  tick: number;
  action: 'advance' | 'raid' | 'hold' | 'withdraw';
  reason: 'advantage' | 'contested' | 'supply' | 'overmatched' | 'exhausted' | 'stalemate' | 'raid';
  ratio: number;
  retained: number;
  expectedLossShare: number;
  expectedProgress: number;
};

export function commandExplanation(command: CommandDecision): string {
  const reasons = {
    advantage: tr('تقدم: تفوق مناسب وإمداد يسمح باستمرار الهجوم.', 'Advance: a favourable balance and adequate supply.'),
    contested: tr('تقدم حذر: المقاومة قريبة من قوتنا؛ الحسم ليس مضموناً.', 'Cautious advance: closely matched resistance; victory is not assured.'),
    supply: tr('توقف لإعادة التنظيم: الإمداد لا يكفي لهجوم مستمر.', 'Regroup: supply cannot support a sustained offensive.'),
    overmatched: tr('انسحاب: القوة المقابلة أكبر من قدرة القوات المرسلة.', 'Withdraw: opposing strength exceeds the deployed force.'),
    exhausted: tr('انسحاب: استنزاف القوة يجعل استمرار الهجوم غير مجدٍ.', 'Withdraw: losses have made continued attack unsustainable.'),
    stalemate: tr('تثبيت الخط: التقدم ضعيف أو الخسائر المتوقعة مرتفعة.', 'Hold: little progress or excessive expected losses.'),
    raid: tr('غارات محدودة: إضعاف الخصم دون اعتبارها احتلالاً.', 'Limited raids: weaken the enemy, not occupy its territory.'),
  };
  return reasons[command.reason];
}

/** A local utility-based commander. It reads the same combat forecast shown to the player; no hidden bonuses. */
export function assessCommand(
  world: World, attackerId: string, territoryId: string, force: Inventory, plan: AttackPlan = {},
  context: { initialPower?: number; stalledWeeks?: number; operationId?: string; preview?: BattlePreview } = {},
): CommandDecision {
  const preview = context.preview ?? previewBattle(world, attackerId, territoryId, force, plan, context.operationId);
  const power = inventoryPower(force);
  const retained = Math.min(1, power / Math.max(1, context.initialPower ?? power));
  const expectedLossShare = inventoryPower(preview.forecast.attackerLosses) / Math.max(1, power);
  const ground = (Object.entries(force) as [UnitId, number][]).some(([id, n]) => n > 0 && isOccupyingUnit(id));
  let action: CommandDecision['action'] = ground ? 'advance' : 'raid';
  let reason: CommandDecision['reason'] = ground ? (preview.ratio >= 1.5 ? 'advantage' : 'contested') : 'raid';
  if (power < 1 || (retained < 0.28 && preview.ratio < 1.3)) {
    action = 'withdraw'; reason = 'exhausted';
  } else if ((ground && preview.ratio < 0.35) || (!ground && preview.airSuperiority < 0.12 && expectedLossShare > 0.015) ||
      (expectedLossShare > 0.25 && preview.ratio < 1.2)) {
    action = 'withdraw'; reason = 'overmatched';
  } else if (preview.logistics.attacker.quality < 0.56 && preview.ratio < 1.5) {
    action = 'hold'; reason = 'supply';
  } else if ((ground && preview.ratio < 0.65) || expectedLossShare > 0.12 ||
      ((context.stalledWeeks ?? 0) >= 6 && preview.forecast.progress < 0.15 && ground)) {
    action = 'hold'; reason = 'stalemate';
  }
  return {
    tick: world.tick, action, reason, ratio: preview.ratio, retained, expectedLossShare,
    expectedProgress: preview.forecast.progress,
  };
}

/** Re-score real casualties and movement, rather than choosing the biggest raw strength number. */
export function chooseStrategy(
  world: World, attackerId: string, territoryId: string, force: Inventory, basePlan: AttackPlan = {}, operationId?: string,
): Strategy {
  let best: Strategy = 'standard';
  let bestScore = -Infinity;
  const power = Math.max(1, inventoryPower(force));
  for (const key of Object.keys(STRATEGIES) as Strategy[]) {
    const preview = previewBattle(world, attackerId, territoryId, force, { ...basePlan, strategy: key }, operationId);
    const own = inventoryPower(preview.forecast.attackerLosses);
    const enemy = inventoryPower(preview.forecast.defenderLosses);
    const score = preview.forecast.progress + Math.min(5, enemy / Math.max(1, own)) * 0.25
      - own / power * 80 + Math.log1p(preview.ratio) * 0.2 - (strategyFit(world, attackerId, territoryId, key) === 'poor' ? 2 : 0);
    if (score > bestScore) { best = key; bestScore = score; }
  }
  return best;
}
