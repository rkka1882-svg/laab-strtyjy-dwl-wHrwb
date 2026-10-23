import { tr } from './i18n';
import { UNITS } from './data/units';
import { weeklyIncome } from './economy';
import { militaryPower } from './power';
import { chance } from './rng';
import { applySupport, enterWar, spareUnits } from './support';
import { activeSupports } from './supportForces';
import {
  adjustRelation,
  alliancesOf,
  areAllied,
  getRelation,
  isAtWar,
  isHuman,
  logEvent,
  nationName,
} from './world';
import type { UnitId, World } from './types';

/**
 * Ally backlash (غضب الحلفاء): attacking a country that one of your own allies or friends
 * protects puts that friend in a bind. Its goodwill toward you drops when the war is declared
 * and keeps draining every week your troops fight there. Once it sours it walks out of your
 * alliance, then openly arms your victim, and at the bottom it joins the war against you.
 */

/** How the third nation is tied to the victim: a treaty ally, or a close friend (relations 50+). */
export type BacklashBond = 'ally' | 'friend';

export type Backlash = {
  nationId: string;
  bond: BacklashBond;
  /** Relations with the attacker now, and right after the declaration of war. */
  relation: number;
  after: number;
  /** The declaration alone ends its alliance with the attacker. */
  breaks: boolean;
};

const DECLARE_DROP: Record<BacklashBond, number> = { ally: 30, friend: 15 };
const WEEKLY_DROP: Record<BacklashBond, number> = { ally: 2, friend: 1 };
/** Below these relations with the attacker, the victim's friend leaves, arms, then fights. */
export const BREAK_ALLIANCE_AT = 0;
export const ARM_VICTIM_AT = -20;
export const JOIN_WAR_AT = -55;
/** The weekly drain stops here: past it, hostility needs no more fuel. */
const FLOOR = -80;

function bondTo(world: World, nationId: string, victimId: string): BacklashBond | null {
  if (areAllied(world, nationId, victimId)) return 'ally';
  return getRelation(world, nationId, victimId) >= 50 ? 'friend' : null;
}

/** Nations close to the victim that the attacker would rather keep on side: its allies and friends. */
function concerned(world: World, attackerId: string, victimId: string): { nationId: string; bond: BacklashBond }[] {
  const out: { nationId: string; bond: BacklashBond }[] = [];
  for (const nation of Object.values(world.nations)) {
    if (!nation.alive || nation.id === attackerId || nation.id === victimId) continue;
    if (isAtWar(world, nation.id, victimId) || isAtWar(world, nation.id, attackerId)) continue;
    const bond = bondTo(world, nation.id, victimId);
    if (!bond) continue;
    if (!areAllied(world, nation.id, attackerId) && getRelation(world, nation.id, attackerId) < 20) continue;
    out.push({ nationId: nation.id, bond });
  }
  return out;
}

/** Who among the attacker's allies and friends would take the victim's side, and how far relations fall. */
export function backlashPreview(world: World, attackerId: string, victimId: string): Backlash[] {
  if (isAtWar(world, attackerId, victimId)) return [];
  return concerned(world, attackerId, victimId)
    .map(({ nationId, bond }) => {
      const relation = getRelation(world, attackerId, nationId);
      const after = Math.max(-100, relation - DECLARE_DROP[bond]);
      return { nationId, bond, relation, after, breaks: areAllied(world, attackerId, nationId) && after < BREAK_ALLIANCE_AT };
    })
    .sort((a, b) => Number(b.bond === 'ally') - Number(a.bond === 'ally') || a.after - b.after);
}

/** The angry friend tears up every treaty it shares with the attacker. */
function breakAlliance(world: World, nationId: string, attackerId: string, victimId: string): void {
  for (const alliance of alliancesOf(world, nationId)) {
    if (!alliance.members.includes(attackerId)) continue;
    alliance.members = alliance.members.filter((id) => id !== nationId);
  }
  world.alliances = world.alliances.filter((alliance) => alliance.members.length > 1);
  logEvent(world, 'diplomacy', () => tr(
    `${nationName(world, nationId)} غاضبة من حرب ${nationName(world, attackerId)} على ${nationName(world, victimId)}، وانسحبت من تحالفها معها.`,
    `${nationName(world, nationId)} is furious over ${nationName(world, attackerId)}'s war on ${nationName(world, victimId)} and has walked out of their alliance.`,
  ), [nationId, attackerId, victimId]);
}

