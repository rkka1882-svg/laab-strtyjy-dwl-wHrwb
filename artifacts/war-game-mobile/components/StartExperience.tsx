import { Ionicons } from '@expo/vector-icons';
import Constants from 'expo-constants';
import { LinearGradient } from 'expo-linear-gradient';
import * as Haptics from 'expo-haptics';
import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  cancelMatchQueue,
  getLeaderboard,
  getMatch,
  getMatchQueue,
  getOnlineStats,
  joinMatchQueue,
} from '@workspace/api-client-react';
import type {
  LeaderboardRow,
  MatchState,
  OnlineStats,
  QueueInputMode,
  QueueStatus,
} from '@workspace/api-client-react';
import { STARTING_CHEST, VS_PLAYER, isArabic, tr, type Lang } from '@/engine';
import { useLanguage } from '@/hooks/useLanguage';
import { useOnlineCampaign } from '@/hooks/useOnlineCampaign';
import type { Wallet } from '@/hooks/useWallet';
import { WarGlobe } from '@/components/WarGlobe';
import { GameScreen } from '@/components/game/GameScreen';
import { Button, IconButton } from '@/components/campaign/ui';
import { CommanderBar, DifficultyOption, LiveCount, ModeTile, dirRow, dirStart } from '@/components/StartParts';

/** After this long without a match, offer a game against the computer in the meantime. */
const WAIT_OFFER_MS = 45_000;
/** Each language is named in itself, so either reader finds theirs. */
const LANGS: { key: Lang; label: string }[] = [
  { key: 'en', label: 'English' },
  { key: 'ar', label: 'العربية' },
];
type Difficulty = 'easy' | 'normal' | 'hard';
type Page = 'home' | 'modes' | 'ai' | 'queue' | 'match';

const LEVELS: { key: Difficulty; level: 1 | 2 | 3; color: string; icon: keyof typeof Ionicons.glyphMap }[] = [
  { key: 'easy', level: 1, color: '#5FC796', icon: 'leaf' },
  { key: 'normal', level: 2, color: '#DDAE55', icon: 'shield-half' },
  { key: 'hard', level: 3, color: '#E0604F', icon: 'flame' },
];
const DIFFICULTY_TITLES: Record<Difficulty, () => string> = {
  easy: () => tr('سهلة', 'Easy'),
  normal: () => tr('متوازنة', 'Balanced'),
  hard: () => tr('صعبة', 'Hard'),
};
const DIFFICULTY_SUMMARY: Record<Difficulty, () => string> = {
  easy: () => tr('خصوم حذرون لا يهاجمونك إلا بتفوق ساحق، ومال مضاعف في البداية. مناسبة للتعلم.', 'Cautious rivals who attack only with a crushing edge, and double money to start. Good for learning.'),
  normal: () => tr('التجربة كما صُممت: ضغط عسكري معتدل وخصوم يحسبون قراراتهم.', 'The game as designed: steady military pressure from rivals who think before they strike.'),
  hard: () => tr('الخصوم يهاجمون عند أدنى تفوق، وتبدأ بخزينة أصغر. كل خطأ مكلف.', 'Rivals strike at the slightest edge and you start with less money. Every mistake costs.'),
};

type Props = {
  hasCampaign: boolean;
  onMapScreenChange: (isOpen: boolean) => void;
  onContinue: () => void;
  onStartAI: (difficulty: Difficulty) => void;
  /** Keep the place in the queue and play the computer until the match is found. */
  onPlayWhileWaiting: (mode: QueueInputMode, since: number) => void;
  /** A match found while the player was busy against the computer, to open right away. */
  openMatchId: string | null;
  onMatchOpened: () => void;
  wallet: Wallet;
};

function apiMessage(error: unknown): string {
  const status = (error as { status?: number })?.status;
  if (status === 404) return tr('لا توجد غرفة بهذا الرقم، أو امتلأت.', 'No room with that code, or it is already full.');
  if (status === 402) return tr('رصيد النقاط لا يكفي.', 'Not enough points.');
  if (status === 409) return tr('اختار لاعب آخر هذه الدولة قبلك.', 'Another player picked this nation first.');
  if (status === undefined || /network|fetch/i.test(String((error as Error)?.message))) {
    return tr('تعذر الاتصال بخادم المباراة. حاول مرة أخرى.', 'Could not reach the match server. Try again.');
  }
  return tr('تعذر إكمال العملية الآن.', 'Could not complete that right now.');
}

