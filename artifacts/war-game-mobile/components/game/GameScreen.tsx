import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ChronicleTab } from '@/components/campaign/ChronicleTab';
import { BattleReportSheet, DeploySheet, type LaunchPin } from '@/components/campaign/DeploySheet';
import { ForcesTab } from '@/components/campaign/ForcesTab';
import { MarketTab } from '@/components/campaign/MarketTab';
import { WorldTab } from '@/components/campaign/WorldTab';
import { count, money, nationColor, percent, power, proposalTitle } from '@/components/campaign/format';
import { Button, Chip, Glyph, Line, Pill, SKINS, Sheet, Slider, WIDE_BORDER, WIDE_FILL, skinStyle, ui, type IconName } from '@/components/campaign/ui';
import { COUNTRIES, getTerrainColor } from '@/constants/game';
import {
  VICTORY_SHARE,
  pendingSupportResponses,
  type Support,
  isPlayable,
  launchOptions,
  areAllied,
  assignCountry,
  countryPrice,
  createWorld,
  dateLabel,
  isAtWar,
  commandExplanation,
  militaryPower,
  nationGdp,
  cleanNationName,
  countryName,
  countryNameEn,
  NATION_NAME_MAX,
  nationName,
  playerDefeated,
  powerStandings,
  territoriesOf,
  UNITS,
  type ArmsOffer,
  type AttackPlan,
  type BattleReport,
  type Inventory,
  type Proposal,
  type World,
  isArabic,
  labels,
  placeName,
  say,
  tr,
} from '@/engine';
import { useColors } from '@/hooks/useColors';
import type { Campaign, OnlineInfo, Speed } from '@/hooks/useCampaign';
import { VICTORY_REWARD, type Wallet } from '@/hooks/useWallet';
import { CountryPanel, Tile } from './CountryPanel';
import { EconomyPanel } from './EconomyPanel';
import { GameMap } from './GameMap';
import { NationFlag } from './NationFlag';
import { WarOverlay, holderAt } from './WarOverlay';
import { ChatButton, ChatSheet } from './OnlineChat';
import { borderPoint } from './geometry';

type Menu = 'military' | 'economy' | 'diplomacy' | 'market' | 'log';
const MENU_LABELS: Record<Menu, string> = labels({
  military: ['عسكري', 'Military'],
  economy: ['اقتصاد', 'Economy'],
  diplomacy: ['دبلوماسية', 'Diplomacy'],
  market: ['السوق', 'Market'],
  log: ['السجل', 'Log'],
});
const MENUS: { key: Menu; icon: IconName }[] = [
  { key: 'military', icon: 'shield-half' },
  { key: 'economy', icon: 'trending-up' },
  { key: 'diplomacy', icon: 'globe' },
  { key: 'market', icon: 'cart' },
  { key: 'log', icon: 'time' },
];
const MENU_TITLES: Record<Menu, string> = labels({
  military: ['القيادة العسكرية', 'Military command'],
  economy: ['الاقتصاد والاستثمار', 'Economy & investment'],
  diplomacy: ['الدبلوماسية والعالم', 'Diplomacy & world'],
  market: ['سوق السلاح', 'Arms market'],
  log: ['سجل الأحداث', 'Event log'],
});
const SPEED_LABELS: Record<Speed, string> = labels({
  paused: ['إيقاف', 'Pause'],
  normal: ['عادي', 'Normal'],
  fast: ['سريع', 'Fast'],
  turbo: ['سريع جداً', 'Very fast'],
  realtime: ['15 د', '15 min'],
});
const SPEEDS: { key: Speed; icon: IconName }[] = [
  { key: 'paused', icon: 'pause' },
  { key: 'normal', icon: 'play' },
  { key: 'fast', icon: 'play-forward' },
  { key: 'turbo', icon: 'play-skip-forward' },
  { key: 'realtime', icon: 'hourglass-outline' },
];
// Same navy as the menu window and the country card, nearly opaque so text never sits on the map.
const BACKDROP = 'rgba(14, 39, 71, 0.95)';

/** Square HUD key: raised glass face that sinks a pixel when pressed. */
const hudButtonStyle = ({ pressed }: { pressed: boolean }) => [
  styles.hudButton,
  skinStyle(SKINS.secondary, pressed),
  pressed && styles.hudButtonSunk,
];

type MapMode = 'political' | 'resources' | 'terrain';
const NEXT_MODE: Record<MapMode, MapMode> = { political: 'resources', resources: 'terrain', terrain: 'political' };
const MODE_ICON: Record<MapMode, IconName> = { political: 'layers-outline', resources: 'diamond-outline', terrain: 'triangle-outline' };

/** Keep map callbacks stable when a clock tick changes economy but not the map. */
function useMapLookup(next: Record<string, string | null>) {
  const previous = useRef(next);
  if (COUNTRIES.some((country) => next[country.id] !== previous.current[country.id])) previous.current = next;
  const values = previous.current;
  return useCallback((id: string) => values[id] ?? null, [values]);
}

function useFill(world: World | null, mode: MapMode) {
  const colors = useColors();
  const palette = colors as typeof colors & Record<string, string>;
  const next = Object.fromEntries(COUNTRIES.map(({ id }) => {
    const fill = (() => {
      if (mode === 'terrain') return getTerrainColor(id, palette);
      const territory = world?.territories[id];
      if (!world || !territory) return '#3A4A3F';
      if (mode === 'resources') return territory.ownerId === world.playerId ? '#2A4F8F' : '#2C3A33';
      const owner = territory.ownerId;
      const playerId = world.playerId;
      if (playerId && owner === playerId) return colors.landPlayer;
      if (playerId && isAtWar(world, playerId, owner)) return colors.destructive;
      if (playerId && areAllied(world, playerId, owner)) return colors.landAlly;
      return nationColor(owner);
    })();
    return [id, fill];
  }));
  const lookup = useMapLookup(next);
  return useCallback((id: string) => lookup(id) ?? '#3A4A3F', [lookup]);
}

function useLabels(world: World | null) {
  return useMapLookup(Object.fromEntries(COUNTRIES.map(({ id }) => {
    const territory = world?.territories[id];
    // الأرض المضمومة جزء من كتلة الدولة المسيطرة: لا اسم مستقل لها.
    const label = !territory || territory.ownerId !== territory.originalOwnerId ? null : placeName(world!, id);
    // لا أعلام على الخريطة: العلم يظهر في لوحة الدولة عند النقر عليها.
    return [id, label];
  })));
}

export function GameScreen({ campaign, wallet, onExit }: { campaign: Campaign; wallet: Wallet; onExit: () => void }) {
  const colors = useColors();
  const { world } = campaign;
  return (
    <View style={[styles.screen, { backgroundColor: colors.background }]}>
      {world?.playerId ? (
        <Play campaign={campaign} wallet={wallet} world={world} onExit={onExit} />
      ) : (
        <Picker campaign={campaign} wallet={wallet} onExit={onExit} />
      )}
      <ToastView campaign={campaign} />
    </View>
  );
}

