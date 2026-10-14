import { useMemo, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { useColors } from '@/hooks/useColors';
import {
  COUNTRIES,
  type Country,
  getTerrainColor,
} from '@/constants/game';

type Props = {
  mode: 'political' | 'terrain';
  selectedId: string;
  playerId: string | null;
  heldIds: string[];
  allyIds: string[];
  hasCampaign: boolean;
  onSelect: (country: Country) => void;
  /** Overrides the built-in political/terrain colouring per country. */
  fillFor?: (id: string) => string;
  /** Extra SVG drawn above the countries, in map coordinates. */
  overlay?: ReactNode;
  /** Zooms the map to a region, as an SVG viewBox in the 1000×520 map space. */
  viewBox?: string;
};

export function WorldMap({
  mode,
  selectedId,
  playerId,
  heldIds,
  allyIds,
  hasCampaign,
  onSelect,
  fillFor,
  overlay,
  viewBox = '0 0 1000 520',
}: Props) {
  const colors = useColors();
  const palette = colors as typeof colors & Record<string, string>;
  const owned = useMemo(() => new Set(heldIds), [heldIds]);
  const allies = useMemo(() => new Set(allyIds), [allyIds]);
  /** Borders keep the same on-screen weight when zoomed in. */
  const strokeScale = Number(viewBox.split(' ')[2]) / 1000 || 1;

  return (
    <View style={[styles.wrap, { backgroundColor: colors.sea }]}>
      <Svg
        width="100%"
        height="100%"
        viewBox={viewBox}
        preserveAspectRatio="xMidYMid meet"
        accessibilityLabel="خريطة العالم السياسية"
      >
        {COUNTRIES.map((country) => {
          const isSelected = selectedId === country.id;
          const isOwned =
            hasCampaign &&
            (country.id === playerId || owned.has(country.id));
          const isAlly = hasCampaign && allies.has(country.id);
          const isAdjacent =
            hasCampaign &&
            !isOwned &&
            !isAlly &&
            heldIds.some((id) => country.neighbors.includes(id));

          let fill = colors.land;
          if (fillFor) {
            fill = fillFor(country.id);
          } else if (mode === 'terrain') {
            fill = getTerrainColor(country.id, palette);
          } else if (isOwned) {
            fill = colors.landPlayer;
          } else if (isAlly) {
            fill = colors.landAlly;
          } else if (isAdjacent) {
            fill = colors.landTarget;
          }
          if (isSelected) fill = colors.landSelected;

          return (
            <Path
              key={country.id}
              d={country.path}
              fill={fill}
              fillOpacity={isSelected ? 1 : 0.92}
              stroke={colors.mapStroke}
              strokeWidth={(isSelected ? 1.5 : 0.78) * strokeScale}
              onPress={() => onSelect(country)}
              accessibilityLabel={country.name}
            />
          );
        })}
        {overlay}
      </Svg>
      <View pointerEvents="none" style={styles.mapStamp}>
        <Text style={[styles.stampText, { color: colors.mutedForeground }]}>
          EARTH · 1:50M
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    aspectRatio: 1000 / 520,
    width: '100%',
    overflow: 'hidden',
    borderRadius: 17,
  },
  mapStamp: {
    position: 'absolute',
    bottom: 9,
    left: 11,
    paddingHorizontal: 7,
    paddingVertical: 4,
    backgroundColor: 'rgba(0, 0, 0, 0.6)',
    borderRadius: 5,
  },
  stampText: {
    fontSize: 8,
    letterSpacing: 1.3,
    fontWeight: '700',
  },
});
