import type { FC } from 'react';
import { Svg, Path, Polygon, Rect, Circle } from 'react-native-svg';
import {
  UNIT_ICON_DEFAULT_COLOR,
  type UnitIconProps,
} from './common';

/**
 * Side-view major surface combatants (heavy frigates, destroyers, cruiser), bows pointing right.
 * Every icon uses:
 *   - a long hull path with a raked bow and flat transom,
 *   - the mast / radar arrangement as the signature (pyramid, tower, sphere, raked, integrated),
 *   - a bow gun turret or barrel.
 * All coordinates hand-tuned on a 0 0 24 24 viewBox with ~1px margin.
 */

// Russian Admiral Gorshkov frigate: massive pyramid mast and a turreted bow gun.
const GorshkovIcon: FC<UnitIconProps> = ({
  size = 20,
  color = UNIT_ICON_DEFAULT_COLOR,
}) => (
  <Svg viewBox="0 0 24 24" width={size} height={size}>
    <Path fill={color} d="M1.8 13.8H22.2L20.2 17.4H3Z" />
    <Path fill={color} d="M5.5 13.8V11.2H14.6L15.6 13.8Z" />
    <Polygon fill={color} points="8.8,11.2 10.9,5.4 12,5.4 14,11.2" />
    <Rect fill={color} x={16.6} y={12.3} width={1.8} height={1.5} />
    <Rect fill={color} x={18.2} y={12.7} width={2.4} height={0.6} />
  </Svg>
);

// FREMM frigate: long flat superstructure topped by one tall integrated mast tower.
const FremmIcon: FC<UnitIconProps> = ({
  size = 20,
  color = UNIT_ICON_DEFAULT_COLOR,
}) => (
  <Svg viewBox="0 0 24 24" width={size} height={size}>
    <Path fill={color} d="M1.8 13.8H22.2L20.2 17.4H3Z" />
    <Path fill={color} d="M5 13.8V11H15.2V13.8Z" />
    <Polygon fill={color} points="10,11 10.6,4.6 12.4,4.6 13,11" />
    <Rect fill={color} x={6.2} y={9.7} width={1.7} height={1.4} />
    <Rect fill={color} x={16.8} y={12.6} width={3.2} height={0.7} />
  </Svg>
);

// British Type 45 destroyer: tall mast crowned by the spherical SAMPSON radar.
const Type45Icon: FC<UnitIconProps> = ({
  size = 20,
  color = UNIT_ICON_DEFAULT_COLOR,
}) => (
  <Svg viewBox="0 0 24 24" width={size} height={size}>
    <Path fill={color} d="M1.6 13.8H22.4L20.4 17.4H2.8Z" />
    <Path fill={color} d="M5 13.8V10.8H14L15.2 13.8Z" />
    <Polygon fill={color} points="10.2,10.8 10.9,5.6 11.9,5.6 12.6,10.8" />
    <Circle fill={color} cx={11.4} cy={4.2} r={1.6} />
    <Rect fill={color} x={6} y={9.3} width={1.7} height={1.5} />
    <Rect fill={color} x={16.8} y={12.6} width={3.2} height={0.7} />
  </Svg>
);

// US Arleigh Burke destroyer: flat-faced forward block, raked mast, two funnels, low aft deckhouse.
const ArleighBurkeIcon: FC<UnitIconProps> = ({
  size = 20,
  color = UNIT_ICON_DEFAULT_COLOR,
}) => (
  <Svg viewBox="0 0 24 24" width={size} height={size}>
    <Path fill={color} d="M1.4 13.8H22.6L20.4 17.4H2.6Z" />
    <Path fill={color} d="M8.6 13.8V9.8H13.4L14.4 13.8ZM3.2 13.8V12H8.6V13.8Z" />
    <Rect fill={color} x={5} y={10.2} width={1.3} height={1.9} />
    <Rect fill={color} x={6.9} y={10.2} width={1.3} height={1.9} />
    <Polygon fill={color} points="10,9.8 11.5,4.8 12.3,4.8 11.2,9.8" />
    <Rect fill={color} x={17} y={12.6} width={3.2} height={0.7} />
  </Svg>
);

// Chinese Type 055 cruiser: big high-freeboard hull and a broad integrated mast with radar faces.
const Type055Icon: FC<UnitIconProps> = ({
  size = 20,
  color = UNIT_ICON_DEFAULT_COLOR,
}) => (
  <Svg viewBox="0 0 24 24" width={size} height={size}>
    <Path fill={color} d="M1.2 13.2H22.8L20.6 17.6H2.4Z" />
    <Path fill={color} d="M5.4 13.2V10.2H14.6L15.6 13.2Z" />
    <Polygon fill={color} points="9.4,10.2 10.4,4.4 13,4.4 13.9,10.2" />
    <Rect fill={color} x={6.4} y={8.6} width={2.1} height={1.6} />
    <Rect fill={color} x={16.8} y={11.8} width={1.8} height={1.4} />
    <Rect fill={color} x={18.4} y={12.2} width={2.6} height={0.6} />
  </Svg>
);

export const warship2Icons: Record<string, FC<UnitIconProps>> = {
  gorshkov: GorshkovIcon,
  fremm: FremmIcon,
  type45: Type45Icon,
  arleighBurke: ArleighBurkeIcon,
  type055: Type055Icon,
};
