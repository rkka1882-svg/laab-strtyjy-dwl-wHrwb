import { tr } from './i18n';
import { UNITS, navalRole } from './data/units';
import { FAR_SEA_KM, distanceKm, neighborsOf } from './geography';
import { oilOutput } from './investments';
import { isMobilized } from './mobilization';
import {
  areAllied,
  cloneWorld,
  enemiesOf,
  getRelation,
  invalidateAggregates,
  isAtWar,
  isHuman,
  logEvent,
  nationGdp,
  nationHasCoast,
  nationName,
  territoriesOf,
} from './world';
import type { ActionResult, Nation, UnitId, World } from './types';

/**
 * The war economy (اقتصاد الحرب): what a war does to a country beyond the battlefield.
 * Sanctions from the victim's friends, naval blockades, inflation, refugees, market panic,
 * war bonds, and the rebuilding that follows. Everything here is refreshed once a week.
 */

/** Peacetime inflation every economy settles back to. */
export const BASE_INFLATION = 0.02;
/** Share of battle damage that can be rebuilt; the rest is lost for good. */
export const REBUILDABLE_SHARE = 0.7;
/** Weekly share of pending damage rebuilt in peace, and while the country still fights elsewhere. */
const REBUILD_PEACE = 0.03;
const REBUILD_WARTIME = 0.01;
/** Weekly share of a front-line territory's people who flee, at zero control… */
const FLIGHT_RATE = 0.004;
/** …capped per front: flight scales with the war zone, not a whole giant nation (Ukraine 2022 peaked near this). */
const MAX_WEEKLY_FLIGHT = 0.3;
/** Enemy fleets need at least this much naval strength to close a coast. */
const MIN_BLOCKADE_FLEET = 400;
/** War bonds: share of GDP raised, what is owed back, and the weeks between issues. */
export const BOND_GDP_SHARE = 0.01;
export const BOND_REPAYMENT = 1.2;
export const BOND_COOLDOWN = 13;
const BOND_WEEKLY_REPAYMENT = 0.02;

export function inflationOf(nation: Nation): number {
  return nation.inflation ?? BASE_INFLATION;
}

/**
 * Sea-control strength of a nation's whole fleet. `coastal` weighs the missile boats and corvettes:
 * strong in their own waters, a small part of a fleet sent to close someone else's coast.
 */
export function navalStrength(nation: Nation, coastal = 1): number {
  let total = 0;
  for (const [unitId, count] of Object.entries(nation.inventory) as [UnitId, number][]) {
    total += UNITS[unitId].naval * count * (navalRole(unitId) === 'coastal' ? coastal : 1);
  }
  return total;
}

/** Coastal craft defend their own shore at full strength and more. */
const HOME_COASTAL = 1.5;
/** Coastal craft reach a nearby enemy coast (across the Gulf, the Black Sea); from far away they barely count. */
const NEAR_COASTAL = 1;
const FAR_COASTAL = 0.1;

function nearby(world: World, a: string, b: string): boolean {
  const km = distanceKm(world.nations[a]?.homeId ?? a, world.nations[b]?.homeId ?? b);
  if (km !== null) return km <= FAR_SEA_KM;
  return territoriesOf(world, a).some((territory) => neighborsOf(territory.id).some((id) => world.territories[id]?.ownerId === b));
}

/** Wars this nation started (it is the aggressor), with the countries it attacked. */
function victimsOf(world: World, nationId: string): string[] {
  return world.wars
    .filter((war) => war.initiatorId === nationId && (war.a === nationId || war.b === nationId))
    .map((war) => (war.a === nationId ? war.b : war.a))
    .filter((id) => world.nations[id]?.alive);
}

/**
 * Sanctions (عقوبات): an aggressor is cut off by every nation that is allied or close to its victims
 * and not close to the aggressor itself. Pressure is the sanctioners' share of the world economy.
 */
export function sanctionsOn(world: World, nationId: string, worldGdp: number): { pressure: number; by: string[] } {
  const victims = victimsOf(world, nationId);
  // Embargoes imposed in answer to exposed war support count as well.
  const embargoes = (world.embargoes ?? [])
    .filter((e) => e.on === nationId && e.untilTick > world.tick && world.nations[e.by]?.alive)
    .map((e) => e.by);
  if (!victims.length && !embargoes.length) return { pressure: 0, by: [] };
  const by: string[] = [];
  let gdp = 0;
  for (const id of new Set(embargoes)) {
    by.push(id);
    gdp += nationGdp(world, id);
  }
  for (const other of Object.values(world.nations)) {
    if (by.includes(other.id) || !victims.length) continue;
    if (!other.alive || other.id === nationId || victims.includes(other.id)) continue;
    if (areAllied(world, other.id, nationId) || isAtWar(world, other.id, nationId)) continue;
    if (getRelation(world, other.id, nationId) >= 40) continue;
    const friendOfVictim = victims.some((v) => areAllied(world, other.id, v) || getRelation(world, other.id, v) >= 40);
    if (!friendOfVictim) continue;
    by.push(other.id);
    gdp += nationGdp(world, other.id);
  }
  const pressure = gdp / Math.max(1, worldGdp - nationGdp(world, nationId));
  by.sort((a, b) => nationGdp(world, b) - nationGdp(world, a));
  return { pressure: Math.min(1, pressure), by };
}

