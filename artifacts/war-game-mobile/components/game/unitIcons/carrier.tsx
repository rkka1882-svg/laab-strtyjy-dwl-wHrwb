import type { FC } from 'react';
import { Svg, Path } from 'react-native-svg';
import {
  UNIT_ICON_DEFAULT_COLOR,
  type UnitIconProps,
} from './common';

/**
 * Side-view carrier / LHD silhouettes (bow to the left, starboard side shown).
 * Every icon uses:
 *   - a hull with a rounded lower bow/stern sitting at the waterline,
 *   - a long thin flight deck on top of the hull as the distinguishing feature
 *     (flat, full-length on LHDs, ski-jump wedge on the British/Spanish ships),
 *   - a starboard island block (+ mast) as the signature of each class.
 * All coordinates hand-tuned on a 0 0 24 24 viewBox with ~1px margin.
 */

// French Mistral LHD: boxy hull, full-length flat flight deck, tall boxy
// starboard island with a pole mast set aft of amidships.
const MistralIcon: FC<UnitIconProps> = ({
  size = 20,
  color = UNIT_ICON_DEFAULT_COLOR,
}) => (
  <Svg viewBox="0 0 24 24" width={size} height={size}>
    <Path fill={color} d="M2 9.7 L2.4 8.5 H21.6 L22 9.7 Z" />
    <Path fill={color} d="M3.2 9.7 H20.8 V16.3 Q20.8 18.8 18.3 18.8 H5.7 Q3.2 18.8 3.2 16.3 Z" />
    <Path fill={color} d="M14.5 8.5 V5.6 H15.6 V3 H16.9 V5.6 H18 V8.5 Z" />
  </Svg>
);

// Spanish Juan Carlos I LHD: ski-jump wedge rising at the bow, compact island
// with a mast mounted forward on the starboard side.
const JuanCarlosIcon: FC<UnitIconProps> = ({
  size = 20,
  color = UNIT_ICON_DEFAULT_COLOR,
}) => (
  <Svg viewBox="0 0 24 24" width={size} height={size}>
    <Path fill={color} d="M1.8 9.7 L1.8 7 L2.8 6.4 L5.4 8.5 H22 V9.7 Z" />
    <Path fill={color} d="M3.2 9.7 H20.8 V16.3 Q20.8 18.8 18.3 18.8 H5.7 Q3.2 18.8 3.2 16.3 Z" />
    <Path fill={color} d="M6 8.5 V5.8 H7 V3.6 H8.4 V5.8 H9.5 V8.5 Z" />
  </Svg>
);

// British Queen Elizabeth carrier: huge deck with a bow ski-jump and the
// class-signature pair of separate starboard islands (forward and aft).
const QueenElizabethIcon: FC<UnitIconProps> = ({
  size = 20,
  color = UNIT_ICON_DEFAULT_COLOR,
}) => (
  <Svg viewBox="0 0 24 24" width={size} height={size}>
    <Path fill={color} d="M1.6 9.7 L1.6 7.2 L2.6 6.6 L5.2 8.6 H22.2 V9.7 Z" />
    <Path fill={color} d="M2.8 9.7 H21.2 V16.4 Q21.2 19 18.6 19 H5.4 Q2.8 19 2.8 16.4 Z" />
    <Path fill={color} d="M7.5 8.6 V6 H8.3 V4 H9.2 V6 H10 V8.6 Z" />
    <Path fill={color} d="M14 8.6 V6 H16 V8.6 Z" />
  </Svg>
);

// Chinese Fujian CATOBAR carrier: flat straight bow deck with no ski-jump,
// compact island amidships topped by an integrated pyramidal mast.
const FujianIcon: FC<UnitIconProps> = ({
  size = 20,
  color = UNIT_ICON_DEFAULT_COLOR,
}) => (
  <Svg viewBox="0 0 24 24" width={size} height={size}>
    <Path fill={color} d="M1.8 9.7 L2.2 8.5 H21.8 L22.2 9.7 Z" />
    <Path fill={color} d="M3 9.7 H21 V16.5 Q21 19 18.5 19 H5.5 Q3 19 3 16.5 Z" />
    <Path fill={color} d="M11 8.5 V5.4 H11.8 V3.4 L12.7 2.6 L13.6 3.4 V5.4 H14.5 V8.5 Z" />
  </Svg>
);

