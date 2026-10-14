import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { WorldMap } from '@/components/WorldMap';
import { StartExperience } from '@/components/StartExperience';
import { COUNTRY_BY_ID, COUNTRIES, formatUnits, getGarrison, getTerrain } from '@/constants/game';
import type { Country } from '@/constants/game';
import { useColors } from '@/hooks/useColors';

const SAVE_KEY = 'war-game-save-v1';
type Screen = 'map' | 'command' | 'chronicle';
type Game = {
  hasCampaign: boolean;
  playerId: string | null;
  selectedId: string;
  heldIds: string[];
  allyIds: string[];
  turn: number;
  treasury: number;
  forces: number;
  technology: number;
  difficulty: 'easy' | 'normal' | 'hard';
  aiIds: string[];
  events: { turn: number; text: string; kind: 'war' | 'economy' | 'diplomacy' | 'system' }[];
};

function newGame(): Game {
  return {
    hasCampaign: false,
    playerId: null,
    selectedId: '682',
    heldIds: [],
    allyIds: [],
    turn: 1,
    treasury: 52000,
    forces: 85000,
    technology: 1,
    difficulty: 'normal',
    aiIds: [],
    events: [],
  };
}

function eventLine(
  turn: number,
  text: string,
  kind: Game['events'][number]['kind'],
) {
  return { turn, text, kind };
}

function IconButton({
  icon,
  label,
  onPress,
  active = false,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress: () => void;
  active?: boolean;
}) {
  const colors = useColors();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [
        styles.iconButton,
        { backgroundColor: active ? colors.accent : colors.secondary },
        pressed && styles.pressed,
      ]}
    >
      <Ionicons
        name={icon}
        size={17}
        color={active ? colors.accentForeground : colors.mutedForeground}
      />
    </Pressable>
  );
}

function Stat({
  icon,
  label,
  value,
  tone,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  value: string;
  tone?: string;
}) {
  const colors = useColors();
  return (
    <View style={[styles.stat, { backgroundColor: colors.card }]}>
      <View style={styles.statTop}>
        <Ionicons name={icon} size={14} color={tone ?? colors.primary} />
        <Text style={[styles.statLabel, { color: colors.mutedForeground }]}>
          {label}
        </Text>
      </View>
      <Text style={[styles.statValue, { color: tone ?? colors.foreground }]}>
        {value}
      </Text>
    </View>
  );
}

