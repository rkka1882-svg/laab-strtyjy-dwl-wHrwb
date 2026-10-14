import { CAPITALS, PORTS, RESOURCE_SITES, project, type StrikeTarget } from '@/engine';
import { CENTERS, snapInside, type Point } from './geometry';

const cache = new Map<string, Point | null>();

function memo(key: string, compute: () => Point | null): Point | null {
  if (!cache.has(key)) cache.set(key, compute());
  return cache.get(key)!;
}

export function capitalPoint(id: string): Point | null {
  return memo(`capital-${id}`, () => {
    const city = CAPITALS[id];
    return city ? snapInside(id, project(city.lon, city.lat)) : (CENTERS.get(id) ?? null);
  });
}

export function portPoint(id: string): Point | null {
  return memo(`port-${id}`, () => {
    const port = PORTS[id];
    return port ? snapInside(id, project(port.lon, port.lat)) : capitalPoint(id);
  });
}

function sitePoint(id: string, kinds: string[]): Point | null {
  return memo(`site-${id}-${kinds.join()}`, () => {
    const site = RESOURCE_SITES.find((s) => s.territoryId === id && kinds.includes(s.kind));
    return site ? project(site.lon, site.lat) : null;
  });
}

export const oilPoint = (id: string) => sitePoint(id, ['oil', 'gas']) ?? capitalPoint(id);
export const minePoint = (id: string) => sitePoint(id, ['gold', 'minerals']) ?? capitalPoint(id);

/** Where a strike on this target lands on the map. */
export function targetPoint(id: string, target: StrikeTarget): Point | null {
  if (target === 'capital' || target === 'airport') return capitalPoint(id);
  if (target === 'port') return portPoint(id);
  if (target === 'oil') return oilPoint(id);
  if (target === 'mines') return minePoint(id);
  return CENTERS.get(id) ?? null;
}
