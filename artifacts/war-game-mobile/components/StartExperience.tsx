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
import { isArabic, tr, type Lang } from '@/engine';
import { useLanguage } from '@/hooks/useLanguage';
import { useOnlineCampaign } from '@/hooks/useOnlineCampaign';
import type { Wallet } from '@/hooks/useWallet';
import { WarGlobe } from '@/components/WarGlobe';
import { GameScreen } from '@/components/game/GameScreen';

/** After this long without a match, offer a game against the computer in the meantime. */
const WAIT_OFFER_MS = 45_000;
/** Each language is named in itself, so either reader finds theirs. */
const LANGS: { key: Lang; label: string }[] = [
  { key: 'en', label: 'English' },
  { key: 'ar', label: 'العربية' },
];
type Difficulty = 'easy' | 'normal' | 'hard';
type Page = 'home' | 'modes' | 'ai' | 'queue' | 'match';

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
  const [board, setBoard] = useState<LeaderboardRow[] | null>(null);

  useEffect(() => {
    if (!displayName && wallet.name) setDisplayName(wallet.name);
  }, [wallet.name, displayName]);

  // How many commanders are around, shown small on the mode and waiting screens.
  useEffect(() => {
    if (page !== 'modes' && page !== 'queue') return;
    let alive = true;
    const load = () => getOnlineStats().then((next) => alive && setStats(next)).catch(() => undefined);
    void load();
    const timer = setInterval(load, 10_000);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [page]);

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

  // The royale countdown ticks every second while waiting.
  useEffect(() => {
    if (page !== 'queue') return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [page]);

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
      setError(tr('اكتب اسماً من حرفين على الأقل قبل البحث.', 'Enter a name of at least two letters before searching.'));
      return;
    }
    setBusy(true);
    setError('');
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
            <Pressable
              onPress={() => {
                void Share.share({
                  message: tr(
                    `تعال نلعب Apex! افتح اللعبة ← فردي 1 ضد 1 ← مع صديق خاص، واكتب رقم الغرفة: ${current.roomCode}`,
                    `Let's play Apex! Open the game → Solo 1 v 1 → With a friend, and enter room code: ${current.roomCode}`,
                  ),
                }).catch(() => undefined);
              }}
              style={({ pressed }) => [styles.shareButton, pressed && styles.pressed]}
            >
              <Ionicons name="share-social-outline" size={17} color="#111111" />
              <Text style={styles.compactButtonText}>{tr('أرسل الرقم لصديقك', 'Send the code to your friend')}</Text>
            </Pressable>
          ) : null}
          {now - queuedSince >= WAIT_OFFER_MS ? (
            <Pressable
              onPress={() => onPlayWhileWaiting(mode, queuedSince)}
              style={({ pressed }) => [styles.waitButton, pressed && styles.pressed]}
            >
              <Ionicons name="hardware-chip-outline" size={16} color="#7FA8FF" />
              <Text style={styles.waitButtonText}>
                {tr('العب ضد الكمبيوتر وأنت تنتظر', 'Play the computer while you wait')}
              </Text>
            </Pressable>
          ) : null}
          <Pressable
            onPress={leaveQueue}
            disabled={busy}
            style={({ pressed }) => [
              styles.outlineButton,
              pressed && styles.pressed,
            ]}
          >
            <Text style={styles.outlineButtonText}>{mode === 'private' ? tr('إغلاق الغرفة', 'Close room') : tr('إلغاء البحث', 'Cancel search')}</Text>
          </Pressable>
        </View>
      </LinearGradient>
    );
  }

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
                  <Ionicons name="language" size={14} color={lang === option.key ? '#111111' : '#ADAEB4'} />
                  <Text style={[styles.langText, lang === option.key && styles.langTextActive]}>{option.label}</Text>
                </Pressable>
              ))}
            </View>
            <Text style={styles.brandName}>Apex</Text>
          </View>
          {/* Play sits in the middle of the screen, over the globe. */}
          <View style={styles.playCenter} pointerEvents="box-none">
            <Pressable
              onPress={() => {
                setPage('modes');
                void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
              }}
              style={({ pressed }) => [
                styles.playButton,
                pressed && styles.pressed,
              ]}
            >
              <Ionicons name="play" size={19} color="#111111" />
              <Text style={styles.playButtonText}>{tr('ابدأ اللعب', 'Play')}</Text>
            </Pressable>
          </View>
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
        <View style={styles.topBar}>
          <View style={styles.onlineBadge}>
            <View style={styles.onlineDot} />
            <Text style={styles.onlineText}>
              {stats ? tr(`${stats.online} متصل الآن`, `${stats.online} online now`) : tr('الخوادم متصلة', 'Servers online')}
            </Text>
          </View>
          <Pressable
            onPress={() => {
              setError('');
              setPage(page === 'ai' ? 'modes' : 'home');
            }}
            style={styles.backButton}
          >
            <Ionicons name={isArabic() ? 'arrow-forward' : 'arrow-back'} size={19} color="#E1E2E4" />
          </Pressable>
        </View>

        {page === 'modes' && (
          <View style={styles.section}>
            <Text style={styles.sectionKicker}>{tr('اختر ساحة الصراع', 'Choose your battlefield')}</Text>
            <Text style={styles.sectionTitle}>{tr('كيف تريد أن تقود الحرب؟', 'How do you want to lead the war?')}</Text>
            <Text style={styles.sectionDescription}>
              {tr('كل طور يملك قواعد مطابقة مختلفة، لكن الحدود والتضاريس تؤثر في جميع المعارك.', 'Each mode has its own matchmaking, but borders and terrain shape every battle.')}
            </Text>
            {rejoinId && (
              <ModeCard
                icon="flash"
                label={tr('مباراة جارية', 'Match in progress')}
                title={tr('العودة إلى المعركة', 'Return to the battle')}
                description={tr('مباراتك الأونلاين ما زالت مستمرة. أثناء غيابك يدير الكمبيوتر دولتك.', 'Your online match is still running. While you are away the computer runs your nation.')}
                accent="#F1C470"
                badge={tr('أونلاين', 'Online')}
                onPress={() => {
                  setBusy(true);
                  openMatch(rejoinId)
                    .catch((rejoinError: unknown) => {
                      setRejoinId(null);
                      setError(apiMessage(rejoinError));
                    })
                    .finally(() => setBusy(false));
                }}
              />
            )}
            <ModeCard
              icon="earth"
              label={tr('معركة كبرى', 'Battle royale')}
              title={tr('حتى 100 لاعب · عدّ تنازلي 3 دقائق', 'Up to 100 players · 3 min countdown')}
              description={tr('ادخل الساحة، وبعد 3 دقائق تبدأ الحرب بكل من حضر حتى لو كانوا 30. كل قائد ضد الجميع، والكمبيوتر يدير بقية الدول.', 'Join the lobby; after 3 minutes the war starts with everyone there, even if only 30 came. Every commander for themselves, the computer runs the other nations.')}
              accent="#5ECF9A"
              badge={tr('أونلاين', 'Online')}
              onPress={() => {
                setMode('royale');
                setError('');
              }}
              footer={
                mode === 'royale' ? (
                  <OnlineForm
                    name={displayName}
                    setName={setDisplayName}
                    error={error}
                    busy={busy}
                    onStart={() => void enterQueue('royale')}
                    button={tr('ادخل الساحة', 'Join the lobby')}
                  />
                ) : undefined
              }
            />
            <ModeCard
              icon="person"
              label={tr('مواجهة مباشرة', 'Head to head')}
              title={tr('فردي · 1 ضد 1', 'Solo · 1 v 1')}
              description={tr('أنت وخصم حقيقي على خريطة العالم، والكمبيوتر يدير بقية الدول. العب مع غريب أو مع صديقك برقم غرفة خاصة.', 'You and a real opponent on the world map, the computer runs the rest. Play a stranger, or a friend with a private room code.')}
              accent="#FFFFFF"
              badge={tr('أونلاين', 'Online')}
              onPress={() => {
                setMode('solo-pvp');
                setError('');
              }}
              footer={
                mode === 'solo-pvp' || mode === 'private' ? (
                  <OnlineForm
                    name={displayName}
                    setName={setDisplayName}
                    error={error}
                    busy={busy}
                    onStart={() => void enterQueue('solo-pvp')}
                    button={tr('ابحث عن خصم', 'Find an opponent')}
                  >
                    <Pressable
                      onPress={() => {
                        if (board) {
                          setBoard(null);
                          return;
                        }
                        getLeaderboard().then(setBoard).catch(() => setBoard([]));
                      }}
                      style={styles.rankRow}
                    >
                      <Ionicons name="trophy-outline" size={14} color="#F1C470" />
                      <Text style={styles.rankText}>
                        {wallet.account
                          ? tr(`تقييمك ${wallet.account.rating} · ${wallet.account.wins} فوز · ${wallet.account.losses} خسارة`, `Rating ${wallet.account.rating} · ${wallet.account.wins}W ${wallet.account.losses}L`)
                          : tr('ترتيب اللاعبين', 'Leaderboard')}
                      </Text>
                      <Text style={styles.rankLink}>{board ? tr('إخفاء', 'Hide') : tr('الترتيب', 'Top players')}</Text>
                    </Pressable>
                    {board ? (
                      <View style={styles.board}>
                        {board.length ? board.slice(0, 10).map((row, index) => (
                          <View key={row.publicId} style={styles.boardRow}>
                            <Text style={[styles.boardName, row.publicId === wallet.account?.publicId && styles.boardMe]} numberOfLines={1}>
                              {index + 1}. {row.name}
                            </Text>
                            <Text style={styles.boardValue}>{row.rating} · {row.wins}/{row.losses}</Text>
                          </View>
                        )) : (
                          <Text style={styles.friendHint}>{tr('لا توجد مباريات مصنّفة بعد. كن الأول!', 'No rated matches yet. Be the first!')}</Text>
                        )}
                      </View>
                    ) : null}
                    <View style={styles.friendBox}>
                      <View style={styles.friendHeader}>
                        <Ionicons name="people-circle-outline" size={16} color="#F1C470" />
                        <Text style={styles.friendTitle}>{tr('مع صديق خاص', 'With a friend')}</Text>
                      </View>
                      <Text style={styles.friendHint}>
                        {tr('أنشئ غرفة وأرسل رقمها لصديقك، أو اكتب رقم غرفته وادخلا معاً.', 'Create a room and send its code to your friend, or type their code to join them.')}
                      </Text>
                      <Pressable
                        onPress={() => void enterQueue('private')}
                        disabled={busy}
                        style={({ pressed }) => [styles.friendButton, (pressed || busy) && styles.pressed]}
                      >
                        <Ionicons name="add-circle-outline" size={16} color="#F1C470" />
                        <Text style={styles.friendButtonText}>{tr('إنشاء غرفة خاصة', 'Create a private room')}</Text>
                      </Pressable>
                      <View style={styles.codeRow}>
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
                        <Pressable
                          onPress={() => {
                            if (roomCode.length !== 6) {
                              setError(tr('رقم الغرفة من 6 أرقام.', 'The room code has 6 digits.'));
                              return;
                            }
                            void enterQueue('private', roomCode);
                          }}
                          disabled={busy}
                          style={({ pressed }) => [styles.joinButton, (pressed || busy) && styles.pressed]}
                        >
                          <Ionicons name="enter-outline" size={16} color="#111111" />
                          <Text style={styles.compactButtonText}>{tr('دخول', 'Join')}</Text>
                        </Pressable>
                      </View>
                    </View>
                  </OnlineForm>
                ) : undefined
              }
            />
            {hasCampaign && (
              <ModeCard
                icon="return-up-back"
                label={tr('حملة محفوظة', 'Saved campaign')}
                title={tr('استكمال الحملة', 'Continue campaign')}
                description={tr('العودة إلى آخر دور محفوظ', 'Return to your last saved turn')}
                accent="#FFFFFF"
                onPress={onContinue}
              />
            )}
            <ModeCard
              icon="hardware-chip"
              label={tr('حملة فردية', 'Single player')}
              title={tr('ضد الكمبيوتر', 'Versus computer')}
              description={tr('اختبر خططك في حملة محفوظة واختر مستوى ذكاء الخصم.', 'Test your plans in a saved campaign and pick the AI difficulty.')}
              accent="#7FA8FF"
              onPress={() => {
                setPage('ai');
                setError('');
              }}
            />
          </View>
        )}

        {page === 'ai' && (
          <View style={styles.section}>
            <Text style={styles.sectionKicker}>{tr('الحملة الفردية', 'Single player')}</Text>
            <Text style={styles.sectionTitle}>{tr('حدد درجة الصعوبة', 'Choose difficulty')}</Text>
            <Text style={styles.sectionDescription}>
              {tr('الصعوبة تغيّر عدوانية الخصوم وقوة الهجمات وسرعة توسعهم.', 'Difficulty changes how aggressive rivals are, how hard they hit and how fast they expand.')}
            </Text>
            <View style={styles.difficultyList}>
              <DifficultyCard
                active={difficulty === 'easy'}
                icon="leaf-outline"
                title={tr('سهلة', 'Easy')}
                description={tr('خصم حذر · هجمات أقل · وقت أكبر للتعلم', 'Cautious rivals · fewer attacks · more time to learn')}
                color="#68D5A2"
                onPress={() => setDifficulty('easy')}
              />
              <DifficultyCard
                active={difficulty === 'normal'}
                icon="shield-half-outline"
                title={tr('متوازنة', 'Balanced')}
                description={tr('قرارات محسوبة · ضغط عسكري متوسط', 'Measured decisions · moderate military pressure')}
                color="#FFFFFF"
                recommended
                onPress={() => setDifficulty('normal')}
              />
              <DifficultyCard
                active={difficulty === 'hard'}
                icon="flame-outline"
                title={tr('صعبة', 'Hard')}
                description={tr('خصم عدواني · قوات أكبر · أخطاءك مكلفة', 'Aggressive rivals · bigger forces · mistakes cost you')}
                color="#F17870"
                onPress={() => setDifficulty('hard')}
              />
            </View>
            <Pressable
              onPress={() => onStartAI(difficulty)}
              style={({ pressed }) => [
                styles.goldButton,
                styles.setupButton,
                pressed && styles.pressed,
              ]}
            >
              <Ionicons name="map" size={18} color="#111111" />
              <Text style={styles.goldButtonText}>{tr('اختيار الدولة', 'Choose nation')}</Text>
            </Pressable>
          </View>
        )}
      </ScrollView>
      )}
    </LinearGradient>
  );
}

