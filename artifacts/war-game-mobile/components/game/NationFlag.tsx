import { StyleSheet, Text, View } from 'react-native';
// Use the browser-safe core entry. The package's default Node entry dynamically
// requires every locale, which Metro cannot bundle in Expo Router's server render.
import { numericToAlpha2 } from 'i18n-iso-countries/index';

// Nation ids are ISO 3166-1 numeric codes; flags pair two regional-indicator letters.
const REGIONAL_INDICATOR_A = 0x1f1e6 - 65;

/** The nation's flag emoji, or null when the id is not an ISO numeric code. */
export function nationFlagEmoji(nationId: string): string | null {
  const alpha2 = numericToAlpha2(nationId);
  if (!alpha2) return null;
  return String.fromCodePoint(
    REGIONAL_INDICATOR_A + alpha2.charCodeAt(0),
    REGIONAL_INDICATOR_A + alpha2.charCodeAt(1),
  );
}

/** The nation's flag in a small rounded chip; renders nothing when there is no flag for the id. */
export function NationFlag({ nationId, size = 30, fontSize = 21, border }: {
  nationId: string;
  size?: number;
  fontSize?: number;
  border?: string;
}) {
  const emoji = nationFlagEmoji(nationId);
  if (!emoji) return null;
  return (
    <View style={[styles.box, { width: size, height: size, borderRadius: size / 3.2, borderColor: border ?? 'rgba(255,255,255,0.18)' }]}>
      <Text style={{ fontSize }}>{emoji}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(8, 12, 18, 0.55)',
    borderWidth: 1,
    overflow: 'hidden',
  },
});
