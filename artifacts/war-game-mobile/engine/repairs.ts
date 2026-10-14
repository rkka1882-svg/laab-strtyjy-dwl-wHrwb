import { cloneWorld, invalidateAggregates, logEvent, nationName } from './world';
import type { ActionResult, RepairClaim, World } from './types';

const MAX_REPAIR_CLAIMS = 240;

/** Captured/income damage plus a modest rebuilding allowance for each lost installation level. */
export function repairCost(gdpDamage: number, assets: RepairClaim['assets']): number {
  const lostLevels = Object.values(assets).reduce((sum, levels) => sum + (levels ?? 0), 0);
  return Math.max(0.1, Math.round((gdpDamage + lostLevels * 75) * 100) / 100);
}

/** Adds a persistent in-game restitution offer to the attacker’s log. */
export function offerRepairs(
  world: World,
  payerId: string,
  recipientId: string,
  territoryId: string,
  battleId: string,
  gdpDamage: number,
  assets: RepairClaim['assets'],
): RepairClaim {
  const claim: RepairClaim = {
    id: `repair-${battleId}`,
    payerId,
    recipientId,
    territoryId,
    battleId,
    createdTick: world.tick,
    amount: repairCost(gdpDamage, assets),
    gdpDamage,
    assets,
    status: 'pending',
  };
  world.repairClaims.unshift(claim);
  if (world.repairClaims.length > MAX_REPAIR_CLAIMS) {
    for (let i = world.repairClaims.length - 1; i >= 0 && world.repairClaims.length > MAX_REPAIR_CLAIMS; i -= 1) {
      if (world.repairClaims[i].status !== 'pending') world.repairClaims.splice(i, 1);
    }
  }
  logEvent(
    world,
    'war',
    `${nationName(world, payerId)} تعرض تعويض ${nationName(world, recipientId)} عن أضرار ${world.territories[territoryId].name}: ${claim.amount.toLocaleString('en-US')} مليون $.`,
    [payerId, recipientId],
  );
  return claim;
}

/** Applies an accepted compensation payment and rebuilds damage if the recipient still owns the land. */
function settleClaim(world: World, claim: RepairClaim, forced = false): boolean {
  const payer = world.nations[claim.payerId];
  const recipient = world.nations[claim.recipientId];
  if (!payer || !recipient || payer.treasury < claim.amount) return false;
  payer.treasury -= claim.amount;
  recipient.treasury += claim.amount;
  claim.status = 'paid';
  claim.resolvedTick = world.tick;

  const territory = world.territories[claim.territoryId];
  if (territory?.ownerId === claim.recipientId) {
    territory.gdp += claim.gdpDamage;
    for (const key of ['airport', 'port', 'extraction', 'mining'] as const) {
      const loss = claim.assets[key] ?? 0;
      territory[key] = Math.min(8, territory[key] + loss);
    }
    invalidateAggregates(world);
  }
  logEvent(
    world,
    'diplomacy',
    `${forced ? 'دفعت معاهدة السلام' : 'قُبل التعويض'}: ${nationName(world, claim.payerId)} حوّلت ${claim.amount.toLocaleString('en-US')} مليون $ إلى ${nationName(world, claim.recipientId)} لإصلاح أضرار ${territory?.name ?? 'الحرب'}.`,
    [claim.payerId, claim.recipientId],
  );
  return true;
}

/** A claim is an offer to the attacked country: accepting it transfers the amount and rebuilds its losses. */
export function answerRepairClaim(world: World, claimId: string, accept: boolean): ActionResult {
  const claim = world.repairClaims.find((item) => item.id === claimId);
  if (!claim || claim.status !== 'pending') return { world, ok: false, message: 'طلب التعويض لم يعد متاحاً.' };
  if (claim.recipientId !== world.playerId) return { world, ok: false, message: 'هذا الطلب ليس موجهاً إلى دولتك.' };
  const payer = world.nations[claim.payerId];
  if (!accept) {
    const next = cloneWorld(world);
    const request = next.repairClaims.find((item) => item.id === claimId)!;
    request.status = 'rejected';
    request.resolvedTick = next.tick;
    logEvent(next, 'diplomacy', `رفضت ${nationName(next, request.recipientId)} تعويض ${nationName(next, request.payerId)}.`, [request.recipientId, request.payerId]);
    return { world: next, ok: true, message: 'رُفض التعويض. يبقى مستحقاً عند التفاوض على السلام.' };
  }
  if (!payer || payer.treasury < claim.amount) {
    return { world, ok: false, message: `${nationName(world, claim.payerId)} لا تملك ما يكفي لدفع هذا التعويض.` };
  }
  const next = cloneWorld(world);
  const request = next.repairClaims.find((item) => item.id === claimId)!;
  settleClaim(next, request);
  return { world: next, ok: true, message: `قُبل التعويض واستلمت دولتك ${claim.amount.toLocaleString('en-US')} مليون $.` };
}

/** AI victims review incoming offers on their next week; player-facing offers stay in the inbox. */
export function resolveAiRepairClaims(world: World): void {
  for (const claim of world.repairClaims) {
    if (claim.status !== 'pending' || claim.recipientId === world.playerId) continue;
    const payer = world.nations[claim.payerId];
    const recipient = world.nations[claim.recipientId];
    if (!payer?.alive || !recipient?.alive) continue;
    const affordable = payer.treasury >= claim.amount;
    const acceptable = claim.amount <= Math.max(50, recipient.treasury * 0.2);
    if (affordable && acceptable) {
      settleClaim(world, claim);
    } else {
      claim.status = 'rejected';
      claim.resolvedTick = world.tick;
      logEvent(world, 'diplomacy', `${nationName(world, claim.recipientId)} رفضت عرض تعويض ${nationName(world, claim.payerId)} لعدم كفاية المبلغ أو الخزينة.`, [claim.recipientId, claim.payerId]);
    }
  }
}

/** Unpaid offers/claims are due from the war's original aggressor as part of a peace settlement. */
export function peaceReparations(world: World, a: string, b: string): number {
  const war = world.wars.find((item) => (item.a === a && item.b === b) || (item.a === b && item.b === a));
  if (!war) return 0;
  const payerId = war.initiatorId ?? war.a;
  const recipientId = payerId === war.a ? war.b : war.a;
  return world.repairClaims
    .filter((claim) => claim.payerId === payerId && claim.recipientId === recipientId && claim.status !== 'paid')
    .reduce((sum, claim) => sum + claim.amount, 0);
}

/** Called by the peace system after it checks that the aggressor can afford the settlement. */
export function settlePeaceReparations(world: World, a: string, b: string): number {
  const war = world.wars.find((item) => (item.a === a && item.b === b) || (item.a === b && item.b === a));
  if (!war) return 0;
  const payerId = war.initiatorId ?? war.a;
  const recipientId = payerId === war.a ? war.b : war.a;
  const due = world.repairClaims.filter(
    (claim) => claim.payerId === payerId && claim.recipientId === recipientId && claim.status !== 'paid',
  );
  const total = due.reduce((sum, claim) => sum + claim.amount, 0);
  if ((world.nations[payerId]?.treasury ?? 0) < total) return total;
  for (const claim of due) settleClaim(world, claim, true);
  return total;
}
