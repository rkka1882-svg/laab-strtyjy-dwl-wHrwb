import type { FC } from 'react';
import { Svg, Path, Polygon, Circle, Rect, Ellipse } from 'react-native-svg';
import {
  UNIT_ICON_DEFAULT_COLOR,
  type UnitIconProps,
} from './common';

/**
 * Top-view fighter silhouettes, nose pointing up. Every icon uses:
 *   - a slender fuselage spine,
 *   - wing/tail polygons capturing the platform's signature planform,
 *   - extra shapes only where they distinguish the type (LERX strakes,
 *     twin tails, canards, twin engine nozzles).
 * All coordinates hand-tuned on a 0 0 24 24 viewBox with ~1px margin.
 */

// Generic 1960s-70s fighter (MiG-21 style): huge swept delta wing and a
// small rear stabilizer on a pencil-thin fuselage with a nose intake.
const JetOldIcon: FC<UnitIconProps> = ({
  size = 20,
  color = UNIT_ICON_DEFAULT_COLOR,
}) => (
  <Svg viewBox="0 0 24 24" width={size} height={size}>
    <Path fill={color} d="M12 2 L13.2 6 L12.9 20 L11.1 20 L10.8 6 Z" />
    <Polygon
      fill={color}
      points="2,17.5 10.8,7.5 13.2,7.5 22,17.5 13.2,13.5 10.8,13.5"
    />
    <Polygon
      fill={color}
      points="7.5,20.5 10.8,15.5 13.2,15.5 16.5,20.5 13.2,19 10.8,19"
    />
  </Svg>
);

// MiG-29: blended wing-fuselage planform with leading-edge root extensions
// (LERX) sweeping from the nose, plus twin canted tails and twin engine
// nozzles at the rear.
const Mig29Icon: FC<UnitIconProps> = ({
  size = 20,
  color = UNIT_ICON_DEFAULT_COLOR,
}) => (
  <Svg viewBox="0 0 24 24" width={size} height={size}>
    <Polygon
      fill={color}
      points="12,2.5 10.9,6.5 6.5,8 3,13.5 9.3,15.8 10.2,20 13.8,20 14.7,15.8 21,13.5 17.5,8 13.1,6.5"
    />
    <Polygon fill={color} points="9.6,15.5 7.2,21.5 10,20.3" />
    <Polygon fill={color} points="14.4,15.5 16.8,21.5 14,20.3" />
    <Rect fill={color} x={10.4} y={20} width={1.3} height={2} />
    <Rect fill={color} x={12.3} y={20} width={1.3} height={2} />
  </Svg>
);

// F-16: cropped-delta (trapezoidal, clipped-tip) wing, single engine, and a
// chin intake widening the ventral fuselage just behind the nose.
const F16Icon: FC<UnitIconProps> = ({
  size = 20,
  color = UNIT_ICON_DEFAULT_COLOR,
}) => (
  <Svg viewBox="0 0 24 24" width={size} height={size}>
    <Path fill={color} d="M12 2 L13.3 5.5 L13 20.5 L11 20.5 L10.7 5.5 Z" />
    <Polygon
      fill={color}
      points="4,12 11,7 13,7 20,12 19.2,13.6 13.1,14.5 10.9,14.5 4.8,13.6"
    />
    <Polygon
      fill={color}
      points="8,20 10.9,16.5 13.1,16.5 16,20 13.1,19.2 10.9,19.2"
    />
    <Polygon fill={color} points="10.9,4.5 13.1,4.5 13.6,6.8 10.4,6.8" />
  </Svg>
);

// Chengdu J-10: canard delta — small canard foreplanes behind the nose,
// a mid-mounted delta wing, and a single vertical tail over the rear.
const J10Icon: FC<UnitIconProps> = ({
  size = 20,
  color = UNIT_ICON_DEFAULT_COLOR,
}) => (
  <Svg viewBox="0 0 24 24" width={size} height={size}>
    <Path fill={color} d="M12 2 L13.2 5.5 L13 20 L11 20 L10.8 5.5 Z" />
    <Polygon
      fill={color}
      points="7,8.5 10.9,6.3 13.1,6.3 17,8.5 13.1,8.2 10.9,8.2"
    />
    <Polygon
      fill={color}
      points="3.5,16.5 10.8,9.5 13.2,9.5 20.5,16.5 13.2,14 10.8,14"
    />
    <Polygon fill={color} points="11,15.8 9.8,21 14.2,21 13,15.8" />
  </Svg>
);

export const fighter1Icons: Record<string, FC<UnitIconProps>> = {
  jetOld: JetOldIcon,
  mig29: Mig29Icon,
  f16: F16Icon,
  j10: J10Icon,
};
