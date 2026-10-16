import type { FC } from 'react';
import { Svg, Path, Polygon, Circle, Rect, Ellipse } from 'react-native-svg';
import {
  UNIT_ICON_DEFAULT_COLOR,
  type UnitIconProps,
} from './common';

/**
 * Top-view drone silhouettes (batch 2). Every icon uses:
 *   - a wing / rotor planform drawn as flat Path shapes,
 *   - a pusher prop or rotor discs as the distinguishing feature.
 * All coordinates hand-tuned on a 0 0 24 24 viewBox with ~1px margin.
 */

// Shahed-136: pure tailless delta planform with clipped, upswept wingtips and
// a pusher prop on a short rear fuselage boom.
const ShahedIcon: FC<UnitIconProps> = ({
  size = 20,
  color = UNIT_ICON_DEFAULT_COLOR,
}) => (
  <Svg viewBox="0 0 24 24" width={size} height={size}>
    <Path fill={color} d="M12 2.5 L19.8 18.2 L21.2 20 L12.9 16.9 L12 17.3 L11.1 16.9 L2.8 20 L4.2 18.2 Z" />
    <Rect fill={color} x={11.2} y={16.5} width={1.6} height={3} />
    <Ellipse fill={color} cx={12} cy={20.6} rx={2.3} ry={0.55} />
    <Circle fill={color} cx={12} cy={20.6} r={0.6} />
  </Svg>
);

// Generic local quadcopter: X-frame arms out to four rotor discs around a
// central hub body.
const DroneLocalIcon: FC<UnitIconProps> = ({
  size = 20,
  color = UNIT_ICON_DEFAULT_COLOR,
}) => (
  <Svg viewBox="0 0 24 24" width={size} height={size}>
    <Path
      fill={color}
      d="M2.5 4.5 A2 2 0 1 0 6.5 4.5 A2 2 0 1 0 2.5 4.5 Z M17.5 4.5 A2 2 0 1 0 21.5 4.5 A2 2 0 1 0 17.5 4.5 Z M2.5 19.5 A2 2 0 1 0 6.5 19.5 A2 2 0 1 0 2.5 19.5 Z M17.5 19.5 A2 2 0 1 0 21.5 19.5 A2 2 0 1 0 17.5 19.5 Z"
    />
    <Path
      fill={color}
      d="M10.4 10.4 L3.8 3.8 L5.6 2 L12 8.4 L18.4 2 L20.2 3.8 L13.6 10.4 L20.2 17 L18.4 18.8 L12 12.4 L5.6 18.8 L3.8 17 Z"
    />
    <Circle fill={color} cx={12} cy={11.4} r={2.4} />
  </Svg>
);

export const drone2Icons: Record<string, FC<UnitIconProps>> = {
  shahed: ShahedIcon,
  droneLocal: DroneLocalIcon,
};
