import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useRef, type ReactNode } from 'react';
import { Animated, Platform, Pressable, StyleSheet, Text, TextInput, View, type ViewStyle } from 'react-native';
import Svg, { Circle, Defs, Ellipse, G, Line, Path, RadialGradient, Rect, Stop } from 'react-native-svg';
import type { Account, OnlineStats } from '@workspace/api-client-react';
import { isArabic, tr } from '@/engine';
import { Button, type IconName } from '@/components/campaign/ui';
import { count } from '@/components/campaign/format';

/**
 * The menus use one accent: brass, for what to press and what is selected. Everything else is
 * charcoal and ivory; green only ever means "live right now".
 */
export const BRASS = '#DDAE55';
const IVORY = '#E7E1D3';
const INK = '#ECEDEF';
const MUTED = '#8C8E96';
const FAINT = '#5E6068';
const LINE = '#26272B';
const LIVE = '#5BBE8A';

/**
 * On a phone the app root lays out right to left in Arabic (`direction: 'rtl'` in useLanguage),
 * so rows and alignment already mirror there. The web build has no such root, so these mirror a
 * row, and a column's alignment, on the web only; doing it on a phone too would flip twice.
 */
export const mirrorLayout = (): boolean => Platform.OS === 'web' && isArabic();
export const dirRow = (): ViewStyle => ({ flexDirection: mirrorLayout() ? 'row-reverse' : 'row' });
export const dirStart = (): ViewStyle => ({ alignItems: mirrorLayout() ? 'flex-end' : 'flex-start' });

function usePulse(on: boolean) {
  const value = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (!on) return;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(value, { toValue: 0.3, duration: 1000, useNativeDriver: Platform.OS !== 'web' }),
        Animated.timing(value, { toValue: 1, duration: 1000, useNativeDriver: Platform.OS !== 'web' }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [on, value]);
  return value;
}

/**
 * Real head-count from the server: commanders online and those inside a match right now.
 * Says so plainly when the server cannot be reached instead of claiming it is online.
 */
export function LiveCount({ stats, offline, center = false }: { stats: OnlineStats | null; offline: boolean; center?: boolean }) {
  const live = !!stats && !offline;
  const pulse = usePulse(live);
  const playing = stats?.playing ?? 0;
  return (
    <View
      style={[styles.live, dirRow(), center && styles.liveCenter]}
      accessibilityLabel={live
        ? tr(`${stats!.online} متصل الآن، ${playing} في مباريات`, `${stats!.online} online now, ${playing} in matches`)
        : undefined}
    >
      <Animated.View style={[styles.liveDot, { backgroundColor: live ? LIVE : offline ? '#C7584B' : FAINT, opacity: live ? pulse : 1 }]} />
      {live ? (
        <>
          <Text style={styles.liveNumber}>{count(stats!.online)}</Text>
          <Text style={styles.liveLabel}>{tr('متصل', 'online')}</Text>
          {playing ? (
            <>
              <View style={styles.liveSep} />
              <Text style={styles.liveNumber}>{count(playing)}</Text>
              <Text style={styles.liveLabel}>{tr('في مباريات', 'in matches')}</Text>
            </>
          ) : null}
        </>
      ) : (
        <Text style={styles.liveLabel}>{offline ? tr('الخادم غير متاح', 'Server unreachable') : tr('جارٍ الاتصال…', 'Connecting…')}</Text>
      )}
    </View>
  );
}

/** Who you are online: name (edited in place), points and rating. Asked once, not in every form. */
export function CommanderBar({ name, onName, nameError, points, account, boardOpen, onBoard }: {
  name: string; onName: (name: string) => void; nameError: boolean; points: number; account: Account | null;
  boardOpen: boolean; onBoard: () => void;
}) {
  const initial = name.trim().charAt(0).toUpperCase();
  return (
    <View style={[styles.commander, dirRow()]}>
      <View style={[styles.avatar, !!initial && styles.avatarNamed]}>
        {initial ? <Text style={styles.avatarText}>{initial}</Text> : <Ionicons name="person" size={18} color={FAINT} />}
      </View>
      <View style={[styles.commanderCopy, dirStart()]}>
        <Text style={styles.commanderLabel}>{tr('اسم القائد', 'Commander')}</Text>
        <TextInput
          value={name}
          onChangeText={onName}
          maxLength={24}
          placeholder={tr('اكتب اسمك هنا', 'Type your name')}
          placeholderTextColor={FAINT}
          autoCapitalize="none"
          textAlign={isArabic() ? 'right' : 'left'}
          style={[styles.commanderName, nameError && styles.commanderNameError]}
        />
      </View>
      <View style={[styles.stats, dirRow()]}>
        <View style={[styles.stat, dirRow()]} accessibilityLabel={tr(`${points} نقطة`, `${points} points`)}>
          <MaterialCommunityIcons name="diamond-stone" size={13} color={BRASS} />
          <Text style={styles.statText}>{count(points)}</Text>
        </View>
        <View style={styles.statSep} />
        <Pressable
          onPress={onBoard}
          accessibilityRole="button"
          accessibilityState={{ expanded: boardOpen }}
          accessibilityLabel={tr('ترتيب اللاعبين', 'Leaderboard')}
          hitSlop={6}
          style={({ pressed }) => [styles.stat, dirRow(), (pressed || boardOpen) && styles.statOn]}
        >
          <Ionicons name="trophy" size={12} color={BRASS} />
          <Text style={styles.statText}>{account ? count(account.rating) : '—'}</Text>
        </Pressable>
      </View>
    </View>
  );
}