function useLayout() {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const landscape = width > height;
  return {
    landscape,
    wide: width >= 1000,
    // Height of the merged top bar: one row in landscape, a second row of menus in portrait.
    hud: landscape ? 54 : 128,
    top: Platform.OS === 'web' ? 8 : Math.max(insets.top, 6),
    side: Math.max(insets.left, insets.right, 8),
    bottom: Platform.OS === 'web' ? 8 : Math.max(insets.bottom, 6),
    panelWidth: landscape ? Math.min(330, width * 0.4) : width - 16,
    height,
  };
}

/**
 * Card for the selected country: a short, wide navy strip low in the middle of the screen, in the
 * same style as the menu window, so the map stays visible above it.
 */
function FloatingPanel({ children, onClose }: { children: ReactNode; onClose: () => void }) {
  const layout = useLayout();
  const { width } = useWindowDimensions();
  return (
    <View
      style={[
        styles.panel,
        {
          backgroundColor: WIDE_FILL,
          borderColor: WIDE_BORDER,
          bottom: layout.bottom + 6,
          width: Math.min(layout.landscape ? 600 : 460, width - 16),
          maxHeight: layout.height * (layout.landscape ? 0.52 : 0.42),
        },
      ]}
    >
      <Pressable onPress={onClose} style={({ pressed }) => [styles.panelClose, skinStyle(SKINS.secondary, pressed)]} accessibilityLabel={tr('إغلاق', 'Close')}>
        <Ionicons name="close" size={16} color="#C9D6E6" />
      </Pressable>
      <ScrollView contentContainerStyle={styles.panelBody} showsVerticalScrollIndicator={false}>
        {children}
      </ScrollView>
    </View>
  );
}

/** A HUD figure in a fixed-width slot, so weekly changes in its digits never shift the bar. */
function HudStat({ icon, value, tone, width }: { icon: IconName; value: string; tone?: string; width: number }) {
  const colors = useColors();
  return (
    <View style={[styles.hudStat, { width }]}>
      <Ionicons name={icon} size={13} color={tone ?? colors.mutedForeground} />
      <Text style={[styles.hudStatText, { color: tone ?? colors.foreground }]} numberOfLines={1}>
        {value}
      </Text>
    </View>
  );
}

