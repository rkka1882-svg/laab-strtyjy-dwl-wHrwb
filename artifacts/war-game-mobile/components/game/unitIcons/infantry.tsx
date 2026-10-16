import type { FC } from 'react';
import { Svg, Path, Circle, Polygon, Rect } from 'react-native-svg';
import {
  UNIT_ICON_DEFAULT_COLOR,
  type UnitIconProps,
} from './common';

/**
 * Foot-soldier silhouettes, facing right. Every icon uses:
 *   - a head (bare, helmeted or bereted) above a torso-and-legs path,
 *   - the weapon as the signature: rifle, shoulder-fired launcher, or the mortar tube itself.
 * All coordinates hand-tuned on a 0 0 24 24 viewBox with ~1px margin.
 */

// Rifleman: standing soldier, rifle held across the chest at port arms.
const InfantryIcon: FC<UnitIconProps> = ({
  size = 20,
  color = UNIT_ICON_DEFAULT_COLOR,
}) => (
  <Svg viewBox="0 0 24 24" width={size} height={size}>
    <Circle fill={color} cx={10} cy={4.2} r={2.2} />
    <Path fill={color} d="M7.8 7H12.4L13.2 13L12.6 21.5H10.9L10.3 15L9.4 21.5H7.7L7.2 13Z" />
    <Path fill={color} d="M5.5 11.5L18.5 7.8L18.8 8.7L5.8 12.4Z" />
  </Svg>
);

// Heavy infantry: helmet and plate carrier, an RPG-style launcher on the shoulder.
const HeavyInfantryIcon: FC<UnitIconProps> = ({
  size = 20,
  color = UNIT_ICON_DEFAULT_COLOR,
}) => (
  <Svg viewBox="0 0 24 24" width={size} height={size}>
    <Path fill={color} d="M7.4 4.4Q7.4 1.6 10.2 1.6Q13 1.6 13 4.4Z" />
    <Circle fill={color} cx={10.2} cy={4.9} r={1.6} />
    <Path fill={color} d="M6.8 9.3H13.6L14.2 14L13.3 21.5H11.4L10.4 16L9.4 21.5H7.4L6.4 14Z" />
    <Rect fill={color} x={2.5} y={6.6} width={16.5} height={1.8} />
    <Polygon fill={color} points="19,6 22.4,7.5 19,9" />
  </Svg>
);

// Special forces: beret, kneeling firing position, rifle levelled at the target.
const CommandoIcon: FC<UnitIconProps> = ({
  size = 20,
  color = UNIT_ICON_DEFAULT_COLOR,
}) => (
  <Svg viewBox="0 0 24 24" width={size} height={size}>
    <Path fill={color} d="M6.2 5.4Q6.4 3.1 8.9 3.3L11.2 4.3Q11 5.1 10.5 5.4Z" />
    <Circle fill={color} cx={8.6} cy={6.6} r={1.9} />
    <Path fill={color} d="M6.4 9H10.6L12 13.6H16.8L17.4 16L15.9 21H14.1L14.7 16.6H10.4L8.6 21H6.6L7.5 15.2L5.9 13.2Z" />
    <Rect fill={color} x={8} y={10.3} width={13.6} height={1.1} />
  </Svg>
);

// Infantry mortar: tube at a steep angle on a bipod, square baseplate on the ground.
const MortarIcon: FC<UnitIconProps> = ({
  size = 20,
  color = UNIT_ICON_DEFAULT_COLOR,
}) => (
  <Svg viewBox="0 0 24 24" width={size} height={size}>
    <Rect fill={color} x={2.6} y={18.6} width={7.6} height={1.9} />
    <Path fill={color} d="M5.6 18.7L16.8 4.4L18.5 5.7L7.4 19.7Z" />
    <Path fill={color} d="M12.6 10.4L15.6 20H16.9L13.8 9.8ZM12.2 11L10 20H11.3L13.1 11.7Z" />
  </Svg>
);

export const infantryIcons: Record<string, FC<UnitIconProps>> = {
  infantry: InfantryIcon,
  heavyInfantry: HeavyInfantryIcon,
  commando: CommandoIcon,
  mortar: MortarIcon,
};
