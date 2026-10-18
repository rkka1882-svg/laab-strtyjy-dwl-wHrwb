import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useRef, useState } from 'react';
import { rewardCampaign, spendPoints, syncAccount, type Account } from '@workspace/api-client-react';
import { getLang } from '@/engine';

const WALLET_KEY = 'war-game-wallet-v1';
/** The device's commander id and name; the id is the secret that owns the server account. */
const PLAYER_KEY = 'war-game-online-player-v1';
/** Points a new commander starts with. */
export const STARTING_POINTS = 100;
/** Points earned for each victory (hegemony in a campaign, or winning an online match). */
export const VICTORY_REWARD = 50;

type PendingOp = { kind: 'spend'; amount: number } | { kind: 'reward'; campaignId: string };
type Stored = {
  points: number;
  rewarded: string[];
  /** Changes made offline, sent when the server is reachable again. */
  pending?: PendingOp[];
  /** The old local balance was handed to the server account. */
  synced?: boolean;
};

export type Wallet = {
  loaded: boolean;
  points: number;
  /** Server record; null until the first successful sync. */
  account: Account | null;
  playerId: string;
  name: string;
  setName: (name: string) => Promise<void>;
  spend: (amount: number) => boolean;
  /** Pays the victory reward once per reward key, so a victory is never rewarded twice. */
  reward: (key: string) => boolean;
  /** Re-reads the balance after the server changed it (online nation price, match reward). */
  refresh: () => void;
  setPushToken: (token: string) => void;
};

function createPlayerId(): string {
  return `p_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * Points live on the server account so online prices and rewards cannot be faked and survive the
 * device. The balance is cached here, and spending in the offline campaign works without a
 * connection: the change waits in `pending` and is replayed on the next sync.
 */
export function useWallet(): Wallet {
  const [state, setState] = useState<Stored>({ points: STARTING_POINTS, rewarded: [] });
  const [account, setAccount] = useState<Account | null>(null);
  const [identity, setIdentity] = useState({ id: '', name: '' });
  const [loaded, setLoaded] = useState(false);
  const ref = useRef(state);
  const identityRef = useRef(identity);
  const flushing = useRef(false);

  const commit = useCallback((next: Stored) => {
    ref.current = next;
    setState(next);
    AsyncStorage.setItem(WALLET_KEY, JSON.stringify(next)).catch(() => undefined);
  }, []);

  const adopt = useCallback(
    (server: Account) => {
      setAccount(server);
      const pending = ref.current.pending ?? [];
      // Offline changes not yet on the server still show in the balance.
      const offset = pending.reduce((sum, op) => sum + (op.kind === 'spend' ? -op.amount : VICTORY_REWARD), 0);
      commit({ ...ref.current, points: Math.max(0, server.points + offset), synced: true });
    },
    [commit],
  );

  const flush = useCallback(async () => {
    const playerId = identityRef.current.id;
    if (flushing.current || !playerId) return;
    flushing.current = true;
    try {
      let server = await syncAccount({
        playerId,
        displayName: identityRef.current.name.length >= 2 ? identityRef.current.name : undefined,
        localPoints: ref.current.synced ? undefined : ref.current.points,
        lang: getLang(),
      });
      while (ref.current.pending?.length) {
        const [op, ...rest] = ref.current.pending;
        try {
          server = op.kind === 'spend'
            ? await spendPoints({ playerId, amount: op.amount })
            : await rewardCampaign({ playerId, campaignId: op.campaignId });
        } catch (error) {
          // The server refused (e.g. not enough points): drop the change, keep its balance.
          if ((error as { status?: number })?.status !== 402) throw error;
        }
        commit({ ...ref.current, pending: rest });
      }
      adopt(server);
    } catch {
      // Offline: the cached balance and the pending changes wait for the next try.
    } finally {
      flushing.current = false;
    }
  }, [adopt, commit]);

  useEffect(() => {
    Promise.all([AsyncStorage.getItem(WALLET_KEY), AsyncStorage.getItem(PLAYER_KEY)])
      .then(([rawWallet, rawPlayer]) => {
        if (rawWallet) {
          const saved = JSON.parse(rawWallet) as Stored;
          ref.current = saved;
          setState(saved);
        }
        const player = rawPlayer ? (JSON.parse(rawPlayer) as { id: string; name: string }) : { id: createPlayerId(), name: '' };
        if (!rawPlayer) AsyncStorage.setItem(PLAYER_KEY, JSON.stringify(player)).catch(() => undefined);
        identityRef.current = player;
        setIdentity(player);
      })
      .catch(() => {
        const player = { id: createPlayerId(), name: '' };
        identityRef.current = player;
        setIdentity(player);
      })
      .finally(() => {
        setLoaded(true);
        void flush();
      });
  }, [flush]);

  const queue = useCallback(
    (op: PendingOp, points: number, rewarded = ref.current.rewarded) => {
      commit({ ...ref.current, points, rewarded, pending: [...(ref.current.pending ?? []), op] });
      void flush();
    },
    [commit, flush],
  );

  const spend = useCallback(
    (amount: number) => {
      if (amount <= 0) return true;
      if (ref.current.points < amount) return false;
      queue({ kind: 'spend', amount }, ref.current.points - amount);
      return true;
    },
    [queue],
  );

  const reward = useCallback(
    (key: string) => {
      if (ref.current.rewarded.includes(key)) return false;
      queue({ kind: 'reward', campaignId: key }, ref.current.points + VICTORY_REWARD, [...ref.current.rewarded, key].slice(-200));
      return true;
    },
    [queue],
  );

  const setName = useCallback(
    async (name: string) => {
      const next = { ...identityRef.current, name };
      identityRef.current = next;
      setIdentity(next);
      await AsyncStorage.setItem(PLAYER_KEY, JSON.stringify(next));
      void flush();
    },
    [flush],
  );

  const setPushToken = useCallback((token: string) => {
    const playerId = identityRef.current.id;
    if (playerId) syncAccount({ playerId, pushToken: token, lang: getLang() }).catch(() => undefined);
  }, []);

  const refresh = useCallback(() => void flush(), [flush]);

  return {
    loaded,
    points: state.points,
    account,
    playerId: identity.id,
    name: identity.name,
    setName,
    spend,
    reward,
    refresh,
    setPushToken,
  };
}