type Action = { label: string; icon?: IconName; onPress: () => void; loading?: boolean; disabled?: boolean };
export type ModeArtKind = 'royale' | 'duel' | 'ai';

/**
 * One way to play: its emblem, what it is, what is happening in it right now, and the button
 * that starts it. All three share one look; the emblem and the words tell them apart.
 */
export function ModeTile({ kind, kicker, title, facts, live, liveOn, primary, secondary, children }: {
  kind: ModeArtKind; kicker: string; title: string; facts: string[]; live: string; liveOn: boolean;
  primary: Action; secondary?: Action; children?: ReactNode;
}) {
  return (
    <View style={styles.tile}>
      <LinearGradient colors={['#18191C', '#131416']} style={StyleSheet.absoluteFill} pointerEvents="none" />
      <View style={[styles.tileHead, dirRow()]}>
        <ModeArt kind={kind} />
        <View style={[styles.tileCopy, dirStart()]}>
          <Text style={styles.kicker}>{kicker}</Text>
          <Text style={styles.tileTitle} numberOfLines={2}>{title}</Text>
          <Text style={styles.facts}>{facts.join('  ·  ')}</Text>
        </View>
      </View>
      <View style={styles.rule} />
      <View style={[styles.tileLive, dirRow()]}>
        <View style={[styles.tileDot, { backgroundColor: liveOn ? LIVE : '#45474D' }]} />
        <Text style={[styles.tileLiveText, liveOn && styles.tileLiveOn]} numberOfLines={2}>{live}</Text>
      </View>
      <View style={[styles.tileActions, dirRow()]}>
        <Button
          label={primary.label}
          icon={primary.icon}
          loading={primary.loading}
          disabled={primary.disabled}
          tone="brass"
          haptic="impact"
          onPress={primary.onPress}
          style={styles.tilePrimary}
        />
        {secondary ? (
          <Button
            tone="secondary"
            label={secondary.label}
            icon={secondary.icon}
            disabled={secondary.disabled}
            onPress={secondary.onPress}
          />
        ) : null}
      </View>
      {children}
    </View>
  );
}

/**
 * Each mode's emblem, drawn in one hand: fine ivory lines, one brass focal point, on the same
 * dark plate, so the three read as a set.
 */
export function ModeArt({ kind, size = 64 }: { kind: ModeArtKind; size?: number }) {
  return (
    <View style={[styles.art, { width: size, height: size }]}>
      <Svg width={size} height={size} viewBox="0 0 64 64">
        <Defs>
          <RadialGradient id="plate" cx="50%" cy="45%" r="60%">
            <Stop offset="0" stopColor="#1E1F23" />
            <Stop offset="1" stopColor="#111215" />
          </RadialGradient>
        </Defs>
        <Rect width={64} height={64} fill="url(#plate)" />
        {kind === 'royale' ? <ZoneArt /> : kind === 'duel' ? <FrontArt /> : <GlobeArt />}
      </Svg>
    </View>
  );
}

/** Battle royale: forces from every side converging on a shrinking zone. */
function ZoneArt() {
  const arrows = Array.from({ length: 4 }, (_, i) => {
    const a = (i * Math.PI) / 2 - Math.PI / 2;
    const point = (r: number, side: number) => {
      const x = 32 + Math.cos(a) * r - Math.sin(a) * side;
      const y = 32 + Math.sin(a) * r + Math.cos(a) * side;
      return `${x.toFixed(2)} ${y.toFixed(2)}`;
    };
    return `M${point(23, -3)} L${point(19, 0)} L${point(23, 3)}`;
  });
  return (
    <G fill="none" strokeLinecap="round" strokeLinejoin="round">
      <Circle cx={32} cy={32} r={26} stroke={IVORY} strokeOpacity={0.22} strokeWidth={1} strokeDasharray="1.5 3" />
      <Circle cx={32} cy={32} r={12} stroke={BRASS} strokeWidth={1.5} fill={BRASS} fillOpacity={0.08} />
      {arrows.map((d) => (
        <Path key={d} d={d} stroke={IVORY} strokeOpacity={0.75} strokeWidth={1.6} />
      ))}
      {[45, 135, 225, 315].map((deg) => {
        const a = (deg * Math.PI) / 180;
        return <Circle key={deg} cx={32 + Math.cos(a) * 20} cy={32 + Math.sin(a) * 20} r={1.6} fill={IVORY} fillOpacity={0.45} stroke="none" />;
      })}
      <Path d="M32 28.5 L35.5 32 L32 35.5 L28.5 32 Z" fill={BRASS} stroke="none" />
    </G>
  );
}