function Play({ campaign, wallet, world, onExit }: { campaign: Campaign; wallet: Wallet; world: World; onExit: () => void }) {
  const colors = useColors();
  const layout = useLayout();
  const playerId = world.playerId!;
  const nation = world.nations[playerId];
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [menu, setMenu] = useState<Menu | null>(null);
  const [chatOpen, setChatOpen] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const spectating = !!campaign.online?.spectating;
  // Out of the match: only the standings and the log stay, to follow the war.
  const menus = spectating ? MENUS.filter((item) => item.key === 'diplomacy' || item.key === 'log') : MENUS;
  const [mapMode, setMapMode] = useState<MapMode>('political');
  const [attackTarget, setAttackTarget] = useState<string | null>(null);
  const [pickingPin, setPickingPin] = useState(false);
  const [chosenPin, setChosenPin] = useState<LaunchPin | null>(null);
  useEffect(() => {
    setChosenPin(null);
    setPickingPin(false);
  }, [attackTarget]);
  // Territories a rally point may be pinned in: own or allied land on the target's border,
  // or (for an overseas airdrop) any territory the player holds.
  const pinOptions = useMemo(() => {
    if (!attackTarget) return { ids: [] as string[], overseas: false };
    const options = launchOptions(world, playerId, attackTarget).map((option) => option.id);
    return options.length
      ? { ids: options, overseas: false }
      : { ids: territoriesOf(world, playerId).map((t) => t.id), overseas: true };
  }, [world, playerId, attackTarget]);
  const pin: LaunchPin | null = useMemo(() => {
    if (!attackTarget) return null;
    if (chosenPin) return chosenPin;
    const fromId = pinOptions.ids[0];
    const point = fromId ? borderPoint(fromId, attackTarget) : null;
    return point ? { fromId: pinOptions.overseas ? null : fromId, point } : null;
  }, [attackTarget, chosenPin, pinOptions]);
  const [report, setReport] = useState<BattleReport | null>(null);
  const [sellerFilter, setSellerFilter] = useState<string | null>(null);
  const [tappedHolder, setTappedHolder] = useState<{ territoryId: string; holderId: string } | null>(null);
  const [focus, setFocus] = useState(() => ({ key: 'start', ids: territoriesOf(world, playerId).map((t) => t.id) }));
  // عند بدء اللعب: تكبير على دولة اللاعب وإبراز حدودها كاملة بالأحمر حتى يتعرّف عليها.
  const [intro, setIntro] = useState(true);
  const [endDismissed, setEndDismissed] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setIntro(false), 7000);
    return () => clearTimeout(timer);
  }, []);
  const fill = useFill(world, mapMode);
  const sideColors = useMemo(
    () => ({ player: colors.landPlayer, ally: colors.landAlly, enemy: colors.destructive }),
    [colors],
  );
  const labels = useLabels(world);
  const standings = useMemo(() => powerStandings(world), [world]);
  const share = standings.find((row) => row.id === playerId)?.share ?? 0;
  const defeated = playerDefeated(world);
  const pendingPeace = world.proposals.filter((p) => p.toId === playerId).length;
  const pendingRepairs = world.repairClaims.filter((claim) => claim.recipientId === playerId && claim.status === 'pending').length;
  const pendingDeals = world.offers.filter((o) => o.sellerId === playerId && o.status === 'pending').length;
  const seenBattleTick = useRef(world.tick);
  const seenIncomingOperations = useRef(new Set(world.battles.filter((b) => b.defenderId === playerId).map((b) => b.operationId ?? b.id)));
  const { notify } = campaign;
  const homeIds = useMemo(() => territoriesOf(world, playerId).map((t) => t.id), [world, playerId]);
  const selectedOwner = selectedId ? world.territories[selectedId]?.ownerId : null;
  const selectedGroup = useMemo(
    () => (selectedOwner ? territoriesOf(world, selectedOwner).map((t) => t.id) : undefined),
    [world, selectedOwner],
  );
  const ownerFor = useCallback((id: string) => world.territories[id]?.ownerId ?? id, [world.territories]);
  const myOperations = useMemo(
    () => world.operations.filter((op) => op.attackerId === playerId && op.status === 'active'),
    [world.operations, playerId],
  );
  const seenOperations = useRef(new Set(world.operations.filter((op) => op.status !== 'active').map((op) => op.id)));
  useEffect(() => {
    for (const op of world.operations) {
      if (op.attackerId !== playerId || op.status === 'active' || seenOperations.current.has(op.id)) continue;
      seenOperations.current.add(op.id);
      if (op.report) setReport(op.report);
      else notify(op.reason ? say(op.reason) : tr('توقفت العملية.', 'Operation stopped.'), true);
    }
  }, [world.operations, playerId, notify]);

  useEffect(() => {
    if (!campaign.online && world.winnerId === playerId && wallet.reward(world.campaignId)) {
      notify(tr(`انتصار! أُضيفت ${VICTORY_REWARD} نقطة إلى رصيدك.`, `Victory! ${VICTORY_REWARD} points added to your balance.`));
    }
  }, [campaign.online, world.winnerId, world.campaignId, playerId, wallet, notify]);

  useEffect(() => {
    const incoming = world.battles.filter((b) => b.defenderId === playerId && b.tick > seenBattleTick.current);
    seenBattleTick.current = world.tick;
    const latest = incoming[0];
    if (!latest) return;
    const key = latest.operationId ?? latest.id;
    const newOperation = !seenIncomingOperations.current.has(key);
    seenIncomingOperations.current.add(key);
    const place = placeName(world, latest.territoryId);
    const attacker = nationName(world, latest.attackerId);
    notify(
      latest.captured
        ? tr(`سقط ${place} في يد ${attacker}!`, `${place} has fallen to ${attacker}!`)
        : latest.attackerWon
          ? tr(`${attacker} تتقدم في ${place}: سيطرتك ${Math.round(latest.controlLeft)}٪`, `${attacker} advances in ${place}: your control ${Math.round(latest.controlLeft)}%`)
          : tr(`صددت هجوم ${attacker} على ${place}.`, `You repelled ${attacker}'s assault on ${place}.`),
      !latest.attackerWon,
    );
    if ((newOperation || latest.captured) && !selectedId && !attackTarget && !myOperations.length && !menu) {
      setSelectedId(latest.territoryId);
      setTappedHolder(null);
      setFocus({ key: `battle-${latest.tick}-${latest.territoryId}`, ids: [latest.territoryId, ...(latest.fromId ? [latest.fromId] : [])] });
    }
    if (newOperation || latest.captured) void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
  }, [world, playerId, notify, selectedId, attackTarget, myOperations.length, menu]);

  // تنبيهات فورية لطلبات شراء الأسلحة وعروض السلام الموجهة للاعب.
  const [dealAlerts, setDealAlerts] = useState<DealAlertItem[]>([]);
  const seenDealIds = useRef(new Set<string>());
  useEffect(() => {
    const fresh: DealAlertItem[] = [];
    // Arms orders no longer pop up: they wait in the market's incoming list (badge on the menu).
    for (const proposal of world.proposals) {
      if (proposal.toId !== playerId || seenDealIds.current.has(proposal.id)) continue;
      seenDealIds.current.add(proposal.id);
      fresh.push({ kind: 'peace', proposal });
    }
    // دعم مكشوف لأعداء اللاعب: تنبيه يفتح لوحة الدولة الداعمة للرد عليها.
    for (const support of pendingSupportResponses(world, playerId ?? '')) {
      if (seenDealIds.current.has(support.id)) continue;
      seenDealIds.current.add(support.id);
      fresh.push({ kind: 'support', support });
    }
    if (fresh.length) {
      setDealAlerts((queue) => [...queue, ...fresh]);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
    }
  }, [world, playerId]);
  const dismissDealAlert = useCallback(() => setDealAlerts((queue) => queue.slice(1)), []);

  const menuButtons = (
    <View style={[styles.menuGroup, !layout.landscape && styles.menuGroupFull]}>
      {menus.map((item) => {
        const badge = (item.key === 'diplomacy' && (pendingPeace || pendingRepairs)) || (item.key === 'market' && pendingDeals);
        return (
          <Pressable
            key={item.key}
            onPress={() => {
              setMenu(item.key);
              void Haptics.selectionAsync();
            }}
            style={({ pressed }) => [styles.menuButton, !layout.landscape && ui.flex, pressed && styles.menuPressed]}
            accessibilityLabel={MENU_TITLES[item.key]}
          >
            <Ionicons name={item.icon} size={16} color={colors.foreground} />
            <Text style={[styles.menuLabel, { color: colors.foreground }]} numberOfLines={1}>{MENU_LABELS[item.key]}</Text>
            {item.key === 'market' && pendingDeals ? (
              <View style={[styles.countBadge, { backgroundColor: colors.warning }]}>
                <Text style={styles.countBadgeText}>{pendingDeals}</Text>
              </View>
            ) : badge ? <View style={[styles.badge, { backgroundColor: colors.destructive }]} /> : null}
          </Pressable>
        );
      })}
    </View>
  );

  function launch(force: Inventory, plan: AttackPlan) {
    if (!attackTarget) return;
    const result = campaign.act('startOperation', attackTarget, force, plan);
    if (result.ok && result.data) {
      const data = result.data;
      setAttackTarget(null);
      setSelectedId(null);
      setFocus({ key: `attack-${Date.now()}`, ids: [data.territoryId, ...(data.visual.fromId ? [data.visual.fromId] : [])] });
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    }
  }

  function reinforce(operationId: string, units: Inventory) {
    const result = campaign.act('reinforceOperation', operationId, units);
    if (result.ok) {
      setAttackTarget(null);
      setSelectedId(null);
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    }
  }

  return (
    <>
      <GameMap
        fillFor={fill}
        selectedId={selectedId}
        onSelect={(id, point) => {
          if (pickingPin) {
            if (!pinOptions.ids.includes(id)) {
              campaign.notify(pinOptions.overseas ? tr('اختر نقطة داخل أرضك.', 'Pick a spot inside your land.') : tr('اختر نقطة داخل أرضك أو أرض حليف على حدود الهدف.', 'Pick a spot in your or an ally\'s land on the target\'s border.'), false);
              return;
            }
            setChosenPin({ fromId: pinOptions.overseas ? null : id, point });
            setPickingPin(false);
            void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
            return;
          }
          setIntro(false);
          // Ground already taken belongs to its occupier: a tap there opens the occupier's panel
          // (Russia, not Azerbaijan, inside Russia's zone), noting which land it holds.
          // Your own foothold inside enemy land still opens the enemy's panel, so Attack and
          // Reinforce stay one tap away instead of showing your own country.
          const found = holderAt(world, id, point);
          const holder = found === playerId ? null : found;
          setSelectedId(holder ? world.nations[holder]?.homeId ?? id : id);
          setTappedHolder(holder ? { territoryId: id, holderId: holder } : null);
          void Haptics.selectionAsync();
        }}
        labelFor={labels}
        overlay={(px) => (
          <WarOverlay world={world} px={px} colors={sideColors} selectedId={selectedId}
            pinPreview={attackTarget && pin ? { point: pin.point, targetId: attackTarget, validIds: pickingPin ? pinOptions.ids : [] } : null}
            showResources={!!selectedId}
            labelResources={!!selectedId}
            showFacilities={!!selectedId}
          />
        )}
        focusIds={focus.ids}
        focusKey={focus.key}
        homeIds={homeIds}
        ownerFor={ownerFor}
        selectedGroup={selectedGroup}
        highlightIds={intro ? homeIds : undefined}
      />

      {myOperations.length ? (
        <View pointerEvents="box-none" style={[styles.opStack, { left: layout.side, top: layout.top + layout.hud + (dealAlerts[0] ? 44 : 0) }]}>
          {myOperations.map((operation, index) => {
            const weeks = world.tick - operation.startedTick;
            const kills = operation.report ? Object.values(operation.report.defenderLosses).reduce((n, value) => n + (value ?? 0), 0) : 0;
            const firstAgainstEnemy = myOperations.findIndex((op) => op.defenderId === operation.defenderId) === index;
            return (
              <View key={operation.id} style={[styles.opChip, { backgroundColor: WIDE_FILL, borderColor: WIDE_BORDER }]}>
                <Pressable
                  style={[styles.opMain, ui.flex]}
                  onPress={() => setFocus({ key: `op-${operation.id}-${Date.now()}`, ids: [operation.territoryId] })}
                  accessibilityLabel={`${placeName(world, operation.territoryId)} · ${operation.halted
                    ? tr('الخط ثابت بأمرك', 'Holding on your orders')
                    : operation.command ? commandExplanation(operation.command) : ''}`}
                >
                  <Glyph name="fire" size={14} color={colors.warning} />
                  <Text style={[styles.opName, { color: colors.foreground }]} numberOfLines={1}>
                    {placeName(world, operation.territoryId)}
                  </Text>
                  <Glyph name="progress-clock" size={12} color={colors.mutedForeground} />
                  <Text style={[styles.opMeta, { color: colors.mutedForeground }]}>{weeks} {tr('أسبوع', 'wk')}</Text>
                  {kills ? (
                    <>
                      <Glyph name="target" size={12} color={colors.destructive} />
                      <Text style={[styles.opMeta, { color: colors.destructive }]}>{count(kills)}</Text>
                    </>
                  ) : null}
                  {operation.halted ? <Glyph name="pause-circle" size={13} color={colors.warning} /> : null}
                </Pressable>
                <Pressable
                  onPress={() => campaign.act('setOperationCommander', operation.id, !operation.autoCommand)}
                  style={[styles.opPeace, { backgroundColor: operation.autoCommand ? `${colors.success}33` : colors.secondary }]}
                  accessibilityRole="switch"
                  accessibilityState={{ checked: !!operation.autoCommand }}
                  accessibilityLabel={tr('القائد المحلي الآلي: يغيّر الخطة ويمكنه إيقاف الهجوم أو الانسحاب', 'Automatic local commander: may change plans, hold or withdraw')}
                >
                  <Glyph name={operation.autoCommand ? 'robot' : 'robot-off-outline'} size={15} color={operation.autoCommand ? colors.success : colors.mutedForeground} />
                </Pressable>
                {firstAgainstEnemy ? (
                  <Pressable
                    onPress={() => campaign.act('proposePeace', operation.defenderId)}
                    style={[styles.opPeace, { backgroundColor: `${colors.success}33` }]}
                    accessibilityLabel={tr(`عرض سلام على ${nationName(world, operation.defenderId)}`, `Offer peace to ${nationName(world, operation.defenderId)}`)}
                  >
                    <Glyph name="handshake" size={15} color={colors.success} />
                  </Pressable>
                ) : null}
              </View>
            );
          })}
        </View>
      ) : null}
      {/* One merged bar at the top: controls, stats and the menus (a second row in portrait). */}
      <View style={[styles.hud, styles.hudMerged, { top: layout.top, left: layout.side, right: layout.side, backgroundColor: BACKDROP, borderColor: colors.border }]}>
        <View style={styles.hudRow}>
          <Pressable onPress={onExit} style={hudButtonStyle} accessibilityLabel={tr('القائمة الرئيسية', 'Main menu')}>
            <Ionicons name="home" size={16} color={colors.foreground} />
          </Pressable>
          {campaign.online ? (
            <>
              <OnlineStatus campaign={campaign} />
              <ChatButton online={campaign.online} top={layout.top + layout.hud + 6} open={chatOpen} onOpen={() => setChatOpen(true)} />
            </>
          ) : (
          <View style={styles.speedGroup}>
            {SPEEDS.map((item) => (
              <Pressable
                key={item.key}
                onPress={() => campaign.setSpeed(item.key)}
                style={({ pressed }) => [
                  styles.speedButton,
                  campaign.speed === item.key ? [styles.speedOn, skinStyle(SKINS.primary)] : pressed && styles.speedPressed,
                ]}
                accessibilityLabel={SPEED_LABELS[item.key]}
                accessibilityState={{ selected: campaign.speed === item.key }}
              >
                <Ionicons name={item.icon} size={14} color={campaign.speed === item.key ? SKINS.primary.text : colors.foreground} />
              </Pressable>
            ))}
          </View>
          )}
          <Pressable onPress={() => setMapMode(NEXT_MODE[mapMode])} style={hudButtonStyle} accessibilityLabel={tr('طبقة الخريطة', 'Map layer')}>
            <Ionicons name={MODE_ICON[mapMode]} size={16} color={colors.foreground} />
          </Pressable>
          {layout.landscape ? menuButtons : null}
          <View style={styles.hudStats}>
            <HudStat icon="pie-chart" value={`${percent(share)} / ${percent(VICTORY_SHARE, 0)}`} tone={colors.success} width={88} />
            {layout.wide ? <HudStat icon="water" value={`${world.oilPrice.toFixed(0)}$`} tone={colors.warning} width={46} /> : null}
            <HudStat icon="shield" value={power(militaryPower(world, playerId))} width={56} />
            {layout.wide ? <HudStat icon="trending-up" value={money(nationGdp(world, playerId))} width={108} /> : null}
            <HudStat icon="cash" value={money(nation.treasury)} tone={colors.primary} width={108} />
          </View>
          <Pressable onPress={() => setFocus({ key: `home-${Date.now()}`, ids: homeIds })} style={styles.hudTitle}>
            <View style={styles.hudNameRow}>
              <NationFlag nationId={playerId} size={18} />
              <Text style={[styles.hudNation, styles.hudNameText, { color: colors.foreground }]} numberOfLines={1}>
                {nationName(world, playerId)}
              </Text>
              {spectating ? null : (
                <Pressable onPress={() => setRenaming(true)} hitSlop={10} accessibilityLabel={tr('إعادة تسمية الدولة', 'Rename your nation')}>
                  <Ionicons name="pencil" size={12} color={colors.mutedForeground} />
                </Pressable>
              )}
            </View>
            <Text style={[styles.hudDate, { color: colors.mutedForeground }]}>{dateLabel(world.tick)}</Text>
          </Pressable>
        </View>
        {layout.landscape ? null : <View style={[styles.hudRow, styles.hudMenuRow, { borderColor: colors.border }]}>{menuButtons}</View>}
      </View>

      {renaming ? (
        <RenameSheet
          current={nation.customName ?? ''}
          placeholder={tr(countryName(playerId), countryNameEn(playerId))}
          onClose={() => setRenaming(false)}
          onSave={(name) => {
            if (campaign.act('renameNation', name).ok) setRenaming(false);
          }}
        />
      ) : null}

      {selectedId && !attackTarget ? (
        <FloatingPanel onClose={() => setSelectedId(null)}>
          <CountryPanel
            campaign={campaign}
            world={world}
            territoryId={selectedId}
            zone={tappedHolder}
            onAttack={(id) => !spectating && setAttackTarget(id)}
            onTrade={(id) => {
              setSellerFilter(id);
              setMenu('market');
            }}
            onStrengthen={() => setMenu('military')}
            onInvest={() => setMenu('economy')}
          />
        </FloatingPanel>
      ) : null}

      {campaign.online && (campaign.online.finished || defeated) && !endDismissed ? (
        <OnlineEndNote campaign={campaign} world={world} defeated={defeated} top={layout.top + layout.hud} onClose={() => setEndDismissed(true)} />
      ) : (world.winnerId || defeated) && !campaign.online && !endDismissed ? (
        // نهاية الحملة: تنبيه صغير فقط، واللاعب يبقى على الخريطة ويخرج متى شاء من زر الرئيسية.
        <View style={[styles.endNote, { top: layout.top + layout.hud, backgroundColor: BACKDROP, borderColor: world.winnerId === playerId ? colors.success : colors.destructive }]}>
          <Glyph name={world.winnerId === playerId ? 'trophy' : 'flag-outline'} size={16} color={world.winnerId === playerId ? colors.success : colors.destructive} />
          <Text style={[styles.endNoteText, { color: colors.foreground }]} numberOfLines={2}>
            {world.winnerId === playerId
              ? tr(`انتصرت! +${VICTORY_REWARD} نقطة`, `Victory! +${VICTORY_REWARD} points`)
              : defeated
                ? tr('سقطت دولتك', 'Your nation has fallen')
                : tr(`${nationName(world, world.winnerId!)} هيمنت على العالم`, `${nationName(world, world.winnerId!)} dominates the world`)}
          </Text>
          <Pressable onPress={() => setEndDismissed(true)} style={styles.endClose} accessibilityLabel={tr('إغلاق', 'Close')}>
            <Glyph name="close" size={14} color={colors.mutedForeground} />
          </Pressable>
        </View>
      ) : null}

      <Sheet
        // The arms market is a shop, not a glance at the map: it gets the whole screen.
        wide={menu !== 'market'}
        large={menu === 'market'}
        visible={!!menu}
        title={menu ? MENU_TITLES[menu] : ''}
        onClose={() => setMenu(null)}
      >
        {menu === 'military' ? <ForcesTab campaign={campaign} world={world} /> : null}
        {menu === 'economy' ? <EconomyPanel campaign={campaign} world={world} focusId={selectedId ?? undefined} /> : null}
        {menu === 'diplomacy' ? <WorldTab campaign={campaign} world={world} onExit={onExit} /> : null}
        {menu === 'market' ? (
          <MarketTab campaign={campaign} world={world} sellerFilter={sellerFilter} onClearSeller={() => setSellerFilter(null)} />
        ) : null}
        {menu === 'log' ? <ChronicleTab world={world} campaign={campaign} /> : null}
      </Sheet>
      <DeploySheet world={world} territoryId={attackTarget} pin={pin} hidden={pickingPin} onPickPin={() => setPickingPin(true)}
        onClose={() => setAttackTarget(null)} onLaunch={launch} onReinforce={reinforce} />
      {pickingPin ? (
        <View style={[styles.pinBanner, { bottom: layout.bottom + 8, backgroundColor: BACKDROP, borderColor: colors.warning }]}>
          <Glyph name="map-marker-radius" size={18} color={colors.warning} />
          <Text style={[styles.pinBannerText, { color: colors.foreground }]} numberOfLines={2}>
            {tr('اضغط داخل أرضك على الحدود لتحديد نقطة الانطلاق', 'Tap inside your land on the border to set the launch point')}
          </Text>
          <Pressable onPress={() => setPickingPin(false)} style={[styles.dealAlertButton, { backgroundColor: 'rgba(255,255,255,0.1)' }]} accessibilityLabel={tr('رجوع', 'Back')}>
            <Glyph name="close-thick" size={15} color={colors.foreground} />
          </Pressable>
        </View>
      ) : null}
      <BattleReportSheet world={world} report={report} onClose={() => setReport(null)} />
      {campaign.online ? <ChatSheet online={campaign.online} visible={chatOpen} onClose={() => setChatOpen(false)} /> : null}
      {dealAlerts[0] ? (
        <DealAlertCard campaign={campaign} world={world} item={dealAlerts[0]} onDone={dismissDealAlert}
          onOpen={(nationId) => { setTappedHolder(null); setSelectedId(world.nations[nationId]?.homeId ?? nationId); }} />
      ) : null}
    </>
  );
}

