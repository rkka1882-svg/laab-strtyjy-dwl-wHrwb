import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Platform, StyleSheet, View } from 'react-native';
import * as ScreenOrientation from 'expo-screen-orientation';
import * as Haptics from 'expo-haptics';
import { cancelMatchQueue, getMatchQueue, type QueueInputMode } from '@workspace/api-client-react';
import { GameScreen } from '@/components/game/GameScreen';
import { WaitingPill } from '@/components/game/WaitingPill';
import { StartExperience } from '@/components/StartExperience';
import { useCampaign } from '@/hooks/useCampaign';
import { useWallet } from '@/hooks/useWallet';
import { useColors } from '@/hooks/useColors';

const WAIT_POLL_MS = 3000;

export default function IndexScreen() {
  const colors = useColors();
  const campaign = useCampaign();
  const wallet = useWallet();
  const [entryOpen, setEntryOpen] = useState(true);
  const [onlineMapOpen, setOnlineMapOpen] = useState(false);
  // Waiting for an online match while playing the computer: the place in the queue is kept alive.
  const [waiting, setWaiting] = useState<{ mode: QueueInputMode; since: number } | null>(null);
  const [foundMatchId, setFoundMatchId] = useState<string | null>(null);
  const [openMatchId, setOpenMatchId] = useState<string | null>(null);

  useEffect(() => {
    if (Platform.OS === 'web') return;
    const orientation =
      entryOpen && !onlineMapOpen
        ? ScreenOrientation.OrientationLock.PORTRAIT_UP
        : ScreenOrientation.OrientationLock.LANDSCAPE;
    void ScreenOrientation.lockAsync(orientation).catch((error: unknown) => {
      console.warn(`Could not set ${entryOpen ? 'menu' : 'game'} orientation.`, error);
    });
  }, [entryOpen, onlineMapOpen]);

  useEffect(() => {
    if (!waiting || foundMatchId || !wallet.playerId) return;
    let alive = true;
    const poll = () =>
      getMatchQueue(wallet.playerId)
        .then((status) => {
          if (!alive) return;
          if (status.status === 'matched' && status.matchId) {
            setFoundMatchId(status.matchId);
            void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
          } else if (status.status === 'idle') {
            setWaiting(null);
          }
        })
        .catch(() => undefined);
    void poll();
    const timer = setInterval(poll, WAIT_POLL_MS);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [waiting, foundMatchId, wallet.playerId]);

  const stopWaiting = useCallback(() => {
    if (!foundMatchId) void cancelMatchQueue(wallet.playerId).catch(() => undefined);
    setWaiting(null);
    setFoundMatchId(null);
  }, [foundMatchId, wallet.playerId]);

  const joinFound = useCallback(() => {
    setOpenMatchId(foundMatchId);
    setWaiting(null);
    setFoundMatchId(null);
    setEntryOpen(true);
  }, [foundMatchId]);

  // Back on the menus when the match turns up: open it straight away.
  useEffect(() => {
    if (entryOpen && foundMatchId) joinFound();
  }, [entryOpen, foundMatchId, joinFound]);

  if (!campaign.loaded || !wallet.loaded) {
    return (
      <View style={[styles.loading, { backgroundColor: colors.background }]}>
        <ActivityIndicator color={colors.primary} />
      </View>
    );
  }

  if (entryOpen) {
    return (
      <StartExperience
        hasCampaign={!!campaign.world?.playerId}
        wallet={wallet}
        onMapScreenChange={setOnlineMapOpen}
        onContinue={() => setEntryOpen(false)}
        onStartAI={(difficulty) => {
          campaign.prepare(difficulty);
          setEntryOpen(false);
        }}
        onPlayWhileWaiting={(mode, since) => {
          setWaiting({ mode, since });
          // A saved campaign carries on; otherwise a fresh one starts at the nation picker.
          if (!campaign.world?.playerId) campaign.prepare('normal');
          setEntryOpen(false);
        }}
        openMatchId={openMatchId}
        onMatchOpened={() => setOpenMatchId(null)}
      />
    );
  }

  return (
    <View style={styles.full}>
      <GameScreen campaign={campaign} wallet={wallet} onExit={() => setEntryOpen(true)} />
      {waiting ? (
        <WaitingPill since={waiting.since} found={!!foundMatchId} onJoin={joinFound} onCancel={stopWaiting} />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  full: { flex: 1 },
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center' },
});
