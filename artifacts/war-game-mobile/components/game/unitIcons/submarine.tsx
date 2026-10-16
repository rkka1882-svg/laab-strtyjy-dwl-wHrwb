import type { FC } from 'react';
import { Svg, Path, Polygon, Circle, Rect, Ellipse } from 'react-native-svg';
import {
  UNIT_ICON_DEFAULT_COLOR,
  type UnitIconProps,
} from './common';

/**
 * Side-view attack submarine silhouettes, bows pointing right. Every icon uses:
 *   - a teardrop/cylindrical hull path (rounded or pointed bow, tapered tail),
 *   - a sail shape on the hull top as the main distinguishing feature,
 *   - small extras (ducted-prop shroud, stepped sail, sail planes, stern fin).
 * All coordinates hand-tuned on a 0 0 24 24 viewBox with ~1px margin.
 */

// Russian Kilo class: fat teardrop hull, short squat sail, ducted-prop shroud at the tail.
const KiloIcon: FC<UnitIconProps> = ({
  size = 20,
  color = UNIT_ICON_DEFAULT_COLOR,
}) => (
  <Svg viewBox="0 0 24 24" width={size} height={size}>
    <Path fill={color} d="M3 13C3 10.6 5.5 9.4 8.5 9.3L15.5 9.3C19.5 9.3 22 10.6 22.6 13C22 15.4 19.5 16.7 15.5 16.7L8.5 16.7C5.5 16.6 3 15.4 3 13Z" />
    <Path fill={color} d="M9.5 9.3L10.1 6.3H13.7L14.3 9.3Z" />
    <Ellipse fill={color} cx={2.7} cy={13} rx={1.2} ry={1.8} />
  </Svg>
);

// Chinese Type 039 Song/Yuan: blunter bow, sail with a stepped leading edge, small stern fin.
const Type039Icon: FC<UnitIconProps> = ({
  size = 20,
  color = UNIT_ICON_DEFAULT_COLOR,
}) => (
  <Svg viewBox="0 0 24 24" width={size} height={size}>
    <Path fill={color} d="M3.5 13C3.5 10.9 5.8 9.6 9 9.5L15 9.5C19 9.5 21.3 10.9 21.7 13C21.3 15.1 19 16.5 15 16.5L9 16.5C5.8 16.4 3.5 15.1 3.5 13Z" />
    <Path fill={color} d="M8.8 9.5L8.8 7.6L10.3 7.6L10.3 6.4H13.9L14.6 9.5Z" />
    <Polygon fill={color} points="5.2,16.2 6.8,16.2 6.2,18.4" />
  </Svg>
);

// German Type 214: sleek fine-lined teardrop, dive planes mounted on the sail.
const Type214Icon: FC<UnitIconProps> = ({
  size = 20,
  color = UNIT_ICON_DEFAULT_COLOR,
}) => (
  <Svg viewBox="0 0 24 24" width={size} height={size}>
    <Path fill={color} d="M2.6 13C2.6 11 5.5 9.8 9 9.7L14 9.7C18.5 9.7 21.5 11 22.4 13C21.5 15 18.5 16.3 14 16.3L9 16.3C5.5 16.2 2.6 15 2.6 13Z" />
    <Path fill={color} d="M10 9.7L10.5 6.4H13.3L13.9 9.7Z" />
    <Rect fill={color} x={13} y={7.7} width={3.6} height={0.8} />
    <Rect fill={color} x={8.2} y={7.7} width={2.2} height={0.8} />
  </Svg>
);

// French/Spanish Scorpene: compact hull with a rounded bow, small sail, X-stern hint.
const ScorpeneIcon: FC<UnitIconProps> = ({
  size = 20,
  color = UNIT_ICON_DEFAULT_COLOR,
}) => (
  <Svg viewBox="0 0 24 24" width={size} height={size}>
    <Path fill={color} d="M4 13C4 10.8 6.5 9.7 10 9.6L14 9.6C17.5 9.6 19.8 10.9 20.1 13C19.8 15.1 17.5 16.4 14 16.4L10 16.4C6.5 16.3 4 15.2 4 13Z" />
    <Path fill={color} d="M10.3 9.6L10.8 7H13L13.5 9.6Z" />
    <Polygon fill={color} points="5.2,16 6.8,16 6.2,18.2" />
  </Svg>
);

// Russian Yasen: very long low hull with a long, streamlined sail blended into the bow curve.
const YasenIcon: FC<UnitIconProps> = ({
  size = 20,
  color = UNIT_ICON_DEFAULT_COLOR,
}) => (
  <Svg viewBox="0 0 24 24" width={size} height={size}>
    <Path fill={color} d="M1.8 13C1.8 11.2 4.5 10.2 8.5 10.1L16 10.1C19.8 10.1 22 11.2 22.4 13C22 14.8 19.8 15.9 16 15.9L8.5 15.9C4.5 15.8 1.8 14.8 1.8 13Z" />
    <Path fill={color} d="M9.8 10.1C10.8 8.4 13.5 8 15.2 8.3L16.6 10.1Z" />
  </Svg>
);

// US Virginia class: long hull, tall sail with bow planes mounted on the sail's leading edge.
const VirginiaIcon: FC<UnitIconProps> = ({
  size = 20,
  color = UNIT_ICON_DEFAULT_COLOR,
}) => (
  <Svg viewBox="0 0 24 24" width={size} height={size}>
    <Path fill={color} d="M2.2 13C2.2 11.1 5 10 8.8 9.9L15.5 9.9C19.3 9.9 21.8 11 22.3 13C21.8 15 19.3 16.1 15.5 16.1L8.8 16.1C5 16 2.2 14.9 2.2 13Z" />
    <Path fill={color} d="M10.3 9.9L10.8 6.5H13.9L14.5 9.9Z" />
    <Rect fill={color} x={13.9} y={7.9} width={3.7} height={0.8} />
  </Svg>
);

export const submarineIcons: Record<string, FC<UnitIconProps>> = {
  kilo: KiloIcon,
  type039: Type039Icon,
  type214: Type214Icon,
  scorpene: ScorpeneIcon,
  yasen: YasenIcon,
  virginia: VirginiaIcon,
};