type DealAlertItem =
  | { kind: 'deal'; offer: ArmsOffer }
  | { kind: 'peace'; proposal: Proposal }
  | { kind: 'support'; support: Support };

/**
 * A small one-line alert for incoming arms orders and peace offers, with accept / reject.
 * It hides after a few seconds without cancelling the request, which stays answerable from its tab.
 */
function DealAlertCard({
  campaign,
  world,
  item,
  onDone,
  onOpen,
}: {
  campaign: Campaign;
  world: World;
  item: DealAlertItem;
  onDone: () => void;
  /** Opens a nation's panel (used to answer exposed support). */
  onOpen: (nationId: string) => void;
}) {
  const colors = useColors();
  const layout = useLayout();
  const itemKey = item.kind === 'deal' ? item.offer.id : item.kind === 'peace' ? item.proposal.id : item.support.id;
  useEffect(() => {
    const timer = setTimeout(onDone, 6000);
    return () => clearTimeout(timer);
  }, [itemKey, onDone]);

  function respond(accept: boolean) {
    if (item.kind === 'support') {
      if (accept) onOpen(item.support.supporterId);
    } else if (item.kind === 'deal') {
      campaign.act('respondToOffer', item.offer.id, accept);
    } else {
      campaign.act('answerPeace', item.proposal.id, accept);
    }
    onDone();
  }

  const title =
    item.kind === 'deal'
      ? `${nationName(world, item.offer.buyerId)}: ${item.offer.quantity.toLocaleString('en-US')} × ${UNITS[item.offer.unitId].name} · ${money(item.offer.total)}`
      : item.kind === 'support'
        ? tr(`انكشف: ${nationName(world, item.support.supporterId)} تدعم ${nationName(world, item.support.recipientId)} ضدك`, `Exposed: ${nationName(world, item.support.supporterId)} backs ${nationName(world, item.support.recipientId)} against you`)
        : proposalTitle(world, item.proposal);
  const tone = item.kind === 'deal' ? colors.primary : item.kind === 'support' ? colors.destructive : colors.success;
  return (
    <View style={[styles.dealAlert, { top: layout.top + layout.hud, backgroundColor: BACKDROP, borderColor: tone }]}>
      <Glyph name={item.kind === 'deal' ? 'cart' : item.kind === 'support' ? 'incognito' : 'handshake'} size={16} color={tone} />
      <Text style={[styles.dealAlertText, { color: colors.foreground }]} numberOfLines={1}>{title}</Text>
      <Pressable onPress={() => respond(true)} style={[styles.dealAlertButton, { backgroundColor: tone }]} accessibilityLabel={tr('قبول', 'Accept')}>
        <Glyph name="check-bold" size={15} color={colors.primaryForeground} />
      </Pressable>
      <Pressable onPress={() => respond(false)} style={[styles.dealAlertButton, { backgroundColor: 'rgba(255,255,255,0.1)' }]} accessibilityLabel={tr('رفض', 'Reject')}>
        <Glyph name="close-thick" size={15} color={colors.destructive} />
      </Pressable>
    </View>
  );
}

