import { useEffect, useRef } from 'react';
import { Animated, Easing, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Defs, LinearGradient, Path, RadialGradient, Rect, Stop } from 'react-native-svg';

const WORD = 'APEX';
const GOLD = '#E8C46A';
const GOLD_SOFT = 'rgba(232, 196, 106, 0.35)';
/** Peak draws in, letters rise one after another, a light sweeps the word, then it all fades. */
const PEAK_MS = 700;
const LETTER_GAP_MS = 110;
const LETTER_MS = 600;
const SWEEP_MS = 900;
const HOLD_MS = 650;
const FADE_MS = 550;

const NATIVE = Platform.OS !== 'web';

/**
 * Opening title: a golden peak (the "apex") rises over a dark vignette, the letters of APEX lift
 * into place with a slight stagger, a sheen passes across them and the tagline settles below.
 * The card then eases forward and fades into the app. A tap skips it.
 */
export function IntroTitle({ onDone }: { onDone: () => void }) {
  const fade = useRef(new Animated.Value(1)).current;
  const peak = useRef(new Animated.Value(0)).current;
  const letters = useRef(WORD.split('').map(() => new Animated.Value(0))).current;
  const sweep = useRef(new Animated.Value(0)).current;
  const tagline = useRef(new Animated.Value(0)).current;
  const finished = useRef(false);

  const finish = useRef(() => {
    if (finished.current) return;
    finished.current = true;
    Animated.timing(fade, { toValue: 0, duration: FADE_MS, easing: Easing.inOut(Easing.quad), useNativeDriver: NATIVE })
      .start(() => onDone());
  }).current;

  useEffect(() => {
    const ease = Easing.out(Easing.cubic);
    const show = Animated.sequence([
      Animated.delay(200),
      Animated.timing(peak, { toValue: 1, duration: PEAK_MS, easing: ease, useNativeDriver: NATIVE }),
      Animated.stagger(LETTER_GAP_MS, letters.map((v) =>
        Animated.timing(v, { toValue: 1, duration: LETTER_MS, easing: Easing.out(Easing.back(1.4)), useNativeDriver: NATIVE }))),
      Animated.parallel([
        Animated.timing(sweep, { toValue: 1, duration: SWEEP_MS, easing: Easing.inOut(Easing.quad), useNativeDriver: NATIVE }),
        Animated.timing(tagline, { toValue: 1, duration: 600, easing: ease, useNativeDriver: NATIVE }),
      ]),
      Animated.delay(HOLD_MS),
    ]);
    show.start(({ finished: done }) => { if (done) finish(); });
    return () => show.stop();
  }, [peak, letters, sweep, tagline, finish]);

  const zoomOut = fade.interpolate({ inputRange: [0, 1], outputRange: [1.08, 1] });

  return (
    <Animated.View style={[styles.card, { opacity: fade }]}>
      <Pressable style={StyleSheet.absoluteFill} onPress={finish} accessibilityLabel="Apex">
        {/* Deep vignette: a faint warm glow behind the title fading to black at the edges. */}
        <Svg style={StyleSheet.absoluteFill} width="100%" height="100%">
          <Defs>
            <RadialGradient id="glow" cx="50%" cy="48%" rx="60%" ry="55%">
              <Stop offset="0" stopColor="#1C1A14" stopOpacity="1" />
              <Stop offset="0.55" stopColor="#0A0A0C" stopOpacity="1" />
              <Stop offset="1" stopColor="#000000" stopOpacity="1" />
            </RadialGradient>
          </Defs>
          <Rect x="0" y="0" width="100%" height="100%" fill="url(#glow)" />
        </Svg>

        <Animated.View style={[styles.center, { transform: [{ scale: zoomOut }] }]}>
          <Animated.View style={{
            opacity: peak,
            transform: [{ translateY: peak.interpolate({ inputRange: [0, 1], outputRange: [18, 0] }) }],
          }}>
            <Svg width={72} height={40} viewBox="0 0 72 40">
              <Defs>
                <LinearGradient id="peak" x1="0" y1="0" x2="0" y2="1">
                  <Stop offset="0" stopColor="#FFE7A8" />
                  <Stop offset="1" stopColor={GOLD} stopOpacity="0.2" />
                </LinearGradient>
              </Defs>
              <Path d="M4 38 L36 4 L68 38" fill="none" stroke="url(#peak)" strokeWidth={3} strokeLinejoin="round" strokeLinecap="round" />
              <Path d="M22 38 L36 22 L50 38" fill="none" stroke={GOLD_SOFT} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
            </Svg>
          </Animated.View>

          <View style={styles.word}>
            {WORD.split('').map((letter, i) => (
              <Animated.Text
                key={letter + i}
                style={[styles.letter, {
                  opacity: letters[i],
                  transform: [
                    { translateY: letters[i].interpolate({ inputRange: [0, 1], outputRange: [26, 0] }) },
                    { scale: letters[i].interpolate({ inputRange: [0, 1], outputRange: [0.85, 1] }) },
                  ],
                }]}
              >
                {letter}
              </Animated.Text>
            ))}
            {/* A narrow band of light passes over the finished word. */}
            <Animated.View pointerEvents="none" style={[styles.sheen, {
              opacity: sweep.interpolate({ inputRange: [0, 0.15, 0.85, 1], outputRange: [0, 1, 1, 0] }),
              transform: [
                { translateX: sweep.interpolate({ inputRange: [0, 1], outputRange: [-170, 170] }) },
                { skewX: '-20deg' },
              ],
            }]} />
          </View>

          <Animated.View style={[styles.taglineRow, {
            opacity: tagline,
            transform: [{ translateY: tagline.interpolate({ inputRange: [0, 1], outputRange: [8, 0] }) }],
          }]}>
            <Animated.View style={[styles.rule, { transform: [{ scaleX: tagline }] }]} />
            <Text style={styles.tagline}>GLOBAL WAR STRATEGY</Text>
            <Animated.View style={[styles.rule, { transform: [{ scaleX: tagline }] }]} />
          </Animated.View>
        </Animated.View>
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  card: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: '#000000', zIndex: 100 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  // Always left-to-right (react-native-web rejects `direction`; the web layout is already LTR).
  word: {
    flexDirection: 'row', alignItems: 'center', marginTop: 10, paddingLeft: 16, overflow: 'hidden',
    ...(Platform.OS === 'web' ? {} : { direction: 'ltr' as const }),
  },
  letter: {
    color: '#F5F1E6',
    fontSize: 60,
    lineHeight: 72,
    fontWeight: '300',
    letterSpacing: 16,
    textShadowColor: 'rgba(232, 196, 106, 0.35)',
    textShadowOffset: { width: 0, height: 0 },
    textShadowRadius: 22,
  },
  sheen: {
    position: 'absolute', top: 0, bottom: 0, left: '50%', width: 34, marginLeft: -17,
    backgroundColor: 'rgba(255, 240, 200, 0.22)',
  },
  taglineRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 14 },
  rule: { width: 34, height: 1, backgroundColor: GOLD },
  tagline: { color: '#B9A882', fontSize: 10, fontWeight: '600', letterSpacing: 6 },
});
