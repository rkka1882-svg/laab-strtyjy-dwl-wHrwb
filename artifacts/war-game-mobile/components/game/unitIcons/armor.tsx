import type { FC } from 'react';
import { Svg, Path, Circle } from 'react-native-svg';
import {
  UNIT_ICON_DEFAULT_COLOR,
  type UnitIconProps,
} from './common';

/**
 * Side-view tank silhouettes. Every icon uses:
 *   - a stadium-shaped track run at the bottom (rounded ends = drive sprockets),
 *   - a hull polygon sitting on the track,
 *   - a turret shape + gun barrel as the distinguishing feature.
 * All coordinates hand-tuned on a 0 0 24 24 viewBox with ~1px margin.
 */

// Generic legacy MBT (T-72 / M60 style): low half-dome turret, long thin barrel.
const MbtOldIcon: FC<UnitIconProps> = ({
  size = 20,
  color = UNIT_ICON_DEFAULT_COLOR,
}) => (
  <Svg viewBox="0 0 24 24" width={size} height={size}>
    <Path fill={color} d="M6 14H18A2 2 0 0 1 18 18H6A2 2 0 0 1 6 14Z" />
    <Path fill={color} d="M4 14L7 10H17L20 14Z" />
    <Path fill={color} d="M8 10A3.5 2.8 0 0 1 15 10Z" />
    <Path fill={color} d="M14.5 8.4H21.5V9.4H14.5Z" />
  </Svg>
);

// Russian T-90: T-72-style low dome turret with the two Shtora "eye" boxes.
const T90Icon: FC<UnitIconProps> = ({
  size = 20,
  color = UNIT_ICON_DEFAULT_COLOR,
}) => (
  <Svg viewBox="0 0 24 24" width={size} height={size}>
    <Path fill={color} d="M6 14H18A2 2 0 0 1 18 18H6A2 2 0 0 1 6 14Z" />
    <Path fill={color} d="M4 14L7 10H17L20 14Z" />
    <Path fill={color} d="M8 10A3.5 2.8 0 0 1 15 10Z" />
    <Path fill={color} d="M14.5 8.2H20.5V9.2H14.5Z" />
    <Circle fill={color} cx={13.4} cy={8} r={0.9} />
    <Circle fill={color} cx={11.6} cy={7.7} r={0.9} />
  </Svg>
);

// Chinese Type 99: boxy turret with a sharply sloped front face, centered barrel.
const Type99Icon: FC<UnitIconProps> = ({
  size = 20,
  color = UNIT_ICON_DEFAULT_COLOR,
}) => (
  <Svg viewBox="0 0 24 24" width={size} height={size}>
    <Path fill={color} d="M6 14H18A2 2 0 0 1 18 18H6A2 2 0 0 1 6 14Z" />
    <Path fill={color} d="M4 14L7 10H17L20 14Z" />
    <Path fill={color} d="M8.5 10V6.2H14L16 10Z" />
    <Path fill={color} d="M14 8.3H21V9.3H14Z" />
  </Svg>
);

// US M1A2 Abrams: big flat-topped boxy turret with a long bustle overhanging the rear.
const M1a2Icon: FC<UnitIconProps> = ({
  size = 20,
  color = UNIT_ICON_DEFAULT_COLOR,
}) => (
  <Svg viewBox="0 0 24 24" width={size} height={size}>
    <Path fill={color} d="M6 14H18A2 2 0 0 1 18 18H6A2 2 0 0 1 6 14Z" />
    <Path fill={color} d="M4 14L7 10H17L20 14Z" />
    <Path fill={color} d="M6.5 10V5.5H14.5V10Z" />
    <Path fill={color} d="M14.5 7.6H20.5V8.8H14.5Z" />
  </Svg>
);

// German Leopard 2: turret with a wedge-shaped sloped front glacis.
const Leopard2Icon: FC<UnitIconProps> = ({
  size = 20,
  color = UNIT_ICON_DEFAULT_COLOR,
}) => (
  <Svg viewBox="0 0 24 24" width={size} height={size}>
    <Path fill={color} d="M6 14H18A2 2 0 0 1 18 18H6A2 2 0 0 1 6 14Z" />
    <Path fill={color} d="M4 14L7 10H17L20 14Z" />
    <Path fill={color} d="M7 10V6H13.5L16 10Z" />
    <Path fill={color} d="M13.5 8H21V9H13.5Z" />
  </Svg>
);

// Israeli Merkava: tall hull with the turret mounted far to the rear and a
// long gun reaching forward over the front glacis.
const MerkavaIcon: FC<UnitIconProps> = ({
  size = 20,
  color = UNIT_ICON_DEFAULT_COLOR,
}) => (
  <Svg viewBox="0 0 24 24" width={size} height={size}>
    <Path fill={color} d="M5.5 15.5H17.5A2 2 0 0 1 17.5 19.5H5.5A2 2 0 0 1 5.5 15.5Z" />
    <Path fill={color} d="M3.5 15.5L6 9H18L20.5 15.5Z" />
    <Path fill={color} d="M6.5 9V5.5H11.5V9Z" />
    <Path fill={color} d="M11.5 6.7H21.5V7.7H11.5Z" />
  </Svg>
);

// South Korean K2 Black Panther: very low, sleek, angular profile.
const K2Icon: FC<UnitIconProps> = ({
  size = 20,
  color = UNIT_ICON_DEFAULT_COLOR,
}) => (
  <Svg viewBox="0 0 24 24" width={size} height={size}>
    <Path fill={color} d="M5.5 15H17.5A2 2 0 0 1 17.5 19H5.5A2 2 0 0 1 5.5 15Z" />
    <Path fill={color} d="M4 15L7.5 12H16L20 15Z" />
    <Path fill={color} d="M9.5 12L10.8 9.3H14L15.8 12Z" />
    <Path fill={color} d="M14 10.1H21V11.1H14Z" />
  </Svg>
);

// Turkish Altay: tall angular turret with sloped front and sloped rear faces.
const AltayIcon: FC<UnitIconProps> = ({
  size = 20,
  color = UNIT_ICON_DEFAULT_COLOR,
}) => (
  <Svg viewBox="0 0 24 24" width={size} height={size}>
    <Path fill={color} d="M6 14H18A2 2 0 0 1 18 18H6A2 2 0 0 1 6 14Z" />
    <Path fill={color} d="M4 14L6.5 10H17.5L20 14Z" />
    <Path fill={color} d="M7.5 10V6.4L9.5 5.6H13.5L15.3 10Z" />
    <Path fill={color} d="M13.5 7.9H20.5V8.9H13.5Z" />
  </Svg>
);

export const armorIcons: Record<string, FC<UnitIconProps>> = {
  mbtOld: MbtOldIcon,
  t90: T90Icon,
  type99: Type99Icon,
  m1a2: M1a2Icon,
  leopard2: Leopard2Icon,
  merkava: MerkavaIcon,
  k2: K2Icon,
  altay: AltayIcon,
};
