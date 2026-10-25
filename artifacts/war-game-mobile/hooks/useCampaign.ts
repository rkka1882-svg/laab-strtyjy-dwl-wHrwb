import { tr } from '@/engine/i18n';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { COUNTRIES } from '@/constants/game';
import { mapBusy } from './mapActivity';
import {
  catchUp,
  cloneWorld,
  createWorld,
  dueTicks,
  migrateWorld,
  registerCountries,
  runCommand,
  setClock as setWorldClock,
  weekSteps,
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
/**
 * A week is simulated in slices of at most this long, with the screen drawn and touches handled
 * between them. Run in one block a week took 0.2–1.5 s on a phone and froze the game every week.
 */
const SLICE_MS = 8;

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
  /** Starts a campaign as `playerId`, optionally under a name the player chose for the nation. */
  start: (playerId: string, playerName?: string) => void;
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
  // A week being simulated in slices: orders given meanwhile are replayed on it when it lands,
  // and a new or reloaded campaign (a new generation) throws it away.
  const weekInFlight = useRef(false);
  const weekGeneration = useRef(0);
  const pendingEdits = useRef<((world: World) => World)[]>([]);

  const setWorld = useCallback((next: World | null) => {
    worldRef.current = next;
    setWorldState(next);
  }, []);

  /** Replaces the campaign outright (load, new game): any week still being simulated is dropped. */
  const replaceWorld = useCallback((next: World | null) => {
    weekGeneration.current += 1;
    weekInFlight.current = false;
    pendingEdits.current = [];
    setWorld(next);
  }, [setWorld]);

  /** Remembers a change made to the shown world so the week in flight lands with it too. */
  const replayOnWeek = useCallback((edit: (world: World) => World) => {
    if (weekInFlight.current) pendingEdits.current.push(edit);
  }, []);

  /** Simulates one week a slice at a time and shows it when done; `onDone` runs either way. */
  const runWeek = useCallback((onDone?: () => void) => {
    const current = worldRef.current;
    if (!current || weekInFlight.current || runningRef.current) {
      onDone?.();
      return;
    }
    weekInFlight.current = true;
    pendingEdits.current = [];
    const generation = weekGeneration.current;
    const next = cloneWorld(current);
    const steps = weekSteps(next);
    const pump = () => {
      if (generation !== weekGeneration.current) {
        onDone?.();
        return;
      }
      const deadline = Date.now() + SLICE_MS;
      while (Date.now() < deadline) {
        if (!steps.next().done) continue;
        next.lastTickAt = Date.now();
        let landed = next;
        for (const edit of pendingEdits.current) landed = edit(landed);
        pendingEdits.current = [];
        weekInFlight.current = false;
        setWorld(landed);
        onDone?.();
        return;
      }
      setTimeout(pump, 0);
    };
    pump();
  }, [setWorld]);

  const notify = useCallback((text: string, ok = true) => {
    setToast({ text, ok, id: Date.now() });
  }, []);

  const runClock = useCallback(async () => {
    if (runningRef.current || weekInFlight.current || !worldRef.current) return;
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
        replaceWorld(saved);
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
  }, [replaceWorld]);

  // Serialising the whole world blocks the JS thread for a moment on a phone, and the running
  // clock changes the world every few seconds: write at most every SAVE_INTERVAL_MS, after
  // touches settle, and always when the app goes to the background (below).
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastSaveAt = useRef(0);
  useEffect(() => {
    if (!loaded || saveTimer.current) return;
    const wait = Math.max(SAVE_DELAY_MS, lastSaveAt.current + SAVE_INTERVAL_MS - Date.now());
    // Safari (web) has no requestIdleCallback; without it the save would throw and never run again.
    const whenIdle = typeof requestIdleCallback === 'function'
      ? (run: () => void) => requestIdleCallback(run, { timeout: 1000 })
      : (run: () => void) => setTimeout(run, 0);
    saveTimer.current = setTimeout(() => {
      whenIdle(() => {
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
      replaceWorld(null);
    },
    [replaceWorld],
  );

  const start = useCallback(
    (playerId: string, playerName?: string) => {
      const seed = Math.floor(Math.random() * 2 ** 31);
      replaceWorld(createWorld(COUNTRIES, { playerId, playerName, seed, difficulty }));
    },
    [difficulty, replaceWorld],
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
      const result = apply<unknown>(runCommand(current, current.playerId ?? '', name, args)) as CommandResult<K>;
      // The same order is given again on the week being simulated, so it is not lost when that lands.
      if (result.ok) replayOnWeek((world) => runCommand(world, world.playerId ?? '', name, args).world);
      return result;
    },
    [apply, replayOnWeek],
  );

  const advance = useCallback(() => runWeek(), [runWeek]);

  const setClock = useCallback(
    (mode: ClockMode) => {
      if (!worldRef.current) return;
      setWorld(setWorldClock(worldRef.current, mode));
      replayOnWeek((world) => setWorldClock(world, mode));
      notify(mode === 'realtime' ? tr('الوقت الحقيقي: أسبوع كل 15 دقيقة.', 'Real time: one week every 15 minutes.') : tr('الوقت اليدوي: تقدّم بزر الأسبوع التالي.', 'Manual time: advance with the next-week button.'));
    },
    [notify, setWorld, replayOnWeek],
  );

  const dismissToast = useCallback(() => setToast(null), []);

  useEffect(() => {
    const interval = SPEED_MS[speed];
    if (!loaded || !interval) return;
    // Each week is scheduled after the previous one was simulated and drawn, so a slow phone
    // stretches the week instead of piling up ticks and freezing the screen mid-war.
    let timer: ReturnType<typeof setTimeout>;
    let stopped = false;
    const step = () => {
      if (stopped) return;
      // The player is moving the map: keep the gesture smooth and run the week right after.
      if (mapBusy()) {
        timer = setTimeout(step, 250);
        return;
      }
      const current = worldRef.current;
      const started = Date.now();
      const scheduleNext = () => {
        if (!stopped) timer = setTimeout(() => requestAnimationFrame(step), Math.max(150, interval - (Date.now() - started)));
      };
      if (current?.playerId && !current.winnerId) runWeek(scheduleNext);
      else scheduleNext();
    };
    timer = setTimeout(step, interval);
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [loaded, speed, runWeek]);

  const setSpeed = useCallback(
    (next: Speed) => {
      setSpeedState(next);
      const current = worldRef.current;
      const mode = next === 'paused' ? 'manual' : 'realtime';
      if (current) setWorld(setWorldClock(current, mode));
      replayOnWeek((world) => setWorldClock(world, mode));
    },
    [setWorld, replayOnWeek],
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
