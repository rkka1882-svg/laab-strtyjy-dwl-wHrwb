import type { FC } from 'react';
import { Svg, Path, Polygon, Rect } from 'react-native-svg';
import {
  UNIT_ICON_DEFAULT_COLOR,
  type UnitIconProps,
} from './common';

/**
 * Side-view surface-to-air missile system silhouettes. Every icon uses:
 *   - wheels / a trailer bed at the bottom,
 *   - the distinguishing feature on top: a single tapered missile on an
 *     elevated rail (SA-2), an elevated box of canisters (Patriot), or a
 *     bank of upright launch tubes on a TEL truck (S-400 / HQ-9).
 * All coordinates hand-tuned on a 0 0 24 24 viewBox with ~1px margin.
 */

// SA-2 Guideline: single long tapered missile with delta fins riding a
// rail launcher tilted at ~45 degrees on a two-wheel trailer.
const SamOldIcon: FC<UnitIconProps> = ({
  size = 20,
  color = UNIT_ICON_DEFAULT_COLOR,
}) => (
  <Svg viewBox="0 0 24 24" width={size} height={size}>
    <Path fill={color} d="M6.15 17.15 L17.45 5.85 L18.02 6.42 L6.72 17.72 Z" />
    <Path fill={color} d="M18.4 5.7 L8.95 15.85 L7.96 16.14 L8.25 15.15 Z" />
    <Path
      fill={color}
      d="M8.95 15.85 L8.25 15.15 L10 16.9 Z M8.95 15.85 L8.25 15.15 L7.19 14.09 Z"
    />
    <Path
      fill={color}
      d="M5.45 18.4 a1.15 1.15 0 1 0 2.3 0 a1.15 1.15 0 1 0 -2.3 0 M7.45 18.4 a1.15 1.15 0 1 0 2.3 0 a1.15 1.15 0 1 0 -2.3 0"
    />
  </Svg>
);

// MIM-104 Patriot: boxy trailer with a single large rectangular canister
// cluster elevated ~45 degrees, ribbed into segments along its length.
const PatriotIcon: FC<UnitIconProps> = ({
  size = 20,
  color = UNIT_ICON_DEFAULT_COLOR,
}) => (
  <Svg viewBox="0 0 24 24" width={size} height={size}>
    <Rect fill={color} x={5.5} y={16.3} width={8.5} height={1.6} />
    <Polygon
      fill={color}
      points="6.58,14.58 17.58,3.58 19.42,5.42 8.42,16.42"
    />
    <Path
      fill={color}
      d="M10.61 12.18 L12.66 14.23 L12.83 14.06 L10.78 12.01 Z M13.36 9.43 L15.41 11.48 L15.58 11.31 L13.53 9.26 Z M16.11 6.68 L18.16 8.73 L18.33 8.56 L16.28 6.51 Z"
    />
    <Path
      fill={color}
      d="M5.8 18.6 a1.2 1.2 0 1 0 2.4 0 a1.2 1.2 0 1 0 -2.4 0 M10.8 18.6 a1.2 1.2 0 1 0 2.4 0 a1.2 1.2 0 1 0 -2.4 0"
    />
  </Svg>
);

// S-400 Triumf: heavy TEL truck with a boxy cab and four large upright
// rectangular launch tubes standing vertically behind it.
const S400Icon: FC<UnitIconProps> = ({
  size = 20,
  color = UNIT_ICON_DEFAULT_COLOR,
}) => (
  <Svg viewBox="0 0 24 24" width={size} height={size}>
    <Path fill={color} d="M3.5 15.5 V10 L4.5 9.2 H7.5 L8.5 10 V15.5 Z" />
    <Rect fill={color} x={3} y={15.5} width={18.5} height={1.8} />
    <Path
      fill={color}
      d="M9.8 15.5 V5.5 A1.3 1.3 0 0 1 12.4 5.5 V15.5 Z M12.7 15.5 V5.5 A1.3 1.3 0 0 1 15.3 5.5 V15.5 Z M15.6 15.5 V5.5 A1.3 1.3 0 0 1 18.2 5.5 V15.5 Z M18.5 15.5 V5.5 A1.3 1.3 0 0 1 21.1 5.5 V15.5 Z"
    />
    <Path
      fill={color}
      d="M5.6 18.9 a1.4 1.4 0 1 0 2.8 0 a1.4 1.4 0 1 0 -2.8 0 M16.1 18.9 a1.4 1.4 0 1 0 2.8 0 a1.4 1.4 0 1 0 -2.8 0"
    />
  </Svg>
);

// Chinese HQ-9: TEL truck with a rounded cab and four launch tubes tilted
// slightly aft, distinguishing it from the S-400's straight vertical bank.
const Hq9Icon: FC<UnitIconProps> = ({
  size = 20,
  color = UNIT_ICON_DEFAULT_COLOR,
}) => (
  <Svg viewBox="0 0 24 24" width={size} height={size}>
    <Path fill={color} d="M3.5 15.5 V11 A2.5 2.4 0 0 1 8.5 11 V15.5 Z" />
    <Rect fill={color} x={3} y={15.5} width={18.5} height={1.8} />
    <Path
      fill={color}
      d="M10 15.5 L10.8 5 A1.2 1.2 0 0 1 14 5 L13.2 15.5 Z M12.8 15.5 L13.6 5 A1.2 1.2 0 0 1 16.8 5 L16 15.5 Z M15.6 15.5 L16.4 5 A1.2 1.2 0 0 1 19.6 5 L18.8 15.5 Z M18.4 15.5 L19.2 5 A1.2 1.2 0 0 1 22.4 5 L21.6 15.5 Z"
    />
    <Path
      fill={color}
      d="M5.4 18.9 a1.4 1.4 0 1 0 2.8 0 a1.4 1.4 0 1 0 -2.8 0 M16.4 18.9 a1.4 1.4 0 1 0 2.8 0 a1.4 1.4 0 1 0 -2.8 0"
    />
  </Svg>
);

export const airDefenseIcons: Record<string, FC<UnitIconProps>> = {
  samOld: SamOldIcon,
  patriot: PatriotIcon,
  s400: S400Icon,
  hq9: Hq9Icon,
};