export default function GameScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const [game, setGame] = useState<Game | null>(null);
  const [screen, setScreen] = useState<Screen>('map');
  const [mapMode, setMapMode] = useState<'political' | 'terrain'>('political');
  const [forcePlan, setForcePlan] = useState(25000);
  const [saveError, setSaveError] = useState(false);
  const [entryOpen, setEntryOpen] = useState(true);

  useEffect(() => {
    let active = true;
    AsyncStorage.getItem(SAVE_KEY)
      .then((saved) => {
        if (!active) return;
        if (saved) {
          try {
            const parsed: Game = JSON.parse(saved);
            setGame({
              ...newGame(),
              ...parsed,
              difficulty: parsed.difficulty ?? 'normal',
              aiIds: parsed.aiIds ?? [],
            });
          } catch {
            setGame(newGame());
          }
        } else {
          setGame(newGame());
        }
      })
      .catch(() => {
        if (active) {
          setGame(newGame());
          setSaveError(true);
        }
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!game) return;
    AsyncStorage.setItem(SAVE_KEY, JSON.stringify(game)).catch(() => {
      setSaveError(true);
    });
  }, [game]);

  const selectedCountry =
    game && COUNTRY_BY_ID.get(game.selectedId);
  const playerCountry =
    game?.playerId ? COUNTRY_BY_ID.get(game.playerId) : undefined;
  const terrain = game ? getTerrain(game.selectedId) : undefined;
  const isOwned =
    !!game?.hasCampaign &&
    (game.selectedId === game.playerId || game.heldIds.includes(game.selectedId));
  const isAlly = !!game?.allyIds.includes(game.selectedId);
  const isAdjacent =
    !!game?.hasCampaign &&
    !!selectedCountry &&
    game.heldIds.some((id) => selectedCountry.neighbors.includes(id));
  const canAttack =
    !!game?.hasCampaign &&
    !isOwned &&
    !isAlly &&
    isAdjacent &&
    game.forces > 0;
  const safeTop =
    Platform.OS === 'web' ? Math.max(67, insets.top) : insets.top;
  const safeBottom = Platform.OS === 'web' ? 34 : insets.bottom;

  const income = useMemo(
    () => 12000 + Math.max(0, (game?.heldIds.length ?? 1) - 1) * 2500,
    [game?.heldIds.length],
  );

  function selectCountry(country: Country) {
    setGame((current) => (current ? { ...current, selectedId: country.id } : current));
    void Haptics.selectionAsync();
  }

  function startCampaign() {
    if (!game || !selectedCountry) return;
    setGame({
      ...game,
      hasCampaign: true,
      playerId: selectedCountry.id,
      heldIds: [selectedCountry.id],
      aiIds: selectedCountry.neighbors.slice(
        0,
        game.difficulty === 'hard' ? 4 : game.difficulty === 'normal' ? 3 : 2,
      ),
      events: [
        eventLine(
          1,
          `بدأت الحملة من ${selectedCountry.name}.`,
          'system',
        ),
      ],
    });
    setScreen('map');
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
  }

  function attack() {
    if (!game || !selectedCountry || !canAttack || !terrain) return;
    const force = Math.max(1, Math.min(forcePlan, game.forces));
    const defenders = getGarrison(selectedCountry.id);
    const attackPower = force * (1 + (game.technology - 1) * 0.1);
    const defensePower = defenders * (1 + terrain.defense / 100);
    const won = attackPower >= defensePower;
    const lossRate = (won ? 0.16 : 0.39) + terrain.defense / 500;
    const casualties = Math.min(force, Math.ceil(force * lossRate));
    const survivors = force - casualties;
    const battleText = won
      ? `سيطرت على ${selectedCountry.name}. خسائرك ${formatUnits(casualties)} جندي.`
      : `صُدّ الهجوم على ${selectedCountry.name}. خسرت ${formatUnits(casualties)} جندي.`;

    setGame({
      ...game,
      forces: Math.max(0, game.forces - casualties),
      heldIds: won
        ? [...new Set([...game.heldIds, selectedCountry.id])]
        : game.heldIds,
      treasury: won ? Math.max(0, game.treasury - 5000) : game.treasury,
      events: [eventLine(game.turn, battleText, 'war'), ...game.events].slice(0, 80),
    });
    void Haptics.notificationAsync(
      won
        ? Haptics.NotificationFeedbackType.Success
        : Haptics.NotificationFeedbackType.Error,
    );
    Alert.alert(
      won ? 'انتصار ميداني' : 'تعثر الهجوم',
      `${battleText}\n\nالتضاريس: ${terrain.label} (+${terrain.defense}% دفاع).`,
    );
    if (!won && survivors === 0) setForcePlan(10000);
  }

  function endTurn() {
    if (!game?.hasCampaign) return;
    const nextTurn = game.turn + 1;
    const recruited = 6500 + game.heldIds.length * 1200;
    const earned = 12000 + Math.max(0, game.heldIds.length - 1) * 2500;
    const pressure =
      game.difficulty === 'hard' ? 0.8 : game.difficulty === 'normal' ? 0.56 : 0.32;
    const enemyId =
      game.aiIds.find((id) =>
        game.heldIds.some(
          (heldId) => COUNTRY_BY_ID.get(heldId)?.neighbors.includes(id),
        ),
      ) ?? game.aiIds[0];
    const attacked = !!enemyId && Math.random() < pressure;
    const aiForce =
      game.difficulty === 'hard'
        ? 38000
        : game.difficulty === 'normal'
          ? 27000
          : 17000;
    const targetId = attacked
      ? game.heldIds.find((heldId) =>
          COUNTRY_BY_ID.get(heldId)?.neighbors.includes(enemyId),
        )
      : undefined;
    const targetTerrain = targetId ? getTerrain(targetId) : undefined;
    const aiWon =
      !!targetId &&
      !!targetTerrain &&
      aiForce > 28000 * (1 + targetTerrain.defense / 100);
    const aiText =
      attacked && targetId
        ? aiWon
          ? `شنّ الكمبيوتر هجوماً وسيطر على ${COUNTRY_BY_ID.get(targetId)?.name ?? 'إقليم حدودي'}.`
          : `تصدت قواتك لهجوم الكمبيوتر على ${COUNTRY_BY_ID.get(targetId)?.name ?? 'الحدود'}.`
        : `أعاد الكمبيوتر تمركز قواته ولم يفتح جبهة جديدة.`;
    setGame({
      ...game,
      turn: nextTurn,
      treasury: game.treasury + earned,
      forces: Math.max(
        0,
        game.forces + recruited - (attacked ? (aiWon ? 13000 : 6500) : 0),
      ),
      heldIds:
        aiWon && targetId && targetId !== game.playerId
          ? game.heldIds.filter((id) => id !== targetId)
          : game.heldIds,
      aiIds:
        aiWon && targetId && targetId !== game.playerId
          ? [...new Set([...game.aiIds, targetId])]
          : game.aiIds,
      events: [
        eventLine(nextTurn, aiText, attacked ? 'war' : 'system'),
        eventLine(
          nextTurn,
          `انتهى الدور: دخل ${formatUnits(earned)} وتجنيد ${formatUnits(recruited)} جندي.`,
          'economy',
        ),
        ...game.events,
      ].slice(0, 80),
    });
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
  }

  function recruit() {
    if (!game?.hasCampaign || game.treasury < 15000) return;
    setGame({
      ...game,
      treasury: game.treasury - 15000,
      forces: game.forces + 10000,
      events: [
        eventLine(game.turn, 'عُزّز الاحتياط بعشرة آلاف جندي.', 'economy'),
        ...game.events,
      ].slice(0, 80),
    });
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
  }

  function research() {
    if (!game?.hasCampaign || game.treasury < 22000) return;
    setGame({
      ...game,
      treasury: game.treasury - 22000,
      technology: game.technology + 1,
      events: [
        eventLine(
          game.turn,
          `تقدّم مستوى التقنية إلى ${game.technology + 1}.`,
          'economy',
        ),
        ...game.events,
      ].slice(0, 80),
    });
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
  }

  function makeTreaty() {
    if (!game?.hasCampaign || !selectedCountry || game.treasury < 12000) return;
    setGame({
      ...game,
      treasury: game.treasury - 12000,
      allyIds: [...new Set([...game.allyIds, selectedCountry.id])],
      events: [
        eventLine(
          game.turn,
          `وُقّعت معاهدة دفاع مع ${selectedCountry.name}.`,
          'diplomacy',
        ),
        ...game.events,
      ].slice(0, 80),
    });
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
  }

  function breakTreaty() {
    if (!game) return;
    setGame({
      ...game,
      allyIds: game.allyIds.filter((id) => id !== game.selectedId),
      events: [
        eventLine(
          game.turn,
          `انتهت معاهدة الدفاع مع ${selectedCountry?.name ?? 'الدولة'}.`,
          'diplomacy',
        ),
        ...game.events,
      ].slice(0, 80),
    });
  }

  function resetCampaign() {
    Alert.alert('بدء حملة جديدة؟', 'سيتم استبدال الحملة المحفوظة الحالية.', [
      { text: 'إلغاء', style: 'cancel' },
      {
        text: 'حملة جديدة',
        style: 'destructive',
        onPress: () => {
          setGame(newGame());
          setScreen('map');
          setEntryOpen(true);
        },
      },
    ]);
  }

  if (!game) {
    return (
      <View style={[styles.loading, { backgroundColor: colors.background }]}>
        <ActivityIndicator color={colors.primary} />
      </View>
    );
  }

  if (entryOpen) {
    return (
      <StartExperience
        hasCampaign={game.hasCampaign}
        onContinue={() => setEntryOpen(false)}
        onStartAI={(difficulty) => {
          setGame({ ...newGame(), difficulty });
          setScreen('map');
          setEntryOpen(false);
        }}
      />
    );
  }

  return (
    <View
      style={[
        styles.screen,
        { backgroundColor: colors.background, paddingTop: safeTop },
      ]}
    >
      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: 92 + safeBottom },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.header}>
          <View style={styles.brand}>
            <View
              style={[
                styles.brandSeal,
                { backgroundColor: colors.accent, borderColor: colors.border },
              ]}
            >
              <Ionicons name="globe-outline" size={20} color={colors.primary} />
            </View>
            <View style={styles.brandText}>
              <Text style={[styles.eyebrow, { color: colors.mutedForeground }]}>
                STRATEGIC COMMAND
              </Text>
              <Text style={[styles.title, { color: colors.foreground }]}>
                حرب الدول
              </Text>
            </View>
          </View>
          {game.hasCampaign ? (
            <View style={[styles.turnBadge, { backgroundColor: colors.card }]}>
              <View style={[styles.liveDot, { backgroundColor: colors.success }]} />
              <Text style={[styles.turnText, { color: colors.foreground }]}>
                الدور {game.turn}
              </Text>
            </View>
          ) : (
            <Text style={[styles.protocolLabel, { color: colors.mutedForeground }]}>
              CAMPAIGN 01
            </Text>
          )}
        </View>

        {game.hasCampaign && (
          <View style={styles.statsRow}>
            <Stat
              icon="cash-outline"
              label="الخزينة"
              value={formatUnits(game.treasury)}
              tone={colors.primary}
            />
            <Stat
              icon="shield-outline"
              label="الاحتياط"
              value={formatUnits(game.forces)}
            />
            <Stat
              icon="flag-outline"
              label="الأقاليم"
              value={String(game.heldIds.length)}
              tone={colors.success}
            />
          </View>
        )}

        <View style={styles.sectionHeading}>
          <View>
            <Text style={[styles.sectionTitle, { color: colors.foreground }]}>
              {screen === 'map'
                ? 'خريطة العمليات'
                : screen === 'command'
                  ? 'مركز القيادة'
                  : 'سجل الحملة'}
            </Text>
            <Text style={[styles.sectionSub, { color: colors.mutedForeground }]}>
              {screen === 'map'
                ? game.hasCampaign
                  ? `قائد ${playerCountry?.name ?? 'الدولة'} · اختر دولة على الخريطة`
                  : 'حدّد الدولة التي ستقودها'
                : screen === 'command'
                  ? 'إدارة الموارد والتطوير العسكري'
                  : 'تسلسل القرارات والعمليات'}
            </Text>
          </View>
          {screen === 'map' && (
            <View style={styles.mapModes}>
              <Pressable
                onPress={() => setMapMode('political')}
                style={[
                  styles.modeChip,
                  {
                    backgroundColor:
                      mapMode === 'political' ? colors.accent : colors.card,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.modeText,
                    {
                      color:
                        mapMode === 'political'
                          ? colors.accentForeground
                          : colors.mutedForeground,
                    },
                  ]}
                >
                  سياسي
                </Text>
              </Pressable>
              <Pressable
                onPress={() => setMapMode('terrain')}
                style={[
                  styles.modeChip,
                  {
                    backgroundColor:
                      mapMode === 'terrain' ? colors.accent : colors.card,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.modeText,
                    {
                      color:
                        mapMode === 'terrain'
                          ? colors.accentForeground
                          : colors.mutedForeground,
                    },
                  ]}
                >
                  التضاريس
                </Text>
              </Pressable>
            </View>
          )}
        </View>

        {screen === 'map' && (
          <>
            <View
              style={[
                styles.mapPanel,
                { backgroundColor: colors.card, borderColor: colors.border },
              ]}
            >
              <View style={styles.mapMeta}>
                <View style={styles.mapMetaLeft}>
                  <Ionicons
                    name="navigate-outline"
                    size={13}
                    color={colors.primary}
                  />
                  <Text style={[styles.mapMetaText, { color: colors.mutedForeground }]}>
                    {mapMode === 'terrain'
                      ? 'طبقة الدفاع الطبيعي'
                      : 'الحدود السياسية'}
                  </Text>
                </View>
                <Text style={[styles.countryCount, { color: colors.mutedForeground }]}>
                  240 دولة وإقليماً
                </Text>
              </View>
              <WorldMap
                mode={mapMode}
                selectedId={game.selectedId}
                playerId={game.playerId}
                heldIds={game.heldIds}
                allyIds={game.allyIds}
                hasCampaign={game.hasCampaign}
                onSelect={selectCountry}
              />
              <View style={styles.legend}>
                <LegendDot color={colors.landSelected} label="المحددة" />
                {game.hasCampaign && (
                  <>
                    <LegendDot color={colors.landPlayer} label="تحت سيطرتك" />
                    <LegendDot color={colors.landAlly} label="حليف" />
                    <LegendDot color={colors.landTarget} label="حدود مواجهة" />
                  </>
                )}
                {!game.hasCampaign && (
                  <LegendDot color={colors.land} label="اضغط لاختيار الدولة" />
                )}
              </View>
            </View>

            {selectedCountry && terrain && (
              <View
                style={[
                  styles.countryPanel,
                  { backgroundColor: colors.card, borderColor: colors.border },
                ]}
              >
                <View style={styles.countryHeader}>
                  <View style={styles.countryTitleRow}>
                    <View
                      style={[
                        styles.countryMark,
                        { backgroundColor: isOwned ? colors.primary : colors.accent },
                      ]}
                    >
                      <Ionicons
                        name={isOwned ? 'flag' : 'location-outline'}
                        size={17}
                        color={isOwned ? colors.primaryForeground : colors.accentForeground}
                      />
                    </View>
                    <View style={styles.countryNameBlock}>
                      <Text style={[styles.countryName, { color: colors.foreground }]}>
                        {selectedCountry.name}
                      </Text>
                      <Text style={[styles.countryEn, { color: colors.mutedForeground }]}>
                        {selectedCountry.nameEn.toUpperCase()}
                      </Text>
                    </View>
                  </View>
                  <View
                    style={[
                      styles.terrainBadge,
                      { backgroundColor: colors.secondary },
                    ]}
                  >
                    <Ionicons
                      name={terrain.key === 'mountain' ? 'triangle-outline' : 'leaf-outline'}
                      size={12}
                      color={colors.warning}
                    />
                    <Text style={[styles.terrainLabel, { color: colors.secondaryForeground }]}>
                      {terrain.label}
                    </Text>
                  </View>
                </View>

                {game.hasCampaign ? (
                  <>
                    <View style={styles.countryStats}>
                      <MiniStat label="قوة الدفاع" value={`+${terrain.defense}%`} />
                      <MiniStat
                        label="القوات المدافعة"
                        value={formatUnits(isOwned ? 28000 : getGarrison(game.selectedId))}
                      />
                      <MiniStat label="الجوار" value={`${selectedCountry.neighbors.length}`} />
                    </View>
                    <Text style={[styles.terrainNote, { color: colors.mutedForeground }]}>
                      {terrain.label} تمنح المدافع أفضلية دفاعية قدرها {terrain.defense}٪.
                    </Text>
                    {isOwned ? (
                      <View style={[styles.statusMessage, { backgroundColor: colors.accent }]}>
                        <Ionicons name="shield-checkmark-outline" size={16} color={colors.success} />
                        <Text style={[styles.statusText, { color: colors.accentForeground }]}>
                          إقليم تحت سيطرتك
                        </Text>
                      </View>
                    ) : isAlly ? (
                      <View style={styles.actionRow}>
                        <View style={[styles.statusMessage, styles.actionFlex, { backgroundColor: colors.accent }]}>
                          <Ionicons name="people-outline" size={16} color={colors.success} />
                          <Text style={[styles.statusText, { color: colors.accentForeground }]}>
                            حليف دفاعي
                          </Text>
                        </View>
                        <Pressable onPress={breakTreaty} style={[styles.smallAction, { borderColor: colors.border }]}>
                          <Text style={[styles.smallActionText, { color: colors.mutedForeground }]}>إنهاء</Text>
                        </Pressable>
                      </View>
                    ) : canAttack ? (
                      <>
                        <View style={styles.forcePicker}>
                          <Text style={[styles.pickerTitle, { color: colors.mutedForeground }]}>
                            حجم القوة المهاجمة
                          </Text>
                          <View style={styles.forceOptions}>
                            {[10000, 25000, 50000].map((size) => {
                              const available = Math.min(size, game.forces);
                              const chosen = forcePlan === available;
                              return (
                                <Pressable
                                  key={size}
                                  onPress={() => setForcePlan(available)}
                                  disabled={game.forces === 0}
                                  style={[
                                    styles.forceChip,
                                    {
                                      backgroundColor: chosen ? colors.accent : colors.secondary,
                                      borderColor: chosen ? colors.primary : colors.border,
                                    },
                                  ]}
                                >
                                  <Text
                                    style={[
                                      styles.forceText,
                                      { color: chosen ? colors.accentForeground : colors.foreground },
                                    ]}
                                  >
                                    {formatUnits(available)}
                                  </Text>
                                </Pressable>
                              );
                            })}
                          </View>
                        </View>
                        <Pressable
                          onPress={attack}
                          style={({ pressed }) => [
                            styles.primaryAction,
                            { backgroundColor: colors.destructive },
                            pressed && styles.pressed,
                          ]}
                        >
                          <Ionicons name="flash-outline" size={17} color={colors.destructiveForeground} />
                          <Text style={[styles.primaryActionText, { color: colors.destructiveForeground }]}>
                            إصدار أمر الهجوم
                          </Text>
                        </Pressable>
                      </>
                    ) : (
                      <View style={styles.actionRow}>
                        <View style={[styles.statusMessage, styles.actionFlex, { backgroundColor: colors.secondary }]}>
                          <Ionicons name="git-branch-outline" size={16} color={colors.mutedForeground} />
                          <Text style={[styles.statusText, { color: colors.mutedForeground }]}>
                            بعيدة عن حدودك
                          </Text>
                        </View>
                        {game.treasury >= 12000 && (
                          <Pressable onPress={makeTreaty} style={[styles.smallAction, { borderColor: colors.border }]}>
                            <Ionicons name="people-outline" size={14} color={colors.success} />
                            <Text style={[styles.smallActionText, { color: colors.success }]}>
                              معاهدة
                            </Text>
                          </Pressable>
                        )}
                      </View>
                    )}
                  </>
                ) : (
                  <>
                    <View style={styles.countryStats}>
                      <MiniStat label="قوة الدفاع" value={`+${terrain.defense}%`} />
                      <MiniStat label="نوع الأرض" value={terrain.label} />
                      <MiniStat label="دول مجاورة" value={`${selectedCountry.neighbors.length}`} />
                    </View>
                    <Text style={[styles.terrainNote, { color: colors.mutedForeground }]}>
                      اختر دولة لقيادة حملتك. اختر دولة تعرف تضاريسها قبل أن تبدأ الحرب.
                    </Text>
                    <Pressable
                      onPress={startCampaign}
                      style={({ pressed }) => [
                        styles.primaryAction,
                        { backgroundColor: colors.primary },
                        pressed && styles.pressed,
                      ]}
                    >
                      <Ionicons name="flag-outline" size={17} color={colors.primaryForeground} />
                      <Text style={[styles.primaryActionText, { color: colors.primaryForeground }]}>
                        ابدأ الحملة من {selectedCountry.name}
                      </Text>
                    </Pressable>
                  </>
                )}
              </View>
            )}
            <View style={styles.attribution}>
              <Ionicons name="information-circle-outline" size={13} color={colors.mutedForeground} />
              <Text style={[styles.attributionText, { color: colors.mutedForeground }]}>
                حدود جغرافية مبنية على بيانات Natural Earth بدقة 1:50 مليون.
              </Text>
            </View>
          </>
        )}

        {screen === 'command' && (
          <View style={styles.commandContent}>
            <View
              style={[
                styles.heroPanel,
                { backgroundColor: colors.card, borderColor: colors.border },
              ]}
            >
              <View style={styles.heroIcon}>
                <Ionicons name="speedometer-outline" size={21} color={colors.primary} />
              </View>
              <Text style={[styles.heroTitle, { color: colors.foreground }]}>
                اقتصاد الحملة
              </Text>
              <Text style={[styles.heroSub, { color: colors.mutedForeground }]}>
                دخل الدور التالي: {formatUnits(income)}
              </Text>
              <View style={[styles.financeLine, { borderColor: colors.border }]}>
                <Text style={[styles.financeLabel, { color: colors.mutedForeground }]}>الخزينة</Text>
                <Text style={[styles.financeValue, { color: colors.primary }]}>
                  {formatUnits(game.treasury)}
                </Text>
              </View>
              <View style={[styles.financeLine, { borderColor: colors.border }]}>
                <Text style={[styles.financeLabel, { color: colors.mutedForeground }]}>قوات الاحتياط</Text>
                <Text style={[styles.financeValue, { color: colors.foreground }]}>
                  {formatUnits(game.forces)}
                </Text>
              </View>
              <View style={[styles.financeLine, { borderColor: colors.border }]}>
                <Text style={[styles.financeLabel, { color: colors.mutedForeground }]}>التقنية العسكرية</Text>
                <Text style={[styles.financeValue, { color: colors.success }]}>
                  المستوى {game.technology}
                </Text>
              </View>
            </View>

            <Text style={[styles.subsectionTitle, { color: colors.foreground }]}>
              أوامر القيادة
            </Text>
            <CommandAction
              icon="people-outline"
              title="تعزيز الاحتياط"
              description="تجنيد 10 آلاف جندي مقابل 15 ألفاً"
              cost="15أ"
              disabled={game.treasury < 15000}
              onPress={recruit}
            />
            <CommandAction
              icon="flask-outline"
              title="تطوير التقنية"
              description={`رفع قوة الهجوم إلى المستوى ${game.technology + 1}`}
              cost="22أ"
              disabled={game.treasury < 22000}
              onPress={research}
            />
            <View
              style={[
                styles.tipPanel,
                { backgroundColor: colors.accent, borderColor: colors.border },
              ]}
            >
              <Ionicons name="map-outline" size={16} color={colors.accentForeground} />
              <Text style={[styles.tipText, { color: colors.accentForeground }]}>
                اختر دولة ملاصقة لك على الخريطة لفتح جبهة. الجبال والصحراء ترفع كلفة الهجوم.
              </Text>
            </View>
            <Pressable onPress={endTurn} style={({ pressed }) => [
              styles.primaryAction,
              { backgroundColor: colors.primary },
              pressed && styles.pressed,
            ]}>
              <Ionicons name="play-forward-outline" size={17} color={colors.primaryForeground} />
              <Text style={[styles.primaryActionText, { color: colors.primaryForeground }]}>
                إنهاء الدور · {formatUnits(income)} دخل متوقع
              </Text>
            </Pressable>
            <Pressable onPress={resetCampaign} style={styles.resetButton}>
              <Ionicons name="refresh-outline" size={15} color={colors.mutedForeground} />
              <Text style={[styles.resetText, { color: colors.mutedForeground }]}>
                بدء حملة جديدة
              </Text>
            </Pressable>
          </View>
        )}

        {screen === 'chronicle' && (
          <View style={styles.chronicleContent}>
            {!game.events.length ? (
              <View style={[styles.emptyState, { backgroundColor: colors.card, borderColor: colors.border }]}>
                <Ionicons name="time-outline" size={29} color={colors.mutedForeground} />
                <Text style={[styles.emptyTitle, { color: colors.foreground }]}>لا توجد عمليات بعد</Text>
                <Text style={[styles.emptySub, { color: colors.mutedForeground }]}>
                  سيظهر هنا سجل قراراتك ومعاركك.
                </Text>
              </View>
            ) : (
              <FlatList
                data={game.events}
                keyExtractor={(_, index) => `event-${index}`}
                scrollEnabled={false}
                renderItem={({ item, index }) => (
                  <View style={styles.eventRow}>
                    <View style={styles.eventRail}>
                      <View
                        style={[
                          styles.eventDot,
                          {
                            backgroundColor:
                              item.kind === 'war'
                                ? colors.destructive
                                : item.kind === 'diplomacy'
                                  ? colors.success
                                  : colors.primary,
                          },
                        ]}
                      />
                      {index < game.events.length - 1 && (
                        <View style={[styles.eventLine, { backgroundColor: colors.border }]} />
                      )}
                    </View>
                    <View style={[styles.eventCard, { backgroundColor: colors.card }]}>
                      <Text style={[styles.eventTurn, { color: colors.primary }]}>
                        الدور {item.turn}
                      </Text>
                      <Text style={[styles.eventText, { color: colors.foreground }]}>
                        {item.text}
                      </Text>
                    </View>
                  </View>
                )}
              />
            )}
          </View>
        )}
        {saveError && (
          <View style={[styles.saveWarning, { backgroundColor: colors.destructive }]}>
            <Ionicons name="warning-outline" size={14} color={colors.destructiveForeground} />
            <Text style={[styles.saveWarningText, { color: colors.destructiveForeground }]}>
              تعذر حفظ الحملة على هذا الجهاز
            </Text>
          </View>
        )}
      </ScrollView>

      <View
        style={[
          styles.bottomNav,
          {
            backgroundColor: colors.card,
            borderColor: colors.border,
            bottom: safeBottom + 8,
          },
        ]}
      >
        <NavItem
          screen="map"
          current={screen}
          label="الخريطة"
          icon="map-outline"
          onPress={setScreen}
        />
        <NavItem
          screen="command"
          current={screen}
          label="القيادة"
          icon="options-outline"
          onPress={setScreen}
        />
        <NavItem
          screen="chronicle"
          current={screen}
          label="السجل"
          icon="time-outline"
          onPress={setScreen}
        />
      </View>
    </View>
  );
}