/**
 * Naval blockade (حصار بحري): enemy fleets that clearly outgun a coastal nation's navy close its
 * ports. Each enemy splits its fleet between the wars it fights.
 */
export function blockadeOn(world: World, nationId: string): number {
  const nation = world.nations[nationId];
  if (!nation?.alive || !nationHasCoast(world, nationId)) return 0;
  let enemyFleet = 0;
  for (const enemyId of enemiesOf(world, nationId)) {
    const enemy = world.nations[enemyId];
    if (!enemy?.alive) continue;
    const reach = nearby(world, enemyId, nationId) ? NEAR_COASTAL : FAR_COASTAL;
    enemyFleet += navalStrength(enemy, reach) / Math.max(1, enemiesOf(world, enemyId).length);
  }
  if (enemyFleet < MIN_BLOCKADE_FLEET) return 0;
  const ratio = enemyFleet / (navalStrength(nation, HOME_COASTAL) + 100);
  return Math.max(0, Math.min(1, (ratio - 1.5) / 3));
}

/** Weeks the nation has been fighting its longest current war. */
export function weeksAtWar(world: World, nationId: string): number {
  let longest = 0;
  for (const war of world.wars) {
    if (war.a === nationId || war.b === nationId) longest = Math.max(longest, world.tick - war.startTick);
  }
  return longest;
}

/** Yearly crude revenue as a share of GDP: how much the oil price moves this economy. */
export function oilDependence(world: World, nationId: string): number {
  const gdp = nationGdp(world, nationId);
  if (gdp <= 0) return 0;
  let output = 0;
  for (const territory of territoriesOf(world, nationId)) output += oilOutput(territory);
  return Math.min(0.6, (output * 365 * world.oilPrice) / gdp);
}

/** Where inflation is heading: wars, conscription, blockade, sanctions and empty coffers push it up. */
function inflationTarget(world: World, nation: Nation): number {
  const wars = Math.min(3, enemiesOf(world, nation.id).length);
  const oilShock = Math.max(0, (world.oilPrice - 65) / 65) * (oilDependence(world, nation.id) < 0.05 ? 0.03 : 0);
  const printing = wars && nation.treasury <= 0 ? 0.08 : 0;
  const target = BASE_INFLATION
    + wars * 0.035
    + (isMobilized(world, nation) ? 0.03 : 0)
    + (nation.blockade ?? 0) * 0.12
    + (nation.sanctions ?? 0) * 0.25
    + printing
    + oilShock;
  return Math.min(0.6, target);
}

/** Pending war damage the nation will rebuild, millions of USD. */
export function pendingRebuild(world: World, nationId: string): number {
  return territoriesOf(world, nationId).reduce((sum, t) => sum + (t.warDamage ?? 0), 0);
}

/** Weekly rebuild rate for a territory: fast in peace, slow while fighting elsewhere, none on the front. */
export function rebuildRate(world: World, territoryId: string): number {
  const territory = world.territories[territoryId];
  if (!territory || territory.contestedBy) return 0;
  return enemiesOf(world, territory.ownerId).length ? REBUILD_WARTIME : REBUILD_PEACE;
}

/** Big economies and the player's own affairs reach the chronicle; small AI wars stay quiet. */
function newsworthy(world: World, nationId: string): boolean {
  return isHuman(world, nationId) || nationGdp(world, nationId) > 500_000
    || enemiesOf(world, nationId).some((id) => isHuman(world, id));
}