/** m:ss for countdowns. */
function clock(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

export function StartExperience({
  hasCampaign,
  onMapScreenChange,
  onContinue,
  onStartAI,
  onPlayWhileWaiting,
  openMatchId,
  onMatchOpened,
  wallet,
}: Props) {
  const insets = useSafeAreaInsets();
  const { lang, setLang } = useLanguage();
  const { width, height } = useWindowDimensions();
  const safeTop = Platform.OS === 'web' ? Math.max(54, insets.top) : insets.top;
  const safeBottom = Platform.OS === 'web' ? 28 : insets.bottom;
  const [page, setPage] = useState<Page>('home');
  const [difficulty, setDifficulty] = useState<Difficulty>('normal');
  const playerId = wallet.playerId;
  const [displayName, setDisplayName] = useState(wallet.name);
  const [mode, setMode] = useState<QueueInputMode>('solo-pvp');
  const [queue, setQueue] = useState<QueueStatus | null>(null);
  const [match, setMatch] = useState<MatchState | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [roomCode, setRoomCode] = useState('');
  const [rejoinId, setRejoinId] = useState<string | null>(null);
  const [now, setNow] = useState(Date.now());
  /** Device time of the last queue status, to run the countdown on the server's clock. */
  const [queueAt, setQueueAt] = useState(Date.now());
  const [queuedSince, setQueuedSince] = useState(Date.now());
  const [stats, setStats] = useState<OnlineStats | null>(null);
  /** The last stats request failed: say "server unreachable" instead of a stale or made-up count. */
  const [statsOffline, setStatsOffline] = useState(false);
  /** Device time the stats arrived, to run the lobby countdown on the server's clock. */
  const [statsAt, setStatsAt] = useState(Date.now());
  const [board, setBoard] = useState<LeaderboardRow[] | null>(null);
  /** Which button is waiting on the server, so only that one shows a spinner. */
  const [pending, setPending] = useState<QueueInputMode | 'rejoin' | null>(null);
  const [friendOpen, setFriendOpen] = useState(false);
  const [nameError, setNameError] = useState(false);

  useEffect(() => {
    if (!displayName && wallet.name) setDisplayName(wallet.name);
  }, [wallet.name, displayName]);

  // How many commanders are around: on the home, mode and waiting screens. Asking with our id
  // counts us as online while we browse the menus.
  useEffect(() => {
    if (page !== 'home' && page !== 'modes' && page !== 'queue') return;
    let alive = true;
    const load = () =>
      getOnlineStats(playerId ? { playerId } : undefined)
        .then((next) => {
          if (!alive) return;
          setStats(next);
          setStatsAt(Date.now());
          setStatsOffline(false);
        })
        .catch(() => alive && setStatsOffline(true));
    void load();
    const timer = setInterval(load, 10_000);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [page, playerId]);

  // A match found while playing the computer opens as soon as the player comes back here.
  useEffect(() => {
    if (!openMatchId || !playerId) return;
    onMatchOpened();
    openMatch(openMatchId).catch((openError: unknown) => setError(apiMessage(openError)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openMatchId, playerId]);

  useEffect(() => {
    onMapScreenChange(page === 'match');
  }, [page, onMapScreenChange]);

  // The royale countdown ticks every second while waiting, and on the modes page while a lobby is open.
  const lobbyOpen = page === 'modes' && !!stats?.lobbyStartsAt;
  useEffect(() => {
    if (page !== 'queue' && !lobbyOpen) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [page, lobbyOpen]);

  // A match still running on the server (app closed, phone slept) can be rejoined.
  useEffect(() => {
    if (page !== 'modes' || !playerId) return;
    let alive = true;
    getMatchQueue(playerId)
      .then((status) => {
        if (alive) setRejoinId(status.status === 'matched' ? status.matchId : null);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [page, playerId]);

  useEffect(() => {
    if (page !== 'queue' || !playerId) return;
    let alive = true;
    const poll = async () => {
      try {
        const status = await getMatchQueue(playerId);
        if (!alive) return;
        setQueue(status);
        setQueueAt(Date.now());
        setError('');
        if (status.status === 'matched' && status.matchId) {
          const current = await getMatch({
            matchId: status.matchId,
            playerId,
          });
          if (alive) {
            setMatch(current);
            setPage('match');
            void Haptics.notificationAsync(
              Haptics.NotificationFeedbackType.Success,
            );
          }
        }
      } catch (pollError) {
        if (alive) setError(apiMessage(pollError));
      }
    };
    void poll();
    const timer = setInterval(() => void poll(), 2200);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [page, playerId]);

  async function openMatch(matchId: string) {
    const current = await getMatch({ matchId, playerId });
    setMatch(current);
    setPage('match');
  }

  async function enterQueue(selectedMode: QueueInputMode, code?: string) {
    const cleanName = displayName.trim();
    if (cleanName.length < 2) {
      setNameError(true);
      setError(tr('اكتب اسم القائد في الأعلى (حرفان على الأقل) ثم ابدأ.', 'Type your commander name above (two letters or more), then start.'));
      return;
    }
    setBusy(true);
    setPending(selectedMode);
    setError('');
    setNameError(false);
    setMode(selectedMode);
    try {
      await wallet.setName(cleanName);
      const status = await joinMatchQueue({
        playerId,
        displayName: cleanName,
        mode: selectedMode,
        roomCode: code,
      });
      setQueue(status);
      setQueueAt(Date.now());
      setQueuedSince(Date.now());
      if (status.status === 'matched' && status.matchId) {
        await openMatch(status.matchId);
      } else {
        setPage('queue');
      }
    } catch (joinError) {
      setError(apiMessage(joinError));
    } finally {
      setBusy(false);
      setPending(null);
    }
  }

  async function leaveQueue() {
    if (!playerId) return;
    setBusy(true);
    try {
      await cancelMatchQueue(playerId);
    } catch {
      // The local exit still succeeds if the waiting entry already expired.
    } finally {
      setQueue(null);
      setBusy(false);
      setPage('modes');
    }
  }

  if (page === 'match' && match) {
    return (
      <OnlineGame
        key={match.matchId}
        initial={match}
        playerId={playerId}
        wallet={wallet}
        onExit={() => {
          setMatch(null);
          setPage('modes');
        }}
      />
    );
  }

  if (page === 'queue') {
    const current = queue;
    return (
      <LinearGradient
        colors={['#0D0D0E', '#1A1B1D', '#0B0B0C']}
        style={[styles.full, { paddingTop: safeTop, paddingBottom: safeBottom }]}
      >
        <View style={styles.queuePage}>
          <View style={styles.radar}>
            <View style={styles.radarRingLarge} />
            <View style={styles.radarRingSmall} />
            <View style={styles.radarSweep} />
            <View style={styles.radarCore}>
              <Ionicons name="radio-outline" size={34} color="#FFFFFF" />
            </View>
          </View>
          <Text style={styles.queueTitle}>
            {mode === 'royale'
              ? tr('ساحة المعركة الكبرى', 'Battle royale lobby')
              : mode === 'private'
                ? tr('غرفة خاصة', 'Private room')
                : tr('جارٍ البحث عن خصم', 'Searching for an opponent')}
          </Text>
          <Text style={styles.queueSub}>
            {mode === 'royale'
              ? tr(`تبدأ الحرب عند انتهاء العد التنازلي بكل من دخل، أو فور اكتمال ${current?.requiredPlayers ?? 100} لاعب.`, `The war starts when the countdown ends with everyone who joined, or as soon as ${current?.requiredPlayers ?? 100} players are in.`)
              : mode === 'private'
                ? tr('أرسل هذا الرقم لصديقك. تبدأ المواجهة فور دخوله.', 'Send this code to your friend. The match starts as soon as they join.')
                : tr('نبحث عن خصم حقيقي لمباراة فردية', 'Looking for a real opponent for a 1v1')}
          </Text>
          {mode === 'private' ? (
            <View style={styles.queueCount}>
              <Text selectable style={styles.roomCode}>{current?.roomCode ?? '······'}</Text>
              <Text style={styles.queueCountLabel}>{tr('رقم الغرفة', 'Room code')}</Text>
            </View>
          ) : mode === 'royale' && current?.startsAt ? (
            <View style={styles.queueCount}>
              <Text style={styles.countdown}>{clock(current.startsAt - current.serverNow - (now - queueAt))}</Text>
              <Text style={styles.queueCountLabel}>
                {tr(`${current.playersWaiting} / ${current.requiredPlayers} لاعب في الساحة`, `${current.playersWaiting} / ${current.requiredPlayers} players in the lobby`)}
              </Text>
            </View>
          ) : (
            <View style={styles.queueCount}>
              <Text style={styles.queueCountValue}>
                {current?.playersWaiting ?? 1} / {current?.requiredPlayers ?? 2}
              </Text>
              <Text style={styles.queueCountLabel}>{tr('لاعبون جاهزون', 'Players ready')}</Text>
            </View>
          )}
          <View style={styles.searchLine}>
            <ActivityIndicator color="#FFFFFF" />
            <Text style={styles.searchText}>
              {mode === 'private' ? tr('بانتظار صديقك...', 'Waiting for your friend...') : tr('البحث مستمر تلقائياً...', 'Still searching...')}
            </Text>
          </View>
          {stats ? (
            <Text style={styles.onlineNow}>{tr(`${stats.online} لاعب متصل الآن`, `${stats.online} players online now`)}</Text>
          ) : null}
          {!!error && <Text style={styles.error}>{error}</Text>}
          {mode === 'private' && current?.roomCode ? (
            <Button
              icon="share-social-outline"
              label={tr('أرسل الرقم لصديقك', 'Send the code to your friend')}
              style={styles.shareButton}
              onPress={() => {
                void Share.share({
                  message: tr(
                    `تعال نلعب Apex! افتح اللعبة ← فردي 1 ضد 1 ← مع صديق خاص، واكتب رقم الغرفة: ${current.roomCode}`,
                    `Let's play Apex! Open the game → Solo 1 v 1 → With a friend, and enter room code: ${current.roomCode}`,
                  ),
                }).catch(() => undefined);
              }}
            />
          ) : null}
          {now - queuedSince >= WAIT_OFFER_MS ? (
            <Button
              tone="secondary"
              icon="hardware-chip-outline"
              label={tr('العب ضد الكمبيوتر وأنت تنتظر', 'Play the computer while you wait')}
              style={styles.waitButton}
              onPress={() => onPlayWhileWaiting(mode, queuedSince)}
            />
          ) : null}
          <Button
            tone="secondary"
            label={mode === 'private' ? tr('إغلاق الغرفة', 'Close room') : tr('إلغاء البحث', 'Cancel search')}
            disabled={busy}
            style={styles.outlineButton}
            onPress={leaveQueue}
          />
        </View>
      </LinearGradient>
    );
  }

  const online = !!stats && !statsOffline;
  const lobbyLeft = stats?.lobbyStartsAt ? stats.lobbyStartsAt - stats.serverNow - (now - statsAt) : null;

  return (
    <LinearGradient
      colors={page === 'home' ? ['#000000', '#000000', '#000000'] : ['#0B0B0C', '#161617', '#0D0D0E']}
      locations={[0, 0.55, 1]}
      style={styles.full}
    >
      {page === 'home' && (
        <View style={StyleSheet.absoluteFill} pointerEvents="none">
          <WarGlobe width={width} height={height} />
        </View>
      )}
      {page === 'home' ? (
        // The home screen never scrolls: the globe behind it stays put and nothing drags.
        <View style={[styles.homePage, { paddingTop: safeTop + 8, paddingBottom: safeBottom + 24 }]}>
          <View>
            {/* Language choice, first thing on the first screen. English is the default. */}
            <View style={styles.langBar} accessibilityRole="radiogroup">
              {LANGS.map((option) => (
                <Pressable
                  key={option.key}
                  onPress={() => {
                    if (option.key !== lang) setLang(option.key);
                    void Haptics.selectionAsync();
                  }}
                  style={[styles.langOption, lang === option.key && styles.langOptionActive]}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: lang === option.key }}
                >
                  <Text style={[styles.langText, lang === option.key && styles.langTextActive]}>{option.label}</Text>
                </Pressable>
              ))}
            </View>
            <Text style={styles.brandName}>Apex</Text>
          </View>
          {/* Play sits in the middle of the screen, over the globe. */}
          <View style={styles.playCenter} pointerEvents="box-none">
            <View style={styles.homeActions}>
              <Button
                large
                haptic="impact"
                icon="play"
                label={tr('ابدأ اللعب', 'Play')}
                onPress={() => setPage('modes')}
              />
              {hasCampaign ? (
                <Button tone="secondary" icon="play-forward" label={tr('استكمال حملتك', 'Continue your campaign')} onPress={onContinue} />
              ) : null}
            </View>
          </View>
          {/* The head-count only when there is one: an offline phone can still play the computer. */}
          {stats && !statsOffline ? (
            <View style={styles.homeFoot}>
              <LiveCount stats={stats} offline={false} center />
            </View>
          ) : null}
        </View>
      ) : (
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingTop: safeTop + 8, paddingBottom: safeBottom + 24 },
        ]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {/* Back sits where reading starts: on the left in English, on the right in Arabic. */}
        <View style={[styles.topBar, { flexDirection: isArabic() ? 'row' : 'row-reverse' }]}>
          <LiveCount stats={stats} offline={statsOffline} />
          <IconButton
            icon={isArabic() ? 'arrow-forward' : 'arrow-back'}
            size={40}
            iconSize={19}
            label={tr('رجوع', 'Back')}
            onPress={() => {
              setError('');
              setNameError(false);
              setPage(page === 'ai' ? 'modes' : 'home');
            }}
          />
        </View>

        {page === 'modes' && (
          <View style={styles.section}>
            <CommanderBar
              name={displayName}
              onName={(next) => {
                setDisplayName(next);
                if (nameError && next.trim().length >= 2) {
                  setNameError(false);
                  setError('');
                }
              }}
              nameError={nameError}
              points={wallet.points}
              account={wallet.account}
              boardOpen={!!board}
              onBoard={() => {
                if (board) {
                  setBoard(null);
                  return;
                }
                getLeaderboard().then(setBoard).catch(() => setBoard([]));
              }}
            />
            {board ? (
              <View style={styles.boardBox}>
                <Text style={styles.boardTitle}>{tr('أفضل القادة في مباريات 1 ضد 1', 'Top commanders in rated 1 v 1')}</Text>
                {wallet.account ? (
                  <Text style={styles.friendHint}>
                    {tr(`تقييمك ${wallet.account.rating} · ${wallet.account.wins} فوز · ${wallet.account.losses} خسارة`, `Your rating ${wallet.account.rating} · ${wallet.account.wins}W ${wallet.account.losses}L`)}
                  </Text>
                ) : null}
                <View style={styles.board}>
                  {board.length ? board.slice(0, 10).map((row, index) => (
                    <View key={row.publicId} style={[styles.boardRow, dirRow()]}>
                      <Text style={[styles.boardName, row.publicId === wallet.account?.publicId && styles.boardMe]} numberOfLines={1}>
                        {index + 1}. {row.name}
                      </Text>
                      <Text style={styles.boardValue}>{row.rating} · {row.wins}/{row.losses}</Text>
                    </View>
                  )) : (
                    <Text style={styles.friendHint}>{tr('لا توجد مباريات مصنّفة بعد. كن الأول!', 'No rated matches yet. Be the first!')}</Text>
                  )}
                </View>
              </View>
            ) : null}
            {!!error && <Text style={styles.modeError}>{error}</Text>}

            {rejoinId ? (
              <View style={[styles.rejoin, dirRow()]}>
                <Ionicons name="flash" size={18} color="#F1C470" />
                <View style={[styles.rejoinCopy, dirStart()]}>
                  <Text style={styles.rejoinTitle}>{tr('مباراتك ما زالت مستمرة', 'Your match is still on')}</Text>
                  <Text style={styles.rejoinSub}>{tr('الكمبيوتر يدير دولتك أثناء غيابك.', 'The computer runs your nation while you are away.')}</Text>
                </View>
                <Button
                  compact
                  icon="return-down-forward"
                  label={tr('عُد للمعركة', 'Rejoin')}
                  loading={pending === 'rejoin'}
                  disabled={busy && pending !== 'rejoin'}
                  onPress={() => {
                    setBusy(true);
                    setPending('rejoin');
                    openMatch(rejoinId)
                      .catch((rejoinError: unknown) => {
                        setRejoinId(null);
                        setError(apiMessage(rejoinError));
                      })
                      .finally(() => {
                        setBusy(false);
                        setPending(null);
                      });
                  }}
                />
              </View>
            ) : null}

            <Text style={styles.modesHeading}>{tr('اختر طريقة اللعب', 'Choose how to play')}</Text>

            <ModeTile
              kind="royale"
              kicker={tr('معركة كبرى', 'Battle royale')}
              title={tr('100 قائد على خريطة واحدة', '100 commanders, one map')}
              facts={[tr('حتى 100 لاعب', 'Up to 100'), tr('60 دقيقة', '60 min'), tr('الكل ضد الكل', 'Free for all')]}
              live={!online
                ? tr('يحتاج اتصالاً بالخادم', 'Needs the game server')
                : stats!.lobbyPlayers > 0
                  ? tr(
                    `${stats!.lobbyPlayers} في الساحة${lobbyLeft !== null && lobbyLeft > 0 ? ` · تبدأ بعد ${clock(lobbyLeft)}` : ''}`,
                    `${stats!.lobbyPlayers} in the lobby${lobbyLeft !== null && lobbyLeft > 0 ? ` · starts in ${clock(lobbyLeft)}` : ''}`,
                  )
                  : tr('الساحة فارغة: أول من يدخل يبدأ عدّاً تنازلياً من 3 دقائق.', 'The lobby is empty: the first to join starts a 3-minute countdown.')}
              liveOn={online && stats!.lobbyPlayers > 0}
              primary={{
                label: tr('ادخل الساحة', 'Join the lobby'),
                icon: 'people',
                loading: pending === 'royale',
                disabled: busy && pending !== 'royale',
                onPress: () => void enterQueue('royale'),
              }}
            />

            <ModeTile
              kind="duel"
              kicker={tr('مواجهة مباشرة', 'Head to head')}
              title={tr('أنت ضد قائد حقيقي', 'You against a real commander')}
              facts={[tr('1 ضد 1', '1 v 1'), tr('45 دقيقة', '45 min'), tr('مصنّفة', 'Rated')]}
              live={!online
                ? tr('يحتاج اتصالاً بالخادم', 'Needs the game server')
                : stats!.waiting > 0
                  ? tr(`${stats!.waiting} ينتظر خصماً الآن: ادخل وتبدأ المباراة فوراً.`, `${stats!.waiting} waiting for an opponent: join and it starts at once.`)
                  : tr('لا أحد ينتظر الآن: ادخل وتواجه أول قادم، والعب ضد الكمبيوتر حتى يصل.', 'Nobody is waiting: join to meet the next one in, and play the computer until then.')}
              liveOn={online && stats!.waiting > 0}
              primary={{
                label: tr('ابحث عن خصم', 'Find an opponent'),
                icon: 'search',
                loading: pending === 'solo-pvp',
                disabled: busy && pending !== 'solo-pvp',
                onPress: () => void enterQueue('solo-pvp'),
              }}
              secondary={{
                label: tr('مع صديق', 'With a friend'),
                icon: friendOpen ? 'chevron-up' : 'people-circle-outline',
                onPress: () => setFriendOpen(!friendOpen),
              }}
            >
              {friendOpen ? (
                <View style={styles.friendPanel}>
                  <Text style={styles.friendHint}>
                    {tr('أنشئ غرفة وأرسل رقمها لصديقك، أو اكتب رقم غرفته وادخلا معاً.', 'Create a room and send its code to your friend, or type their code to join them.')}
                  </Text>
                  <Button
                    tone="secondary"
                    icon="add-circle-outline"
                    label={tr('إنشاء غرفة خاصة', 'Create a private room')}
                    loading={pending === 'private' && !roomCode}
                    disabled={busy}
                    onPress={() => void enterQueue('private')}
                  />
                  <View style={[styles.codeRow, dirRow()]}>
                    <TextInput
                      value={roomCode}
                      onChangeText={(text) => setRoomCode(text.replace(/[^0-9]/g, '').slice(0, 6))}
                      keyboardType="number-pad"
                      maxLength={6}
                      placeholder={tr('رقم الغرفة', 'Room code')}
                      placeholderTextColor="#6E6F77"
                      style={[styles.nameInput, styles.codeInput]}
                      textAlign="center"
                    />
                    <Button
                      tone="secondary"
                      icon="enter-outline"
                      label={tr('دخول', 'Join')}
                      loading={pending === 'private' && !!roomCode}
                      disabled={busy}
                      onPress={() => {
                        if (roomCode.length !== 6) {
                          setError(tr('رقم الغرفة من 6 أرقام.', 'The room code has 6 digits.'));
                          return;
                        }
                        void enterQueue('private', roomCode);
                      }}
                    />
                  </View>
                </View>
              ) : null}
            </ModeTile>

            <ModeTile
              kind="ai"
              kicker={tr('حملة فردية', 'Single player')}
              title={tr('ضد الكمبيوتر', 'Versus the computer')}
              facts={[tr('بدون إنترنت', 'Offline'), tr('3 مستويات', '3 levels'), tr('حفظ تلقائي', 'Auto-save')]}
              live={hasCampaign
                ? tr('لديك حملة محفوظة على هذا الجهاز.', 'You have a saved campaign on this device.')
                : tr('جاهزة فوراً، بلا انتظار ولا إنترنت.', 'Ready at once: no waiting, no internet.')}
              liveOn={hasCampaign}
              primary={hasCampaign
                ? { label: tr('استكمال الحملة', 'Continue'), icon: 'play', onPress: onContinue }
                : { label: tr('حملة جديدة', 'New campaign'), icon: 'flag', onPress: () => { setError(''); setPage('ai'); } }}
              secondary={hasCampaign
                ? { label: tr('حملة جديدة', 'New'), icon: 'add', onPress: () => { setError(''); setPage('ai'); } }
                : undefined}
            />
          </View>
        )}

        {page === 'ai' && (
          <View style={styles.section}>
            <Text style={styles.sectionKicker}>{tr('الحملة الفردية', 'Single player')}</Text>
            <Text style={styles.sectionTitle}>{tr('حدد درجة الصعوبة', 'Choose difficulty')}</Text>
            <Text style={styles.sectionDescription}>
              {tr('قارن الأرقام واختر. تستطيع بدء حملة أخرى بصعوبة مختلفة متى شئت.', 'Compare the numbers and pick. You can start another campaign at a different level any time.')}
            </Text>
            <View style={[styles.levels, dirRow()]} accessibilityRole="radiogroup">
              {LEVELS.map((level) => (
                <DifficultyOption
                  key={level.key}
                  active={difficulty === level.key}
                  color={level.color}
                  icon={level.icon}
                  title={DIFFICULTY_TITLES[level.key]()}
                  level={level.level}
                  recommended={level.key === 'normal'}
                  facts={[
                    { label: tr('خزينة البداية', 'Starting treasury'), value: `×${STARTING_CHEST[level.key]}` },
                    { label: tr('يهاجمك إذا تفوّق عليك', 'Edge rivals need to attack'), value: `×${VS_PLAYER[level.key].edge}` },
                  ]}
                  onPress={() => setDifficulty(level.key)}
                />
              ))}
            </View>
            <Text style={styles.levelSummary}>{DIFFICULTY_SUMMARY[difficulty]()}</Text>
            <Button
              large
              haptic="impact"
              icon="map"
              label={tr('اختيار الدولة', 'Choose nation')}
              style={styles.setupButton}
              onPress={() => onStartAI(difficulty)}
            />
          </View>
        )}
      </ScrollView>
      )}
    </LinearGradient>
  );
}

/**
 * Asks once, on the first online match, for permission to warn the player when their nation is
 * attacked while the app is closed. Quietly does nothing where push is unavailable (web, Expo Go).
 */
async function registerForPush(): Promise<string | null> {
  if (Platform.OS === 'web') return null;
  try {
    const Notifications = await import('expo-notifications');
    const current = await Notifications.getPermissionsAsync();
    const granted = current.granted || (current.canAskAgain && (await Notifications.requestPermissionsAsync()).granted);
    if (!granted) return null;
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('battles', {
        name: tr('تنبيهات المعارك', 'Battle alerts'),
        importance: Notifications.AndroidImportance.HIGH,
      });
    }
    const projectId = Constants.expoConfig?.extra?.eas?.projectId as string | undefined;
    const token = await Notifications.getExpoPushTokenAsync(projectId ? { projectId } : undefined);
    return token.data;
  } catch {
    return null;
  }
}

/** An online match: the same game screen as the war against the computer, fed by the server. */
function OnlineGame({
  initial,
  playerId,
  wallet,
  onExit,
}: {
  initial: MatchState;
  playerId: string;
  wallet: Wallet;
  onExit: () => void;
}) {
  const campaign = useOnlineCampaign(initial, playerId, onExit);
  const { online } = campaign;
  const { refresh, setPushToken } = wallet;
  // The server pays the winners; re-read the balance and record once the match ends.
  useEffect(() => {
    if (online.finished) refresh();
  }, [online.finished, refresh]);
  useEffect(() => {
    void registerForPush().then((token) => token && setPushToken(token));
  }, [setPushToken]);
  return <GameScreen campaign={campaign} wallet={wallet} onExit={onExit} />;
}

const styles = StyleSheet.create({
  full: { flex: 1 },
  // Capped so the cards keep phone proportions in landscape and on tablets.
  content: { flexGrow: 1, paddingHorizontal: 20, width: '100%', maxWidth: 640, alignSelf: 'center' },
  topBar: {
    minHeight: 42,
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  homePage: { flex: 1, paddingHorizontal: 20, alignItems: 'center' },
  playCenter: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 20 },
  langBar: {
    flexDirection: 'row',
    alignSelf: 'center',
    gap: 2,
    padding: 3,
    marginBottom: 18,
    borderRadius: 9,
    backgroundColor: 'rgba(18, 18, 20, 0.85)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
  },
  langOption: { minWidth: 84, alignItems: 'center', paddingHorizontal: 14, paddingVertical: 7, borderRadius: 6 },
  langOptionActive: { backgroundColor: 'rgba(255, 255, 255, 0.14)' },
  langText: { color: '#8E9096', fontSize: 13, fontWeight: '600' },
  langTextActive: { color: '#FFFFFF', fontWeight: '700' },
  brandName: {
    color: '#EEEEEF',
    fontSize: 34,
    lineHeight: 42,
    fontWeight: '800',
    letterSpacing: 4,
    textAlign: 'center',
    writingDirection: 'ltr',
  },
  section: { paddingTop: 30 },
  sectionKicker: { color: '#E4E4E7', fontSize: 10, fontWeight: '700', textAlign: 'auto', letterSpacing: 1.2 },
  sectionTitle: { color: '#EDEEEF', fontSize: 28, lineHeight: 39, fontWeight: '800', textAlign: 'auto' },
  sectionDescription: { color: '#95969D', fontSize: 12, lineHeight: 20, textAlign: 'auto', marginBottom: 20 },
  nameInput: { minHeight: 44, borderRadius: 8, borderWidth: 1, borderColor: '#3B3B3F', backgroundColor: '#0F1011', color: '#EFF0F1', paddingHorizontal: 13, fontSize: 12 },
  setupButton: { marginTop: 20 },
  queuePage: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 28 },
  radar: { width: 210, height: 210, alignItems: 'center', justifyContent: 'center', marginBottom: 30 },
  radarRingLarge: { position: 'absolute', width: 204, height: 204, borderRadius: 105, borderWidth: 1, borderColor: '#3E3F44' },
  radarRingSmall: { position: 'absolute', width: 125, height: 125, borderRadius: 65, borderWidth: 1, borderColor: '#3E3F44' },
  radarSweep: { position: 'absolute', width: 100, height: 1, backgroundColor: '#FFFFFF', transform: [{ translateX: 50 }, { rotate: '-28deg' }] },
  radarCore: { width: 72, height: 72, borderRadius: 40, backgroundColor: '#232325', alignItems: 'center', justifyContent: 'center' },
  queueTitle: { color: '#EDEEEF', fontSize: 26, fontWeight: '800' },
  queueSub: { color: '#93959C', fontSize: 12, lineHeight: 20, textAlign: 'center', marginTop: 8 },
  queueCount: { marginTop: 25, alignItems: 'center' },
  queueCountValue: { color: '#FFFFFF', fontSize: 28, fontWeight: '800' },
  queueCountLabel: { color: '#787981', fontSize: 10, marginTop: 3 },
  searchLine: { flexDirection: 'row', gap: 8, alignItems: 'center', marginTop: 22 },
  searchText: { color: '#A9AAB0', fontSize: 11 },
  error: { color: '#F28A83', fontSize: 10, textAlign: 'center', marginTop: 12 },
  outlineButton: { width: '100%', marginTop: 28 },
  roomCode: { color: '#F1C470', fontSize: 40, fontWeight: '800', letterSpacing: 8, writingDirection: 'ltr' },
  countdown: { color: '#FFFFFF', fontSize: 48, fontWeight: '800', writingDirection: 'ltr', fontVariant: ['tabular-nums'] },
  friendHint: { color: '#888991', fontSize: 9, lineHeight: 15, textAlign: 'auto' },
  codeRow: { flexDirection: 'row', gap: 8 },
  codeInput: { flex: 1, letterSpacing: 4, fontSize: 15, fontWeight: '700' },
  onlineNow: { color: '#787981', fontSize: 10, marginTop: 10 },
  shareButton: { width: '100%', marginTop: 22 },
  waitButton: { width: '100%', marginTop: 12 },
  board: { gap: 4, paddingBottom: 4 },
  boardRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 8 },
  boardName: { flex: 1, color: '#A9AAB0', fontSize: 10, textAlign: 'auto' },
  boardMe: { color: '#F1C470', fontWeight: '800' },
  boardValue: { color: '#787981', fontSize: 10, writingDirection: 'ltr' },
  homeActions: { width: '100%', maxWidth: 280, alignSelf: 'center', gap: 10 },
  homeFoot: { position: 'absolute', left: 0, right: 0, bottom: 0, alignItems: 'center' },
  modesHeading: { color: '#8C8E96', fontSize: 11, fontWeight: '800', textAlign: 'auto', marginTop: 22, marginBottom: 10 },
  modeError: { color: '#F28A83', fontSize: 11, lineHeight: 17, textAlign: 'auto', marginTop: 10 },
  boardBox: { marginTop: 10, padding: 12, gap: 8, borderRadius: 10, borderWidth: 1, borderColor: '#2A2B2F', backgroundColor: '#121315' },
  boardTitle: { color: '#ECEDEF', fontSize: 12, fontWeight: '800', textAlign: 'auto' },
  rejoin: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 12,
    padding: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#5C4A26',
    backgroundColor: '#1E1A11',
  },
  rejoinCopy: { flex: 1, alignItems: 'flex-start' },
  rejoinTitle: { color: '#F1C470', fontSize: 13, fontWeight: '800', textAlign: 'auto' },
  rejoinSub: { color: '#9A8B6A', fontSize: 10, marginTop: 2, textAlign: 'auto' },
  friendPanel: { gap: 9, paddingHorizontal: 14, paddingBottom: 14, marginTop: -2 },
  levels: { flexDirection: 'row', gap: 8 },
  levelSummary: { color: '#B5B7BD', fontSize: 12, lineHeight: 20, textAlign: 'auto', marginTop: 14, minHeight: 40 },
});