function LegendDot({ color, label }: { color: string; label: string }) {
  return (
    <View style={styles.legendItem}>
      <View style={[styles.legendDot, { backgroundColor: color }]} />
      <Text style={styles.legendText}>{label}</Text>
    </View>
  );
}

function MiniStat({ label, value }: { label: string; value: string }) {
  const colors = useColors();
  return (
    <View style={styles.miniStat}>
      <Text style={[styles.miniLabel, { color: colors.mutedForeground }]}>{label}</Text>
      <Text style={[styles.miniValue, { color: colors.foreground }]} numberOfLines={1}>
        {value}
      </Text>
    </View>
  );
}

function CommandAction({
  icon,
  title,
  description,
  cost,
  disabled,
  onPress,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  description: string;
  cost: string;
  disabled: boolean;
  onPress: () => void;
}) {
  const colors = useColors();
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [
        styles.commandAction,
        { backgroundColor: colors.card, borderColor: colors.border },
        disabled && styles.disabled,
        pressed && !disabled && styles.pressed,
      ]}
    >
      <View style={[styles.commandIcon, { backgroundColor: colors.accent }]}>
        <Ionicons name={icon} size={18} color={colors.accentForeground} />
      </View>
      <View style={styles.commandCopy}>
        <Text style={[styles.commandTitle, { color: colors.foreground }]}>{title}</Text>
        <Text style={[styles.commandDescription, { color: colors.mutedForeground }]}>
          {description}
        </Text>
      </View>
      <Text style={[styles.commandCost, { color: disabled ? colors.mutedForeground : colors.primary }]}>
        {cost}
      </Text>
    </Pressable>
  );
}