// US Ford class carrier: the largest hull with a long flat-bow deck and a
// small starboard island set far aft carrying a dual-band mast.
const FordIcon: FC<UnitIconProps> = ({
  size = 20,
  color = UNIT_ICON_DEFAULT_COLOR,
}) => (
  <Svg viewBox="0 0 24 24" width={size} height={size}>
    <Path fill={color} d="M1.4 9.7 L1.8 8.5 H22.2 L22.6 9.7 Z" />
    <Path fill={color} d="M2.6 9.7 H21.4 V16.6 Q21.4 19.2 18.8 19.2 H5.2 Q2.6 19.2 2.6 16.6 Z" />
    <Path fill={color} d="M18 8.5 V6.2 H20.4 V8.5 Z" />
    <Path fill={color} d="M18.9 6.2 V3.8 H19.9 V6.2 Z" />
    <Path fill={color} d="M18.5 4.8 H20.3 V5.4 H18.5 Z" />
  </Svg>
);

// US Nimitz carrier: Ford-sized hull and flat deck, but a taller island set
// further forward with a lattice-style mast.
const NimitzIcon: FC<UnitIconProps> = ({
  size = 20,
  color = UNIT_ICON_DEFAULT_COLOR,
}) => (
  <Svg viewBox="0 0 24 24" width={size} height={size}>
    <Path fill={color} d="M1.4 9.7 L1.8 8.5 H22.2 L22.6 9.7 Z" />
    <Path fill={color} d="M2.6 9.7 H21.4 V16.6 Q21.4 19.2 18.8 19.2 H5.2 Q2.6 19.2 2.6 16.6 Z" />
    <Path fill={color} d="M14.6 8.5 V5.8 H17.2 V8.5 Z" />
    <Path fill={color} d="M15.4 5.8 V2.8 H16.4 V5.8 Z" />
  </Svg>
);

// US Wasp / America assault ship: long flat deck over a tall boxy hull with a
// large island amidships.
const WaspIcon: FC<UnitIconProps> = ({
  size = 20,
  color = UNIT_ICON_DEFAULT_COLOR,
}) => (
  <Svg viewBox="0 0 24 24" width={size} height={size}>
    <Path fill={color} d="M1.8 9.4 L2.2 8.2 H21.8 L22.2 9.4 Z" />
    <Path fill={color} d="M3 9.4 H21 V16.6 Q21 19.2 18.4 19.2 H5.6 Q3 19.2 3 16.6 Z" />
    <Path fill={color} d="M11 8.2 V5.2 H14.2 V8.2 Z" />
    <Path fill={color} d="M12.1 5.2 V2.8 H13.1 V5.2 Z" />
  </Svg>
);

// Japanese Izumo: slim flat-deck helicopter carrier with a long, low island.
const IzumoIcon: FC<UnitIconProps> = ({
  size = 20,
  color = UNIT_ICON_DEFAULT_COLOR,
}) => (
  <Svg viewBox="0 0 24 24" width={size} height={size}>
    <Path fill={color} d="M1.8 10 L2.2 8.9 H21.8 L22.2 10 Z" />
    <Path fill={color} d="M3.2 10 H20.8 V15.8 Q20.8 18 18.6 18 H5.4 Q3.2 18 3.2 15.8 Z" />
    <Path fill={color} d="M10 8.9 V6.6 H15.6 V8.9 Z" />
    <Path fill={color} d="M12.4 6.6 V4.4 H13.4 V6.6 Z" />
  </Svg>
);