/** Open help for the victim: weekly money and a shipment of its best exportable weapon. */
function armVictim(world: World, nationId: string, attackerId: string, victimId: string): void {
  const nation = world.nations[nationId];
  const weekly = Math.min(nation.treasury * 0.01, weeklyIncome(world, nation) * 0.4);
  const money = weekly >= 1
    ? applySupport(world, { supporterId: nationId, recipientId: victimId, enemyId: attackerId, kind: 'money', covert: false, weekly })
    : null;
  const options = (Object.entries(spareUnits(world, nationId)) as [UnitId, number][])
    .filter(([unitId]) => UNITS[unitId].source !== 'population' && UNITS[unitId].export !== 'never')
    .sort(([a, na], [b, nb]) => UNITS[b].cost * nb - UNITS[a].cost * na);
  const [unitId, free] = options[0] ?? [];
  const count = unitId ? Math.max(1, Math.floor((free ?? 0) * 0.04)) : 0;
  const arms = unitId && UNITS[unitId].cost * count >= 20
    ? applySupport(world, { supporterId: nationId, recipientId: victimId, enemyId: attackerId, kind: 'arms', covert: false, units: { [unitId]: count } })
    : null;
  const sent = (result: unknown) => !!result && typeof result === 'object';
  if (!sent(money) && !sent(arms)) return;
  logEvent(world, 'war', () => tr(
    `${nationName(world, nationId)} تدعم ${nationName(world, victimId)} علناً بالمال والسلاح ضد ${nationName(world, attackerId)}.`,
    `${nationName(world, nationId)} now openly backs ${nationName(world, victimId)} with money and weapons against ${nationName(world, attackerId)}.`,
  ), [nationId, victimId, attackerId]);
}

function supporting(world: World, nationId: string, victimId: string, attackerId: string): boolean {
  return activeSupports(world).some((s) => s.supporterId === nationId && s.recipientId === victimId && s.enemyId === attackerId);
}

/** Acts on how far relations have fallen: leave the alliance, arm the victim, join the war. */
function settle(world: World, nationId: string, bond: BacklashBond, attackerId: string, victimId: string): void {
  const relation = getRelation(world, attackerId, nationId);
  if (areAllied(world, nationId, attackerId) && relation < BREAK_ALLIANCE_AT) breakAlliance(world, nationId, attackerId, victimId);
  // A human ally decides for itself; only its goodwill is affected.
  if (isHuman(world, nationId) || areAllied(world, nationId, attackerId)) return;
  if (relation < JOIN_WAR_AT && bond === 'ally' && militaryPower(world, nationId) >= militaryPower(world, attackerId) * 0.4 && chance(world, 0.25)) {
    enterWar(world, nationId, victimId, attackerId);
    return;
  }
  if (relation < ARM_VICTIM_AT && !supporting(world, nationId, victimId, attackerId)) armVictim(world, nationId, attackerId, victimId);
}

/**
 * Weekly: a new war shocks the attacker's friends who care for the victim, and every week the
 * attacker keeps an assault going on the victim's land their anger grows; then they act on it.
 */
export function backlashTick(world: World): void {
  for (const war of world.wars) {
    const attackerId = war.initiatorId ?? war.a;
    const victimId = attackerId === war.a ? war.b : war.a;
    if (!world.nations[attackerId]?.alive || !world.nations[victimId]?.alive) continue;
    const fresh = !war.angered;
    if (fresh) {
      war.angered = true;
      war.angry = concerned(world, attackerId, victimId).map(({ nationId }) => nationId);
    }
    if (!war.angry?.length) continue;
    const fighting = (world.operations ?? []).some(
      (op) => op.status === 'active' && !op.halted && op.attackerId === attackerId && op.defenderId === victimId,
    );
    if (!fresh && !fighting) continue;
    for (const nationId of war.angry) {
      const bond = bondTo(world, nationId, victimId);
      if (!bond || !world.nations[nationId]?.alive || isAtWar(world, nationId, attackerId)) continue;
      if (getRelation(world, attackerId, nationId) > FLOOR) {
        adjustRelation(world, attackerId, nationId, -(fresh ? DECLARE_DROP[bond] : WEEKLY_DROP[bond]));
      }
      if (fresh) {
        logEvent(world, 'diplomacy', () => tr(
          `${nationName(world, nationId)} صديقة ${nationName(world, victimId)} تستنكر هجوم ${nationName(world, attackerId)}؛ علاقتهما تتدهور ما دامت الحرب مستمرة.`,
          `${nationName(world, nationId)}, a friend of ${nationName(world, victimId)}, condemns ${nationName(world, attackerId)}'s attack; their relations sour for as long as the fighting lasts.`,
        ), [nationId, attackerId, victimId]);
      }
      settle(world, nationId, bond, attackerId, victimId);
    }
  }
}
