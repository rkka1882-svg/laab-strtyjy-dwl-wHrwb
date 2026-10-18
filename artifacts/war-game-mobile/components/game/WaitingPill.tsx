import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { tr } from '@/engine';

function clock(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

/**
 * A small chip under the HUD's right end while the player fights the computer and waits for an
 * online match: clear of the country card, the alerts and the operation list. It turns green
 * with a join button when the match is found.
 */
export function WaitingPill({ since, found, onJoin, onCancel }: {
  since: number;
  found: boolean;
  onJoin: () => void;
  onCancel: () => void;
}) {
  const insets = useSafeAreaInsets();
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (found) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [found]);
  const { width, height } = useWindowDimensions();
  const side = Math.max(insets.left, insets.right, 8);
  // Same offsets as the game HUD: one row in landscape, two in portrait.
  const top = (Platform.OS === 'web' ? 8 : Math.max(insets.top, 6)) + (width > height ? 54 : 128) + 6;
  return (
    <View style={[styles.pill, found && styles.found, { right: side, top }]}>
      {found ? (
        <Pressable onPress={onJoin} style={styles.main} accessibilityLabel={tr('ادخل المباراة', 'Join the match')}>
          <Ionicons name="flash" size={14} color="#0B2A1A" />
          <Text style={[styles.text, styles.foundText]}>{tr('وجدنا مباراتك · ادخل', 'Match found · Join')}</Text>
        </Pressable>
      ) : (
        <View style={styles.main}>
          <Ionicons name="search" size={13} color="#C9D6E6" />
          <Text style={styles.text}>{tr(`نبحث · ${clock(now - since)}`, `Searching · ${clock(now - since)}`)}</Text>
        </View>
      )}
      <Pressable onPress={onCancel} style={styles.close} accessibilityLabel={tr('إلغاء البحث', 'Cancel search')}>
        <Ionicons name="close" size={14} color={found ? '#0B2A1A' : '#8A97A8'} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  pill: {
    position: 'absolute',
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(201, 214, 230, 0.25)',
    backgroundColor: 'rgba(14, 39, 71, 0.92)',
    paddingStart: 10,
    zIndex: 30,
  },
  found: { backgroundColor: '#5ECF9A', borderColor: '#5ECF9A' },
  main: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 7 },
  text: { color: '#E8EEF6', fontSize: 11, fontWeight: '700', fontVariant: ['tabular-nums'] },
  foundText: { color: '#0B2A1A', fontWeight: '800' },
  close: { paddingHorizontal: 9, paddingVertical: 7 },
});
