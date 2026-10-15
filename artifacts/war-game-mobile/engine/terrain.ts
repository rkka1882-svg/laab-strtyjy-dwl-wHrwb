import { tr } from './i18n';
import type { Terrain, TerrainKey, UnitCategory } from './types';

const LABEL_EN: Record<string, string> = {
  "غابات استوائية": "Tropical forest",
  "جبال وهضاب": "Mountains & plateaus",
  "جبال الأنديز": "Andes mountains",
  "تضاريس جبلية": "Mountainous terrain",
  "هضبة مرتفعة": "High plateau",
  "هضبة الأناضول": "Anatolian plateau",
  "هضبة إثيوبيا": "Ethiopian highlands",
  "هضاب ومرتفعات": "Plateaus & highlands",
  "مرتفعات القوقاز": "Caucasus highlands",
  "مرتفعات ألبانية": "Albanian highlands",
  "غابات وسهول": "Forests & plains",
  "غابات وسهوب": "Forests & steppe",
  "غابات وسلاسل جبلية": "Forests & ranges",
  "غابات موسمية": "Monsoon forest",
  "غابات مدغشقر": "Madagascar forests",
  "غابات حوض الكونغو": "Congo Basin forest",
  "غابات باردة": "Cold forests",
  "غابات الشمال": "Boreal forest",
  "غابات الأمازون": "Amazon rainforest",
  "غابات": "Forests",
  "صحراء ووادي النيل": "Desert & Nile valley",
  "صحراء وهضاب": "Desert & plateaus",
  "صحراء ليبيا الكبرى": "Great Libyan Desert",
  "صحراء قيزيل قوم": "Kyzylkum Desert",
  "صحراء النوبة": "Nubian Desert",
  "صحراء": "Desert",
  "سهول وهضبة": "Plains & plateau",
  "سهول وهضاب": "Plains & plateaus",
  "سهول ومرتفعات": "Plains & highlands",
  "سهول وسلاسل جبلية": "Plains & mountain ranges",
  "سهول وسافانا": "Plains & savanna",
  "سهول مفتوحة": "Open plains",
  "سهول شبه القارة": "Subcontinent plains",
  "سهول ساحلية": "Coastal plains",
  "سهول بين النهرين": "Mesopotamian plains",
  "سهول الهضبة": "Plateau plains",
  "سهول الدانوب": "Danube plains",
  "سهول التشاكو": "Chaco plains",
  "سهول أوروبا": "European plains",
  "سهوب أوكرانيا": "Ukrainian steppe",
  "سلاسل القوقاز": "Caucasus ranges",
  "سفوح الهيمالايا": "Himalayan foothills",
  "سافانا ودلتا": "Savanna & delta",
  "دلتا الغانج": "Ganges delta",
  "جزر جبلية": "Mountainous islands",
  "جبال وساحل": "Mountains & coast",
  "جبال لبنان": "Lebanon mountains",
  "جبال شاهقة": "High mountains",
  "جبال زاغروس": "Zagros mountains",
  "جبال الهيمالايا": "Himalayas",
  "جبال الساحل والداخل": "Coastal & inland mountains",
  "جبال الحجر": "Hajar mountains",
  "جبال الأطلس": "Atlas mountains",
  "تلال ومرتفعات": "Hills & highlands",
  "تلال وساحل": "Hills & coast",
  "تضاريس متنوعة": "Varied terrain",
  "الأنديز والمرتفعات": "Andes & highlands",
  "أدغال استوائية": "Tropical jungle"
};

const RIVER_EN: Record<string, string> = {
  "الأمازون": "Amazon",
  "الدانوب": "Danube",
  "الراين": "Rhine",
  "السند": "Indus",
  "الغانج": "Ganges",
  "الغانج وبراهمابوترا": "Ganges & Brahmaputra",
  "الفرات": "Euphrates",
  "الفولغا": "Volga",
  "الكونغو": "Congo",
  "المسيسيبي": "Mississippi",
  "الميكونغ": "Mekong",
  "النيجر": "Niger",
  "النيل": "Nile",
  "اليانغتسي": "Yangtze",
  "باراغواي": "Paraguay",
  "تشاو فرايا": "Chao Phraya",
  "دجلة والفرات": "Tigris & Euphrates",
  "دنيبر": "Dnipro"
};

/** Terrain names and rivers follow the chosen language. */
function localized(terrain: Terrain): Terrain {
  const label = terrain.label;
  const river = terrain.river;
  const out = { ...terrain };
  Object.defineProperty(out, 'label', { enumerable: true, get: () => tr(label, LABEL_EN[label] ?? label) });
  if (river) Object.defineProperty(out, 'river', { enumerable: true, get: () => tr(river, RIVER_EN[river] ?? river) });
  return out;
}

