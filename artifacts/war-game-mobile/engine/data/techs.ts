import { tr } from '../i18n';
import type { UnitId } from '../types';

export type TechDef = {
  id: string;
  name: string;
  nameEn: string;
  description: string;
  descriptionEn: string;
  /** Total programme cost in millions of USD. */
  cost: number;
  weeks: number;
  /** Production line granted on completion, with annual capacity. */
  unlocks?: { unitId: UnitId; capacity: number };
  /** Raises the nation's tech level (+5% combat effectiveness each). */
  doctrine?: boolean;
  /** Only this nation may start it; others can join it as partners. */
  ownerId?: string;
  minGdp?: number;
};

export const TECHS: Record<string, TechDef> = {
  kaan: {
    id: 'kaan',
    name: 'برنامج المقاتلة قآن',
    nameEn: 'KAAN fighter programme',
    description: 'مقاتلة شبحية تركية من الجيل الخامس.',
    descriptionEn: 'Turkish fifth-generation stealth fighter.',
    cost: 9000,
    weeks: 208,
    unlocks: { unitId: 'kaan', capacity: 16 },
    ownerId: '792',
  },
  altay: {
    id: 'altay',
    name: 'خط إنتاج دبابة ألطاي',
    nameEn: 'Altay tank production line',
    description: 'دبابة قتال رئيسية تركية الصنع.',
    descriptionEn: 'Turkish-built main battle tank.',
    cost: 1500,
    weeks: 120,
    unlocks: { unitId: 'altay', capacity: 40 },
    ownerId: '792',
  },
  akinci: {
    id: 'akinci',
    name: 'مسيّرة أكينجي',
    nameEn: 'Akıncı drone',
    description: 'مسيّرة هجومية ثقيلة عالية التحليق.',
    descriptionEn: 'Heavy high-altitude strike drone.',
    cost: 400,
    weeks: 52,
    unlocks: { unitId: 'akinci', capacity: 30 },
    ownerId: '792',
  },
  droneProgram: {
    id: 'droneProgram',
    name: 'برنامج المسيّرات الوطني',
    nameEn: 'National drone programme',
    description: 'خط إنتاج مسيّرات قتالية محلية.',
    descriptionEn: 'Domestic combat-drone production line.',
    cost: 800,
    weeks: 52,
    unlocks: { unitId: 'droneLocal', capacity: 40 },
  },
  armorProgram: {
    id: 'armorProgram',
    name: 'مصانع المدرعات',
    nameEn: 'Armour factories',
    description: 'تصنيع دبابات محلياً بترخيص.',
    descriptionEn: 'Licensed domestic tank manufacturing.',
    cost: 1200,
    weeks: 78,
    unlocks: { unitId: 'mbtOld', capacity: 60 },
    minGdp: 80_000,
  },
  airDefenseProgram: {
    id: 'airDefenseProgram',
    name: 'منظومة دفاع جوي وطنية',
    nameEn: 'National air-defence system',
    description: 'بطاريات صواريخ أرض-جو محلية.',
    descriptionEn: 'Domestic surface-to-air missile batteries.',
    cost: 1500,
    weeks: 90,
    unlocks: { unitId: 'samOld', capacity: 6 },
    minGdp: 100_000,
  },
  fighterProgram: {
    id: 'fighterProgram',
    name: 'برنامج المقاتلة الوطنية',
    nameEn: 'National fighter programme',
    description: 'مقاتلة متعددة المهام من تصميم وطني.',
    descriptionEn: 'Home-designed multirole fighter.',
    cost: 15000,
    weeks: 260,
    unlocks: { unitId: 'fighterLocal', capacity: 24 },
    minGdp: 300_000,
  },
  doctrine: {
    id: 'doctrine',
    name: 'تطوير العقيدة القتالية',
    nameEn: 'Combat doctrine',
    description: 'تدريب وقيادة وسيطرة: +5٪ فعالية لكل القوات.',
    descriptionEn: 'Training and command: +5% effectiveness for all forces.',
    cost: 2000,
    weeks: 26,
    doctrine: true,
  },
};

/** Programmes already under way on 1 January 2020. */
export const RESEARCH_2020: Record<string, { techId: string; progress: number }[]> = {
  '792': [
    { techId: 'kaan', progress: 0.3 },
    { techId: 'akinci', progress: 0.6 },
  ],
};

export function doctrineCost(level: number): number {
  return TECHS.doctrine.cost * level;
}

// Programme names and descriptions follow the chosen language.
for (const tech of Object.values(TECHS)) {
  const name = tech.name;
  const description = tech.description;
  Object.defineProperty(tech, 'name', { enumerable: true, get: () => tr(name, tech.nameEn) });
  Object.defineProperty(tech, 'description', { enumerable: true, get: () => tr(description, tech.descriptionEn) });
}
