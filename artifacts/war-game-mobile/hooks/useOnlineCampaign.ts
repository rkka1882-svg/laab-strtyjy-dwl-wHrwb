import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { getMatch, submitMatchAction, type MatchState } from '@workspace/api-client-react';
import { COUNTRIES } from '@/constants/game';
import {
  getLang,
  registerCountries,
  runCommand,
  tr,
  type ActionResult,
  type CommandArgs,
  type CommandName,
  type CommandResult,
  type World,
} from '@/engine';
import type { Campaign, OnlineInfo, Toast } from './useCampaign';

registerCountries(COUNTRIES);

const POLL_MS = 2000;

export type OnlineCampaign = Campaign & { online: OnlineInfo };

function errorText(error: unknown): string {
  const status = (error as { status?: number })?.status;
  if (status === 409) return tr('اختار لاعب آخر هذه الدولة قبلك.', 'Another player picked this nation first.');
  if (status === 402) return tr('رصيد النقاط لا يكفي لهذه الدولة.', 'Not enough points for this nation.');
  if (status === 400) return tr('الأمر غير متاح الآن.', 'That is not available right now.');
  if (status === 404) return tr('انتهت هذه المباراة على الخادم.', 'This match no longer exists on the server.');
  return tr('تعذر الاتصال بخادم المباراة.', 'Could not reach the match server.');
}

/**
 * The online match as a `Campaign`, so the game screen of the single-player war runs it unchanged.
 * The server owns the world and its clock; orders run locally at once for instant feedback and are
 * sent to the server, whose next state replaces the local guess.
 */
export function useOnlineCampaign(initial: MatchState, playerId: string, onGone: () => void): OnlineCampaign {
  const [match, setMatch] = useState<MatchState>(initial);
  const [world, setWorldState] = useState<World | null>((initial.world as World | null) ?? null);
  const [toast, setToast] = useState<Toast | null>(null);
  const [connected, setConnected] = useState(true);
  const worldRef = useRef(world);
  const versionRef = useRef(initial.world ? initial.version : -1);
  // Device clock minus server clock, so countdowns do not depend on the phone's time.
  const offsetRef = useRef(Date.now() - initial.serverNow);
  const goneRef = useRef(onGone);
  goneRef.current = onGone;

  const setWorld = useCallback((next: World | null) => {
    worldRef.current = next;
    setWorldState(next);
  }, []);

  const notify = useCallback((text: string, ok = true) => {
    setToast({ text, ok, id: Date.now() });
  }, []);

  const absorb = useCallback(
    (state: MatchState) => {
      offsetRef.current = Date.now() - state.serverNow;
      setMatch(state);
      if (state.world && state.version >= versionRef.current) {
        versionRef.current = state.version;
        setWorld(state.world as World);
      }
    },
    [setWorld],
  );

  useEffect(() => {
    let alive = true;
    let failures = 0;
    const poll = async () => {
      try {
        const state = await getMatch({ matchId: initial.matchId, playerId, since: versionRef.current });
        if (!alive) return;
        failures = 0;
        setConnected(true);
        absorb(state);
      } catch (error) {
        if (!alive) return;
        failures += 1;
        if (failures >= 3) setConnected(false);
        if ((error as { status?: number })?.status === 404 || (error as { status?: number })?.status === 403) goneRef.current();
      }
    };
    const timer = setInterval(() => void poll(), POLL_MS);
    void poll();
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [initial.matchId, playerId, absorb]);

  const send = useCallback(
    async (body: Omit<Parameters<typeof submitMatchAction>[1], 'playerId'>) => {
      const state = await submitMatchAction(initial.matchId, { playerId, lang: getLang(), ...body });
      absorb(state);
      return state;
    },
    [initial.matchId, playerId, absorb],
  );

  const act = useCallback(
    <K extends CommandName>(name: K, ...args: CommandArgs<K>): CommandResult<K> => {
      const current = worldRef.current;
      if (!current?.playerId) {
        return { world: current!, ok: false, message: tr('المباراة لم تبدأ بعد.', 'The match has not started yet.') } as CommandResult<K>;
      }
      const local = runCommand(current, current.playerId, name, args);
      notify(local.message, local.ok);
      if (!local.ok) return local;
      setWorld(local.world);
      send({ kind: 'command', command: name, args: args as unknown[] })
        .then((state) => {
          if (state.outcome && !state.outcome.ok) notify(state.outcome.message, false);
        })
        .catch((error: unknown) => notify(errorText(error), false));
      return local;
    },
    [notify, send, setWorld],
  );

  const apply = useCallback(
    <T,>(result: ActionResult<T>): ActionResult<T> => {
      notify(result.message, result.ok);
      return result;
    },
    [notify],
  );

  const choose = useCallback(
    async (countryId: string) => {
      try {
        await send({ kind: 'choose-country', countryId });
        return true;
      } catch (error) {
        notify(errorText(error), false);
        return false;
      }
    },
    [send, notify],
  );

  const autoChoose = useCallback(
    async (budget: number) => {
      try {
        const state = await send({ kind: 'auto-country', budget });
        return state.players.find((player) => player.id === state.playerId)?.countryId ?? null;
      } catch (error) {
        notify(errorText(error), false);
        return null;
      }
    },
    [send, notify, playerId],
  );

  const sendChat = useCallback(
    async (message: { phrase?: string; text?: string; to?: string }) => {
      try {
        await send({ kind: 'chat', ...message });
        return true;
      } catch (error) {
        const status = (error as { status?: number })?.status;
        notify(status === 429 ? tr('انتظر لحظة قبل الرسالة التالية.', 'Wait a moment before the next message.') : errorText(error), false);
        return false;
      }
    },
    [send, notify],
  );

  const forfeit = useCallback(() => {
    send({ kind: 'forfeit' }).catch(() => undefined);
  }, [send]);

  // Players are listed by public id; `match.playerId` is ours.
  const me = match.players.find((player) => player.id === match.playerId);
  const online = useMemo<OnlineInfo>(
    () => ({
      matchId: match.matchId,
      mode: match.mode,
      players: match.players,
      myTeam: me?.team ?? -1,
      winnerTeam: match.winnerTeam,
      finished: match.phase === 'finished',
      weekMs: match.weekMs,
      connected,
      forfeit,
      phase: match.phase,
      choosingEndsAt: match.choosingEndsAt + offsetRef.current,
      myCountryId: me?.countryId ?? null,
      takenBy: new Map(
        match.players
          .filter((player) => player.id !== match.playerId && player.countryId)
          .map((player) => [player.countryId!, player.displayName]),
      ),
      choose,
      autoChoose,
      endsAt: match.endsAt ? match.endsAt + offsetRef.current : null,
      myId: match.playerId,
      spectating: !!me?.eliminated,
      messages: match.messages,
      sendChat,
    }),
    [match, me?.team, me?.countryId, me?.eliminated, connected, forfeit, choose, autoChoose, sendChat],
  );

  const noop = useCallback(() => undefined, []);
  const dismissToast = useCallback(() => setToast(null), []);
  const start = useCallback((countryId: string) => void choose(countryId), [choose]);

  return {
    loaded: true,
    world: match.phase === 'choosing' ? null : world,
    difficulty: 'normal',
    simulating: 0,
    toast,
    saveError: false,
    prepare: noop,
    start,
    apply,
    act,
    advance: noop,
    setClock: noop,
    speed: 'normal',
    setSpeed: noop,
    notify,
    dismissToast,
    online,
  };
}
