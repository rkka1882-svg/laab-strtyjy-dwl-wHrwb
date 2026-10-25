import { CAPITALS, PORTS } from './data/cities';
import { NATION_NAMES } from './data/fiction';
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

/** A region's fictional name in Arabic (the map data's real names are only used for terrain). */
export function countryName(id: string): string {
  return NATION_NAMES[id]?.[0] ?? id;
}

export function countryNameEn(id: string): string {
  return NATION_NAMES[id]?.[1] ?? id;
}

export function terrainOf(id: string): Terrain {
  let terrain = terrainCache.get(id);
  if (!terrain) {
    terrain = terrainFor(id, countries.get(id)?.nameEn);
    terrainCache.set(id, terrain);
  }
  return terrain;
}

/** Beyond this, a fleet operates far from its home waters. */
export const FAR_SEA_KM = 1500;

/** Great-circle distance between two territories' capitals (or ports), in km; null if either is unknown. */
export function distanceKm(a: string, b: string): number | null {
  const from = CAPITALS[a] ?? PORTS[a];
  const to = CAPITALS[b] ?? PORTS[b];
  if (!from || !to) return null;
  const rad = Math.PI / 180;
  const dLat = (to.lat - from.lat) * rad;
  const dLon = (to.lon - from.lon) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(from.lat * rad) * Math.cos(to.lat * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}