const RAW_TERRAIN: Record<string, Terrain> = {
  '004': { key: 'mountain', label: 'جبال شاهقة', defense: 34 },
  '008': { key: 'mountain', label: 'مرتفعات ألبانية', defense: 20 },
  '031': { key: 'mountain', label: 'سلاسل القوقاز', defense: 25 },
  '050': { key: 'plain', label: 'دلتا الغانج', defense: 10, river: 'الغانج وبراهمابوترا' },
  '051': { key: 'mountain', label: 'مرتفعات القوقاز', defense: 22 },
  '064': { key: 'mountain', label: 'جبال الهيمالايا', defense: 30 },
  '076': { key: 'jungle', label: 'غابات الأمازون', defense: 26, river: 'الأمازون' },
  '100': { key: 'plain', label: 'سهول الدانوب', defense: 8, river: 'الدانوب' },
  '104': { key: 'forest', label: 'غابات استوائية', defense: 25 },
  '116': { key: 'jungle', label: 'غابات موسمية', defense: 23, river: 'الميكونغ' },
  '120': { key: 'jungle', label: 'أدغال استوائية', defense: 25 },
  '124': { key: 'forest', label: 'غابات الشمال', defense: 14 },
  '140': { key: 'jungle', label: 'غابات استوائية', defense: 27 },
  '144': { key: 'mountain', label: 'تلال وساحل', defense: 15 },
  '156': { key: 'mountain', label: 'تضاريس متنوعة', defense: 20, river: 'اليانغتسي' },
  '170': { key: 'mountain', label: 'جبال الأنديز', defense: 23 },
  '180': { key: 'jungle', label: 'غابات حوض الكونغو', defense: 28, river: 'الكونغو' },
  '204': { key: 'plain', label: 'سهول ساحلية', defense: 7 },
  '218': { key: 'mountain', label: 'الأنديز والمرتفعات', defense: 22 },
  '231': { key: 'plain', label: 'هضبة إثيوبيا', defense: 22 },
  '250': { key: 'plain', label: 'سهول أوروبا', defense: 8 },
  '276': { key: 'forest', label: 'غابات وسهول', defense: 14, river: 'الراين' },
  '300': { key: 'mountain', label: 'تضاريس جبلية', defense: 17 },
  '356': { key: 'plain', label: 'سهول شبه القارة', defense: 8, river: 'الغانج' },
  '364': { key: 'mountain', label: 'جبال زاغروس', defense: 27 },
  '368': { key: 'plain', label: 'سهول بين النهرين', defense: 8, river: 'دجلة والفرات' },
  '376': { key: 'mountain', label: 'تلال ومرتفعات', defense: 15 },
  '392': { key: 'mountain', label: 'جزر جبلية', defense: 16 },
  '400': { key: 'mountain', label: 'هضاب ومرتفعات', defense: 18 },
  '404': { key: 'plain', label: 'سهول الهضبة', defense: 12 },
  '408': { key: 'mountain', label: 'جبال وهضاب', defense: 25 },
  '410': { key: 'mountain', label: 'تضاريس جبلية', defense: 19 },
  '422': { key: 'mountain', label: 'جبال لبنان', defense: 22 },
  '434': { key: 'desert', label: 'صحراء ليبيا الكبرى', defense: 18 },
  '450': { key: 'forest', label: 'غابات مدغشقر', defense: 20 },
  '504': { key: 'mountain', label: 'جبال الأطلس', defense: 19 },
  '512': { key: 'mountain', label: 'جبال الحجر', defense: 24 },
  '524': { key: 'mountain', label: 'سفوح الهيمالايا', defense: 26 },
  '566': { key: 'plain', label: 'سافانا ودلتا', defense: 12, river: 'النيجر' },
  '586': { key: 'mountain', label: 'جبال وهضاب', defense: 23, river: 'السند' },
  '600': { key: 'plain', label: 'سهول التشاكو', defense: 10, river: 'باراغواي' },
  '604': { key: 'mountain', label: 'جبال الأنديز', defense: 26 },
  '608': { key: 'jungle', label: 'غابات استوائية', defense: 23 },
  '643': { key: 'forest', label: 'غابات وسهوب', defense: 16, river: 'الفولغا' },
  '682': { key: 'desert', label: 'صحراء وهضاب', defense: 21 },
  '704': { key: 'forest', label: 'غابات وسلاسل جبلية', defense: 18, river: 'الميكونغ' },
  '710': { key: 'plain', label: 'سهول وهضاب', defense: 11 },
  '716': { key: 'plain', label: 'هضبة مرتفعة', defense: 16 },
  '729': { key: 'desert', label: 'صحراء النوبة', defense: 15, river: 'النيل' },
  '760': { key: 'mountain', label: 'جبال الساحل والداخل', defense: 22, river: 'الفرات' },
  '764': { key: 'plain', label: 'سهول ومرتفعات', defense: 12, river: 'تشاو فرايا' },
  '792': { key: 'mountain', label: 'هضبة الأناضول', defense: 20 },
  '804': { key: 'plain', label: 'سهوب أوكرانيا', defense: 9, river: 'دنيبر' },
  '818': { key: 'desert', label: 'صحراء ووادي النيل', defense: 18, river: 'النيل' },
  '834': { key: 'plain', label: 'سهول وسافانا', defense: 13 },
  '840': { key: 'plain', label: 'سهول وسلاسل جبلية', defense: 12, river: 'المسيسيبي' },
  '860': { key: 'desert', label: 'صحراء قيزيل قوم', defense: 19 },
  '887': { key: 'mountain', label: 'جبال وساحل', defense: 28 },
  '894': { key: 'plain', label: 'سهول وهضبة', defense: 12 },
};

