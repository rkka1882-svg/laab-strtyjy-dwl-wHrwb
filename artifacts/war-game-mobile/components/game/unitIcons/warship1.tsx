import type { FC } from 'react';
import { Svg, Path, Polygon, Rect } from 'react-native-svg';
import {
  UNIT_ICON_DEFAULT_COLOR,
  type UnitIconProps,
} from './common';

/**
 * Side-view small surface combatants (patrol boat, corvette, light frigates), bows pointing right.
 * Every icon uses:
 *   - a hull path with a raked bow and flat transom,
 *   - a superstructure block and a mast whose shape is the main distinguishing feature,
 *   - a short bow gun barrel.
 * All coordinates hand-tuned on a 0 0 24 24 viewBox with ~1px margin.
 */

// Fast patrol boat: short low hull, small wheelhouse, stub mast and a light bow gun.
const PatrolBoatIcon: FC<UnitIconProps> = ({
  size = 20,
  color = UNIT_ICON_DEFAULT_COLOR,
}) => (
  <Svg viewBox="0 0 24 24" width={size} height={size}>
    <Path fill={color} d="M3.5 14H21L19 17.2H4.6Z" />
    <Path fill={color} d="M8.5 14V11.4H13.4L15 14Z" />
    <Rect fill={color} x={10.6} y={8.2} width={0.8} height={3.3} />
    <Rect fill={color} x={16} y={12.8} width={3} height={0.7} />
  </Svg>
);

// Turkish MILGEM (Ada class) corvette: compact hull, single pyramid mast amidships.
const MilgemIcon: FC<UnitIconProps> = ({
  size = 20,
  color = UNIT_ICON_DEFAULT_COLOR,
}) => (
  <Svg viewBox="0 0 24 24" width={size} height={size}>
    <Path fill={color} d="M2.5 13.8H21.5L19.7 17.3H3.6Z" />
    <Path fill={color} d="M6.5 13.8V10.8H14L15.2 13.8Z" />
    <Polygon fill={color} points="9.8,10.8 10.9,6 11.8,6 12.9,10.8" />
    <Rect fill={color} x={16.2} y={12.2} width={1.6} height={1.6} />
    <Rect fill={color} x={17.6} y={12.6} width={2.6} height={0.6} />
  </Svg>
);

// Korean Daegu-class frigate: stealthy slanted superstructure and enclosed mast, hangar aft.
const DaeguIcon: FC<UnitIconProps> = ({
  size = 20,
  color = UNIT_ICON_DEFAULT_COLOR,
}) => (
  <Svg viewBox="0 0 24 24" width={size} height={size}>
    <Path fill={color} d="M2 13.8H22L20 17.4H3.2Z" />
    <Path fill={color} d="M3.5 13.8V11.6H6.2L6.9 10.3H13.2L14.8 13.8Z" />
    <Polygon fill={color} points="9.4,10.3 10.3,6.2 12,6.2 12.7,10.3" />
    <Rect fill={color} x={16.4} y={12.6} width={3.2} height={0.7} />
  </Svg>
);

// Chinese Type 054A frigate: stepped superstructure, tall lattice mast with a radar bar, funnel.
const Type054aIcon: FC<UnitIconProps> = ({
  size = 20,
  color = UNIT_ICON_DEFAULT_COLOR,
}) => (
  <Svg viewBox="0 0 24 24" width={size} height={size}>
    <Path fill={color} d="M2 13.8H22L20 17.4H3.2Z" />
    <Path fill={color} d="M5.8 13.8V11H8.6V9.8H13.6V11H15.2V13.8Z" />
    <Rect fill={color} x={11} y={4.8} width={0.8} height={5} />
    <Rect fill={color} x={9.8} y={5.8} width={3.2} height={0.7} />
    <Rect fill={color} x={6.6} y={9.1} width={1.5} height={1.9} />
    <Rect fill={color} x={16.6} y={12.6} width={3} height={0.7} />
  </Svg>
);

// German MEKO frigate: twin side-by-side funnels and a slim pyramid mast forward of them.
const MekoIcon: FC<UnitIconProps> = ({
  size = 20,
  color = UNIT_ICON_DEFAULT_COLOR,
}) => (
  <Svg viewBox="0 0 24 24" width={size} height={size}>
    <Path fill={color} d="M2 13.8H22L20 17.4H3.2Z" />
    <Path fill={color} d="M5.6 13.8V11H14.6L15.4 13.8Z" />
    <Rect fill={color} x={6.6} y={8.9} width={1.3} height={2.2} />
    <Rect fill={color} x={8.4} y={8.9} width={1.3} height={2.2} />
    <Polygon fill={color} points="11.2,11 12,5.6 12.6,5.6 13.4,11" />
    <Rect fill={color} x={16.6} y={12.6} width={3} height={0.7} />
  </Svg>
);

export const warship1Icons: Record<string, FC<UnitIconProps>> = {
  patrolBoat: PatrolBoatIcon,
  milgem: MilgemIcon,
  daegu: DaeguIcon,
  type054a: Type054aIcon,
  meko: MekoIcon,
};
