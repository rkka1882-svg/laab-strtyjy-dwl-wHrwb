import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useRef, useState } from 'react';

const WALLET_KEY = 'war-game-wallet-v1';
/** Points a new commander starts with. */
export const STARTING_POINTS = 100;
/** Points earned for each victory (hegemony in a campaign, or winning an online match). */
export const VICTORY_REWARD = 50;

type Stored = { points: number; rewarded: string[] };

export type Wallet = {
  loaded: boolean;
  points: number;
  spend: (amount: number) => boolean;
  /** Pays `amount` once per reward key, so a victory is never rewarded twice. */
  reward: (key: string, amount?: number) => boolean;
};

export function useWallet(): Wallet {
  const [state, setState] = useState<Stored>({ points: STARTING_POINTS, rewarded: [] });
  const [loaded, setLoaded] = useState(false);
  const ref = useRef(state);

  useEffect(() => {
    AsyncStorage.getItem(WALLET_KEY)
      .then((raw) => {
        if (!raw) return;
        const saved = JSON.parse(raw) as Stored;
        ref.current = saved;
        setState(saved);
      })
      .catch(() => undefined)
      .finally(() => setLoaded(true));
  }, []);

  const commit = useCallback((next: Stored) => {
    ref.current = next;
    setState(next);
    AsyncStorage.setItem(WALLET_KEY, JSON.stringify(next)).catch(() => undefined);
  }, []);

  const spend = useCallback(
    (amount: number) => {
      if (amount <= 0) return true;
      if (ref.current.points < amount) return false;
      commit({ ...ref.current, points: ref.current.points - amount });
      return true;
    },
    [commit],
  );

  const reward = useCallback(
    (key: string, amount = VICTORY_REWARD) => {
      if (ref.current.rewarded.includes(key)) return false;
      commit({ points: ref.current.points + amount, rewarded: [...ref.current.rewarded, key].slice(-200) });
      return true;
    },
    [commit],
  );

  return { loaded, points: state.points, spend, reward };
}
