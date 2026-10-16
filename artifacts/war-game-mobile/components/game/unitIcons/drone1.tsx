import type { FC } from 'react';
import { Svg, Path, Polygon, Circle, Rect, Ellipse } from 'react-native-svg';
import {
  UNIT_ICON_DEFAULT_COLOR,
  type UnitIconProps,
} from './common';

/**
 * Top-view propeller-pusher UAV silhouettes. Every icon uses:
 *   - a slim nose-up fuselage,
 *   - a straight/tapered wing bar across the middle,
 *   - an inverted-V or V tail reaching back to a rear pusher-prop hub.
 * All coordinates hand-tuned on a 0 0 24 24 viewBox with ~1px margin.
 */

// Bayraktar TB2: slim fuselage, straight wing, inverted-V tail, rear prop hub.
const Tb2Icon: FC<UnitIconProps> = ({
  size = 20,
  color = UNIT_ICON_DEFAULT_COLOR,
}) => (
  <Svg viewBox="0 0 24 24" width={size} height={size}>
    <Path fill={color} d="M2 10.2H22L21.3 12.8H2.7Z" />
    <Rect fill={color} x={11.3} y={2.2} width={1.4} height={15.3} />
    <Path fill={color} d="M12 21.4L6.6 14.4L8.6 13.9L12 18.3L15.4 13.9L17.4 14.4Z" />
    <Circle fill={color} cx={12} cy={21} r={1.05} />
  </Svg>
);

// Bayraktar Akinci: bigger airframe, bulged nose, wingtip winglets, inverted-V tail.
const AkinciIcon: FC<UnitIconProps> = ({
  size = 20,
  color = UNIT_ICON_DEFAULT_COLOR,
}) => (
  <Svg viewBox="0 0 24 24" width={size} height={size}>
    <Path
      fill={color}
      d="M2.4 10H21.6L21 13.2H3ZM2.4 10L1.2 8.4H3L3.6 10ZM20.4 10L21 8.4H22.8L21.6 10Z"
    />
    <Ellipse fill={color} cx={12} cy={4} rx={1.7} ry={2.2} />
    <Rect fill={color} x={11.2} y={5} width={1.6} height={13} />
    <Path fill={color} d="M12 21.6L5.4 14.2L7.8 13.6L12 18.7L16.2 13.6L18.6 14.2Z" />
    <Circle fill={color} cx={12} cy={21.2} r={1.1} />
  </Svg>
);

// General Atomics MQ-9 Reaper: nose sensor ball, tapered wing, V-tail, rear prop hub.
const Mq9Icon: FC<UnitIconProps> = ({
  size = 20,
  color = UNIT_ICON_DEFAULT_COLOR,
}) => (
  <Svg viewBox="0 0 24 24" width={size} height={size}>
    <Path fill={color} d="M2.2 9.8H21.8L20.6 13H3.4Z" />
    <Rect fill={color} x={11.4} y={2} width={1.2} height={16} />
    <Circle fill={color} cx={12} cy={3.2} r={1.4} />
    <Path fill={color} d="M11.4 17L5 21.3L6.6 22.4L12 19.3L17.4 22.4L19 21.3L12.6 17Z" />
    <Circle fill={color} cx={12} cy={18.2} r={1} />
  </Svg>
);

// CAIG Wing Loong I: bulbous nose, straight wing with winglets, V-tail, rear prop hub.
const WingLoongIcon: FC<UnitIconProps> = ({
  size = 20,
  color = UNIT_ICON_DEFAULT_COLOR,
}) => (
  <Svg viewBox="0 0 24 24" width={size} height={size}>
    <Path
      fill={color}
      d="M2 10H22V12.8H2ZM2 10L1.2 8.6H2.8L3.4 10ZM20.6 10L21.2 8.6H22.8L22 10Z"
    />
    <Ellipse fill={color} cx={12} cy={4.6} rx={1.8} ry={2.6} />
    <Rect fill={color} x={11.2} y={6} width={1.6} height={12} />
    <Path fill={color} d="M11.3 17.2L5.2 21.2L6.9 22.3L12 19.6L17.1 22.3L18.8 21.2L12.7 17.2Z" />
    <Circle fill={color} cx={12} cy={18.2} r={1} />
  </Svg>
);

export const drone1Icons: Record<string, FC<UnitIconProps>> = {
  tb2: Tb2Icon,
  akinci: AkinciIcon,
  mq9: Mq9Icon,
  wingLoong: WingLoongIcon,
};
