import rawCountries from '@/data/world-map.json';

export type TerrainKey =
  | 'desert'
  | 'mountain'
  | 'forest'
  | 'jungle'
  | 'plain'
  | 'tundra';

export type Country = {
  id: string;
  name: string;
  nameEn: string;
  path: string;
  neighbors: string[];
};

export type Terrain = {
  key: TerrainKey;
  label: string;
  defense: number;
};

export const COUNTRIES = rawCountries as Country[];
export const COUNTRY_BY_ID = new Map(COUNTRIES.map((country) => [country.id, country]));

const terrainData: Record<string, Terrain> = {
  '004': { key: 'mountain', label: 'جبال شاهقة', defense: 34 },
  '008': { key: 'mountain', label: 'مرتفعات ألبانية', defense: 20 },
  '031': { key: 'mountain', label: 'سلاسل القوقاز', defense: 25 },
  '051': { key: 'mountain', label: 'مرتفعات القوقاز', defense: 22 },
  '064': { key: 'mountain', label: 'جبال الهيمالايا', defense: 30 },
  '076': { key: 'jungle', label: 'غابات الأمازون', defense: 26 },
  '100': { key: 'plain', label: 'سهول الدانوب', defense: 8 },
  '104': { key: 'forest', label: 'غابات استوائية', defense: 25 },
  '116': { key: 'jungle', label: 'غابات موسمية', defense: 23 },
  '120': { key: 'jungle', label: 'أدغال استوائية', defense: 25 },
  '124': { key: 'forest', label: 'غابات الشمال', defense: 14 },
  '140': { key: 'jungle', label: 'غابات استوائية', defense: 27 },
  '144': { key: 'mountain', label: 'تلال وساحل', defense: 15 },
  '156': { key: 'mountain', label: 'تضاريس متنوعة', defense: 20 },
  '170': { key: 'mountain', label: 'جبال الأنديز', defense: 23 },
  '180': { key: 'jungle', label: 'غابات حوض الكونغو', defense: 28 },
  '204': { key: 'plain', label: 'سهول ساحلية', defense: 7 },
  '218': { key: 'mountain', label: 'الأنديز والمرتفعات', defense: 22 },
  '231': { key: 'plain', label: 'هضبة إثيوبيا', defense: 22 },
  '250': { key: 'plain', label: 'سهول أوروبا', defense: 8 },
  '276': { key: 'forest', label: 'غابات وسهول', defense: 14 },
  '300': { key: 'mountain', label: 'تضاريس جبلية', defense: 17 },
  '356': { key: 'plain', label: 'سهول شبه القارة', defense: 8 },
  '364': { key: 'mountain', label: 'جبال زاغروس', defense: 27 },
  '368': { key: 'plain', label: 'سهول بين النهرين', defense: 8 },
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
  '586': { key: 'mountain', label: 'جبال وهضاب', defense: 23 },
  '604': { key: 'mountain', label: 'جبال الأنديز', defense: 26 },
  '608': { key: 'jungle', label: 'غابات استوائية', defense: 23 },
  '643': { key: 'forest', label: 'غابات وسهوب', defense: 16 },
  '682': { key: 'desert', label: 'صحراء وهضاب', defense: 21 },
  '704': { key: 'forest', label: 'غابات وسلاسل جبلية', defense: 18 },
  '710': { key: 'plain', label: 'سهول وهضاب', defense: 11 },
  '716': { key: 'plain', label: 'هضبة مرتفعة', defense: 16 },
  '760': { key: 'mountain', label: 'جبال الساحل والداخل', defense: 22 },
  '764': { key: 'plain', label: 'سهول ومرتفعات', defense: 12 },
  '792': { key: 'mountain', label: 'هضبة الأناضول', defense: 20 },
  '818': { key: 'desert', label: 'صحراء ووادي النيل', defense: 18 },
  '834': { key: 'plain', label: 'سهول وسافانا', defense: 13 },
  '840': { key: 'plain', label: 'سهول وسلاسل جبلية', defense: 12 },
  '860': { key: 'desert', label: 'صحراء قيزيل قوم', defense: 19 },
  '887': { key: 'mountain', label: 'جبال وساحل', defense: 28 },
  '894': { key: 'plain', label: 'سهول وهضبة', defense: 12 },
};

const fallback: Terrain = { key: 'plain', label: 'سهول مفتوحة', defense: 10 };
const terrainColorKey: Record<TerrainKey, keyof typeof import('@/constants/colors').default.light> = {
  desert: 'terrainDesert',
  mountain: 'terrainMountain',
  forest: 'terrainForest',
  jungle: 'terrainJungle',
  plain: 'terrainPlain',
  tundra: 'terrainTundra',
};

export function getTerrain(id: string): Terrain {
  if (terrainData[id]) return terrainData[id];
  const country = COUNTRY_BY_ID.get(id);
  const name = country?.nameEn.toLowerCase() ?? '';
  if (
    name.includes('greenland') ||
    name.includes('iceland') ||
    name.includes('norway') ||
    name.includes('finland')
  ) {
    return { key: 'tundra', label: 'غابات باردة', defense: 17 };
  }
  if (name.includes('congo') || name.includes('gabon')) {
    return { key: 'jungle', label: 'غابات استوائية', defense: 24 };
  }
  if (name.includes('libya') || name.includes('algeria') || name.includes('mali')) {
    return { key: 'desert', label: 'صحراء', defense: 17 };
  }
  if (name.includes('sweden') || name.includes('canada')) {
    return { key: 'forest', label: 'غابات', defense: 15 };
  }
  return fallback;
}

export function getTerrainColor(
  id: string,
  colors: Record<string, string>,
): string {
  return colors[terrainColorKey[getTerrain(id).key]] ?? colors.terrainPlain;
}

export function getGarrison(id: string): number {
  const numericId = Number(id);
  return 18000 + ((numericId * 7919) % 26000);
}

export function formatUnits(amount: number): string {
  if (amount >= 1_000_000) return `${(amount / 1_000_000).toFixed(1)}م`;
  if (amount >= 1_000) return `${Math.round(amount / 1_000)}أ`;
  return amount.toLocaleString('ar-SA');
}
