import type { FC } from 'react';
import { Svg, Path, Circle, Rect } from 'react-native-svg';
import {
  UNIT_ICON_DEFAULT_COLOR,
  type UnitIconProps,
} from './common';

/**
 * Side-view towed field howitzer silhouettes (M198 style). Every icon uses:
 *   - two tandem road wheels on a shared axle,
 *   - split trails fanning out behind the carriage,
 *   - a short breech block with a long, elevated barrel as the signature.
 * All coordinates hand-tuned on a 0 0 24 24 viewBox with ~1px margin.
 */

// Towed field howitzer (M198 style): long elevated barrel, two tandem wheels,
// split trails spread in an A behind the carriage.
const ArtilleryIcon: FC<UnitIconProps> = ({
  size = 20,
  color = UNIT_ICON_DEFAULT_COLOR,
}) => (
  <Svg viewBox="0 0 24 24" width={size} height={size}>
    <Path
      fill={color}
      d="M10.4 16L2.2 20.9L2.8 21.9L10.9 17ZM11.2 16.6L15.2 21.2L16.2 20.5L11.9 15.9Z"
    />
    <Rect fill={color} x={9.8} y={12.4} width={2.4} height={1.9} />
    <Path fill={color} d="M10.9 12.3L11.5 12.9L18.3 5.3L17.7 4.7Z" />
    <Circle fill={color} cx={7.6} cy={17.2} r={2.3} />
    <Circle fill={color} cx={13.2} cy={17.2} r={2.3} />
  </Svg>
);

export const artilleryIcons: Record<string, FC<UnitIconProps>> = {
  artillery: ArtilleryIcon,
};