/** Ticks once a second while `active`, for countdowns. */
function useNow(active: boolean): number {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [active]);
  return now;
}

/** Free-text name the player gives their nation; empty keeps the region's own name. */
function NameField({ value, onChange, placeholder }: { value: string; onChange: (next: string) => void; placeholder: string }) {
  const colors = useColors();
  return (
    <View style={{ gap: 4 }}>
      <Text style={[ui.small, { color: colors.mutedForeground }]}>{tr('سمِّ دولتك (اختياري)', 'Name your nation (optional)')}</Text>
      <TextInput
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        placeholderTextColor={colors.mutedForeground}
        maxLength={NATION_NAME_MAX}
        autoCorrect={false}
        returnKeyType="done"
        style={[styles.nameInput, { color: colors.foreground, borderColor: colors.border, textAlign: isArabic() ? 'right' : 'left' }]}
      />
    </View>
  );
}

function RenameSheet({ current, placeholder, onClose, onSave }: {
  current: string;
  placeholder: string;
  onClose: () => void;
  onSave: (name: string) => void;
}) {
  const [value, setValue] = useState(current);
  return (
    <Sheet centered visible title={tr('اسم دولتك', 'Your nation\'s name')} onClose={onClose}
      footer={<Button icon="checkmark" label={tr('حفظ', 'Save')} onPress={() => onSave(value)} />}>
      <NameField value={value} onChange={setValue} placeholder={placeholder} />
    </Sheet>
  );
}

