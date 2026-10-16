import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Platform, Pressable, StyleSheet, Text, View } from 'react-native';

const WORD = 'APEX';
/** Pause before typing, time per letter, hold on the finished word, fade-out. */
const LEAD_MS = 350;
const TYPE_MS = 170;
const HOLD_MS = 900;
const FADE_MS = 450;

/**
 * Opening title: APEX is typed letter by letter behind a blinking cursor, a glowing rule opens
 * under it, then the whole card fades into the app. A tap skips it.
 */
export function IntroTitle({ onDone }: { onDone: () => void }) {
  const [typed, setTyped] = useState(0);
  const fade = useRef(new Animated.Value(1)).current;
  const cursor = useRef(new Animated.Value(1)).current;
  const rule = useRef(new Animated.Value(0)).current;
  const letters = useRef(WORD.split('').map(() => new Animated.Value(0))).current;
  const finished = useRef(false);

  const finish = useRef(() => {
    if (finished.current) return;
    finished.current = true;
    Animated.timing(fade, { toValue: 0, duration: FADE_MS, easing: Easing.out(Easing.quad), useNativeDriver: true })
      .start(() => onDone());
  }).current;

  useEffect(() => {
    const blink = Animated.loop(Animated.sequence([
      Animated.timing(cursor, { toValue: 0, duration: 260, useNativeDriver: true }),
      Animated.timing(cursor, { toValue: 1, duration: 260, useNativeDriver: true }),
    ]));
    blink.start();
    const timers = WORD.split('').map((_, i) => setTimeout(() => {
      setTyped(i + 1);
      Animated.timing(letters[i], { toValue: 1, duration: 220, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
    }, LEAD_MS + i * TYPE_MS));
    const typedAt = LEAD_MS + WORD.length * TYPE_MS;
    timers.push(setTimeout(() => {
      Animated.timing(rule, { toValue: 1, duration: 520, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
    }, typedAt));
    timers.push(setTimeout(finish, typedAt + HOLD_MS));
    return () => {
      blink.stop();
      timers.forEach(clearTimeout);
    };
  }, [cursor, letters, rule, finish]);

  return (
    <Animated.View style={[styles.card, { opacity: fade }]}>
      <Pressable style={styles.card} onPress={finish} accessibilityLabel="Apex">
        <View style={styles.center}>
          <View style={styles.word}>
            {WORD.slice(0, typed).split('').map((letter, i) => (
              <Animated.Text
                key={letter + i}
                style={[
                  styles.letter,
                  {
                    opacity: letters[i],
                    transform: [{ translateY: letters[i].interpolate({ inputRange: [0, 1], outputRange: [10, 0] }) }],
                  },
                ]}
              >
                {letter}
              </Animated.Text>
            ))}
            {/* The cursor follows the last typed letter, then stays blinking at the end. */}
            <Animated.View style={[styles.cursor, { opacity: cursor }]} />
          </View>
          <Animated.View style={[styles.rule, { opacity: rule, transform: [{ scaleX: rule }] }]} />
          <Animated.View style={{ opacity: rule }}>
            <Text style={styles.tagline}>GLOBAL WAR STRATEGY</Text>
          </Animated.View>
        </View>
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  card: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: '#000000', zIndex: 100 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  // Always left-to-right: the word is typed from A to X in both languages
  // (react-native-web rejects `direction`; the web layout is already left-to-right).
  word: { flexDirection: 'row', alignItems: 'center', height: 64, ...(Platform.OS === 'web' ? {} : { direction: 'ltr' as const }) },
  letter: {
    color: '#F2F2F3',
    fontSize: 54,
    lineHeight: 64,
    fontWeight: '800',
    letterSpacing: 14,
    textShadowColor: 'rgba(90, 169, 255, 0.55)',
    textShadowOffset: { width: 0, height: 0 },
    textShadowRadius: 18,
  },
  cursor: { width: 4, height: 46, marginLeft: 2, backgroundColor: '#5AA9FF', borderRadius: 1 },
  rule: { marginTop: 14, width: 200, height: 2, borderRadius: 1, backgroundColor: '#5AA9FF' },
  tagline: { marginTop: 12, color: '#8B93A1', fontSize: 11, fontWeight: '700', letterSpacing: 5 },
});
