import { tr } from '@/engine/i18n';
import rawCountries from '@/data/world-map.json';
import { terrainFor } from '@/engine/terrain';
import type { Terrain, TerrainKey } from '@/engine/types';

export type { Terrain, TerrainKey };

export type Country = {
  id: string;
  name: string;
  nameEn: string;
  path: string;
  neighbors: string[];
};

export const COUNTRIES = rawCountries as Country[];
export const COUNTRY_BY_ID = new Map(COUNTRIES.map((country) => [country.id, country]));

const terrainColorKey: Record<TerrainKey, keyof typeof import('@/constants/colors').default.light> = {
  desert: 'terrainDesert',
  mountain: 'terrainMountain',
  forest: 'terrainForest',
  jungle: 'terrainJungle',
  plain: 'terrainPlain',
  tundra: 'terrainTundra',
};

export function getTerrain(id: string): Terrain {
  return terrainFor(id, COUNTRY_BY_ID.get(id)?.nameEn);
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
  if (amount >= 1_000_000) return tr(`${(amount / 1_000_000).toFixed(1)}م`, `${(amount / 1_000_000).toFixed(1)}M`);
  if (amount >= 1_000) return tr(`${Math.round(amount / 1_000)}أ`, `${Math.round(amount / 1_000)}K`);
  return amount.toLocaleString(tr('ar-SA', 'en-US'));
}
