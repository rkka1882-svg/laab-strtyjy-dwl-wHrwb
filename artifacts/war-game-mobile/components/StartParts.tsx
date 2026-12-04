import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useRef, type ReactNode } from 'react';
import { Animated, Platform, Pressable, StyleSheet, Text, TextInput, View, type ViewStyle } from 'react-native';
import Svg, { Circle, G, Line, Path, Rect } from 'react-native-svg';
import type { Account, OnlineStats } from '@workspace/api-client-react';
import { isArabic, tr } from '@/engine';
import { Button, skinFor, type IconName } from '@/components/campaign/ui';
import { count } from '@/components/campaign/format';

/** One colour per way to play, used by its artwork, its facts and its button. */
export const MODE_ACCENTS = { royale: '#4FB286', duel: '#D9574A', ai: '#5B8DEF' } as const;
export type ModeArtKind = keyof typeof MODE_ACCENTS;

const GOLD = '#DDAE55';
const INK = '#ECEDEF';
const MUTED = '#8C8E96';
const LINE = '#2A2B2F';

/**
 * The app lays out left to right in both languages (only text runs right to left), so these
 * mirror a row, and a column's alignment, for Arabic readers.
 */
export const dirRow = (): ViewStyle => ({ flexDirection: isArabic() ? 'row-reverse' : 'row' });
export const dirStart = (): ViewStyle => ({ alignItems: isArabic() ? 'flex-end' : 'flex-start' });

function usePulse(on: boolean) {
  const value = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (!on) return;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(value, { toValue: 0.25, duration: 900, useNativeDriver: Platform.OS !== 'web' }),
        Animated.timing(value, { toValue: 1, duration: 900, useNativeDriver: Platform.OS !== 'web' }),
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
      <Animated.View style={[styles.liveDot, { backgroundColor: live ? '#4FD18B' : offline ? '#D9574A' : MUTED, opacity: live ? pulse : 1 }]} />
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
  const initial = name.trim().charAt(0).toUpperCase() || '?';
  return (
    <View style={[styles.commander, dirRow()]}>
      <View style={styles.avatar}>
        <Text style={styles.avatarText}>{initial}</Text>
      </View>
      <View style={[styles.commanderCopy, dirStart()]}>
        <Text style={styles.commanderLabel}>{tr('اسم القائد', 'Commander')}</Text>
        <TextInput
          value={name}
          onChangeText={onName}
          maxLength={24}
          placeholder={tr('اكتب اسمك هنا', 'Type your name')}
          placeholderTextColor="#5E6068"
          autoCapitalize="none"
          textAlign={isArabic() ? 'right' : 'left'}
          style={[styles.commanderName, nameError && styles.commanderNameError]}
        />
      </View>
      <View style={[styles.wallet, dirRow()]} accessibilityLabel={tr(`${points} نقطة`, `${points} points`)}>
        <MaterialCommunityIcons name="diamond-stone" size={14} color={GOLD} />
        <Text style={styles.walletText}>{count(points)}</Text>
      </View>
      <Pressable
        onPress={onBoard}
        accessibilityRole="button"
        accessibilityState={{ expanded: boardOpen }}
        accessibilityLabel={tr('ترتيب اللاعبين', 'Leaderboard')}
        style={({ pressed }) => [styles.wallet, dirRow(), boardOpen && styles.walletOn, pressed && styles.walletPressed]}
      >
        <Ionicons name="trophy" size={13} color={GOLD} />
        <Text style={styles.walletText}>{account ? count(account.rating) : '—'}</Text>
      </Pressable>
    </View>
  );
}

type Action = { label: string; icon?: IconName; onPress: () => void; loading?: boolean; disabled?: boolean };

/**
 * One way to play: its own artwork, what it is in three facts, what is happening in it right now,
 * and the button that starts it. Nothing is hidden behind a tap.
 */