/** One against one: two forces facing each other across a front line. */
function FrontArt() {
  return (
    <G fill="none" strokeLinecap="round" strokeLinejoin="round">
      <Line x1={32} y1={12} x2={32} y2={52} stroke={IVORY} strokeOpacity={0.28} strokeWidth={1} strokeDasharray="2 3" />
      <Path d="M12 22 L20 32 L12 42" stroke={BRASS} strokeOpacity={0.35} strokeWidth={2} />
      <Path d="M19 20 L28 32 L19 44" stroke={BRASS} strokeWidth={2.2} />
      <Path d="M52 22 L44 32 L52 42" stroke={IVORY} strokeOpacity={0.3} strokeWidth={2} />
      <Path d="M45 20 L36 32 L45 44" stroke={IVORY} strokeOpacity={0.85} strokeWidth={2.2} />
    </G>
  );
}

/** The world campaign: a globe with one line of advance, like the arcs on the title screen. */
function GlobeArt() {
  return (
    <G fill="none" strokeLinecap="round">
      <Circle cx={32} cy={32} r={22} stroke={IVORY} strokeOpacity={0.6} strokeWidth={1.2} />
      <Ellipse cx={32} cy={32} rx={22} ry={8} stroke={IVORY} strokeOpacity={0.22} strokeWidth={1} />
      <Ellipse cx={32} cy={32} rx={9} ry={22} stroke={IVORY} strokeOpacity={0.22} strokeWidth={1} />
      <Line x1={32} y1={10} x2={32} y2={54} stroke={IVORY} strokeOpacity={0.14} strokeWidth={1} />
      <Path d="M21 40 Q24 22 41 24" stroke={BRASS} strokeWidth={1.6} />
      <Circle cx={21} cy={40} r={2} fill={IVORY} stroke="none" />
      <Circle cx={41} cy={24} r={4} stroke={BRASS} strokeWidth={1.4} />
      <Circle cx={41} cy={24} r={1.4} fill={BRASS} stroke="none" />
    </G>
  );
}

/** Rank stripes: one, two or three chevrons, the way a uniform shows seniority. */
function Insignia({ level, on }: { level: 1 | 2 | 3; on: boolean }) {
  // Stripes 6 apart, centred whatever their number, clear of the edges.
  const top = (24 - (5 + (level - 1) * 6)) / 2;
  return (
    <Svg width={26} height={24} viewBox="0 0 26 24">
      {Array.from({ length: level }, (_, i) => (
        <Path
          key={i}
          d={`M5 ${top + i * 6 + 5} L13 ${top + i * 6} L21 ${top + i * 6 + 5}`}
          fill="none"
          stroke={on ? BRASS : '#5C5E65'}
          strokeWidth={2.4}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ))}
    </Svg>
  );
}

/**
 * One difficulty as a column of real numbers from the game rules, so the three can be compared
 * side by side instead of read as three paragraphs.
 */
