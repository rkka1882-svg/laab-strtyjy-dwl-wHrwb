import { tr } from '@/engine/i18n';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, InteractionManager } from 'react-native';
import { COUNTRIES } from '@/constants/game';
import { mapBusy } from './mapActivity';
import {
  advanceWeeks,
  catchUp,
  createWorld,
  dueTicks,
  migrateWorld,
  registerCountries,
  runCommand,
  setClock as setWorldClock,
  type ActionResult,
  type ClockMode,
  type CommandArgs,
  type CommandName,
  type CommandResult,
  type Difficulty,
  type World,
} from '@/engine';

registerCountries(COUNTRIES);

const SAVE_KEY = 'war-game-world-v2';
const CATCH_UP_CHUNK = 4;
const CLOCK_POLL_MS = 20_000;
const SAVE_DELAY_MS = 1500;
const SAVE_INTERVAL_MS = 15_000;

export type Toast = { text: string; ok: boolean; id: number };

/** In-app pace. Offline the world still advances one week per 15 real minutes unless paused. */
export type Speed = 'paused' | 'realtime' | 'normal' | 'fast' | 'turbo';
export const SPEED_MS: Partial<Record<Speed, number>> = { normal: 3000, fast: 1200, turbo: 450 };

/** What an online match adds on top of the campaign: the other commanders and the match clock. */
export type OnlineInfo = {
  matchId: string;
  mode: 'solo-pvp' | 'royale' | 'private';
  players: { id: string; displayName: string; team: number; countryId: string | null; eliminated: boolean; away: boolean }[];
  myTeam: number;
  winnerTeam: number | null;
  finished: boolean;
  /** Real milliseconds per in-game week on the server. */
  weekMs: number;
  connected: boolean;
  forfeit: () => void;
  phase: 'choosing' | 'active' | 'finished';
  /** Device-clock ms when the nation draft closes and unchosen nations are assigned. */
  choosingEndsAt: number;
  myCountryId: string | null;
  /** Nations other commanders already hold, with their names. */
  takenBy: Map<string, string>;
  choose: (countryId: string) => Promise<boolean>;
  autoChoose: (budget: number) => Promise<string | null>;
  /** Device-clock ms when the war is decided on world-power share. */
  endsAt: number | null;
  /** Our public id, as used in `players` and chat. */
  myId: string;
  /** Out of the match (nation fallen or left): the map stays open to watch. */
  spectating: boolean;
  messages: OnlineMessage[];
  sendChat: (message: { phrase?: string; text?: string; to?: string }) => Promise<boolean>;
};

export type OnlineMessage = { id: number; from: string; fromName: string; to?: string; text?: string; phrase?: string; at: number };

export type Campaign = {
  loaded: boolean;
  world: World | null;
  difficulty: Difficulty;
  simulating: number;
  toast: Toast | null;
  saveError: boolean;
  prepare: (difficulty: Difficulty) => void;
  start: (playerId: string) => void;
  apply: <T>(result: ActionResult<T>) => ActionResult<T>;
  /** Gives an order as the player's nation; online it also goes to the match server. */
  act: <K extends CommandName>(name: K, ...args: CommandArgs<K>) => CommandResult<K>;
  /** Set only in online matches. */
  online?: OnlineInfo;
  advance: () => void;
  setClock: (mode: ClockMode) => void;
  speed: Speed;
  setSpeed: (speed: Speed) => void;
  notify: (text: string, ok?: boolean) => void;
  dismissToast: () => void;
};

function parseSave(raw: string | null): World | null {
  if (!raw) return null;
  try {
    const world = JSON.parse(raw) as World;
    if (world.version !== 2 || !world.nations) return null;
    return migrateWorld(world);
  } catch {
    return null;
  }
}

