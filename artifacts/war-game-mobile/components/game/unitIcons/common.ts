import type { FC } from 'react';

/**
 * Shared contract for every per-unit SVG icon in this directory.
 *
 * Pattern for sibling category files (airDefense, drones, fighters, ...):
 *   1. One React function component per unit, named `<UnitId>Icon` (PascalCase).
 *   2. Each renders `<Svg viewBox="0 0 24 24" width={size} height={size}>`
 *      with 1-4 flat silhouette Path/Polygon/Circle/Rect/Ellipse shapes,
 *      all using `fill={color}`.
 *   3. Hand-tune coordinates so the silhouette fills the viewBox with a ~1px margin.
 *   4. Export a `Record<string, FC<UnitIconProps>>` keyed by the exact UnitId
 *      strings from engine/types.ts, named `<category>Icons`.
 */
export type UnitIconProps = {
  size?: number;
  color?: string;
};

/** Foreground glyph color for the dark theme. */
export const UNIT_ICON_DEFAULT_COLOR = '#F2F2F3';