export function DifficultyOption({ active, title, level, facts, recommended, onPress }: {
  active: boolean; title: string; level: 1 | 2 | 3;
  facts: { label: string; value: string }[]; recommended?: boolean; onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ selected: active }}
      accessibilityLabel={title}
      style={({ pressed }) => [styles.level, active && styles.levelOn, pressed && !active && styles.levelPressed]}
    >
      <View style={[styles.levelTop, dirRow()]}>
        <Insignia level={level} on={active} />
        {recommended ? <Text style={styles.levelTag}>{tr('موصى بها', 'Advised')}</Text> : null}
      </View>
      <Text style={[styles.levelTitle, !active && styles.levelTitleOff]}>{title}</Text>
      {facts.map((fact) => (
        <View key={fact.label} style={[styles.levelFact, dirStart()]}>
          {/* Figures keep left-to-right order ("×2"); the column puts them on the label's side. */}
          <Text style={[styles.levelValue, active && styles.levelValueOn]}>{fact.value}</Text>
          <Text style={styles.levelLabel} numberOfLines={2}>{fact.label}</Text>
        </View>
      ))}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  live: {
    alignItems: 'center',
    gap: 5,
    borderWidth: 1,
    borderColor: LINE,
    backgroundColor: 'rgba(18, 19, 21, 0.92)',
    borderRadius: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  liveCenter: { alignSelf: 'center' },
  liveDot: { width: 6, height: 6, borderRadius: 3, marginHorizontal: 2 },
  liveNumber: { color: INK, fontSize: 12, fontWeight: '800', fontVariant: ['tabular-nums'] },
  liveLabel: { color: MUTED, fontSize: 11, fontWeight: '600' },
  liveSep: { width: 1, height: 11, backgroundColor: '#3A3B40', marginHorizontal: 4 },

  commander: {
    alignItems: 'center',
    gap: 12,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: LINE,
    backgroundColor: '#131416',
  },
  avatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#1A1B1E',
    borderWidth: 1,
    borderColor: '#303136',
  },
  avatarNamed: { borderColor: BRASS, backgroundColor: '#1C1A15' },
  avatarText: { color: BRASS, fontSize: 17, fontWeight: '800' },
  commanderCopy: { flex: 1, gap: 1 },
  commanderLabel: { color: MUTED, fontSize: 10, fontWeight: '600' },
  commanderName: {
    alignSelf: 'stretch',
    color: INK,
    fontSize: 15,
    fontWeight: '700',
    paddingVertical: 3,
    paddingHorizontal: 0,
    borderBottomWidth: 1,
    borderColor: '#2E2F34',
  },
  commanderNameError: { borderColor: '#D9645A' },
  stats: { alignItems: 'center', gap: 2, borderRadius: 8, backgroundColor: '#1A1B1E', paddingHorizontal: 4, height: 32 },
  stat: { alignItems: 'center', gap: 5, paddingHorizontal: 7, height: 26, borderRadius: 6 },
  statOn: { backgroundColor: '#25262A' },
  statSep: { width: 1, height: 14, backgroundColor: '#34353A' },
  statText: { color: INK, fontSize: 12, fontWeight: '800', fontVariant: ['tabular-nums'] },

  tile: {
    borderRadius: 12,
    borderWidth: 1,
    borderColor: LINE,
    borderTopColor: '#323338',
    overflow: 'hidden',
    marginBottom: 12,
  },
  tileHead: { alignItems: 'center', gap: 14, paddingHorizontal: 14, paddingTop: 14 },
  art: { borderRadius: 10, borderWidth: 1, borderColor: '#2C2D32', overflow: 'hidden' },
  tileCopy: { flex: 1, gap: 2 },
  kicker: { color: MUTED, fontSize: 11, fontWeight: '700', textAlign: 'auto' },
  tileTitle: { color: INK, fontSize: 17, lineHeight: 24, fontWeight: '800', textAlign: 'auto' },
  facts: { color: '#A3A5AC', fontSize: 11, lineHeight: 17, textAlign: 'auto', marginTop: 1 },
  rule: { height: StyleSheet.hairlineWidth, backgroundColor: '#2C2D32', marginHorizontal: 14, marginTop: 14 },
  tileLive: { alignItems: 'center', gap: 8, paddingHorizontal: 14, paddingTop: 11 },
  tileDot: { width: 6, height: 6, borderRadius: 3 },
  tileLiveText: { flex: 1, color: MUTED, fontSize: 11, lineHeight: 17, fontWeight: '600', textAlign: 'auto' },
  tileLiveOn: { color: '#D3D4D8' },
  tileActions: { gap: 8, padding: 14, paddingTop: 11 },
  tilePrimary: { flex: 1 },

  level: {
    flex: 1,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: LINE,
    backgroundColor: '#141518',
    padding: 11,
    gap: 4,
  },
  levelOn: { borderColor: BRASS, backgroundColor: '#1A1814' },
  levelPressed: { backgroundColor: '#1A1B1F' },
  levelTop: { alignItems: 'center', justifyContent: 'space-between', minHeight: 26, marginBottom: 2 },
  levelTag: {
    color: '#A3A5AC',
    fontSize: 9,
    fontWeight: '700',
    borderWidth: 1,
    borderColor: '#38393E',
    borderRadius: 4,
    paddingHorizontal: 5,
    paddingVertical: 1,
    overflow: 'hidden',
  },
  levelTitle: { color: INK, fontSize: 15, fontWeight: '800', textAlign: 'auto', marginBottom: 2 },
  levelTitleOff: { color: '#B9BBC1' },
  levelFact: { borderTopWidth: StyleSheet.hairlineWidth, borderColor: '#34353A', paddingTop: 6, marginTop: 3 },
  levelValue: { color: '#B9BBC1', fontSize: 15, fontWeight: '800', fontVariant: ['tabular-nums'], writingDirection: 'ltr' },
  levelValueOn: { color: INK },
  levelLabel: { color: MUTED, fontSize: 9, lineHeight: 13, textAlign: 'auto' },
});