function clock(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

function Picker({ campaign, wallet, onExit }: { campaign: Campaign; wallet: Wallet; onExit: () => void }) {
  const colors = useColors();
  const layout = useLayout();
  const { online } = campaign;
  const preview = useMemo(() => createWorld(COUNTRIES), []);
  const [selectedId, setSelectedId] = useState<string | null>('682');
  const [randomOpen, setRandomOpen] = useState(false);
  const [bid, setBid] = useState(0);
  const [customName, setCustomName] = useState('');
  const [sending, setSending] = useState(false);
  const now = useNow(!!online);
  const takenBy = online?.takenBy;
  const politicalFill = useFill(preview, 'political');
  // الدول الصغيرة جداً باهتة وغير قابلة للاختيار، كي لا يبدأ اللاعب بدولة مملة.
  const fill = useCallback(
    (id: string) => {
      const owner = preview.territories[id]?.ownerId ?? id;
      if (online?.myCountryId === owner) return colors.landPlayer;
      if (takenBy?.has(owner)) return '#6B2E2E';
      return isPlayable(owner) ? politicalFill(id) : '#2A2F33';
    },
    [politicalFill, preview, takenBy, online?.myCountryId, colors.landPlayer],
  );
  const labels = useLabels(preview);
  const ranks = useMemo(() => new Map(powerStandings(preview).map((row, i) => [row.id, i + 1])), [preview]);
  const nationId = selectedId ? preview.territories[selectedId]?.ownerId : null;
  const nation = nationId ? preview.nations[nationId] : null;
  const price = nationId ? countryPrice(nationId) : 0;
  const takenName = nationId ? takenBy?.get(nationId) : undefined;
  const drafting = !online || online.phase === 'choosing';
  const chosen = online?.myCountryId ?? null;

  function begin(id: string, cost: number) {
    if (online) {
      if (wallet.points < cost) {
        campaign.notify(tr('رصيد النقاط لا يكفي لهذه الدولة.', 'Not enough points for this nation.'), false);
        return;
      }
      setSending(true);
      void online.choose(id).then((ok) => {
        setSending(false);
        if (!ok) return;
        // The server charged the price; pick up the new balance.
        wallet.refresh();
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        campaign.notify(tr(`ستقود ${nationName(preview, id)}. تبدأ الحرب عند اكتمال الاختيار.`, `You will lead ${nationName(preview, id)}. The war starts once the draft closes.`));
      });
      return;
    }
    if (!wallet.spend(cost)) {
      campaign.notify(tr('رصيد النقاط لا يكفي لهذه الدولة.', 'Not enough points for this nation.'), false);
      return;
    }
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    const name = cleanNationName(customName) || nationName(preview, id);
    campaign.start(id, cleanNationName(customName));
    campaign.notify(cost
      ? tr(`بدأت قيادة ${name} مقابل ${cost} نقطة.`, `You now lead ${name} for ${cost} points.`)
      : tr(`بدأت قيادة ${name}.`, `You now lead ${name}.`));
  }

  return (
    <>
      <GameMap fillFor={fill} selectedId={nationId} onSelect={setSelectedId} labelFor={labels} />
      <View style={[styles.hud, { top: layout.top, left: layout.side, right: layout.side, backgroundColor: BACKDROP, borderColor: colors.border }]}>
        <Pressable onPress={onExit} style={hudButtonStyle} accessibilityLabel={tr('رجوع', 'Back')}>
          <Ionicons name={isArabic() ? 'arrow-forward' : 'arrow-back'} size={16} color={colors.foreground} />
        </Pressable>
        {chosen ? null : (
          <Button compact tone="secondary" icon="shuffle" label={tr('دخول عشوائي', 'Random entry')} disabled={!drafting} onPress={() => setRandomOpen(true)} />
        )}
        <View style={styles.hudStats}>
          {online ? (
            <HudStat icon="people" value={`${online.players.filter((p) => p.countryId).length}/${online.players.length}`} tone={colors.success} width={48} />
          ) : null}
          {online && drafting ? <HudStat icon="timer-outline" value={clock(online.choosingEndsAt - now)} tone={colors.warning} width={56} /> : null}
          <HudStat icon="diamond" value={tr(`${wallet.points} نقطة`, `${wallet.points} pts`)} tone={colors.warning} width={84} />
        </View>
        <View style={styles.hudTitle}>
          <Text style={[styles.hudNation, { color: colors.foreground }]} numberOfLines={1}>
            {!drafting
              ? tr('تبدأ الحرب الآن...', 'The war is starting...')
              : chosen
                ? tr(`دولتك: ${nationName(preview, chosen)}`, `Your nation: ${nationName(preview, chosen)}`)
                : tr('اختر دولتك', 'Choose your nation')}
          </Text>
          <Text style={[styles.hudDate, { color: colors.mutedForeground }]} numberOfLines={1}>
            {chosen
              ? tr('بانتظار بقية القادة · من لا يختار تُعطى له دولة', 'Waiting for the others · late commanders get a nation at random')
              : online
                ? tr('الأحمر محجوز لقائد آخر', 'Red nations are taken by other commanders')
                : tr('اضغط على أي دولة في الخريطة', 'Tap any country on the map')}
          </Text>
        </View>
      </View>
      {nation && nationId ? (
        <FloatingPanel onClose={() => setSelectedId(null)}>
          <View style={[ui.row, { paddingEnd: 34 }]}>
            <NationFlag nationId={nationId} size={34} />
            <Text style={[ui.strong, { color: '#E8EEF6', fontSize: 15 }]} numberOfLines={1}>{nationName(preview, nationId)}</Text>
            <Pill label={price ? tr(`${price} نقطة`, `${price} pts`) : tr('مجانية', 'Free')} color={price ? colors.warning : colors.success} />
          </View>
          <View style={ui.wrap}>
            <Tile icon="chart-line" value={money(nationGdp(preview, nationId))} label={tr('الناتج المحلي 2020', 'GDP 2020')} />
            <Tile icon="shield-half-full" value={`${power(militaryPower(preview, nationId))} · #${ranks.get(nationId) ?? '-'}`} label={tr('القوة العسكرية', 'Military power')} />
            <Tile icon="cash" value={percent(nation.milShare)} label={tr('الإنفاق العسكري', 'Military spending')} />
            <Tile icon="map" value={String(territoriesOf(preview, nationId).length)} label={tr('الأقاليم', 'Territories')} />
          </View>
          {online ? null : (
            <NameField value={customName} onChange={setCustomName} placeholder={nationName(preview, nationId)} />
          )}
          <Button
            label={chosen === nationId
              ? tr('دولتك في هذه المباراة', 'Your nation in this match')
              : takenName
                ? tr(`يقودها ${takenName}`, `Led by ${takenName}`)
                : !isPlayable(nationId)
                  ? tr('دولة صغيرة جداً', 'Too small')
                  : wallet.points >= price
                    ? online ? tr('اختر هذه الدولة', 'Take this nation') : tr('ابدأ', 'Start')
                    : tr(`تحتاج ${price} نقطة`, `Needs ${price} pts`)}
            icon="flag"
            disabled={wallet.points < price || !isPlayable(nationId) || !!takenName || !!chosen || !drafting || sending}
            onPress={() => begin(nationId, price)}
          />
        </FloatingPanel>
      ) : null}
      <Sheet visible={randomOpen} title={tr('دخول عشوائي', 'Random entry')} onClose={() => setRandomOpen(false)}>
        <Text style={[ui.text, { color: colors.mutedForeground }]}>
          {tr('بلا نقاط تحصل على دولة لا يطلبها أحد. وإن قدّمت نقاطاً تحصل على أقوى دولة متاحة يغطيها مبلغك، وتدفع سعرها فقط.', 'With no points you get a nation nobody has claimed. Offer points to get the strongest available nation they cover; you pay only its price.')}
        </Text>
        <View style={[ui.row, { justifyContent: 'space-between' }]}>
          <Text style={[ui.text, { color: colors.mutedForeground }]}>{tr(`النقاط المقدّمة (رصيدك ${wallet.points})`, `Points offered (you have ${wallet.points})`)}</Text>
          <Text style={[ui.strong, { color: colors.warning }]}>{Math.min(bid, wallet.points)}</Text>
        </View>
        <Slider value={wallet.points ? Math.min(bid, wallet.points) / wallet.points : 0} step={wallet.points ? 1 / Math.min(wallet.points, 100) : 0.05}
          onChange={(v) => setBid(Math.round(v * wallet.points))} />
        <View style={ui.wrap}>
          {[0, 10, 25, 50, 100, 150].filter((n) => n <= wallet.points).map((n) => (
            <Chip key={n} label={n ? `${n}` : tr('مجاناً', 'Free')} active={Math.min(bid, wallet.points) === n} onPress={() => setBid(n)} />
          ))}
        </View>
        <Button
          icon="shuffle"
          label={tr('اختر لي دولة', 'Pick a nation for me')}
          onPress={() => {
            const budget = Math.min(bid, wallet.points);
            setRandomOpen(false);
            if (online) {
              void online.autoChoose(budget).then((id) => {
                if (!id) return;
                wallet.refresh();
                setSelectedId(id);
                campaign.notify(tr(`ستقود ${nationName(preview, id)}.`, `You will lead ${nationName(preview, id)}.`));
              });
              return;
            }
            const pick = assignCountry(budget, (id) => !!preview.nations[id], Math.random);
            if (pick) begin(pick.id, pick.price);
          }}
        />
      </Sheet>
    </>
  );
}

/** Online matches have no speed buttons: the server's clock runs for everyone. */
function OnlineStatus({ campaign }: { campaign: Campaign }) {
  const colors = useColors();
  const online = campaign.online!;
  const now = useNow(!online.finished);
  const standing = online.players.filter((player) => !player.eliminated).length;
  const left = online.endsAt && !online.finished ? online.endsAt - now : null;
  // The last five minutes turn the clock amber: whoever leads in world power then wins.
  const late = left !== null && left < 5 * 60_000;
  return (
    <View
      style={[styles.speedGroup, styles.onlineStatus]}
      accessibilityLabel={tr(
        `${standing} قادة ما زالوا في المعركة${left !== null ? ` · تنتهي بعد ${clock(left)}` : ''}`,
        `${standing} commanders still fighting${left !== null ? ` · ends in ${clock(left)}` : ''}`,
      )}
    >
      <View style={[styles.onlineDot, { backgroundColor: online.connected ? colors.success : colors.destructive }]} />
      {online.spectating ? <Ionicons name="eye-outline" size={13} color={colors.mutedForeground} /> : null}
      <Ionicons name="people" size={13} color={colors.foreground} />
      <Text style={[styles.onlineCount, { color: colors.foreground }]}>{standing}/{online.players.length}</Text>
      {left !== null ? (
        <>
          <Ionicons name="timer-outline" size={13} color={late ? colors.warning : colors.mutedForeground} />
          <Text style={[styles.onlineCount, { color: late ? colors.warning : colors.foreground }]}>{clock(left)}</Text>
        </>
      ) : null}
    </View>
  );
}

function teamName(online: OnlineInfo, team: number | null): string | null {
  const winners = online.players.filter((player) => player.team === team);
  return winners.length ? winners.map((player) => player.displayName).join(' · ') : null;
}

function OnlineEndNote({ campaign, world, defeated, top, onClose }: {
  campaign: Campaign; world: World; defeated: boolean; top: number; onClose: () => void;
}) {
  const colors = useColors();
  const online = campaign.online!;
  const won = online.finished && online.winnerTeam === online.myTeam;
  const winner = teamName(online, online.winnerTeam);
  const text = won
    ? tr(`فزت بالمباراة! +${VICTORY_REWARD} نقطة`, `You won the match! +${VICTORY_REWARD} points`)
    : online.finished
      ? winner
        ? tr(`انتهت المباراة: الفوز لـ${winner}`, `Match over: ${winner} won`)
        : world.winnerId
          ? tr(`${nationName(world, world.winnerId)} هيمنت على العالم`, `${nationName(world, world.winnerId)} dominates the world`)
          : tr('انتهت المباراة', 'The match is over')
      : defeated
        ? tr('سقطت دولتك وخرجت من المباراة', 'Your nation has fallen; you are out of the match')
        : '';
  return (
    <View style={[styles.endNote, { top, backgroundColor: BACKDROP, borderColor: won ? colors.success : colors.destructive }]}>
      <Glyph name={won ? 'trophy' : 'flag-outline'} size={16} color={won ? colors.success : colors.destructive} />
      <Text style={[styles.endNoteText, { color: colors.foreground }]} numberOfLines={2}>{text}</Text>
      <Pressable onPress={onClose} style={styles.endClose} accessibilityLabel={tr('إغلاق', 'Close')}>
        <Glyph name="close" size={14} color={colors.mutedForeground} />
      </Pressable>
    </View>
  );
}

function ToastView({ campaign }: { campaign: Campaign }) {
  const colors = useColors();
  const layout = useLayout();
  const { toast, dismissToast } = campaign;
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(dismissToast, 2800);
    return () => clearTimeout(timer);
  }, [toast, dismissToast]);
  if (!toast?.text) return null;
  return (
    <Pressable
      onPress={dismissToast}
      style={[
        styles.toast,
        {
          bottom: layout.bottom + 8,
          backgroundColor: BACKDROP,
          borderColor: toast.ok ? colors.success : colors.destructive,
        },
      ]}
    >
      <Ionicons name={toast.ok ? 'checkmark-circle' : 'alert-circle'} size={14} color={toast.ok ? colors.success : colors.destructive} />
      <Text style={[styles.toastText, { color: colors.foreground }]} numberOfLines={2}>{say(toast.text)}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  hud: {
    position: 'absolute',
    minHeight: 46,
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 5,
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: 8,
  },
  hudButton: {
    width: 34,
    height: 34,
    borderRadius: 7,
    borderWidth: 1,
    borderBottomWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  hudButtonSunk: { borderBottomWidth: 1, paddingTop: 1 },
  // Playback controls read left-to-right in both languages, like any media player.
  speedGroup: {
    flexDirection: 'row',
    ...(Platform.OS === 'web' ? {} : { direction: 'ltr' as const }),
    backgroundColor: 'rgba(0,0,0,0.24)',
    borderRadius: 8,
    padding: 2,
    gap: 2,
  },
  speedButton: { width: 30, height: 30, borderRadius: 6, alignItems: 'center', justifyContent: 'center' },
  speedOn: { borderWidth: 1, borderBottomWidth: 2 },
  speedPressed: { backgroundColor: 'rgba(255,255,255,0.08)' },
  onlineStatus: { alignItems: 'center', gap: 5, paddingHorizontal: 8, height: 30 },
  onlineDot: { width: 7, height: 7, borderRadius: 4 },
  onlineCount: { fontSize: 12, fontWeight: '700', fontVariant: ['tabular-nums'] },
  hudStats: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 10 },
  hudStat: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  hudStatText: { flexShrink: 1, fontSize: 12, fontWeight: '800', fontVariant: ['tabular-nums'] },
  // Fixed width: the date's month name changes length every few weeks and would push the stats.
  hudTitle: { alignItems: 'flex-start', width: 150 },
  hudNation: { fontSize: 14, fontWeight: '800' },
  hudNameRow: { flexDirection: 'row', alignItems: 'center', gap: 5, maxWidth: '100%' },
  hudNameText: { flexShrink: 1 },
  nameInput: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 8, fontSize: 14, fontWeight: '700', backgroundColor: 'rgba(255,255,255,0.05)' },
  hudDate: { fontSize: 10, fontVariant: ['tabular-nums'] },
  hudMerged: { flexDirection: 'column', alignItems: 'stretch', gap: 4 },
  hudRow: { flexDirection: 'row-reverse', alignItems: 'center', gap: 8 },
  hudMenuRow: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 3 },
  menuGroup: { flexDirection: 'row', backgroundColor: 'rgba(0,0,0,0.24)', borderRadius: 8, padding: 1, gap: 1 },
  menuGroupFull: { flex: 1, backgroundColor: 'transparent' },
  menuButton: { minWidth: 46, alignItems: 'center', justifyContent: 'center', paddingVertical: 3, paddingHorizontal: 4, borderRadius: 6, gap: 1 },
  menuPressed: { backgroundColor: 'rgba(255,255,255,0.1)' },
  menuLabel: { fontSize: 9, fontWeight: '700' },
  badge: { position: 'absolute', top: 2, right: 6, width: 8, height: 8, borderRadius: 4 },
  countBadge: { position: 'absolute', top: 0, right: 2, minWidth: 15, height: 15, paddingHorizontal: 3, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  countBadgeText: { color: '#1A1300', fontSize: 9, fontWeight: '800' },
  panel: { position: 'absolute', alignSelf: 'center', borderRadius: 16, borderWidth: 1, overflow: 'hidden', shadowColor: '#000', shadowOpacity: 0.5, shadowRadius: 14, elevation: 12 },
  panelClose: { position: 'absolute', top: 7, end: 7, zIndex: 2, width: 28, height: 28, borderRadius: 7, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  panelBody: { padding: 9, gap: 7 },
  endNote: { position: 'absolute', alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 6, maxWidth: 320, paddingRight: 10, paddingLeft: 4, paddingVertical: 4, borderRadius: 16, borderWidth: 1, zIndex: 18 },
  endNoteText: { flexShrink: 1, fontSize: 11, fontWeight: '800', textAlign: 'auto' },
  endClose: { width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  toast: {
    position: 'absolute',
    alignSelf: 'center',
    maxWidth: 360,
    marginHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 18,
    borderWidth: 1,
    zIndex: 20,
  },
  toastText: { flexShrink: 1, fontSize: 11, lineHeight: 16, textAlign: 'auto' },
  opStack: { position: 'absolute', maxWidth: 260, gap: 5 },
  opChip: { flexDirection: 'row', alignItems: 'center', borderRadius: 16, borderWidth: 1, paddingLeft: 3, paddingRight: 9, minHeight: 32, gap: 4 },
  opMain: { flexDirection: 'row', alignItems: 'center', gap: 4, flexShrink: 1, paddingVertical: 5 },
  opName: { fontSize: 11, fontWeight: '800', flexShrink: 1 },
  opMeta: { fontSize: 10, fontWeight: '700' },
  opPeace: { width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  pinBanner: {
    position: 'absolute', alignSelf: 'center', maxWidth: 380, width: '86%', flexDirection: 'row', alignItems: 'center',
    gap: 8, paddingLeft: 4, paddingRight: 10, paddingVertical: 5, borderRadius: 18, borderWidth: 1,
  },
  pinBannerText: { flex: 1, fontSize: 11, fontWeight: '700', textAlign: 'auto' },
  dealAlert: {
    position: 'absolute',
    alignSelf: 'center',
    maxWidth: 380,
    width: '80%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingLeft: 4,
    paddingRight: 10,
    paddingVertical: 4,
    borderRadius: 18,
    borderWidth: 1,
    zIndex: 15,
  },
  dealAlertText: { flex: 1, fontSize: 11, fontWeight: '700', textAlign: 'auto' },
  dealAlertButton: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
});
