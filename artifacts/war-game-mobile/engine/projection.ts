import { geoNaturalEarth1 } from 'd3-geo';

/**
 * The projection the bundled map paths were drawn with (Natural Earth 1 fitted to 1000×520,
 * shifted down 37.2 units), recovered to within 0.01 units of the stored country bounds.
 */
export const projection = geoNaturalEarth1().scale(185.0373636764181).translate([500, 293.1181]);

export function project(lon: number, lat: number): { x: number; y: number } {
  const [x, y] = projection([lon, lat]) ?? [0, 0];
  return { x, y };
}