/** Refugees flee the front lines into the richest neighbour at peace. */
function displacement(world: World): void {
  for (const territory of Object.values(world.territories)) {
    if (!territory.contestedBy || territory.control >= 100) continue;
    const flee = Math.min(MAX_WEEKLY_FLIGHT, territory.population * (1 - territory.control / 100) * FLIGHT_RATE);
    if (flee <= 0) continue;
    const owner = world.nations[territory.ownerId];
    const host = neighborsOf(territory.id)
      .map((id) => world.territories[id])
      .filter((t) => t && !t.contestedBy && world.nations[t.ownerId]?.alive
        && !isAtWar(world, t.ownerId, territory.ownerId) && !isAtWar(world, t.ownerId, territory.contestedBy ?? ''))
      .sort((a, b) => b.gdp - a.gdp)[0];
    // Workers who flee take their output with them.
    territory.gdp *= 1 - (flee / Math.max(0.01, territory.population)) * 0.5;
    territory.population = Math.max(0.01, territory.population - flee);
    if (host) host.population += flee;
    if (owner) owner.displaced = (owner.displaced ?? 0) + flee;
  }
}

/** Rebuilds part of each territory's war damage. */
function reconstruction(world: World): void {
  for (const territory of Object.values(world.territories)) {
    const damage = territory.warDamage ?? 0;
    if (damage <= 0) continue;
    const rebuilt = damage * rebuildRate(world, territory.id);
    territory.gdp += rebuilt;
    territory.warDamage = damage - rebuilt;
    if (territory.warDamage < 1) delete territory.warDamage;
  }
}

/** Pays war bonds back; a treasury that cannot pay rolls the debt over at interest and prints money. */
function serviceBonds(nation: Nation): void {
  const debt = nation.bondDebt ?? 0;
  if (debt <= 0) return;
  const due = Math.min(debt, Math.max(5, debt * BOND_WEEKLY_REPAYMENT));
  if (nation.treasury >= due) {
    nation.treasury -= due;
    nation.bondDebt = debt - due;
  } else {
    nation.bondDebt = debt * 1.002;
    nation.inflation = inflationOf(nation) + 0.002;
  }
  if ((nation.bondDebt ?? 0) < 0.5) delete nation.bondDebt;
}

/** Weekly war-economy update, run before growth is applied. */
export function warEconomyTick(world: World): void {
  displacement(world);
  reconstruction(world);
  invalidateAggregates(world);
  const worldGdp = Object.values(world.nations).reduce((sum, n) => sum + (n.alive ? nationGdp(world, n.id) : 0), 0);
  for (const nation of Object.values(world.nations)) {
    if (!nation.alive) continue;
    const before = { sanctions: nation.sanctions ?? 0, blockade: nation.blockade ?? 0 };
    // Sanctions linger for months after the guns fall silent.
    const sanctions = sanctionsOn(world, nation.id, worldGdp);
    const pressure = sanctions.pressure >= 0.02 ? sanctions.pressure : 0;
    nation.sanctions = Math.max(pressure, before.sanctions * 0.92);
    if (nation.sanctions < 0.01) nation.sanctions = 0;
    nation.sanctionedBy = sanctions.by.length ? sanctions.by : nation.sanctions ? nation.sanctionedBy ?? [] : [];
    nation.blockade = blockadeOn(world, nation.id);
    nation.inflation = inflationOf(nation) + (inflationTarget(world, nation) - inflationOf(nation)) * 0.06;
    serviceBonds(nation);
    if (!newsworthy(world, nation.id)) continue;
    if (before.sanctions < 0.05 && nation.sanctions >= 0.05) {
      const leaders = () => (nation.sanctionedBy ?? []).slice(0, 3).map((id) => nationName(world, id)).join(tr('، ', ', '));
      logEvent(world, 'economy', () => tr(
        `عقوبات دولية على ${nationName(world, nation.id)} تقودها ${leaders()}: تجميد أصول وحظر تجارة وسلاح يطال ${Math.round(nation.sanctions! * 100)}٪ من اقتصاد العالم.`,
        `International sanctions on ${nationName(world, nation.id)} led by ${leaders()}: frozen assets, trade and arms bans covering ${Math.round(nation.sanctions! * 100)}% of the world economy.`,
      ), [nation.id]);
    } else if (before.sanctions >= 0.05 && nation.sanctions < 0.05) {
      logEvent(world, 'economy', () => tr(`رُفعت معظم العقوبات عن ${nationName(world, nation.id)}.`, `Most sanctions on ${nationName(world, nation.id)} have been lifted.`), [nation.id]);
    }
    if (before.blockade < 0.2 && nation.blockade >= 0.2) {
      logEvent(world, 'war', () => tr(
        `حصار بحري على ${nationName(world, nation.id)}: أساطيل العدو تغلق الموانئ وتوقف صادرات النفط والتجارة.`,
        `Naval blockade of ${nationName(world, nation.id)}: enemy fleets close its ports and halt oil exports and trade.`,
      ), [nation.id]);
    } else if (before.blockade >= 0.2 && nation.blockade < 0.2) {
      logEvent(world, 'war', () => tr(`انكسر الحصار البحري عن ${nationName(world, nation.id)}.`, `The naval blockade of ${nationName(world, nation.id)} is broken.`), [nation.id]);
    }
  }
}

