import type { FC } from 'react';
import type { UnitId } from '@/engine';
import type { UnitIconProps } from './common';
import { airDefenseIcons } from './airDefense';
import { armorIcons } from './armor';
import { artilleryIcons } from './artillery';
import { bomberIcons } from './bomber';
import { carrierIcons } from './carrier';
import { drone1Icons } from './drone1';
import { drone2Icons } from './drone2';
import { fighter1Icons } from './fighter1';
import { fighter2Icons } from './fighter2';
import { fighter3Icons } from './fighter3';
import { infantryIcons } from './infantry';
import { submarineIcons } from './submarine';
import { warship1Icons } from './warship1';
import { warship2Icons } from './warship2';

export type { UnitIconProps } from './common';

/** One silhouette per unit, keyed by UnitId. A missing key fails the type check. */
export const UNIT_ICONS: Record<UnitId, FC<UnitIconProps>> = {
  ...infantryIcons,
  ...artilleryIcons,
  ...armorIcons,
  ...airDefenseIcons,
  ...drone1Icons,
  ...drone2Icons,
  ...fighter1Icons,
  ...fighter2Icons,
  ...fighter3Icons,
  ...bomberIcons,
  ...warship1Icons,
  ...warship2Icons,
  ...submarineIcons,
  ...carrierIcons,
} as Record<UnitId, FC<UnitIconProps>>;

/** The unit's silhouette at `size` points; drop-in beside a weapon's name. */
export function UnitIcon({ unitId, size = 20, color }: { unitId: UnitId } & UnitIconProps) {
  const Icon = UNIT_ICONS[unitId];
  return Icon ? <Icon size={size} color={color} /> : null;
}
