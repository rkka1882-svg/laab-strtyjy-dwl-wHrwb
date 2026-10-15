import { tr } from './i18n';
import { TECHS, doctrineCost, type TechDef } from './data/techs';
import { UNITS } from './data/units';
import { areAllied, cloneWorld, getRelation, logEvent, nationGdp, nationName } from './world';
import type { ActionResult, Nation, ResearchProject, World } from './types';

const MAX_PROJECTS = 3;
const JOINT_SPEED = 1.25;

export function projectCost(tech: TechDef, nation: Nation): number {
  return tech.doctrine ? doctrineCost(nation.techLevel) : tech.cost;
}

export function weeklyResearchCost(tech: TechDef, nation: Nation, joint: boolean): number {
  return (projectCost(tech, nation) / tech.weeks) * (joint ? 0.5 : 1);
}

function isDone(nation: Nation, tech: TechDef): boolean {
  return !tech.doctrine && nation.completedTechs.includes(tech.id);
}

export function researchBlocker(world: World, nation: Nation, tech: TechDef): string | null {
  if (isDone(nation, tech)) return tr('اكتمل هذا البرنامج.', 'Programme complete.');
  if (nation.research.some((project) => project.techId === tech.id)) return tr('البرنامج قيد التطوير.', 'Programme in progress.');
  if (nation.research.length >= MAX_PROJECTS) return tr('تعمل على ثلاثة برامج بالفعل.', 'Already running three programmes.');
  if (tech.ownerId && tech.ownerId !== nation.id) {
    return tr(`برنامج خاص بـ ${nationName(world, tech.ownerId)}؛ يمكنك الانضمام إليه كشريك.`, `A ${nationName(world, tech.ownerId)} programme; you can join it as a partner.`);
  }
  if (tech.minGdp && nationGdp(world, nation.id) < tech.minGdp) {
    return tr('الاقتصاد أصغر من أن يحمل هذا البرنامج.', 'Your economy is too small to carry this programme.');
  }
  return null;
}

/** Starts a programme alone, or with a partner who shares cost and gains the result. */
export function startResearch(
  world: World,
  nationId: string,
  techId: string,
  partnerId?: string,
): ActionResult {
  const tech = TECHS[techId];
  const next = cloneWorld(world);
  const nation = next.nations[nationId];
  const blocker = researchBlocker(next, nation, tech);
  if (blocker) return { world, ok: false, message: blocker };
  if (partnerId) {
    const partner = next.nations[partnerId];
    if (!partner?.alive) return { world, ok: false, message: tr('الشريك غير متاح.', 'Partner unavailable.') };
    if (tech.doctrine) return { world, ok: false, message: tr('العقيدة القتالية تُطوَّر وطنياً فقط.', 'Combat doctrine can only be developed nationally.') };
    if (!areAllied(next, nationId, partnerId) && getRelation(next, nationId, partnerId) < 60) {
      return { world, ok: false, message: tr(`${nationName(next, partnerId)} ترفض الشراكة: العلاقات ليست وثيقة بما يكفي.`, `${nationName(next, partnerId)} declines: relations are not close enough.`) };
    }
  }
  nation.research.push({ techId, progress: 0, partnerId });
  const message = () => partnerId
    ? tr(`بدأ تطوير ${tech.name} بالشراكة مع ${nationName(next, partnerId)}.`, `Development of ${tech.name} started with ${nationName(next, partnerId)}.`)
    : tr(`بدأ تطوير ${tech.name}.`, `Development of ${tech.name} started.`);
  logEvent(next, 'research', message, [nationId, ...(partnerId ? [partnerId] : [])]);
  return { world: next, ok: true, message: message() };
}

/** Joins a programme another nation owns, e.g. KAAN with Turkey. */
export function joinProgramme(world: World, nationId: string, ownerId: string, techId: string): ActionResult {
  const next = cloneWorld(world);
  const owner = next.nations[ownerId];
  const project = owner?.research.find((p) => p.techId === techId);
  if (!project) return { world, ok: false, message: tr('البرنامج غير جارٍ حالياً.', 'The programme is not running.') };
  if (project.partnerId) return { world, ok: false, message: tr('للبرنامج شريك بالفعل.', 'The programme already has a partner.') };
  if (!areAllied(next, nationId, ownerId) && getRelation(next, nationId, ownerId) < 50) {
    return { world, ok: false, message: tr(`${nationName(next, ownerId)} ترفض مشاركة تقنيتها.`, `${nationName(next, ownerId)} refuses to share its technology.`) };
  }
  project.partnerId = nationId;
  const message = () => tr(
    `انضمت ${nationName(next, nationId)} إلى ${TECHS[techId].name} مع ${nationName(next, ownerId)}.`,
    `${nationName(next, nationId)} joined ${TECHS[techId].name} with ${nationName(next, ownerId)}.`,
  );
  logEvent(next, 'research', message, [nationId, ownerId]);
  return { world: next, ok: true, message: message() };
}

function complete(world: World, nation: Nation, project: ResearchProject): void {
  const tech = TECHS[project.techId];
  const recipients = [nation, ...(project.partnerId ? [world.nations[project.partnerId]] : [])];
  for (const recipient of recipients) {
    if (!recipient?.alive) continue;
    if (tech.doctrine) recipient.techLevel += 1;
    else recipient.completedTechs.push(tech.id);
    if (tech.unlocks) {
      const current = recipient.makers[tech.unlocks.unitId] ?? 0;
      recipient.makers[tech.unlocks.unitId] = current + tech.unlocks.capacity;
    }
  }
  logEvent(
    world,
    'research',
    () => tr(
      `${nationName(world, nation.id)} أكملت ${tech.name}${tech.unlocks ? `، وبدأ إنتاج ${UNITS[tech.unlocks.unitId].name}` : ''}.`,
      `${nationName(world, nation.id)} completed ${tech.name}${tech.unlocks ? `; ${UNITS[tech.unlocks.unitId].name} production begins` : ''}.`,
    ),
    recipients.map((r) => r.id),
  );
}

export function advanceResearch(world: World, nation: Nation): void {
  for (const project of nation.research) {
    const tech = TECHS[project.techId];
    const partner = project.partnerId ? world.nations[project.partnerId] : undefined;
    const joint = !!partner?.alive;
    const cost = weeklyResearchCost(tech, nation, joint);
    if (nation.treasury < cost || (joint && partner!.treasury < cost)) continue;
    nation.treasury -= cost;
    if (joint) partner!.treasury -= cost;
    project.progress += (joint ? JOINT_SPEED : 1) / tech.weeks;
  }
  const finished = nation.research.filter((project) => project.progress >= 1);
  nation.research = nation.research.filter((project) => project.progress < 1);
  for (const project of finished) complete(world, nation, project);
}
