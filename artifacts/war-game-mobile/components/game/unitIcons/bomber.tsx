import type { FC } from 'react';
import { Svg, Path, Polygon, Circle, Rect, Ellipse } from 'react-native-svg';
import {
  UNIT_ICON_DEFAULT_COLOR,
  type UnitIconProps,
} from './common';

/**
 * Top-view heavy bomber silhouettes (nose pointing up). Every icon uses:
 *   - a long slender fuselage path,
 *   - the distinguishing wing planform (straight / swept / blended / flying wing),
 *   - engine pods or intakes and tail surfaces as the signature feature.
 * All coordinates hand-tuned on a 0 0 24 24 viewBox with ~1px margin.
 */

// Boeing B-52 Stratofortress: very long straight swept wing with four twin
// engine pods (8 engines total) slung under the leading edge.
const B52Icon: FC<UnitIconProps> = ({
  size = 20,
  color = UNIT_ICON_DEFAULT_COLOR,
}) => (
  <Svg viewBox="0 0 24 24" width={size} height={size}>
    <Path fill={color} d="M2 8L10.8 6.6H13.2L22 8L21.6 9.8H2.4Z" />
    <Path
      fill={color}
      d="M2.7 7.4a0.7 1 0 1 0 1.4 0a0.7 1 0 1 0 -1.4 0ZM5.5 7.4a0.7 1 0 1 0 1.4 0a0.7 1 0 1 0 -1.4 0ZM17.1 7.4a0.7 1 0 1 0 1.4 0a0.7 1 0 1 0 -1.4 0ZM19.9 7.4a0.7 1 0 1 0 1.4 0a0.7 1 0 1 0 -1.4 0Z"
    />
    <Path fill={color} d="M11 2Q12 0.9 13 2L13.3 21H10.7Z" />
    <Path fill={color} d="M8 17L11 16.2V18.4L8 18ZM16 17L13 16.2V18.4L16 18Z" />
  </Svg>
);

// Xian H-6 / Tupolev Tu-16 Badger: sharply swept wing with two engines buried
// in the wing roots and a glazed rounded bomber nose.
const H6Icon: FC<UnitIconProps> = ({
  size = 20,
  color = UNIT_ICON_DEFAULT_COLOR,
}) => (
  <Svg viewBox="0 0 24 24" width={size} height={size}>
    <Path fill={color} d="M10.9 6.8L2.4 13.2L4.2 14.6L11.5 11Z M13.1 6.8L21.6 13.2L19.8 14.6L12.5 11Z" />
    <Path fill={color} d="M9.2 5.4H10.6V7.4H9.2Z M13.4 5.4H14.8V7.4H13.4Z" />
    <Path fill={color} d="M10.8 3Q12 1.2 13.2 3L13.6 21H10.4Z" />
    <Path fill={color} d="M10.8 15.8L6 19.4L7.4 20.4L11.4 18Z M13.2 15.8L18 19.4L16.6 20.4L12.6 18Z" />
  </Svg>
);

// Tupolev Tu-160 Blackjack: swept blended wing-body with four engines under
// the wing gloves and a full-span all-moving tail slab.
const Tu160Icon: FC<UnitIconProps> = ({
  size = 20,
  color = UNIT_ICON_DEFAULT_COLOR,
}) => (
  <Svg viewBox="0 0 24 24" width={size} height={size}>
    <Path
      fill={color}
      d="M11 1.6H13L13.2 4.5C16 5.2 20 8 22.4 12L21.6 13.8C18 13.2 15 12.8 13.4 12.8L13.2 19.5H10.8L10.6 12.8C9 12.8 6 13.2 2.4 13.8L1.6 12C4 8 8 5.2 10.8 4.5Z"
    />
    <Path
      fill={color}
      d="M8.4 13.3a0.65 1.2 0 1 0 1.3 0a0.65 1.2 0 1 0 -1.3 0ZM9.9 13.3a0.65 1.2 0 1 0 1.3 0a0.65 1.2 0 1 0 -1.3 0ZM13 13.3a0.65 1.2 0 1 0 1.3 0a0.65 1.2 0 1 0 -1.3 0ZM14.4 13.3a0.65 1.2 0 1 0 1.3 0a0.65 1.2 0 1 0 -1.3 0Z"
    />
    <Path fill={color} d="M4.5 17.2L10.8 16.4V18.6L4.5 18.8Z M19.5 17.2L13.2 16.4V18.6L19.5 18.8Z" />
  </Svg>
);

// Northrop B-2 Spirit: pure flying wing with a kinked double-swept leading
// edge and a jagged serrated trailing edge, no separate fuselage or tail.
const B2Icon: FC<UnitIconProps> = ({
  size = 20,
  color = UNIT_ICON_DEFAULT_COLOR,
}) => (
  <Svg viewBox="0 0 24 24" width={size} height={size}>
    <Path
      fill={color}
      d="M12 1.8L17.6 9.3L22.2 14.8L17.2 14L15.2 16.3L13.5 14.5L12 16.5L10.5 14.5L8.8 16.3L6.8 14L1.8 14.8L6.4 9.3Z"
    />
  </Svg>
);

export const bomberIcons: Record<string, FC<UnitIconProps>> = {
  b52: B52Icon,
  h6: H6Icon,
  tu160: Tu160Icon,
  b2: B2Icon,
};
