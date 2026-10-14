import { useEffect, useState } from 'react';
import { ActivityIndicator, Platform, StyleSheet, View } from 'react-native';
import * as ScreenOrientation from 'expo-screen-orientation';
import { GameScreen } from '@/components/game/GameScreen';
import { StartExperience } from '@/components/StartExperience';
import { useCampaign } from '@/hooks/useCampaign';
import { useWallet } from '@/hooks/useWallet';
import { useColors } from '@/hooks/useColors';

export default function IndexScreen() {
  const colors = useColors();
  const campaign = useCampaign();
  const wallet = useWallet();
  const [entryOpen, setEntryOpen] = useState(true);
  const [onlineMapOpen, setOnlineMapOpen] = useState(false);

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
      />
    );
  }

  return <GameScreen campaign={campaign} wallet={wallet} onExit={() => setEntryOpen(true)} />;
}

const styles = StyleSheet.create({
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center' },
});
