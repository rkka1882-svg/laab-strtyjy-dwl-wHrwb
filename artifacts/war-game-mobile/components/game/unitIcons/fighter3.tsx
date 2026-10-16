import type { FC } from 'react';
import { Svg, Path, Polygon, Circle, Rect, Ellipse } from 'react-native-svg';
import {
  UNIT_ICON_DEFAULT_COLOR,
  type UnitIconProps,
} from './common';

/**
 * Top-view fifth-generation / delta-canard fighter silhouettes. Every icon uses:
 *   - a nose-up spindle fuselage path (nose at top of the viewBox),
 *   - wing and tail polygons swept back from the mid-body,
 *   - the tail configuration as the distinguishing feature.
 * All coordinates hand-tuned on a 0 0 24 24 viewBox with ~1px margin.
 */

// Eurofighter Typhoon: delta wing with no horizontal tail, small forebody
// canards (merged into the fuselage outline) and a single-piece swept fin.
const TyphoonIcon: FC<UnitIconProps> = ({
  size = 20,
  color = UNIT_ICON_DEFAULT_COLOR,
}) => (
  <Svg viewBox="0 0 24 24" width={size} height={size}>
    <Path fill={color} d="M12 1.8 L13.2 3.8 L13.6 5.4 L17 8.2 L13.6 7.6 L13.9 18.6 L12.9 21.6 L11.1 21.6 L10.1 18.6 L10.4 7.6 L7 8.2 L10.4 5.4 L10.8 3.8 Z" />
    <Polygon fill={color} points="10.5,8.5 1.7,18 10.6,17" />
    <Polygon fill={color} points="13.5,8.5 22.3,18 13.4,17" />
    <Polygon fill={color} points="11.7,15 12.3,15 12.9,20.9 11.1,20.9" />
  </Svg>
);

// Sukhoi Su-57: flat, wide rear fuselage from the widely spaced engines,
// moderate-sweep trapezoidal wings and all-moving stabilators pushed outboard.
const Su57Icon: FC<UnitIconProps> = ({
  size = 20,
  color = UNIT_ICON_DEFAULT_COLOR,
}) => (
  <Svg viewBox="0 0 24 24" width={size} height={size}>
    <Path fill={color} d="M12 2 L13 4 L14.7 9.5 L15 19 L13.7 21.6 L10.3 21.6 L9 19 L9.3 9.5 L11 4 Z" />
    <Polygon fill={color} points="9.6,10 3.4,16.3 9.4,15.7" />
    <Polygon fill={color} points="14.4,10 20.6,16.3 14.6,15.7" />
    <Polygon fill={color} points="9.9,16.9 5.3,20.7 10.1,20.1" />
    <Polygon fill={color} points="14.1,16.9 18.7,20.7 13.9,20.1" />
  </Svg>
);

// Chengdu J-20: long slender fuselage with large forebody canards (merged into
// the fuselage outline), a cropped delta wing and twin outward-canted fins.
const J20Icon: FC<UnitIconProps> = ({
  size = 20,
  color = UNIT_ICON_DEFAULT_COLOR,
}) => (
  <Svg viewBox="0 0 24 24" width={size} height={size}>
    <Path fill={color} d="M12 1.8 L13.2 3.6 L13.7 5.6 L17.8 9.4 L13.9 8.9 L14.1 19.2 L13 21.5 L11 21.5 L9.9 19.2 L10.1 8.9 L6.2 9.4 L10.3 5.6 L10.8 3.6 Z" />
    <Polygon fill={color} points="9.9,9.2 2.8,17.6 10,16.4" />
    <Polygon fill={color} points="14.1,9.2 21.2,17.6 14,16.4" />
    <Polygon fill={color} points="10.6,14.8 9.2,20.6 11.2,18.8" />
    <Polygon fill={color} points="13.4,14.8 14.8,20.6 12.8,18.8" />
  </Svg>
);

// Turkish KAAN: F-22-style diamond wing (swept leading edge, forward-swept
// trailing edge) with twin outward-canted tail fins and twin engines.
const KaanIcon: FC<UnitIconProps> = ({
  size = 20,
  color = UNIT_ICON_DEFAULT_COLOR,
}) => (
  <Svg viewBox="0 0 24 24" width={size} height={size}>
    <Path fill={color} d="M12 1.8 L13.2 3.8 L13.7 8 L13.9 19 L12.8 21.6 L11.2 21.6 L10.1 19 L10.3 8 L10.8 3.8 Z" />
    <Polygon fill={color} points="9.8,8.5 3.1,15.6 10.5,16.9" />
    <Polygon fill={color} points="14.2,8.5 20.9,15.6 13.5,16.9" />
    <Polygon fill={color} points="10.4,15.8 8.6,20.9 10.8,18.9" />
    <Polygon fill={color} points="13.6,15.8 15.4,20.9 13.2,18.9" />
  </Svg>
);

// Lockheed F-35: humped mid-fuselage, small clipped-tip cropped delta wings
// and conventional horizontal tail stabilators; single wide engine at rear.
const F35Icon: FC<UnitIconProps> = ({
  size = 20,
  color = UNIT_ICON_DEFAULT_COLOR,
}) => (
  <Svg viewBox="0 0 24 24" width={size} height={size}>
    <Path fill={color} d="M12 1.8 L13.1 4 L14.7 8.5 L14.9 14.5 L13.9 19.5 L12.8 21.8 L11.2 21.8 L10.1 19.5 L9.1 14.5 L9.3 8.5 L10.9 4 Z" />
    <Polygon fill={color} points="9.6,9.3 3.9,14.9 5.3,16 9.6,14.7" />
    <Polygon fill={color} points="14.4,9.3 20.1,14.9 18.7,16 14.4,14.7" />
    <Polygon fill={color} points="10.2,16.6 7,20.4 10.5,19.7" />
    <Polygon fill={color} points="13.8,16.6 17,20.4 13.5,19.7" />
  </Svg>
);

export const fighter3Icons: Record<string, FC<UnitIconProps>> = {
  typhoon: TyphoonIcon,
  su57: Su57Icon,
  j20: J20Icon,
  kaan: KaanIcon,
  f35: F35Icon,
};
