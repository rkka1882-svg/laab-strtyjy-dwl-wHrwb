import type { FC } from 'react';
import { Svg, Path, Polygon, Circle, Rect, Ellipse } from 'react-native-svg';
import {
  UNIT_ICON_DEFAULT_COLOR,
  type UnitIconProps,
} from './common';

/**
 * Top-view 4.5th-gen fighter silhouettes, nose pointing up. Every icon uses:
 *   - a slender fuselage polygon (nose at y~2, tail cone at y~20.5),
 *   - wing polygons whose sweep/ planform carries the recognition,
 *   - a Path with two tail-fin subpaths where twin tails apply.
 * All coordinates hand-tuned on a 0 0 24 24 viewBox with ~1px margin.
 */

// Generic modern 4.5-gen fighter: neutral blend with moderately swept
// trapezoid wings and compact canted twin tails.
const FighterLocalIcon: FC<UnitIconProps> = ({
  size = 20,
  color = UNIT_ICON_DEFAULT_COLOR,
}) => (
  <Svg viewBox="0 0 24 24" width={size} height={size}>
    <Polygon fill={color} points="12,2 13.2,6.5 13.6,16.5 12,20.8 10.4,16.5 10.8,6.5" />
    <Polygon fill={color} points="12.4,8 20.5,14.6 20.5,16.2 12.4,13.6" />
    <Polygon fill={color} points="11.6,8 3.5,14.6 3.5,16.2 11.6,13.6" />
    <Path fill={color} d="M12.8 16L15.6 19.4L14.6 20.6L12.5 18ZM11.2 16L8.4 19.4L9.4 20.6L11.5 18Z" />
  </Svg>
);

// Su-35 / Su-27 Flanker: huge LERX strake running from the nose into a broad
// wing, plus twin tails splayed far outboard of the widely spaced engines.
const Su35Icon: FC<UnitIconProps> = ({
  size = 20,
  color = UNIT_ICON_DEFAULT_COLOR,
}) => (
  <Svg viewBox="0 0 24 24" width={size} height={size}>
    <Polygon fill={color} points="12,2 13,6 13.4,17 12.9,20.5 11.1,20.5 10.6,17 11,6" />
    <Polygon fill={color} points="12.2,4.5 20.8,13 20.8,15.2 12.2,12.6" />
    <Polygon fill={color} points="11.8,4.5 3.2,13 3.2,15.2 11.8,12.6" />
    <Path fill={color} d="M13.3 15.5L17.8 19.2L16.6 20.8L12.9 18.2ZM10.7 15.5L6.2 19.2L7.4 20.8L11.1 18.2Z" />
  </Svg>
);

// F-15 Eagle: barely swept rectangular clipped-tip wings, boxy twin tails
// tucked inboard over the twin rear engine decks.
const F15Icon: FC<UnitIconProps> = ({
  size = 20,
  color = UNIT_ICON_DEFAULT_COLOR,
}) => (
  <Svg viewBox="0 0 24 24" width={size} height={size}>
    <Polygon fill={color} points="12,2 13.1,6 13.5,17 13,20.6 11,20.6 10.5,17 10.9,6" />
    <Polygon fill={color} points="12.3,8.5 20.3,11.8 20.3,15 12.3,13.8" />
    <Polygon fill={color} points="11.7,8.5 3.7,11.8 3.7,15 11.7,13.8" />
    <Path fill={color} d="M12.7 15.2L15.4 19.8L14.2 20.9L12.4 17.6ZM11.3 15.2L8.6 19.8L9.8 20.9L11.6 17.6Z" />
  </Svg>
);

// Dassault Rafale: tailless pure-delta wing, small canards behind the nose,
// and two engine nozzles sitting close together at the trailing edge.
const RafaleIcon: FC<UnitIconProps> = ({
  size = 20,
  color = UNIT_ICON_DEFAULT_COLOR,
}) => (
  <Svg viewBox="0 0 24 24" width={size} height={size}>
    <Polygon fill={color} points="12,2 20.5,17 3.5,17" />
    <Polygon fill={color} points="12.1,6 15.8,7.8 15.8,8.6 12.1,7.4" />
    <Polygon fill={color} points="11.9,6 8.2,7.8 8.2,8.6 11.9,7.4" />
    <Rect fill={color} x={10} y={16.4} width={1.7} height={3.4} />
    <Rect fill={color} x={12.3} y={16.4} width={1.7} height={3.4} />
  </Svg>
);

export const fighter2Icons: Record<string, FC<UnitIconProps>> = {
  fighterLocal: FighterLocalIcon,
  su35: Su35Icon,
  f15: F15Icon,
  rafale: RafaleIcon,
};