/**
 * Market panic when war breaks out: stocks fall and capital flees, hardest in the country attacked.
 * The slump is booked as war damage, so markets recover once peace returns.
 */
export function warDeclarationShock(world: World, attackerId: string, targetId: string, greatPowerWar: boolean): void {
  const hit = (nationId: string, share: number) => {
    for (const territory of territoriesOf(world, nationId)) {
      const lost = territory.gdp * share;
      territory.gdp -= lost;
      territory.warDamage = (territory.warDamage ?? 0) + lost;
    }
  };
  hit(attackerId, 0.015);
  hit(targetId, 0.03);
  if (greatPowerWar) {
    for (const nation of Object.values(world.nations)) {
      if (nation.alive && nation.id !== attackerId && nation.id !== targetId) hit(nation.id, 0.004);
    }
  }
  invalidateAggregates(world);
  if (greatPowerWar || newsworthy(world, attackerId) || newsworthy(world, targetId)) {
    logEvent(world, 'economy', () => greatPowerWar
      ? tr(
        `انهيار في البورصات العالمية مع اندلاع الحرب بين ${nationName(world, attackerId)} و${nationName(world, targetId)}: هروب رؤوس الأموال وتراجع الأسواق في كل مكان.`,
        `Global stock markets crash as war breaks out between ${nationName(world, attackerId)} and ${nationName(world, targetId)}: capital flight and falling markets everywhere.`,
      )
      : tr(
        `هبوط حاد في أسواق ${nationName(world, targetId)} (−3٪) و${nationName(world, attackerId)} (−1.5٪) مع إعلان الحرب.`,
        `Markets in ${nationName(world, targetId)} (−3%) and ${nationName(world, attackerId)} (−1.5%) slump as war is declared.`,
      ), [attackerId, targetId]);
  }
}

export function warBondsBlocker(world: World, nation: Nation): string | null {
  if (!enemiesOf(world, nation.id).length) return tr('سندات الحرب تُطرح فقط أثناء الحرب.', 'War bonds can only be issued in wartime.');
  if (nation.lastBonds != null && world.tick - nation.lastBonds < BOND_COOLDOWN) {
    const weeks = BOND_COOLDOWN - (world.tick - nation.lastBonds);
    return tr(`الأسواق لم تستوعب الإصدار السابق بعد: انتظر ${weeks} أسبوع.`, `Markets have not absorbed the last issue yet: wait ${weeks} weeks.`);
  }
  if ((nation.sanctions ?? 0) >= 0.3) return tr('العقوبات تمنع بيع السندات للمستثمرين الأجانب.', 'Sanctions keep foreign investors from buying your bonds.');
  return null;
}

/** Money a war-bond issue would raise now, millions of USD. */
export function warBondsAmount(world: World, nationId: string): number {
  return nationGdp(world, nationId) * BOND_GDP_SHARE;
}

/** Applies a war-bond issue in place: cash now, 20% more owed back, and a jolt of inflation. */
export function sellWarBonds(world: World, nation: Nation): string | null {
  const blocker = warBondsBlocker(world, nation);
  if (blocker) return blocker;
  const amount = warBondsAmount(world, nation.id);
  nation.treasury += amount;
  nation.bondDebt = (nation.bondDebt ?? 0) + amount * BOND_REPAYMENT;
  nation.lastBonds = world.tick;
  nation.inflation = inflationOf(nation) + 0.015;
  return null;
}

/** Sells war bonds (سندات حرب): instant cash for the war, repaid with interest over the next years. */
export function issueWarBonds(world: World, nationId: string): ActionResult {
  const next = cloneWorld(world);
  const nation = next.nations[nationId];
  const error = sellWarBonds(next, nation);
  if (error) return { world, ok: false, message: error };
  const raised = warBondsAmount(next, nationId);
  const message = () => tr(
    `طرحت ${nationName(next, nationId)} سندات حرب بقيمة ${Math.round(raised).toLocaleString('en-US')} مليون $، تُسدَّد بفائدة 20٪ على مدى السنوات القادمة.`,
    `${nationName(next, nationId)} sold $${Math.round(raised).toLocaleString('en-US')}M in war bonds, to be repaid with 20% interest over the coming years.`,
  );
  logEvent(next, 'economy', message, [nationId]);
  return { world: next, ok: true, message: message() };
}