const TERRAIN: Record<string, Terrain> = Object.fromEntries(
  Object.entries(RAW_TERRAIN).map(([id, terrain]) => [id, localized(terrain)]),
);

const FALLBACK: Terrain = localized({ key: 'plain', label: 'سهول مفتوحة', defense: 10 });

export function terrainFor(id: string, nameEn = ''): Terrain {
  if (TERRAIN[id]) return TERRAIN[id];
  const name = nameEn.toLowerCase();
  if (['greenland', 'iceland', 'norway', 'finland'].some((n) => name.includes(n))) {
    return localized({ key: 'tundra', label: 'غابات باردة', defense: 17 });
  }
  if (name.includes('congo') || name.includes('gabon')) {
    return localized({ key: 'jungle', label: 'غابات استوائية', defense: 24 });
  }
  if (['libya', 'algeria', 'mali'].some((n) => name.includes(n))) {
    return localized({ key: 'desert', label: 'صحراء', defense: 17 });
  }
  if (name.includes('sweden') || name.includes('canada')) {
    return localized({ key: 'forest', label: 'غابات', defense: 15 });
  }
  return FALLBACK;
}

/** How well an attacking unit category performs in each terrain. */
const ATTACK_MOD: Record<TerrainKey, Partial<Record<UnitCategory, number>>> = {
  mountain: { armor: 0.55, special: 1.25, infantry: 0.85, heavyInfantry: 0.9, artillery: 0.85, drone: 0.9 },
  jungle: { armor: 0.5, special: 1.3, infantry: 0.9, artillery: 0.75, drone: 0.65, fighter: 0.75, bomber: 0.75 },
  forest: { armor: 0.7, special: 1.15, drone: 0.8, fighter: 0.85, bomber: 0.85 },
  desert: { armor: 1.15, infantry: 0.85, special: 0.95, drone: 1.15, fighter: 1.1, bomber: 1.1 },
  plain: { armor: 1.2, drone: 1.1, fighter: 1.05, bomber: 1.05 },
  tundra: { armor: 0.75, infantry: 0.8, special: 1.05, drone: 0.85 },
};

/** Ambush advantage for defenders dug into difficult ground. */
const DEFENSE_MOD: Record<TerrainKey, Partial<Record<UnitCategory, number>>> = {
  mountain: { mortar: 1.35, artillery: 1.3, special: 1.2, heavyInfantry: 1.15 },
  jungle: { infantry: 1.2, special: 1.3, mortar: 1.2 },
  forest: { infantry: 1.1, special: 1.2, mortar: 1.15 },
  desert: {},
  plain: {},
  tundra: { infantry: 1.1 },
};

const LAND = new Set<UnitCategory>(['infantry', 'heavyInfantry', 'special', 'mortar', 'artillery', 'armor']);

export function attackModifier(terrain: Terrain, category: UnitCategory): number {
  const base = ATTACK_MOD[terrain.key][category] ?? 1;
  return terrain.river && LAND.has(category) ? base * 0.85 : base;
}

/** `exposure` below 1 means the attacker outflanked part of the defender's ground advantage. */
export function defenseModifier(terrain: Terrain, category: UnitCategory, exposure = 1): number {
  const ambush = 1 + ((DEFENSE_MOD[terrain.key][category] ?? 1) - 1) * exposure;
  const river =
    terrain.river && (category === 'artillery' || category === 'mortar') ? 1 + 0.15 * exposure : 1;
  return (1 + (terrain.defense / 100) * exposure) * ambush * river;
}