export function useCampaign(): Campaign {
  const [loaded, setLoaded] = useState(false);
  const [world, setWorldState] = useState<World | null>(null);
  const [difficulty, setDifficulty] = useState<Difficulty>('normal');
  const [simulating, setSimulating] = useState(0);
  const [toast, setToast] = useState<Toast | null>(null);
  const [saveError, setSaveError] = useState(false);
  const [speed, setSpeedState] = useState<Speed>('normal');
  const worldRef = useRef<World | null>(null);
  const runningRef = useRef(false);

  const setWorld = useCallback((next: World | null) => {
    worldRef.current = next;
    setWorldState(next);
  }, []);

  const notify = useCallback((text: string, ok = true) => {
    setToast({ text, ok, id: Date.now() });
  }, []);

  const runClock = useCallback(async () => {
    if (runningRef.current || !worldRef.current) return;
    let remaining = dueTicks(worldRef.current, Date.now());
    if (!remaining) return;
    runningRef.current = true;
    const total = remaining;
    try {
      while (remaining > 0 && worldRef.current) {
        setSimulating(remaining);
        await new Promise((resolve) => setTimeout(resolve, 0));
        const result = catchUp(worldRef.current, Date.now(), CATCH_UP_CHUNK);
        if (!result.ticks) break;
        setWorld(result.world);
        remaining -= result.ticks;
      }
      if (total > 1) notify(tr(`مرّ ${total} أسبوعاً على العالم منذ آخر زيارة.`, `${total} weeks passed in the world since your last visit.`));
    } finally {
      runningRef.current = false;
      setSimulating(0);
    }
  }, [notify, setWorld]);

  useEffect(() => {
    let active = true;
    AsyncStorage.getItem(SAVE_KEY)
      .then((raw) => {
        if (!active) return;
        const saved = parseSave(raw);
        setWorld(saved);
        if (saved) {
          setDifficulty(saved.difficulty);
          if (saved.clock === 'manual') setSpeedState('paused');
        }
      })
      .catch(() => {
        if (active) setSaveError(true);
      })
      .finally(() => {
        if (active) setLoaded(true);
      });
    return () => {
      active = false;
    };
  }, [setWorld]);

  // Serialising the whole world blocks the JS thread for a moment on a phone, and the running
  // clock changes the world every few seconds: write at most every SAVE_INTERVAL_MS, after
  // touches settle, and always when the app goes to the background (below).
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastSaveAt = useRef(0);
  useEffect(() => {
    if (!loaded || saveTimer.current) return;
    const wait = Math.max(SAVE_DELAY_MS, lastSaveAt.current + SAVE_INTERVAL_MS - Date.now());
    saveTimer.current = setTimeout(() => {
      InteractionManager.runAfterInteractions(() => {
        saveTimer.current = null;
        lastSaveAt.current = Date.now();
        const current = worldRef.current;
        const write = current
          ? AsyncStorage.setItem(SAVE_KEY, JSON.stringify(current))
          : AsyncStorage.removeItem(SAVE_KEY);
        write.then(() => setSaveError(false)).catch(() => setSaveError(true));
      });
    }, wait);
  }, [loaded, world]);
  useEffect(() => () => {
    if (saveTimer.current) clearTimeout(saveTimer.current);
  }, []);

  // Leaving the app must not lose the last orders still waiting for the delayed save.
  useEffect(() => {
    if (!loaded) return;
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active' || !worldRef.current) return;
      AsyncStorage.setItem(SAVE_KEY, JSON.stringify(worldRef.current)).catch(() => setSaveError(true));
    });
    return () => subscription.remove();
  }, [loaded]);

  useEffect(() => {
    if (!loaded) return;
    void runClock();
    const interval = setInterval(() => void runClock(), CLOCK_POLL_MS);
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void runClock();
    });
    return () => {
      clearInterval(interval);
      subscription.remove();
    };
  }, [loaded, runClock]);

  const prepare = useCallback(
    (next: Difficulty) => {
      setDifficulty(next);
      setWorld(null);
    },
    [setWorld],
  );

  const start = useCallback(
    (playerId: string) => {
      const seed = Math.floor(Math.random() * 2 ** 31);
      setWorld(createWorld(COUNTRIES, { playerId, seed, difficulty }));
    },
    [difficulty, setWorld],
  );

  const apply = useCallback(
    <T,>(result: ActionResult<T>): ActionResult<T> => {
      if (result.world !== worldRef.current) setWorld(result.world);
      notify(result.message, result.ok);
      return result;
    },
    [notify, setWorld],
  );

  const act = useCallback(
    <K extends CommandName>(name: K, ...args: CommandArgs<K>): CommandResult<K> => {
      const current = worldRef.current!;
      return apply<unknown>(runCommand(current, current.playerId ?? '', name, args)) as CommandResult<K>;
    },
    [apply],
  );

  const advance = useCallback(() => {
    if (!worldRef.current || runningRef.current) return;
    setWorld(advanceWeeks(worldRef.current, 1));
  }, [setWorld]);

  const setClock = useCallback(
    (mode: ClockMode) => {
      if (!worldRef.current) return;
      setWorld(setWorldClock(worldRef.current, mode));
      notify(mode === 'realtime' ? tr('الوقت الحقيقي: أسبوع كل 15 دقيقة.', 'Real time: one week every 15 minutes.') : tr('الوقت اليدوي: تقدّم بزر الأسبوع التالي.', 'Manual time: advance with the next-week button.'));
    },
    [notify, setWorld],
  );

  const dismissToast = useCallback(() => setToast(null), []);

  useEffect(() => {
    const interval = SPEED_MS[speed];
    if (!loaded || !interval) return;
    // Each week is scheduled after the previous one was simulated and drawn, so a slow phone
    // stretches the week instead of piling up ticks and freezing the screen mid-war.
    let timer: ReturnType<typeof setTimeout>;
    const step = () => {
      // The player is moving the map: keep the gesture smooth and run the week right after.
      if (mapBusy()) {
        timer = setTimeout(step, 250);
        return;
      }
      const current = worldRef.current;
      const started = Date.now();
      if (current?.playerId && !current.winnerId && !runningRef.current) setWorld(advanceWeeks(current, 1));
      timer = setTimeout(() => requestAnimationFrame(step), Math.max(150, interval - (Date.now() - started)));
    };
    timer = setTimeout(step, interval);
    return () => clearTimeout(timer);
  }, [loaded, speed, setWorld]);

  const setSpeed = useCallback(
    (next: Speed) => {
      setSpeedState(next);
      const current = worldRef.current;
      if (current) setWorld(setWorldClock(current, next === 'paused' ? 'manual' : 'realtime'));
    },
    [setWorld],
  );

  return {
    loaded,
    world,
    difficulty,
    simulating,
    toast,
    saveError,
    prepare,
    start,
    apply,
    act,
    advance,
    setClock,
    speed,
    setSpeed,
    notify,
    dismissToast,
  };
}
