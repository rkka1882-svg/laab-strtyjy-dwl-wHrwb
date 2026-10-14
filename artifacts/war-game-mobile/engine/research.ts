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
  if (isDone(nation, tech)) return 'اكتمل هذا البرنامج.';
  if (nation.research.some((project) => project.techId === tech.id)) return 'البرنامج قيد التطوير.';
  if (nation.research.length >= MAX_PROJECTS) return 'تعمل على ثلاثة برامج بالفعل.';
  if (tech.ownerId && tech.ownerId !== nation.id) {
    return `برنامج خاص بـ ${nationName(world, tech.ownerId)}؛ يمكنك الانضمام إليه كشريك.`;
  }
  if (tech.minGdp && nationGdp(world, nation.id) < tech.minGdp) {
    return 'الاقتصاد أصغر من أن يحمل هذا البرنامج.';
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
    if (!partner?.alive) return { world, ok: false, message: 'الشريك غير متاح.' };
    if (tech.doctrine) return { world, ok: false, message: 'العقيدة القتالية تُطوَّر وطنياً فقط.' };
    if (!areAllied(next, nationId, partnerId) && getRelation(next, nationId, partnerId) < 60) {
      return { world, ok: false, message: `${partner.name} ترفض الشراكة: العلاقات ليست وثيقة بما يكفي.` };
    }
  }
  nation.research.push({ techId, progress: 0, partnerId });
  const message = partnerId
    ? `بدأ تطوير ${tech.name} بالشراكة مع ${nationName(next, partnerId)}.`
    : `بدأ تطوير ${tech.name}.`;
  logEvent(next, 'research', message, [nationId, ...(partnerId ? [partnerId] : [])]);
  return { world: next, ok: true, message };
}

/** Joins a programme another nation owns, e.g. KAAN with Turkey. */
export function joinProgramme(world: World, nationId: string, ownerId: string, techId: string): ActionResult {
  const next = cloneWorld(world);
  const owner = next.nations[ownerId];
  const project = owner?.research.find((p) => p.techId === techId);
  if (!project) return { world, ok: false, message: 'البرنامج غير جارٍ حالياً.' };
  if (project.partnerId) return { world, ok: false, message: 'للبرنامج شريك بالفعل.' };
  if (!areAllied(next, nationId, ownerId) && getRelation(next, nationId, ownerId) < 50) {
    return { world, ok: false, message: `${owner.name} ترفض مشاركة تقنيتها.` };
  }
  project.partnerId = nationId;
  const message = `انضمت ${nationName(next, nationId)} إلى ${TECHS[techId].name} مع ${owner.name}.`;
  logEvent(next, 'research', message, [nationId, ownerId]);
  return { world: next, ok: true, message };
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
  const unlock = tech.unlocks ? `، وبدأ إنتاج ${UNITS[tech.unlocks.unitId].name}` : '';
  logEvent(
    world,
    'research',
    `${nation.name} أكملت ${tech.name}${unlock}.`,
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