function Feature({
  icon,
  label,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
}) {
  return (
    <View style={styles.feature}>
      <Ionicons name={icon} size={16} color="#E4E4E7" />
      <Text style={styles.featureText}>{label}</Text>
    </View>
  );
}

function ModeCard({
  icon,
  label,
  title,
  description,
  accent,
  badge,
  onPress,
  footer,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  title: string;
  description: string;
  accent: string;
  badge?: string;
  onPress: () => void;
  footer?: React.ReactNode;
}) {
  return (
    <View style={[styles.modeCard, footer ? { borderColor: accent } : undefined]}>
      <Pressable
        onPress={onPress}
        style={({ pressed }) => [
          styles.modeMain,
          pressed && styles.pressed,
        ]}
      >
        <View style={[styles.modeIcon, { backgroundColor: `${accent}19` }]}>
          <Ionicons name={icon} size={25} color={accent} />
        </View>
        <View style={styles.modeCopy}>
          <View style={styles.modeLabelRow}>
            {!!badge && (
              <View style={[styles.badge, { borderColor: `${accent}70` }]}>
                <View style={[styles.badgeDot, { backgroundColor: accent }]} />
                <Text style={[styles.badgeText, { color: accent }]}>{badge}</Text>
              </View>
            )}
            <Text style={[styles.modeLabel, { color: accent }]}>{label}</Text>
          </View>
          <Text style={styles.modeTitle}>{title}</Text>
          <Text style={styles.modeDescription}>{description}</Text>
        </View>
        <Ionicons name="chevron-back" size={18} color="#65676E" />
      </Pressable>
      {footer}
    </View>
  );
}