function NavItem({
  screen,
  current,
  label,
  icon,
  onPress,
}: {
  screen: Screen;
  current: Screen;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  onPress: (screen: Screen) => void;
}) {
  const colors = useColors();
  const active = screen === current;
  return (
    <Pressable
      onPress={() => {
        onPress(screen);
        void Haptics.selectionAsync();
      }}
      accessibilityRole="tab"
      accessibilityState={{ selected: active }}
      style={styles.navItem}
    >
      <Ionicons
        name={icon}
        size={19}
        color={active ? colors.primary : colors.mutedForeground}
      />
      <Text
        style={[
          styles.navLabel,
          { color: active ? colors.primary : colors.mutedForeground },
        ]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  screen: { flex: 1 },
  scrollContent: { paddingHorizontal: 16, paddingTop: 15 },
  header: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 17,
  },
  brand: { flexDirection: 'row-reverse', alignItems: 'center', gap: 10 },
  brandSeal: {
    width: 41,
    height: 41,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandText: { alignItems: 'flex-end' },
  eyebrow: { fontSize: 8, letterSpacing: 1.7, fontWeight: '700' },
  title: { fontSize: 21, fontWeight: '800', marginTop: 2, writingDirection: 'rtl' },
  turnBadge: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 11,
    paddingVertical: 8,
    borderRadius: 20,
  },
  liveDot: { width: 6, height: 6, borderRadius: 4 },
  turnText: { fontSize: 11, fontWeight: '700', writingDirection: 'rtl' },
  protocolLabel: { fontSize: 8, letterSpacing: 1.2, fontWeight: '700' },
  statsRow: { flexDirection: 'row-reverse', gap: 8, marginBottom: 22 },
  stat: { flex: 1, minHeight: 66, padding: 10, borderRadius: 13 },
  statTop: { flexDirection: 'row-reverse', gap: 5, alignItems: 'center' },
  statLabel: { fontSize: 9, writingDirection: 'rtl' },
  statValue: { fontSize: 17, fontWeight: '800', marginTop: 7, textAlign: 'right' },
  sectionHeading: {
    flexDirection: 'row-reverse',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
    marginBottom: 11,
  },
  sectionTitle: { fontSize: 20, fontWeight: '800', textAlign: 'right', writingDirection: 'rtl' },
  sectionSub: { fontSize: 11, marginTop: 3, textAlign: 'right', writingDirection: 'rtl' },
  mapModes: {
    flexDirection: 'row-reverse',
    gap: 3,
    backgroundColor: '#111B16',
    padding: 3,
    borderRadius: 10,
  },
  modeChip: { paddingHorizontal: 8, paddingVertical: 6, borderRadius: 8 },
  modeText: { fontSize: 9, fontWeight: '700', writingDirection: 'rtl' },
  mapPanel: {
    borderRadius: 19,
    padding: 10,
    borderWidth: 1,
    marginBottom: 12,
  },
  mapMeta: {
    flexDirection: 'row-reverse',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
    paddingHorizontal: 2,
  },
  mapMetaLeft: { flexDirection: 'row-reverse', gap: 5, alignItems: 'center' },
  mapMetaText: { fontSize: 9, writingDirection: 'rtl' },
  countryCount: { fontSize: 8, writingDirection: 'rtl' },
  legend: { flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 10, paddingTop: 9 },
  legendItem: { flexDirection: 'row-reverse', alignItems: 'center', gap: 4 },
  legendDot: { width: 7, height: 7, borderRadius: 3 },
  legendText: { color: '#AAB7AA', fontSize: 8, writingDirection: 'rtl' },
  countryPanel: { borderRadius: 18, borderWidth: 1, padding: 15 },
  countryHeader: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  countryTitleRow: { flexDirection: 'row-reverse', alignItems: 'center', gap: 9 },
  countryMark: {
    width: 35,
    height: 35,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  countryNameBlock: { alignItems: 'flex-end' },
  countryName: { fontSize: 17, fontWeight: '800', writingDirection: 'rtl' },
  countryEn: { fontSize: 8, letterSpacing: 1.1, marginTop: 2 },
  terrainBadge: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderRadius: 9,
  },
  terrainLabel: { fontSize: 9, fontWeight: '600', writingDirection: 'rtl' },
  countryStats: {
    flexDirection: 'row-reverse',
    marginTop: 15,
    paddingVertical: 11,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: '#2B3C33',
  },
  miniStat: { flex: 1, alignItems: 'flex-end', gap: 4 },
  miniLabel: { fontSize: 8, writingDirection: 'rtl' },
  miniValue: { fontSize: 11, fontWeight: '700', writingDirection: 'rtl' },
  terrainNote: { fontSize: 10, textAlign: 'right', lineHeight: 17, marginTop: 10, writingDirection: 'rtl' },
  primaryAction: {
    minHeight: 45,
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 12,
    borderRadius: 12,
    marginTop: 13,
  },
  primaryActionText: { fontSize: 12, fontWeight: '800', writingDirection: 'rtl' },
  statusMessage: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 11,
    paddingVertical: 9,
    borderRadius: 10,
    marginTop: 12,
  },
  statusText: { fontSize: 10, fontWeight: '700', writingDirection: 'rtl' },
  actionRow: { flexDirection: 'row-reverse', alignItems: 'center', gap: 8, marginTop: 12 },
  actionFlex: { flex: 1, marginTop: 0 },
  smallAction: {
    minHeight: 36,
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingHorizontal: 10,
    borderWidth: 1,
    borderRadius: 10,
  },
  smallActionText: { fontSize: 9, fontWeight: '700', writingDirection: 'rtl' },
  forcePicker: { marginTop: 12 },
  pickerTitle: { fontSize: 9, textAlign: 'right', writingDirection: 'rtl' },
  forceOptions: { flexDirection: 'row-reverse', gap: 7, marginTop: 7 },
  forceChip: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 8,
    borderRadius: 9,
    borderWidth: 1,
  },
  forceText: { fontSize: 10, fontWeight: '800', writingDirection: 'rtl' },
  attribution: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: 5,
    justifyContent: 'center',
    paddingTop: 10,
  },
  attributionText: { fontSize: 8, writingDirection: 'rtl' },
  commandContent: { gap: 10 },
  heroPanel: { borderWidth: 1, borderRadius: 19, padding: 16, marginBottom: 7 },
  heroIcon: {
    width: 42,
    height: 42,
    backgroundColor: '#26362D',
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'flex-end',
    marginBottom: 12,
  },
  heroTitle: { fontSize: 19, fontWeight: '800', textAlign: 'right', writingDirection: 'rtl' },
  heroSub: { fontSize: 10, marginTop: 4, marginBottom: 12, textAlign: 'right', writingDirection: 'rtl' },
  financeLine: {
    minHeight: 39,
    borderTopWidth: 1,
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  financeLabel: { fontSize: 11, writingDirection: 'rtl' },
  financeValue: { fontSize: 12, fontWeight: '800', writingDirection: 'rtl' },
  subsectionTitle: { fontSize: 14, fontWeight: '800', textAlign: 'right', marginTop: 4, writingDirection: 'rtl' },
  commandAction: {
    minHeight: 67,
    borderWidth: 1,
    borderRadius: 15,
    paddingHorizontal: 11,
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: 9,
  },
  commandIcon: { width: 34, height: 34, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  commandCopy: { flex: 1, alignItems: 'flex-end' },
  commandTitle: { fontSize: 11, fontWeight: '800', writingDirection: 'rtl' },
  commandDescription: { fontSize: 9, marginTop: 4, writingDirection: 'rtl' },
  commandCost: { fontSize: 10, fontWeight: '800', writingDirection: 'rtl' },
  tipPanel: { borderWidth: 1, borderRadius: 13, padding: 11, flexDirection: 'row-reverse', gap: 8 },
  tipText: { flex: 1, fontSize: 10, textAlign: 'right', lineHeight: 17, writingDirection: 'rtl' },
  resetButton: { alignSelf: 'center', flexDirection: 'row-reverse', gap: 5, paddingVertical: 9, alignItems: 'center' },
  resetText: { fontSize: 10, writingDirection: 'rtl' },
  chronicleContent: { paddingTop: 3 },
  emptyState: { alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderRadius: 17, padding: 28, gap: 9 },
  emptyTitle: { fontSize: 14, fontWeight: '700', writingDirection: 'rtl' },
  emptySub: { fontSize: 10, textAlign: 'center', writingDirection: 'rtl' },
  eventRow: { flexDirection: 'row-reverse', minHeight: 75, gap: 10 },
  eventRail: { width: 14, alignItems: 'center' },
  eventDot: { width: 8, height: 8, borderRadius: 5, marginTop: 15 },
  eventLine: { flex: 1, width: 1, marginTop: 4 },
  eventCard: { flex: 1, borderRadius: 13, padding: 11, marginBottom: 8 },
  eventTurn: { fontSize: 8, fontWeight: '800', marginBottom: 4, textAlign: 'right', writingDirection: 'rtl' },
  eventText: { fontSize: 11, lineHeight: 18, textAlign: 'right', writingDirection: 'rtl' },
  saveWarning: { flexDirection: 'row-reverse', alignItems: 'center', gap: 6, alignSelf: 'center', paddingHorizontal: 10, paddingVertical: 7, borderRadius: 9, marginTop: 8 },
  saveWarningText: { fontSize: 9, fontWeight: '700', writingDirection: 'rtl' },
  bottomNav: {
    position: 'absolute',
    left: 22,
    right: 22,
    minHeight: 62,
    borderWidth: 1,
    borderRadius: 19,
    flexDirection: 'row-reverse',
    justifyContent: 'space-around',
    alignItems: 'center',
    paddingHorizontal: 10,
    shadowColor: '#000',
    shadowOpacity: 0.26,
    shadowRadius: 18,
    elevation: 9,
  },
  navItem: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 4, paddingVertical: 8 },
  navLabel: { fontSize: 9, fontWeight: '700', writingDirection: 'rtl' },
  iconButton: { width: 35, height: 35, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  pressed: { opacity: 0.78, transform: [{ scale: 0.98 }] },
  disabled: { opacity: 0.48 },
});
