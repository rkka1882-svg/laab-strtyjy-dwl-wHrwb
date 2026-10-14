import { useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { CampaignScreen } from '@/components/campaign/CampaignScreen';
import { StartExperience } from '@/components/StartExperience';
import { useCampaign } from '@/hooks/useCampaign';
import { useWallet } from '@/hooks/useWallet';
import { useColors } from '@/hooks/useColors';

export default function GameScreen() {
  const colors = useColors();
  const campaign = useCampaign();
  const wallet = useWallet();
  const [entryOpen, setEntryOpen] = useState(true);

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
        onContinue={() => setEntryOpen(false)}
        onStartAI={(difficulty) => {
          campaign.prepare(difficulty);
          setEntryOpen(false);
        }}
      />
    );
  }

  return <CampaignScreen campaign={campaign} wallet={wallet} onExit={() => setEntryOpen(true)} />;
}

const styles = StyleSheet.create({
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center' },
});
