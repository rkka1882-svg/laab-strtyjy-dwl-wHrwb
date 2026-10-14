import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import * as Haptics from 'expo-haptics';
import { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  cancelMatchQueue,
  getMatch,
  getMatchQueue,
  joinMatchQueue,
  submitMatchAction,
} from '@workspace/api-client-react';
import type {
  MatchState,
  QueueInputMode,
  QueueStatus,
} from '@workspace/api-client-react';
import { countryPrice } from '@/engine';
import type { Wallet } from '@/hooks/useWallet';
import { WorldMap } from '@/components/WorldMap';
import {
  COUNTRY_BY_ID,
  formatUnits,
  getGarrison,
  getTerrain,
  type Country,
} from '@/constants/game';

const PLAYER_KEY = 'war-game-online-player-v1';
type Difficulty = 'easy' | 'normal' | 'hard';
type Page = 'home' | 'modes' | 'ai' | 'queue' | 'match';

type Props = {
  hasCampaign: boolean;
  onMapScreenChange: (isOpen: boolean) => void;
  onContinue: () => void;
  onStartAI: (difficulty: Difficulty) => void;
  wallet: Wallet;
};

function createPlayerId(): string {
  return `p_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

function apiMessage(error: unknown): string {
  if (error instanceof Error) {
    if (/404|network|fetch/i.test(error.message)) {
      return 'تعذر الاتصال بخادم المباراة. حاول مرة أخرى.';
    }
    if (/409/.test(error.message)) return 'اختار لاعب آخر هذه الدولة قبلك.';
  }
  return 'تعذر إكمال العملية الآن.';
}

export function StartExperience({
  hasCampaign,
  onMapScreenChange,
  onContinue,
  onStartAI,
  wallet,
}: Props) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const brandMarkSize = Math.min(270, width * 0.64);
  const safeTop = Platform.OS === 'web' ? Math.max(54, insets.top) : insets.top;
  const safeBottom = Platform.OS === 'web' ? 28 : insets.bottom;
  const [page, setPage] = useState<Page>('home');
  const [difficulty, setDifficulty] = useState<Difficulty>('normal');
  const [playerId, setPlayerId] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [mode, setMode] = useState<QueueInputMode>('solo-pvp');
  const [queue, setQueue] = useState<QueueStatus | null>(null);
  const [match, setMatch] = useState<MatchState | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    onMapScreenChange(page === 'match');
  }, [page, onMapScreenChange]);

  useEffect(() => {
    AsyncStorage.getItem(PLAYER_KEY)
      .then((saved) => {
        if (saved) {
          const parsed = JSON.parse(saved) as { id: string; name: string };
          setPlayerId(parsed.id);
          setDisplayName(parsed.name);
        } else {
          setPlayerId(createPlayerId());
        }
      })
      .catch(() => setPlayerId(createPlayerId()));
  }, []);

  useEffect(() => {
    if (page !== 'queue' || !playerId) return;
    let alive = true;
    const poll = async () => {
      try {
        const status = await getMatchQueue(playerId);
        if (!alive) return;
        setQueue(status);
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

  useEffect(() => {
    if (page !== 'match' || !match || !playerId) return;
    let alive = true;
    const timer = setInterval(() => {
      getMatch({ matchId: match.matchId, playerId })
        .then((current) => {
          if (alive) setMatch(current);
        })
        .catch((pollError) => {
          if (alive) setError(apiMessage(pollError));
        });
    }, 2500);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [page, match?.matchId, playerId]);

  async function enterQueue(selectedMode: QueueInputMode) {
    const cleanName = displayName.trim();
    if (cleanName.length < 2) {
      setError('اكتب اسماً من حرفين على الأقل قبل البحث.');
      return;
    }
    setBusy(true);
    setError('');
    setMode(selectedMode);
    try {
      await AsyncStorage.setItem(
        PLAYER_KEY,
        JSON.stringify({ id: playerId, name: cleanName }),
      );
      const status = await joinMatchQueue({
        playerId,
        displayName: cleanName,
        mode: selectedMode,
      });
      setQueue(status);
      if (status.status === 'matched' && status.matchId) {
        const current = await getMatch({
          matchId: status.matchId,
          playerId,
        });
        setMatch(current);
        setPage('match');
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
      <OnlineMatch
        match={match}
        playerId={playerId}
        safeTop={safeTop}
        safeBottom={safeBottom}
        onChange={setMatch}
        onError={setError}
        wallet={wallet}
        onExit={() => {
          setMatch(null);
          setPage('home');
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
          <Text style={styles.queueTitle}>جارٍ البحث عن القادة</Text>
          <Text style={styles.queueSub}>
            {mode === 'random-alliance'
              ? 'نكوّن فريقين عشوائيين، لاعبان في كل تحالف'
              : 'نبحث عن خصم حقيقي لمباراة فردية'}
          </Text>
          <View style={styles.queueCount}>
            <Text style={styles.queueCountValue}>
              {current?.playersWaiting ?? 1} / {current?.requiredPlayers ?? (mode === 'random-alliance' ? 4 : 2)}
            </Text>
            <Text style={styles.queueCountLabel}>لاعبون جاهزون</Text>
          </View>
          <View style={styles.searchLine}>
            <ActivityIndicator color="#FFFFFF" />
            <Text style={styles.searchText}>البحث مستمر تلقائياً...</Text>
          </View>
          {!!error && <Text style={styles.error}>{error}</Text>}
          <Pressable
            onPress={leaveQueue}
            disabled={busy}
            style={({ pressed }) => [
              styles.outlineButton,
              pressed && styles.pressed,
            ]}
          >
            <Text style={styles.outlineButtonText}>إلغاء البحث</Text>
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
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingTop: safeTop + 8, paddingBottom: safeBottom + 24 },
        ]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {page !== 'home' && (
        <View style={styles.topBar}>
          <View style={styles.onlineBadge}>
            <View style={styles.onlineDot} />
            <Text style={styles.onlineText}>الخوادم متصلة</Text>
          </View>
          <Pressable
            onPress={() => {
              setError('');
              setPage(page === 'ai' ? 'modes' : 'home');
            }}
            style={styles.backButton}
          >
            <Ionicons name="arrow-forward" size={19} color="#E1E2E4" />
          </Pressable>
        </View>
        )}

        {page === 'home' && (
          <View style={styles.brandHome}>
            <View style={styles.brandHero}>
              <Image
                source={require('../assets/images/icon.png')}
                resizeMode="contain"
                style={[styles.brandMark, { width: brandMarkSize, height: brandMarkSize }]}
                accessibilityLabel="شعار Apex"
              />
              <Text style={styles.brandName}>Apex</Text>
            </View>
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
              <Text style={styles.playButtonText}>ابدأ اللعب</Text>
            </Pressable>
          </View>
        )}

        {page === 'modes' && (
          <View style={styles.section}>
            <Text style={styles.sectionKicker}>اختر ساحة الصراع</Text>
            <Text style={styles.sectionTitle}>كيف تريد أن تقود الحرب؟</Text>
            <Text style={styles.sectionDescription}>
              كل طور يملك قواعد مطابقة مختلفة، لكن الحدود والتضاريس تؤثر في جميع المعارك.
            </Text>
            <ModeCard
              icon="people"
              label="تحالف عشوائي"
              title="فريقان · 2 ضد 2"
              description="تدخل مع حليف عشوائي ضد تحالف من لاعبين حقيقيين."
              accent="#5ECF9A"
              badge="أونلاين"
              onPress={() => {
                setMode('random-alliance');
                setError('');
              }}
              footer={
                mode === 'random-alliance' ? (
                  <OnlineForm
                    name={displayName}
                    setName={setDisplayName}
                    error={error}
                    busy={busy}
                    onStart={() => void enterQueue('random-alliance')}
                    button="ابحث عن فريق"
                  />
                ) : undefined
              }
            />
            <ModeCard
              icon="person"
              label="مواجهة مباشرة"
              title="فردي · 1 ضد 1"
              description="لا حلفاء. أنت وخصم حقيقي على خريطة واحدة."
              accent="#FFFFFF"
              badge="أونلاين"
              onPress={() => {
                setMode('solo-pvp');
                setError('');
              }}
              footer={
                mode === 'solo-pvp' ? (
                  <OnlineForm
                    name={displayName}
                    setName={setDisplayName}
                    error={error}
                    busy={busy}
                    onStart={() => void enterQueue('solo-pvp')}
                    button="ابحث عن خصم"
                  />
                ) : undefined
              }
            />
            {hasCampaign && (
              <ModeCard
                icon="return-up-back"
                label="حملة محفوظة"
                title="استكمال الحملة"
                description="العودة إلى آخر دور محفوظ"
                accent="#FFFFFF"
                onPress={onContinue}
              />
            )}
            <ModeCard
              icon="hardware-chip"
              label="حملة فردية"
              title="ضد الكمبيوتر"
              description="اختبر خططك في حملة محفوظة واختر مستوى ذكاء الخصم."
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
            <Text style={styles.sectionKicker}>الحملة الفردية</Text>
            <Text style={styles.sectionTitle}>حدد درجة الصعوبة</Text>
            <Text style={styles.sectionDescription}>
              الصعوبة تغيّر عدوانية الخصوم وقوة الهجمات وسرعة توسعهم.
            </Text>
            <View style={styles.difficultyList}>
              <DifficultyCard
                active={difficulty === 'easy'}
                icon="leaf-outline"
                title="سهلة"
                description="خصم حذر · هجمات أقل · وقت أكبر للتعلم"
                color="#68D5A2"
                onPress={() => setDifficulty('easy')}
              />
              <DifficultyCard
                active={difficulty === 'normal'}
                icon="shield-half-outline"
                title="متوازنة"
                description="قرارات محسوبة · ضغط عسكري متوسط"
                color="#FFFFFF"
                recommended
                onPress={() => setDifficulty('normal')}
              />
              <DifficultyCard
                active={difficulty === 'hard'}
                icon="flame-outline"
                title="صعبة"
                description="خصم عدواني · قوات أكبر · أخطاءك مكلفة"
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
              <Text style={styles.goldButtonText}>اختيار الدولة</Text>
            </Pressable>
          </View>
        )}
      </ScrollView>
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
}: {
  name: string;
  setName: (name: string) => void;
  error: string;
  busy: boolean;
  onStart: () => void;
  button: string;
}) {
  return (
    <View style={styles.onlineForm}>
      <TextInput
        value={name}
        onChangeText={setName}
        maxLength={24}
        placeholder="اسم القائد"
        placeholderTextColor="#6E6F77"
        style={styles.nameInput}
        textAlign="right"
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
          {recommended && <Text style={styles.recommended}>موصى بها</Text>}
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

function OnlineMatch({
  match,
  playerId,
  safeTop,
  safeBottom,
  onChange,
  onError,
  onExit,
  wallet,
}: {
  match: MatchState;
  playerId: string;
  wallet: Wallet;
  safeTop: number;
  safeBottom: number;
  onChange: (match: MatchState) => void;
  onError: (error: string) => void;
  onExit: () => void;
}) {
  const me = match.players.find((player) => player.id === playerId);
  const [selectedId, setSelectedId] = useState(me?.countryId ?? '682');
  const [units, setUnits] = useState(25000);
  const [busy, setBusy] = useState(false);
  const [bid, setBid] = useState(0);
  const selected = COUNTRY_BY_ID.get(selectedId);
  const price = countryPrice(selectedId);
  const hasChosen = !!me?.countryId;

  useEffect(() => {
    if (match.phase === 'finished' && me && match.winnerTeam === me.team) {
      wallet.reward(`match-${match.matchId}`);
    }
  }, [match.phase, match.winnerTeam, match.matchId, me, wallet]);
  const terrain = getTerrain(selectedId);
  const heldIds = useMemo(
    () =>
      Object.entries(match.owners)
        .filter(([, owner]) => owner === playerId)
        .map(([country]) => country),
    [match.owners, playerId],
  );
  const allyPlayerIds = useMemo(
    () =>
      new Set(
        match.players
          .filter((player) => player.team === me?.team && player.id !== playerId)
          .map((player) => player.id),
      ),
    [match.players, me?.team, playerId],
  );
  const allyIds = useMemo(
    () =>
      Object.entries(match.owners)
        .filter(([, owner]) => allyPlayerIds.has(owner))
        .map(([country]) => country),
    [match.owners, allyPlayerIds],
  );
  const ownerId = match.owners[selectedId];
  const owner = match.players.find((player) => player.id === ownerId);
  const owned = ownerId === playerId;
  const allied = !!owner && owner.team === me?.team && owner.id !== playerId;
  const adjacent = heldIds.some((id) =>
    COUNTRY_BY_ID.get(id)?.neighbors.includes(selectedId),
  );

  async function act(
    kind: 'choose-country' | 'auto-country' | 'attack' | 'pass',
  ) {
    if (kind === 'choose-country' && wallet.points < price) {
      onError('رصيد النقاط لا يكفي لهذه الدولة.');
      return;
    }
    setBusy(true);
    onError('');
    try {
      const current = await submitMatchAction(match.matchId, {
        playerId,
        kind,
        countryId: kind === 'pass' || kind === 'auto-country' ? undefined : selectedId,
        units: kind === 'attack' ? Math.min(units, me?.forces ?? units) : undefined,
        budget: kind === 'auto-country' ? Math.min(bid, wallet.points) : undefined,
      });
      if (kind === 'choose-country' || kind === 'auto-country') {
        const mine = current.players.find((player) => player.id === playerId)?.countryId;
        if (mine) {
          wallet.spend(countryPrice(mine));
          setSelectedId(mine);
        }
      }
      onChange(current);
      void Haptics.notificationAsync(
        Haptics.NotificationFeedbackType.Success,
      );
    } catch (actionError) {
      onError(apiMessage(actionError));
      Alert.alert('تعذر تنفيذ الأمر', apiMessage(actionError));
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={[styles.matchPage, { paddingTop: safeTop }]}>
      <ScrollView
        contentContainerStyle={{ paddingBottom: safeBottom + 28 }}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.matchHeader}>
          <Pressable onPress={onExit} style={styles.matchExit}>
            <Ionicons name="close" size={20} color="#ADAEB4" />
          </Pressable>
          <View>
            <Text style={styles.matchEyebrow}>
              {match.mode === 'random-alliance' ? 'تحالف عشوائي · 2 ضد 2' : 'مواجهة · 1 ضد 1'}
            </Text>
            <Text style={styles.matchTitle}>
              {match.phase === 'choosing'
                ? 'اختيار الدولة'
                : match.phase === 'finished'
                  ? `الفريق ${Number(match.winnerTeam) + 1} انتصر`
                  : `الدور ${match.round}`}
            </Text>
          </View>
        </View>

        <View style={styles.playerStrip}>
          {match.players.map((player) => (
            <View
              key={player.id}
              style={[
                styles.playerPill,
                player.id === playerId && styles.playerPillMe,
              ]}
            >
              <View
                style={[
                  styles.teamDot,
                  {
                    backgroundColor:
                      player.team === me?.team ? '#5ECF9A' : '#F17870',
                  },
                ]}
              />
              <Text style={styles.playerName} numberOfLines={1}>
                {player.id === playerId ? 'أنت' : player.displayName}
              </Text>
              {player.submitted && (
                <Ionicons name="checkmark-circle" size={13} color="#5ECF9A" />
              )}
            </View>
          ))}
        </View>

        <View style={styles.onlineMapCard}>
          <View style={styles.mapTopline}>
            <Text style={styles.mapAccuracy}>حدود Natural Earth · 1:50M</Text>
            <Text style={styles.mapInstruction}>
              {match.phase === 'choosing'
                ? 'اضغط لاختيار دولتك'
                : 'اختر دولة على حدودك'}
            </Text>
          </View>
          <WorldMap
            mode="political"
            selectedId={selectedId}
            playerId={me?.countryId ?? null}
            heldIds={heldIds}
            allyIds={allyIds}
            hasCampaign
            onSelect={(country: Country) => {
              setSelectedId(country.id);
              void Haptics.selectionAsync();
            }}
          />
        </View>

        <View style={styles.orderCard}>
          <View style={styles.orderHeader}>
            <View style={styles.terrainPill}>
              <Ionicons name="triangle-outline" size={13} color="#FFFFFF" />
              <Text style={styles.terrainPillText}>{terrain.label}</Text>
            </View>
            <View>
              <Text style={styles.orderCountry}>{selected?.name ?? 'الدولة'}</Text>
              <Text style={styles.orderMeta}>
                دفاع +{terrain.defense}٪ · حامية {formatUnits(getGarrison(selectedId))}
              </Text>
            </View>
          </View>

          {match.phase === 'choosing' ? (
            <>
              <Text style={styles.priceLine}>
                {price ? `${price} نقطة` : 'مجانية'} · رصيدك {wallet.points} نقطة
              </Text>
              <Pressable
                onPress={() => void act('choose-country')}
                disabled={busy || hasChosen || (!!ownerId && ownerId !== playerId) || wallet.points < price}
                style={({ pressed }) => [
                  styles.goldButton,
                  (pressed || busy || hasChosen || (!!ownerId && ownerId !== playerId) || wallet.points < price) &&
                    styles.disabled,
                ]}
              >
                {busy ? <ActivityIndicator color="#111111" /> : <Ionicons name="flag" size={18} color="#111111" />}
                <Text style={styles.goldButtonText}>
                  {me?.countryId === selectedId
                    ? 'تم اختيار هذه الدولة'
                    : 'اعتماد الدولة'}
                </Text>
              </Pressable>
              {!hasChosen && (
                <View style={styles.randomEntry}>
                  <Text style={styles.randomTitle}>دخول عشوائي</Text>
                  <Text style={styles.randomHint}>
                    بلا نقاط تحصل على دولة لا يطلبها أحد، وبالنقاط تحصل على أقوى دولة لم يحجزها لاعب آخر ويغطيها مبلغك.
                  </Text>
                  <View style={styles.forceRow}>
                    {[0, 10, 25, 50, 100, 150].filter((n) => n <= wallet.points).map((n) => (
                      <Pressable
                        key={n}
                        onPress={() => setBid(n)}
                        style={[styles.forceOption, bid === n && styles.forceOptionActive]}
                      >
                        <Text style={styles.forceOptionText}>{n ? n : 'مجاناً'}</Text>
                      </Pressable>
                    ))}
                  </View>
                  <Pressable
                    onPress={() => void act('auto-country')}
                    disabled={busy}
                    style={({ pressed }) => [styles.passButton, styles.randomButton, (pressed || busy) && styles.disabled]}
                  >
                    <Text style={styles.passText}>اختر لي دولة</Text>
                  </Pressable>
                </View>
              )}
            </>
          ) : match.phase === 'active' ? (
            me?.submitted ? (
              <View style={styles.waitingOrder}>
                <ActivityIndicator color="#FFFFFF" />
                <Text style={styles.waitingOrderText}>تم إرسال أمرك · ننتظر بقية القادة</Text>
              </View>
            ) : (
              <>
                {!owned && !allied && adjacent && (
                  <View style={styles.forceRow}>
                    {[10000, 25000, 50000].map((force) => (
                      <Pressable
                        key={force}
                        onPress={() => setUnits(force)}
                        style={[
                          styles.forceOption,
                          units === force && styles.forceOptionActive,
                        ]}
                      >
                        <Text style={styles.forceOptionText}>{formatUnits(force)}</Text>
                      </Pressable>
                    ))}
                  </View>
                )}
                <View style={styles.orderButtons}>
                  <Pressable
                    onPress={() => void act('pass')}
                    disabled={busy}
                    style={styles.passButton}
                  >
                    <Text style={styles.passText}>تمرير الدور</Text>
                  </Pressable>
                  <Pressable
                    onPress={() => void act('attack')}
                    disabled={busy || owned || allied || !adjacent}
                    style={[
                      styles.attackButton,
                      (busy || owned || allied || !adjacent) && styles.disabled,
                    ]}
                  >
                    <Ionicons name="flash" size={16} color="#FFF5F2" />
                    <Text style={styles.attackText}>
                      {owned
                        ? 'تحت سيطرتك'
                        : allied
                          ? 'أرض حليف'
                          : adjacent
                            ? 'إصدار الهجوم'
                            : 'ليست على حدودك'}
                    </Text>
                  </Pressable>
                </View>
              </>
            )
          ) : (
            <Text style={styles.finishedText}>انتهت هذه المباراة.</Text>
          )}
        </View>

        {!!match.events.length && (
          <View style={styles.latestEvent}>
            <Ionicons name="radio-outline" size={18} color="#FFFFFF" />
            <View style={{ flex: 1 }}>
              <Text style={styles.latestLabel}>آخر التطورات</Text>
              <Text style={styles.latestText}>{match.events[0].text}</Text>
            </View>
          </View>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  full: { flex: 1 },
  content: { flexGrow: 1, paddingHorizontal: 20 },
  topBar: {
    minHeight: 42,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  onlineBadge: {
    flexDirection: 'row-reverse',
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
  brandHome: { flex: 1, alignItems: 'center', justifyContent: 'space-between' },
  brandHero: { flex: 1, width: '100%', alignItems: 'center', justifyContent: 'center', gap: 12 },
  brandMark: { borderRadius: 22 },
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
    maxWidth: 380,
    alignSelf: 'center',
    minHeight: 55,
    borderRadius: 16,
    backgroundColor: '#FFFFFF',
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 9,
    marginBottom: 12,
  },
  playButtonText: { color: '#111111', fontSize: 15, fontWeight: '800', writingDirection: 'rtl' },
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
    writingDirection: 'rtl',
  },
  tagline: {
    color: '#9D9EA4',
    fontSize: 13,
    lineHeight: 22,
    textAlign: 'center',
    writingDirection: 'rtl',
    marginBottom: 24,
  },
  goldButton: {
    width: '100%',
    minHeight: 55,
    borderRadius: 16,
    backgroundColor: '#FFFFFF',
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 9,
    shadowColor: '#FFFFFF',
    shadowOpacity: 0.2,
    shadowRadius: 16,
  },
  goldButtonText: { color: '#111111', fontSize: 15, fontWeight: '800', writingDirection: 'rtl' },
  continueButton: {
    width: '100%',
    minHeight: 61,
    marginTop: 11,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#35363A',
    backgroundColor: '#19191B',
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
  continueCopy: { alignItems: 'flex-end' },
  continueTitle: { color: '#EAEAEC', fontSize: 13, fontWeight: '700', writingDirection: 'rtl' },
  continueSub: { color: '#777880', fontSize: 9, marginTop: 3, writingDirection: 'rtl' },
  featureRow: {
    flexDirection: 'row-reverse',
    width: '100%',
    justifyContent: 'space-around',
    marginTop: 22,
    paddingTop: 18,
    borderTopWidth: 1,
    borderColor: '#26272A',
  },
  feature: { alignItems: 'center', gap: 6 },
  featureText: { color: '#74757D', fontSize: 9, writingDirection: 'rtl' },
  section: { paddingTop: 30 },
  sectionKicker: { color: '#E4E4E7', fontSize: 10, fontWeight: '700', textAlign: 'right', letterSpacing: 1.2 },
  sectionTitle: { color: '#EDEEEF', fontSize: 28, lineHeight: 39, fontWeight: '800', textAlign: 'right', writingDirection: 'rtl' },
  sectionDescription: { color: '#95969D', fontSize: 12, lineHeight: 20, textAlign: 'right', writingDirection: 'rtl', marginBottom: 20 },
  modeCard: { borderRadius: 19, borderWidth: 1, borderColor: '#2F2F32', backgroundColor: '#18191B', marginBottom: 12, overflow: 'hidden' },
  modeMain: { minHeight: 116, padding: 14, flexDirection: 'row-reverse', alignItems: 'center', gap: 12 },
  modeIcon: { width: 48, height: 48, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  modeCopy: { flex: 1, alignItems: 'flex-end' },
  modeLabelRow: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  modeLabel: { fontSize: 9, fontWeight: '800', writingDirection: 'rtl' },
  badge: { borderWidth: 1, borderRadius: 9, paddingHorizontal: 6, paddingVertical: 3, flexDirection: 'row', gap: 4, alignItems: 'center' },
  badgeDot: { width: 4, height: 4, borderRadius: 3 },
  badgeText: { fontSize: 7, fontWeight: '700' },
  modeTitle: { color: '#EFF0F1', fontSize: 17, fontWeight: '800', writingDirection: 'rtl', marginTop: 4 },
  modeDescription: { color: '#888991', fontSize: 10, lineHeight: 16, textAlign: 'right', writingDirection: 'rtl', marginTop: 4 },
  onlineForm: { borderTopWidth: 1, borderColor: '#333437', padding: 13, gap: 9 },
  nameInput: { minHeight: 44, borderRadius: 12, borderWidth: 1, borderColor: '#3B3B3F', backgroundColor: '#0F1011', color: '#EFF0F1', paddingHorizontal: 13, fontSize: 12, writingDirection: 'rtl' },
  formError: { color: '#F28A83', fontSize: 9, textAlign: 'right', writingDirection: 'rtl' },
  compactButton: { minHeight: 43, borderRadius: 12, backgroundColor: '#FFFFFF', flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'center', gap: 7 },
  compactButtonText: { color: '#111111', fontSize: 12, fontWeight: '800', writingDirection: 'rtl' },
  difficultyList: { gap: 11 },
  difficultyCard: { minHeight: 91, borderRadius: 18, borderWidth: 1, borderColor: '#313235', backgroundColor: '#18191B', padding: 14, flexDirection: 'row-reverse', alignItems: 'center', gap: 12 },
  radio: { width: 20, height: 20, borderRadius: 11, borderWidth: 1.5, borderColor: '#505157', alignItems: 'center', justifyContent: 'center' },
  radioInner: { width: 10, height: 10, borderRadius: 6 },
  difficultyCopy: { flex: 1, alignItems: 'flex-end' },
  difficultyTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  difficultyTitle: { color: '#EFF0F1', fontSize: 15, fontWeight: '800', writingDirection: 'rtl' },
  difficultyDescription: { color: '#85878F', fontSize: 10, lineHeight: 16, textAlign: 'right', writingDirection: 'rtl', marginTop: 5 },
  difficultyIcon: { width: 43, height: 43, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  recommended: { color: '#FFFFFF', fontSize: 8, fontWeight: '700', backgroundColor: '#27282B', borderRadius: 7, paddingHorizontal: 6, paddingVertical: 3 },
  setupButton: { marginTop: 20 },
  queuePage: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 28 },
  radar: { width: 210, height: 210, alignItems: 'center', justifyContent: 'center', marginBottom: 30 },
  radarRingLarge: { position: 'absolute', width: 204, height: 204, borderRadius: 105, borderWidth: 1, borderColor: '#3E3F44' },
  radarRingSmall: { position: 'absolute', width: 125, height: 125, borderRadius: 65, borderWidth: 1, borderColor: '#3E3F44' },
  radarSweep: { position: 'absolute', width: 100, height: 1, backgroundColor: '#FFFFFF', transform: [{ translateX: 50 }, { rotate: '-28deg' }] },
  radarCore: { width: 72, height: 72, borderRadius: 40, backgroundColor: '#232325', alignItems: 'center', justifyContent: 'center' },
  queueTitle: { color: '#EDEEEF', fontSize: 26, fontWeight: '800', writingDirection: 'rtl' },
  queueSub: { color: '#93959C', fontSize: 12, lineHeight: 20, textAlign: 'center', writingDirection: 'rtl', marginTop: 8 },
  queueCount: { marginTop: 25, alignItems: 'center' },
  queueCountValue: { color: '#FFFFFF', fontSize: 28, fontWeight: '800' },
  queueCountLabel: { color: '#787981', fontSize: 10, marginTop: 3, writingDirection: 'rtl' },
  searchLine: { flexDirection: 'row-reverse', gap: 8, alignItems: 'center', marginTop: 22 },
  searchText: { color: '#A9AAB0', fontSize: 11, writingDirection: 'rtl' },
  error: { color: '#F28A83', fontSize: 10, textAlign: 'center', marginTop: 12, writingDirection: 'rtl' },
  outlineButton: { minHeight: 48, width: '100%', borderWidth: 1, borderColor: '#434448', borderRadius: 14, alignItems: 'center', justifyContent: 'center', marginTop: 28 },
  outlineButtonText: { color: '#C3C4C8', fontSize: 12, fontWeight: '700', writingDirection: 'rtl' },
  matchPage: { flex: 1, backgroundColor: '#0C0C0C', paddingHorizontal: 15 },
  matchHeader: { minHeight: 69, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  matchExit: { width: 38, height: 38, borderRadius: 13, backgroundColor: '#1B1B1D', alignItems: 'center', justifyContent: 'center' },
  matchEyebrow: { color: '#E4E4E7', fontSize: 8, fontWeight: '700', textAlign: 'right', writingDirection: 'rtl' },
  matchTitle: { color: '#EFEFF0', fontSize: 21, fontWeight: '800', textAlign: 'right', writingDirection: 'rtl', marginTop: 2 },
  playerStrip: { flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 6, marginBottom: 10 },
  playerPill: { flexDirection: 'row-reverse', alignItems: 'center', gap: 5, borderRadius: 10, borderWidth: 1, borderColor: '#303033', backgroundColor: '#171719', paddingHorizontal: 8, paddingVertical: 6 },
  playerPillMe: { borderColor: '#E4E4E7' },
  teamDot: { width: 6, height: 6, borderRadius: 4 },
  playerName: { color: '#BCBDC2', fontSize: 8, maxWidth: 75, writingDirection: 'rtl' },
  onlineMapCard: { borderWidth: 1, borderColor: '#303134', borderRadius: 19, padding: 9, backgroundColor: '#141416' },
  mapTopline: { flexDirection: 'row', justifyContent: 'space-between', padding: 3, marginBottom: 7 },
  mapAccuracy: { color: '#66676E', fontSize: 7 },
  mapInstruction: { color: '#C4C4C8', fontSize: 9, fontWeight: '700', writingDirection: 'rtl' },
  orderCard: { marginTop: 11, borderRadius: 18, borderWidth: 1, borderColor: '#323336', padding: 14, backgroundColor: '#181819' },
  orderHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  terrainPill: { flexDirection: 'row-reverse', alignItems: 'center', gap: 5, paddingHorizontal: 8, paddingVertical: 6, borderRadius: 9, backgroundColor: '#242528' },
  terrainPillText: { color: '#FFFFFF', fontSize: 8, writingDirection: 'rtl' },
  orderCountry: { color: '#EDEEEF', fontSize: 18, fontWeight: '800', textAlign: 'right', writingDirection: 'rtl' },
  orderMeta: { color: '#83858D', fontSize: 8, textAlign: 'right', writingDirection: 'rtl', marginTop: 3 },
  forceRow: { flexDirection: 'row-reverse', gap: 6, marginTop: 13 },
  forceOption: { flex: 1, minHeight: 34, borderRadius: 9, backgroundColor: '#1F2022', borderWidth: 1, borderColor: '#353639', alignItems: 'center', justifyContent: 'center' },
  forceOptionActive: { borderColor: '#FFFFFF', backgroundColor: '#232426' },
  forceOptionText: { color: '#E0E0E2', fontSize: 10, fontWeight: '700' },
  orderButtons: { flexDirection: 'row', gap: 8, marginTop: 10 },
  passButton: { minHeight: 43, paddingHorizontal: 13, borderRadius: 11, borderWidth: 1, borderColor: '#434448', alignItems: 'center', justifyContent: 'center' },
  passText: { color: '#ACADB3', fontSize: 10, fontWeight: '700', writingDirection: 'rtl' },
  attackButton: { flex: 1, minHeight: 43, borderRadius: 11, backgroundColor: '#B94E47', flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'center', gap: 6 },
  attackText: { color: '#FFF5F2', fontSize: 10, fontWeight: '800', writingDirection: 'rtl' },
  waitingOrder: { minHeight: 48, marginTop: 13, borderRadius: 11, backgroundColor: '#202022', flexDirection: 'row-reverse', gap: 8, alignItems: 'center', justifyContent: 'center' },
  waitingOrderText: { color: '#B9BABF', fontSize: 10, writingDirection: 'rtl' },
  finishedText: { color: '#FFFFFF', textAlign: 'center', marginTop: 15, fontSize: 12, fontWeight: '700', writingDirection: 'rtl' },
  latestEvent: { marginTop: 10, padding: 12, borderRadius: 14, backgroundColor: '#161618', flexDirection: 'row-reverse', alignItems: 'flex-start', gap: 9 },
  latestLabel: { color: '#E4E4E7', fontSize: 8, fontWeight: '700', textAlign: 'right', writingDirection: 'rtl' },
  latestText: { color: '#ABACB2', fontSize: 10, lineHeight: 17, textAlign: 'right', writingDirection: 'rtl', marginTop: 3 },
  priceLine: { color: '#ADAEB4', fontSize: 10, textAlign: 'right', writingDirection: 'rtl', marginTop: 12, marginBottom: 8 },
  randomEntry: { marginTop: 14, paddingTop: 12, borderTopWidth: 1, borderColor: '#2A2A2E' },
  randomTitle: { color: '#EDEEEF', fontSize: 12, fontWeight: '800', textAlign: 'right', writingDirection: 'rtl' },
  randomHint: { color: '#888991', fontSize: 9, lineHeight: 15, textAlign: 'right', writingDirection: 'rtl', marginTop: 3 },
  randomButton: { marginTop: 10 },
  pressed: { opacity: 0.78, transform: [{ scale: 0.985 }] },
  disabled: { opacity: 0.42 },
});