export function ModeTile({ kind, kicker, title, facts, live, liveOn, primary, secondary, children }: {
  kind: ModeArtKind; kicker: string; title: string; facts: string[]; live: string; liveOn: boolean;
  primary: Action; secondary?: Action; children?: ReactNode;
}) {
  const accent = MODE_ACCENTS[kind];
  return (
    <View style={styles.tile}>
      <LinearGradient
        colors={[`${accent}26`, `${accent}05`, 'transparent']}
        locations={[0, 0.55, 1]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={StyleSheet.absoluteFill}
        pointerEvents="none"
      />
      <View style={[styles.tileHead, dirRow()]}>
        <ModeArt kind={kind} />
        <View style={[styles.tileCopy, dirStart()]}>
          <Text style={[styles.kicker, { color: accent }]}>{kicker}</Text>
          <Text style={styles.tileTitle} numberOfLines={2}>{title}</Text>
          <View style={[styles.facts, dirRow()]}>
            {facts.map((fact) => (
              <Text key={fact} style={styles.fact}>{fact}</Text>
            ))}
          </View>
        </View>
      </View>
      <View style={[styles.tileLive, dirRow()]}>
        <View style={[styles.tileDot, { backgroundColor: liveOn ? accent : '#4A4C53' }]} />
        <Text style={[styles.tileLiveText, liveOn && { color: INK }]} numberOfLines={2}>{live}</Text>
      </View>
      <View style={[styles.tileActions, dirRow()]}>
        <Button
          label={primary.label}
          icon={primary.icon}
          loading={primary.loading}
          disabled={primary.disabled}
          skin={skinFor(accent)}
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

/** Small drawn emblem for each mode, instead of a stock icon in a tinted square. */
export function ModeArt({ kind, size = 76 }: { kind: ModeArtKind; size?: number }) {
  const accent = MODE_ACCENTS[kind];
  return (
    <View style={[styles.art, { width: size, height: size, borderColor: `${accent}55` }]}>
      <Svg width={size} height={size} viewBox="0 0 76 76">
        {kind === 'royale' ? <RoyaleArt accent={accent} /> : kind === 'duel' ? <DuelArt accent={accent} /> : <RadarArt accent={accent} />}
      </Svg>
    </View>
  );
}

/** A closing zone with commanders scattered inside it. */
function RoyaleArt({ accent }: { accent: string }) {
  const colours = [accent, '#D9574A', '#5B8DEF', GOLD, '#C9CCD2'];
  const dots = Array.from({ length: 22 }, (_, i) => {
    const angle = i * 2.399963; // golden angle: an even scatter without clumps
    const radius = 7 + ((i * 11) % 23);
    return { x: 38 + Math.cos(angle) * radius, y: 38 + Math.sin(angle) * radius, fill: colours[i % colours.length] };
  });
  return (
    <G>
      <Rect width={76} height={76} fill="#0D1613" />
      <Circle cx={38} cy={38} r={32} stroke={accent} strokeOpacity={0.75} strokeWidth={1.4} strokeDasharray="3 3" fill="none" />
      <Circle cx={38} cy={38} r={19} stroke={accent} strokeOpacity={0.3} strokeWidth={1} fill={accent} fillOpacity={0.06} />
      {dots.map((dot, i) => (
        <Circle key={i} cx={dot.x} cy={dot.y} r={i % 5 === 0 ? 2.4 : 1.8} fill={dot.fill} />
      ))}
      <Line x1={38} y1={33} x2={38} y2={43} stroke={INK} strokeWidth={1.2} />
      <Line x1={33} y1={38} x2={43} y2={38} stroke={INK} strokeWidth={1.2} />
    </G>
  );
}

/** Two shields under crossed blades: you against one other commander. */
function DuelArt({ accent }: { accent: string }) {
  const shield = 'M0 0 L11 -3 L22 0 L22 10 C22 18 16 23 11 26 C6 23 0 18 0 10 Z';
  return (
    <G>
      <Rect width={38} height={76} fill="#0E1424" />
      <Rect x={38} width={38} height={76} fill="#1A0F10" />
      <Line x1={38} y1={0} x2={38} y2={76} stroke="#FFFFFF" strokeOpacity={0.08} />
      <G stroke="#D7DADF" strokeWidth={2.2} strokeLinecap="round">
        <Line x1={24} y1={12} x2={52} y2={38} />
        <Line x1={52} y1={12} x2={24} y2={38} />
      </G>
      <G stroke={GOLD} strokeWidth={2.6} strokeLinecap="round">
        <Line x1={44} y1={34} x2={50} y2={28} />
        <Line x1={32} y1={34} x2={26} y2={28} />
      </G>
      <Path d={shield} transform="translate(8 40)" fill="#3E6FD6" stroke="#9DB8F2" strokeWidth={1} />
      <Path d={shield} transform="translate(46 40)" fill={accent} stroke="#F1A49B" strokeWidth={1} />
    </G>
  );
}

/** A radar sweep with an enemy contact: the computer is watching. */
function RadarArt({ accent }: { accent: string }) {
  return (
    <G>
      <Rect width={76} height={76} fill="#0C1120" />
      {[30, 20, 10].map((r) => (
        <Circle key={r} cx={38} cy={38} r={r} stroke={accent} strokeOpacity={0.45} strokeWidth={1} fill="none" />
      ))}
      <Line x1={8} y1={38} x2={68} y2={38} stroke={accent} strokeOpacity={0.2} />
      <Line x1={38} y1={8} x2={38} y2={68} stroke={accent} strokeOpacity={0.2} />
      <Path d="M38 38 L38 8 A30 30 0 0 1 64 23 Z" fill={accent} fillOpacity={0.28} />
      <Line x1={38} y1={38} x2={64} y2={23} stroke={accent} strokeWidth={1.6} />
      <Circle cx={53} cy={28} r={2.6} fill="#D9574A" />
      <Circle cx={24} cy={50} r={2} fill={accent} />
      <Circle cx={46} cy={56} r={1.6} fill={accent} fillOpacity={0.7} />
      <Circle cx={38} cy={38} r={2.4} fill={INK} />
    </G>
  );
}

/**
 * One difficulty as a column of real numbers from the game rules, so the three can be compared
 * side by side instead of read as three paragraphs.
 */
export function DifficultyOption({ active, color, icon, title, level, facts, recommended, onPress }: {
  active: boolean; color: string; icon: IconName; title: string; level: 1 | 2 | 3;
  facts: { label: string; value: string }[]; recommended?: boolean; onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ selected: active }}
      accessibilityLabel={title}
      style={({ pressed }) => [
        styles.level,
        active && { borderColor: color, backgroundColor: `${color}14` },
        pressed && !active && styles.levelPressed,
      ]}
    >
      <View style={[styles.levelTop, dirRow()]}>
        <Ionicons name={icon} size={20} color={active ? color : '#6C6E76'} />
        {recommended ? <Text style={styles.levelTag}>{tr('موصى بها', 'Advised')}</Text> : null}
      </View>
      <Text style={[styles.levelTitle, active && { color }]}>{title}</Text>
      <View style={[styles.meter, dirRow()]} accessibilityLabel={tr(`عدوانية ${level} من 3`, `Aggression ${level} of 3`)}>
        {[1, 2, 3].map((n) => (
          <View key={n} style={[styles.meterBar, { backgroundColor: n <= level ? color : '#2C2E33' }]} />
        ))}
      </View>
      <Text style={styles.meterLabel}>{tr('عدوانية الخصوم', 'Rival aggression')}</Text>
      {facts.map((fact) => (
        <View key={fact.label} style={styles.levelFact}>
          {/* Figures keep left-to-right order ("×2") and line up with their label's side. */}
          <Text style={[styles.levelValue, { textAlign: isArabic() ? 'right' : 'left' }]}>{fact.value}</Text>
          <Text style={styles.levelLabel} numberOfLines={2}>{fact.label}</Text>
        </View>
      ))}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  live: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderWidth: 1,
    borderColor: LINE,
    backgroundColor: '#121315',
    borderRadius: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  liveCenter: { alignSelf: 'center' },
  liveDot: { width: 7, height: 7, borderRadius: 4, marginEnd: 2 },
  liveNumber: { color: INK, fontSize: 12, fontWeight: '800', fontVariant: ['tabular-nums'] },
  liveLabel: { color: MUTED, fontSize: 11, fontWeight: '600' },
  liveSep: { width: 1, height: 12, backgroundColor: '#3A3B40', marginHorizontal: 4 },

  commander: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: LINE,
    backgroundColor: '#131416',
  },
  avatar: {
    width: 42,
    height: 42,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#2A2316',
    borderWidth: 1,
    borderColor: '#5C4A26',
  },
  avatarText: { color: GOLD, fontSize: 18, fontWeight: '800' },
  commanderCopy: { flex: 1, gap: 2 },
  commanderLabel: { color: MUTED, fontSize: 9, fontWeight: '700', textAlign: 'auto' },
  commanderName: {
    alignSelf: 'stretch',
    color: INK,
    fontSize: 14,
    fontWeight: '700',
    paddingVertical: 3,
    paddingHorizontal: 0,
    borderBottomWidth: 1,
    borderColor: '#34353A',
  },
  commanderNameError: { borderColor: '#D9574A' },
  wallet: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    height: 30,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: LINE,
    backgroundColor: '#18191C',
  },
  walletOn: { borderColor: '#5C4A26', backgroundColor: '#211C12' },
  walletPressed: { backgroundColor: '#202125' },
  walletText: { color: INK, fontSize: 12, fontWeight: '800', fontVariant: ['tabular-nums'] },

  tile: {
    borderRadius: 12,
    borderWidth: 1,
    borderColor: LINE,
    backgroundColor: '#141518',
    overflow: 'hidden',
    marginBottom: 12,
  },
  tileHead: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 14, paddingTop: 14 },
  art: { borderRadius: 10, borderWidth: 1, overflow: 'hidden' },
  tileCopy: { flex: 1, alignItems: 'flex-start', gap: 3 },
  kicker: { fontSize: 10, fontWeight: '800', textAlign: 'auto' },
  tileTitle: { color: INK, fontSize: 17, lineHeight: 23, fontWeight: '800', textAlign: 'auto' },
  facts: { flexDirection: 'row', flexWrap: 'wrap', gap: 5, marginTop: 3 },
  fact: {
    color: '#B5B7BD',
    fontSize: 9,
    fontWeight: '700',
    borderWidth: 1,
    borderColor: '#33343A',
    borderRadius: 4,
    paddingHorizontal: 6,
    paddingVertical: 2,
    overflow: 'hidden',
  },
  tileLive: { flexDirection: 'row', alignItems: 'center', gap: 7, paddingHorizontal: 14, paddingTop: 12 },
  tileDot: { width: 6, height: 6, borderRadius: 3 },
  tileLiveText: { flex: 1, color: MUTED, fontSize: 11, fontWeight: '600', textAlign: 'auto' },
  tileActions: { flexDirection: 'row', gap: 8, padding: 14, paddingTop: 10 },
  tilePrimary: { flex: 1 },

  level: {
    flex: 1,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: LINE,
    backgroundColor: '#141518',
    padding: 10,
    gap: 4,
  },
  levelPressed: { backgroundColor: '#1A1B1F' },
  levelTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 22 },
  levelTag: {
    color: '#B5B7BD',
    fontSize: 8,
    fontWeight: '700',
    borderWidth: 1,
    borderColor: '#3A3B3F',
    borderRadius: 3,
    paddingHorizontal: 4,
    paddingVertical: 1,
    overflow: 'hidden',
  },
  levelTitle: { color: INK, fontSize: 15, fontWeight: '800', textAlign: 'auto' },
  meter: { flexDirection: 'row', gap: 3, marginTop: 4 },
  meterBar: { flex: 1, height: 5, borderRadius: 2 },
  meterLabel: { color: MUTED, fontSize: 8, textAlign: 'auto', marginBottom: 4 },
  levelFact: { borderTopWidth: StyleSheet.hairlineWidth, borderColor: '#34353A', paddingTop: 5, marginTop: 2 },
  levelValue: { color: INK, fontSize: 14, fontWeight: '800', fontVariant: ['tabular-nums'], writingDirection: 'ltr' },
  levelLabel: { color: MUTED, fontSize: 9, lineHeight: 13, textAlign: 'auto' },
});