function OnlineForm({
  name,
  setName,
  error,
  busy,
  onStart,
  button,
  children,
}: {
  name: string;
  setName: (name: string) => void;
  error: string;
  busy: boolean;
  onStart: () => void;
  button: string;
  /** Extra ways in, under the main button (the private room). */
  children?: React.ReactNode;
}) {
  return (
    <View style={styles.onlineForm}>
      <TextInput
        value={name}
        onChangeText={setName}
        maxLength={24}
        placeholder={tr('اسم القائد', 'Commander name')}
        placeholderTextColor="#6E6F77"
        style={styles.nameInput}
        textAlign={isArabic() ? 'right' : 'left'}
        autoCapitalize="none"
      />
      {!!error && <Text style={styles.formError}>{error}</Text>}
      <Pressable
        onPress={onStart}
        disabled={busy}
        style={({ pressed }) => [
          styles.compactButton,
          (pressed || busy) && styles.pressed,
        ]}
      >
        {busy ? (
          <ActivityIndicator color="#111111" size="small" />
        ) : (
          <Ionicons name="search" size={17} color="#111111" />
        )}
        <Text style={styles.compactButtonText}>{button}</Text>
      </Pressable>
      {children}
    </View>
  );
}

function DifficultyCard({
  active,
  icon,
  title,
  description,
  color,
  recommended,
  onPress,
}: {
  active: boolean;
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  description: string;
  color: string;
  recommended?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.difficultyCard,
        active && { borderColor: color, backgroundColor: `${color}10` },
        pressed && styles.pressed,
      ]}
    >
      <View style={[styles.radio, active && { borderColor: color }]}>
        {active && <View style={[styles.radioInner, { backgroundColor: color }]} />}
      </View>
      <View style={styles.difficultyCopy}>
        <View style={styles.difficultyTitleRow}>
          {recommended && <Text style={styles.recommended}>{tr('موصى بها', 'Recommended')}</Text>}
          <Text style={styles.difficultyTitle}>{title}</Text>
        </View>
        <Text style={styles.difficultyDescription}>{description}</Text>
      </View>
      <View style={[styles.difficultyIcon, { backgroundColor: `${color}18` }]}>
        <Ionicons name={icon} size={22} color={color} />
      </View>
    </Pressable>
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
  content: { flexGrow: 1, paddingHorizontal: 20 },
  topBar: {
    minHeight: 42,
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  onlineBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    borderWidth: 1,
    borderColor: '#323336',
    backgroundColor: '#161617',
    borderRadius: 20,
    paddingHorizontal: 11,
    paddingVertical: 7,
  },
  onlineDot: { width: 6, height: 6, borderRadius: 4, backgroundColor: '#5ECF9A' },
  onlineText: { color: '#A3A4AA', fontSize: 10, fontWeight: '600' },
  seal: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 14,
    backgroundColor: '#1F2022',
    borderWidth: 1,
    borderColor: '#37373B',
  },
  backButton: {
    width: 40,
    height: 40,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#1D1D1F',
  },
  homePage: { flex: 1, paddingHorizontal: 20, alignItems: 'center' },
  playCenter: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 20 },
  langBar: {
    flexDirection: 'row',
    alignSelf: 'center',
    gap: 4,
    padding: 4,
    marginBottom: 18,
    borderRadius: 14,
    backgroundColor: 'rgba(29, 29, 31, 0.85)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
  },
  langOption: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 10 },
  langOptionActive: { backgroundColor: '#FFFFFF' },
  langText: { color: '#ADAEB4', fontSize: 13, fontWeight: '700' },
  langTextActive: { color: '#111111' },
  brandName: {
    color: '#EEEEEF',
    fontSize: 34,
    lineHeight: 42,
    fontWeight: '800',
    letterSpacing: 4,
    textAlign: 'center',
    writingDirection: 'ltr',
  },
  playButton: {
    width: '100%',
    maxWidth: 280,
    alignSelf: 'center',
    minHeight: 56,
    borderRadius: 18,
    backgroundColor: '#FFFFFF',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 9,
    shadowColor: '#5AA9FF',
    shadowOpacity: 0.55,
    shadowRadius: 22,
    shadowOffset: { width: 0, height: 0 },
    elevation: 10,
  },
  playButtonText: { color: '#111111', fontSize: 15, fontWeight: '800' },
  home: { flex: 1, justifyContent: 'center', alignItems: 'center', paddingTop: 14 },
  heroVisual: {
    width: 220,
    height: 220,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 5,
  },
  orbitOuter: {
    position: 'absolute',
    width: 210,
    height: 210,
    borderRadius: 110,
    borderWidth: 1,
    borderColor: '#414247',
  },
  orbitInner: {
    position: 'absolute',
    width: 165,
    height: 165,
    borderRadius: 90,
    borderWidth: 1,
    borderColor: '#303134',
  },
  globe: {
    width: 142,
    height: 142,
    borderRadius: 80,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#1D1D1F',
    shadowColor: '#FFFFFF',
    shadowOpacity: 0.2,
    shadowRadius: 35,
  },
  marker: {
    position: 'absolute',
    width: 8,
    height: 8,
    borderRadius: 5,
    backgroundColor: '#FFFFFF',
    borderWidth: 2,
    borderColor: '#0B0B0C',
  },
  markerOne: { top: 35, right: 38 },
  markerTwo: { bottom: 44, left: 30 },
  markerThree: { top: 89, left: 7, backgroundColor: '#5ECF9A' },
  kicker: {
    color: '#E4E4E7',
    fontSize: 10,
    letterSpacing: 3.3,
    fontWeight: '700',
    marginTop: 6,
  },
  logo: {
    color: '#EEEEEF',
    fontSize: 39,
    lineHeight: 52,
    fontWeight: '800',
    textAlign: 'center',
  },
  tagline: {
    color: '#9D9EA4',
    fontSize: 13,
    lineHeight: 22,
    textAlign: 'center',
    marginBottom: 24,
  },
  goldButton: {
    width: '100%',
    minHeight: 55,
    borderRadius: 16,
    backgroundColor: '#FFFFFF',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 9,
    shadowColor: '#FFFFFF',
    shadowOpacity: 0.2,
    shadowRadius: 16,
  },
  goldButtonText: { color: '#111111', fontSize: 15, fontWeight: '800' },
  continueButton: {
    width: '100%',
    minHeight: 61,
    marginTop: 11,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#35363A',
    backgroundColor: '#19191B',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
  continueCopy: { alignItems: 'flex-start' },
  continueTitle: { color: '#EAEAEC', fontSize: 13, fontWeight: '700' },
  continueSub: { color: '#777880', fontSize: 9, marginTop: 3 },
  featureRow: {
    flexDirection: 'row',
    width: '100%',
    justifyContent: 'space-around',
    marginTop: 22,
    paddingTop: 18,
    borderTopWidth: 1,
    borderColor: '#26272A',
  },
  feature: { alignItems: 'center', gap: 6 },
  featureText: { color: '#74757D', fontSize: 9 },
  section: { paddingTop: 30 },
  sectionKicker: { color: '#E4E4E7', fontSize: 10, fontWeight: '700', textAlign: 'auto', letterSpacing: 1.2 },
  sectionTitle: { color: '#EDEEEF', fontSize: 28, lineHeight: 39, fontWeight: '800', textAlign: 'auto' },
  sectionDescription: { color: '#95969D', fontSize: 12, lineHeight: 20, textAlign: 'auto', marginBottom: 20 },
  modeCard: { borderRadius: 19, borderWidth: 1, borderColor: '#2F2F32', backgroundColor: '#18191B', marginBottom: 12, overflow: 'hidden' },
  modeMain: { minHeight: 116, padding: 14, flexDirection: 'row', alignItems: 'center', gap: 12 },
  modeIcon: { width: 48, height: 48, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  modeCopy: { flex: 1, alignItems: 'flex-start' },
  modeLabelRow: { flexDirection: 'row-reverse', alignItems: 'center', gap: 7 },
  modeLabel: { fontSize: 9, fontWeight: '800' },
  badge: { borderWidth: 1, borderRadius: 9, paddingHorizontal: 6, paddingVertical: 3, flexDirection: 'row-reverse', gap: 4, alignItems: 'center' },
  badgeDot: { width: 4, height: 4, borderRadius: 3 },
  badgeText: { fontSize: 7, fontWeight: '700' },
  modeTitle: { color: '#EFF0F1', fontSize: 17, fontWeight: '800', marginTop: 4 },
  modeDescription: { color: '#888991', fontSize: 10, lineHeight: 16, textAlign: 'auto', marginTop: 4 },
  onlineForm: { borderTopWidth: 1, borderColor: '#333437', padding: 13, gap: 9 },
  nameInput: { minHeight: 44, borderRadius: 12, borderWidth: 1, borderColor: '#3B3B3F', backgroundColor: '#0F1011', color: '#EFF0F1', paddingHorizontal: 13, fontSize: 12 },
  formError: { color: '#F28A83', fontSize: 9, textAlign: 'auto' },
  compactButton: { minHeight: 43, borderRadius: 12, backgroundColor: '#FFFFFF', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7 },
  compactButtonText: { color: '#111111', fontSize: 12, fontWeight: '800' },
  difficultyList: { gap: 11 },
  difficultyCard: { minHeight: 91, borderRadius: 18, borderWidth: 1, borderColor: '#313235', backgroundColor: '#18191B', padding: 14, flexDirection: 'row', alignItems: 'center', gap: 12 },
  radio: { width: 20, height: 20, borderRadius: 11, borderWidth: 1.5, borderColor: '#505157', alignItems: 'center', justifyContent: 'center' },
  radioInner: { width: 10, height: 10, borderRadius: 6 },
  difficultyCopy: { flex: 1, alignItems: 'flex-start' },
  difficultyTitleRow: { flexDirection: 'row-reverse', alignItems: 'center', gap: 7 },
  difficultyTitle: { color: '#EFF0F1', fontSize: 15, fontWeight: '800' },
  difficultyDescription: { color: '#85878F', fontSize: 10, lineHeight: 16, textAlign: 'auto', marginTop: 5 },
  difficultyIcon: { width: 43, height: 43, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  recommended: { color: '#FFFFFF', fontSize: 8, fontWeight: '700', backgroundColor: '#27282B', borderRadius: 7, paddingHorizontal: 6, paddingVertical: 3 },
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
  outlineButton: { minHeight: 48, width: '100%', borderWidth: 1, borderColor: '#434448', borderRadius: 14, alignItems: 'center', justifyContent: 'center', marginTop: 28 },
  outlineButtonText: { color: '#C3C4C8', fontSize: 12, fontWeight: '700' },
  roomCode: { color: '#F1C470', fontSize: 40, fontWeight: '800', letterSpacing: 8, writingDirection: 'ltr' },
  countdown: { color: '#FFFFFF', fontSize: 48, fontWeight: '800', writingDirection: 'ltr', fontVariant: ['tabular-nums'] },
  friendBox: { marginTop: 4, paddingTop: 11, borderTopWidth: 1, borderColor: '#2A2A2E', gap: 8 },
  friendHeader: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  friendTitle: { color: '#F1C470', fontSize: 12, fontWeight: '800', textAlign: 'auto' },
  friendHint: { color: '#888991', fontSize: 9, lineHeight: 15, textAlign: 'auto' },
  friendButton: { minHeight: 40, borderRadius: 12, borderWidth: 1, borderColor: '#F1C47066', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7 },
  friendButtonText: { color: '#F1C470', fontSize: 12, fontWeight: '800' },
  codeRow: { flexDirection: 'row', gap: 8 },
  codeInput: { flex: 1, letterSpacing: 4, fontSize: 15, fontWeight: '700' },
  joinButton: { minHeight: 44, paddingHorizontal: 16, borderRadius: 12, backgroundColor: '#F1C470', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  onlineNow: { color: '#787981', fontSize: 10, marginTop: 10 },
  shareButton: { minHeight: 46, width: '100%', borderRadius: 14, backgroundColor: '#F1C470', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, marginTop: 22 },
  waitButton: { minHeight: 46, width: '100%', borderRadius: 14, borderWidth: 1, borderColor: '#7FA8FF66', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, marginTop: 12 },
  waitButtonText: { color: '#7FA8FF', fontSize: 12, fontWeight: '800' },
  rankRow: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 4 },
  rankText: { flex: 1, color: '#BCBDC2', fontSize: 10, fontWeight: '700', textAlign: 'auto' },
  rankLink: { color: '#F1C470', fontSize: 10, fontWeight: '800' },
  board: { gap: 4, paddingBottom: 4 },
  boardRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 8 },
  boardName: { flex: 1, color: '#A9AAB0', fontSize: 10, textAlign: 'auto' },
  boardMe: { color: '#F1C470', fontWeight: '800' },
  boardValue: { color: '#787981', fontSize: 10, writingDirection: 'ltr' },
  pressed: { opacity: 0.78, transform: [{ scale: 0.985 }] },
});