// Italian Cavour: light carrier with a bow ski-jump and an island amidships.
const CavourIcon: FC<UnitIconProps> = ({
  size = 20,
  color = UNIT_ICON_DEFAULT_COLOR,
}) => (
  <Svg viewBox="0 0 24 24" width={size} height={size}>
    <Path fill={color} d="M1.8 9.8 L1.8 7.4 L2.8 6.9 L5.2 8.7 H22 V9.8 Z" />
    <Path fill={color} d="M3.2 9.8 H20.8 V16 Q20.8 18.4 18.4 18.4 H5.6 Q3.2 18.4 3.2 16 Z" />
    <Path fill={color} d="M11.5 8.7 V6.2 H14.5 V8.7 Z" />
    <Path fill={color} d="M12.5 6.2 V3.8 H13.5 V6.2 Z" />
  </Svg>
);

// Indian Vikramaditya: ski-jump carrier with a tall, stepped island.
const VikramadityaIcon: FC<UnitIconProps> = ({
  size = 20,
  color = UNIT_ICON_DEFAULT_COLOR,
}) => (
  <Svg viewBox="0 0 24 24" width={size} height={size}>
    <Path fill={color} d="M1.6 9.7 L1.6 7 L2.6 6.4 L5.4 8.5 H22.2 V9.7 Z" />
    <Path fill={color} d="M2.8 9.7 H21.2 V16.4 Q21.2 19 18.6 19 H5.4 Q2.8 19 2.8 16.4 Z" />
    <Path fill={color} d="M13 8.5 V5.6 H17 V8.5 Z" />
    <Path fill={color} d="M14 5.6 V3.4 H16 V5.6 Z" />
  </Svg>
);

// French Charles de Gaulle: flat-deck nuclear carrier with its island set
// well forward on the starboard side.
const CharlesDeGaulleIcon: FC<UnitIconProps> = ({
  size = 20,
  color = UNIT_ICON_DEFAULT_COLOR,
}) => (
  <Svg viewBox="0 0 24 24" width={size} height={size}>
    <Path fill={color} d="M1.6 9.7 L2 8.5 H22 L22.4 9.7 Z" />
    <Path fill={color} d="M2.8 9.7 H21.2 V16.4 Q21.2 19 18.6 19 H5.4 Q2.8 19 2.8 16.4 Z" />
    <Path fill={color} d="M7 8.5 V5.8 H9.8 V8.5 Z" />
    <Path fill={color} d="M7.9 5.8 V3.2 H8.9 V5.8 Z" />
  </Svg>
);

// Russian Kuznetsov / Chinese Liaoning: ski-jump bow and a massive island
// set aft of amidships.
const KuznetsovIcon: FC<UnitIconProps> = ({
  size = 20,
  color = UNIT_ICON_DEFAULT_COLOR,
}) => (
  <Svg viewBox="0 0 24 24" width={size} height={size}>
    <Path fill={color} d="M1.6 9.7 L1.6 6.8 L2.6 6.2 L5.6 8.5 H22.2 V9.7 Z" />
    <Path fill={color} d="M2.8 9.7 H21.2 V16.4 Q21.2 19 18.6 19 H5.4 Q2.8 19 2.8 16.4 Z" />
    <Path fill={color} d="M14.2 8.5 V5 H18.4 V8.5 Z" />
    <Path fill={color} d="M15.6 5 V2.6 H16.8 V5 Z" />
  </Svg>
);

export const carrierIcons: Record<string, FC<UnitIconProps>> = {
  mistral: MistralIcon,
  juanCarlos: JuanCarlosIcon,
  queenElizabeth: QueenElizabethIcon,
  fujian: FujianIcon,
  ford: FordIcon,
  nimitz: NimitzIcon,
  wasp: WaspIcon,
  izumo: IzumoIcon,
  cavour: CavourIcon,
  vikramaditya: VikramadityaIcon,
  charlesDeGaulle: CharlesDeGaulleIcon,
  kuznetsov: KuznetsovIcon,
};
