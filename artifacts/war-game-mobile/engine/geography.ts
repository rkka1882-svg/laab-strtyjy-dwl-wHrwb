import { terrainFor } from './terrain';
import type { CountryInput, Terrain } from './types';

const countries = new Map<string, CountryInput>();
const terrainCache = new Map<string, Terrain>();

/** Map geometry is static, so it lives beside the world state rather than in saves. */
export function registerCountries(list: CountryInput[]): void {
  if (countries.size === list.length) return;
  countries.clear();
  terrainCache.clear();
  for (const country of list) countries.set(country.id, country);
}

export function allCountryIds(): string[] {
  return [...countries.keys()];
}

export function neighborsOf(id: string): string[] {
  return countries.get(id)?.neighbors ?? [];
}

export function countryName(id: string): string {
  return countries.get(id)?.name ?? id;
}

export function countryNameEn(id: string): string {
  return countries.get(id)?.nameEn ?? id;
}

export function terrainOf(id: string): Terrain {
  let terrain = terrainCache.get(id);
  if (!terrain) {
    terrain = terrainFor(id, countries.get(id)?.nameEn);
    terrainCache.set(id, terrain);
  }
  return terrain;
}
