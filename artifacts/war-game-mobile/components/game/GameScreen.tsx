import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ChronicleTab } from '@/components/campaign/ChronicleTab';
import { BattleReportSheet, DeploySheet } from '@/components/campaign/DeploySheet';
import { ForcesTab } from '@/components/campaign/ForcesTab';
import { MarketTab } from '@/components/campaign/MarketTab';
import { WorldTab } from '@/components/campaign/WorldTab';
import { money, nationColor, percent, power } from '@/components/campaign/format';
import { Button, Chip, Line, Pill, QuantityInput, Sheet, ui, type IconName } from '@/components/campaign/ui';
import { COUNTRIES, getTerrainColor } from '@/constants/game';
import {
  VICTORY_SHARE,
  areAllied,
  assignCountry,
  countryPrice,
  createWorld,
  dateLabel,
  isAtWar,
  startOperation,
  militaryPower,
  nationGdp,
  nationName,
  playerDefeated,
  powerStandings,
  territoriesOf,
  type AttackPlan,
  type BattleReport,
  type Inventory,
  type World,
} from '@/engine';
import { useColors } from '@/hooks/useColors';
import type { Campaign, Speed } from '@/hooks/useCampaign';
import { VICTORY_REWARD, type Wallet } from '@/hooks/useWallet';
import { CountryPanel } from './CountryPanel';
import { EconomyPanel } from './EconomyPanel';
import { GameMap } from './GameMap';
import { WarOverlay } from './WarOverlay';

type Menu = 'military' | 'economy' | 'diplomacy' | 'market' | 'log';
const MENUS: { key: Menu; label: string; icon: IconName }[] = [
  { key: 'military', label: 'عسكري', icon: 'shield-half' },
  { key: 'economy', label: 'اقتصاد', icon: 'trending-up' },
  { key: 'diplomacy', label: 'دبلوماسية', icon: 'globe' },
  { key: 'market', label: 'السوق', icon: 'cart' },
  { key: 'log', label: 'السجل', icon: 'time' },
];
const MENU_TITLES: Record<Menu, string> = {
  military: 'القيادة العسكرية',
  economy: 'الاقتصاد والاستثمار',
  diplomacy: 'الدبلوماسية والعالم',
  market: 'سوق السلاح',
  log: 'سجل الأحداث',
};
const SPEEDS: { key: Speed; icon: IconName; label: string }[] = [
  { key: 'paused', icon: 'pause', label: 'إيقاف' },
  { key: 'normal', icon: 'play', label: 'عادي' },
  { key: 'fast', icon: 'play-forward', label: 'سريع' },
  { key: 'realtime', icon: 'hourglass-outline', label: '15 د' },
];
const BACKDROP = 'rgba(10, 11, 14, 0.86)';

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
    const label = !territory ? null : territory.ownerId === territory.originalOwnerId
      ? territory.name : `${territory.name} ◂ ${world!.nations[territory.ownerId]?.name ?? ''}`;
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
    top: Platform.OS === 'web' ? 8 : Math.max(insets.top, 6),
    side: Math.max(insets.left, insets.right, 8),
    bottom: Platform.OS === 'web' ? 8 : Math.max(insets.bottom, 6),
    panelWidth: landscape ? Math.min(330, width * 0.4) : width - 16,
    height,
  };
}

/** Floating card for the selected country: docked right in landscape, at the bottom in portrait. */
function FloatingPanel({ children, onClose }: { children: ReactNode; onClose: () => void }) {
  const colors = useColors();
  const layout = useLayout();
  return (
    <View
      style={[
        styles.panel,
        { backgroundColor: BACKDROP, borderColor: colors.border },
        layout.landscape
          ? { right: layout.side, top: layout.top + 52, bottom: layout.bottom + 64, width: layout.panelWidth }
          : { left: 8, right: 8, bottom: layout.bottom + 64, maxHeight: layout.height * 0.46 },
      ]}
    >
      <Pressable onPress={onClose} style={styles.panelClose} accessibilityLabel="إغلاق">
        <Ionicons name="close" size={16} color={colors.mutedForeground} />
      </Pressable>
      <ScrollView contentContainerStyle={styles.panelBody} showsVerticalScrollIndicator={false}>
        {children}
      </ScrollView>
    </View>
  );
}

function HudStat({ icon, value, tone }: { icon: IconName; value: string; tone?: string }) {
  const colors = useColors();
  return (
    <View style={styles.hudStat}>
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
  const [mapMode, setMapMode] = useState<MapMode>('political');
  const [attackTarget, setAttackTarget] = useState<string | null>(null);
  const [report, setReport] = useState<BattleReport | null>(null);
  const [sellerFilter, setSellerFilter] = useState<string | null>(null);
  const [focus, setFocus] = useState({ key: 'start', ids: [playerId] });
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
  const operation = world.operations.find((op) => op.attackerId === playerId && op.status === 'active');
  const seenOperations = useRef(new Set(world.operations.filter((op) => op.status !== 'active').map((op) => op.id)));
  useEffect(() => {
    for (const op of world.operations) {
      if (op.attackerId !== playerId || op.status === 'active' || seenOperations.current.has(op.id)) continue;
      seenOperations.current.add(op.id);
      if (op.report) setReport(op.report);
      else notify(op.reason ?? 'توقفت العملية.', true);
    }
  }, [world.operations, playerId, notify]);

  useEffect(() => {
    if (world.winnerId === playerId && wallet.reward(world.campaignId)) {
      notify(`انتصار! أُضيفت ${VICTORY_REWARD} نقطة إلى رصيدك.`);
    }
  }, [world.winnerId, world.campaignId, playerId, wallet, notify]);

  useEffect(() => {
    const incoming = world.battles.filter((b) => b.defenderId === playerId && b.tick > seenBattleTick.current);
    seenBattleTick.current = world.tick;
    const latest = incoming[0];
    if (!latest) return;
    const key = latest.operationId ?? latest.id;
    const newOperation = !seenIncomingOperations.current.has(key);
    seenIncomingOperations.current.add(key);
    const place = world.territories[latest.territoryId].name;
    const attacker = nationName(world, latest.attackerId);
    notify(
      latest.captured
        ? `سقط ${place} في يد ${attacker}!`
        : latest.attackerWon
          ? `${attacker} تتقدم في ${place}: سيطرتك ${latest.controlLeft}٪`
          : `صددت هجوم ${attacker} على ${place}.`,
      !latest.attackerWon,
    );
    if ((newOperation || latest.captured) && !selectedId && !attackTarget && !operation && !menu) {
      setSelectedId(latest.territoryId);
      setFocus({ key: `battle-${latest.tick}-${latest.territoryId}`, ids: [latest.territoryId, ...(latest.fromId ? [latest.fromId] : [])] });
    }
    if (newOperation || latest.captured) void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
  }, [world, playerId, notify, selectedId, attackTarget, operation, menu]);

  function launch(force: Inventory, plan: AttackPlan) {
    if (!attackTarget) return;
    const result = campaign.apply(startOperation(world, playerId, attackTarget, force, plan));
    if (result.ok && result.data) {
      const data = result.data;
      setAttackTarget(null);
      setSelectedId(null);
      setFocus({ key: `attack-${Date.now()}`, ids: [data.territoryId, ...(data.visual.fromId ? [data.visual.fromId] : [])] });
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    }
  }

  return (
    <>
      <GameMap
        fillFor={fill}
        selectedId={selectedId}
        onSelect={(id) => {
          setSelectedId(id);
          void Haptics.selectionAsync();
        }}
        labelFor={labels}
        overlay={(px) => (
          <WarOverlay world={world} px={px} colors={sideColors} selectedId={selectedId}
            showResources={!!selectedId}
            labelResources={!!selectedId}
            showFacilities={!!selectedId}
          />
        )}
        focusIds={focus.ids}
        focusKey={focus.key}
        homeIds={homeIds}
      />

      {operation ? (
        <View pointerEvents="none" style={{ position: 'absolute', left: layout.side, top: layout.top + 66, maxWidth: 320, padding: 10, borderRadius: 12, backgroundColor: BACKDROP }}>
          <Text style={{ color: colors.warning, fontWeight: '700', textAlign: 'right' }}>
            اشتباك مستمر · {world.territories[operation.territoryId]?.name}
          </Text>
          <Text style={{ color: colors.foreground, fontSize: 11, textAlign: 'right', marginTop: 4 }}>
            مرّ {world.tick - operation.startedTick} أسبوعاً · التقدير الأولي {operation.estimatedWeeks} أسبوعاً
          </Text>
          <Text style={{ color: colors.mutedForeground, fontSize: 11, textAlign: 'right', marginTop: 4 }}>
            {campaign.speed === 'paused' ? 'الزمن متوقف؛ شغّله لتتقدم المعركة.' : 'الخسائر والتقدم يُحسبان مع كل أسبوع. التقرير النهائي عند انتهاء العملية.'}
          </Text>
          {operation.report ? <Text style={{ color: colors.destructive, fontSize: 11, textAlign: 'right', marginTop: 4 }}>
            خسائر العدو المتراكمة: {Object.values(operation.report.defenderLosses).reduce((n, value) => n + (value ?? 0), 0).toLocaleString('en-US')} وحدة
          </Text> : null}
        </View>
      ) : null}
      <View style={[styles.hud, { top: layout.top, left: layout.side, right: layout.side, backgroundColor: BACKDROP, borderColor: colors.border }]}>
        <Pressable onPress={onExit} style={styles.hudButton} accessibilityLabel="القائمة الرئيسية">
          <Ionicons name="home" size={16} color={colors.foreground} />
        </Pressable>
        <View style={styles.speedGroup}>
          {SPEEDS.map((item) => (
            <Pressable
              key={item.key}
              onPress={() => campaign.setSpeed(item.key)}
              style={[styles.speedButton, campaign.speed === item.key && { backgroundColor: colors.primary }]}
              accessibilityLabel={item.label}
            >
              <Ionicons name={item.icon} size={14} color={campaign.speed === item.key ? colors.primaryForeground : colors.foreground} />
            </Pressable>
          ))}
        </View>
        <Pressable onPress={() => setMapMode(NEXT_MODE[mapMode])} style={styles.hudButton} accessibilityLabel="طبقة الخريطة">
          <Ionicons name={MODE_ICON[mapMode]} size={16} color={colors.foreground} />
        </Pressable>
        <View style={styles.hudStats}>
          <HudStat icon="pie-chart" value={`${percent(share)} / ${percent(VICTORY_SHARE, 0)}`} tone={colors.success} />
          {layout.landscape ? <HudStat icon="water" value={`${world.oilPrice.toFixed(0)}$`} tone={colors.warning} /> : null}
          <HudStat icon="shield" value={power(militaryPower(world, playerId))} />
          {layout.landscape ? <HudStat icon="trending-up" value={money(nationGdp(world, playerId))} /> : null}
          <HudStat icon="cash" value={money(nation.treasury)} tone={colors.primary} />
        </View>
        <Pressable onPress={() => setFocus({ key: `home-${Date.now()}`, ids: homeIds })} style={styles.hudTitle}>
          <Text style={[styles.hudNation, { color: colors.foreground }]} numberOfLines={1}>
            {nation.name}
          </Text>
          <Text style={[styles.hudDate, { color: colors.mutedForeground }]}>{dateLabel(world.tick)}</Text>
        </Pressable>
      </View>

      <View style={[styles.menuBar, { bottom: layout.bottom, backgroundColor: BACKDROP, borderColor: colors.border }]}>
        {MENUS.map((item) => {
          const badge =
            (item.key === 'diplomacy' && (pendingPeace || pendingRepairs)) || (item.key === 'market' && pendingDeals) ? true : false;
          return (
            <Pressable
              key={item.key}
              onPress={() => {
                setMenu(item.key);
                void Haptics.selectionAsync();
              }}
              style={styles.menuButton}
            >
              <Ionicons name={item.icon} size={18} color={colors.foreground} />
              <Text style={[styles.menuLabel, { color: colors.foreground }]}>{item.label}</Text>
              {badge ? <View style={[styles.badge, { backgroundColor: colors.destructive }]} /> : null}
            </Pressable>
          );
        })}
      </View>

      {selectedId ? (
        <FloatingPanel onClose={() => setSelectedId(null)}>
          <CountryPanel
            campaign={campaign}
            world={world}
            territoryId={selectedId}
            onAttack={setAttackTarget}
            onTrade={(id) => {
              setSellerFilter(id);
              setMenu('market');
            }}
            onStrengthen={() => setMenu('military')}
            onInvest={() => setMenu('economy')}
          />
        </FloatingPanel>
      ) : null}

      {world.winnerId || defeated ? (
        <View style={styles.bannerWrap} pointerEvents="box-none">
          <View style={[styles.banner, { backgroundColor: BACKDROP, borderColor: world.winnerId === playerId ? colors.success : colors.destructive }]}>
            <Text style={[ui.strong, { color: colors.foreground, fontSize: 16, textAlign: 'center' }]}>
              {world.winnerId === playerId
                ? `انتصرت! أصبحت القوة العظمى المهيمنة (+${VICTORY_REWARD} نقطة)`
                : defeated
                  ? 'سقطت دولتك. انتهت حملتك.'
                  : `انتهت الجولة: ${nationName(world, world.winnerId!)} هيمنت على العالم.`}
            </Text>
            <Button icon="refresh" label="حملة جديدة" onPress={onExit} />
          </View>
        </View>
      ) : null}

      <Sheet visible={!!menu} title={menu ? MENU_TITLES[menu] : ''} onClose={() => setMenu(null)}>
        {menu === 'military' ? <ForcesTab campaign={campaign} world={world} /> : null}
        {menu === 'economy' ? <EconomyPanel campaign={campaign} world={world} focusId={selectedId ?? undefined} /> : null}
        {menu === 'diplomacy' ? <WorldTab campaign={campaign} world={world} onExit={onExit} /> : null}
        {menu === 'market' ? (
          <MarketTab campaign={campaign} world={world} sellerFilter={sellerFilter} onClearSeller={() => setSellerFilter(null)} />
        ) : null}
        {menu === 'log' ? <ChronicleTab world={world} campaign={campaign} /> : null}
      </Sheet>
      <DeploySheet world={world} territoryId={attackTarget} onClose={() => setAttackTarget(null)} onLaunch={launch} />
      <BattleReportSheet world={world} report={report} onClose={() => setReport(null)} />
    </>
  );
}

function Picker({ campaign, wallet, onExit }: { campaign: Campaign; wallet: Wallet; onExit: () => void }) {
  const colors = useColors();
  const layout = useLayout();
  const preview = useMemo(() => createWorld(COUNTRIES), []);
  const [selectedId, setSelectedId] = useState<string | null>('682');
  const [randomOpen, setRandomOpen] = useState(false);
  const [bid, setBid] = useState(0);
  const fill = useFill(preview, 'political');
  const labels = useLabels(preview);
  const ranks = useMemo(() => new Map(powerStandings(preview).map((row, i) => [row.id, i + 1])), [preview]);
  const nationId = selectedId ? preview.territories[selectedId]?.ownerId : null;
  const nation = nationId ? preview.nations[nationId] : null;
  const price = nationId ? countryPrice(nationId) : 0;

  function begin(id: string, cost: number) {
    if (!wallet.spend(cost)) {
      campaign.notify('رصيد النقاط لا يكفي لهذه الدولة.', false);
      return;
    }
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    campaign.start(id);
    campaign.notify(cost ? `بدأت قيادة ${preview.nations[id].name} مقابل ${cost} نقطة.` : `بدأت قيادة ${preview.nations[id].name}.`);
  }

  return (
    <>
      <GameMap fillFor={fill} selectedId={nationId} onSelect={setSelectedId} labelFor={labels} />
      <View style={[styles.hud, { top: layout.top, left: layout.side, right: layout.side, backgroundColor: BACKDROP, borderColor: colors.border }]}>
        <Pressable onPress={onExit} style={styles.hudButton} accessibilityLabel="رجوع">
          <Ionicons name="arrow-forward" size={16} color={colors.foreground} />
        </Pressable>
        <Button compact tone="secondary" icon="shuffle" label="دخول عشوائي" onPress={() => setRandomOpen(true)} />
        <View style={styles.hudStats}>
          <HudStat icon="diamond" value={`${wallet.points} نقطة`} tone={colors.warning} />
        </View>
        <View style={styles.hudTitle}>
          <Text style={[styles.hudNation, { color: colors.foreground }]}>اختر دولتك</Text>
          <Text style={[styles.hudDate, { color: colors.mutedForeground }]}>اضغط على أي دولة في الخريطة</Text>
        </View>
      </View>
      {nation && nationId ? (
        <FloatingPanel onClose={() => setSelectedId(null)}>
          <Text style={[ui.strong, { color: colors.foreground, fontSize: 17 }]}>{nation.name}</Text>
          <View style={ui.wrap}>
            <Pill label={price ? `السعر ${price} نقطة` : 'مجانية'} color={price ? colors.warning : colors.success} />
          </View>
          <Line label="الناتج المحلي 2020" value={money(nationGdp(preview, nationId))} />
          <Line label="القوة العسكرية" value={`${power(militaryPower(preview, nationId))} · المرتبة ${ranks.get(nationId) ?? '-'}`} />
          <Line label="الإنفاق العسكري" value={percent(nation.milShare)} />
          <Line label="الأقاليم" value={String(territoriesOf(preview, nationId).length)} />
          <Button
            label={wallet.points >= price ? `ابدأ قيادة ${nation.name}${price ? ` · ${price} نقطة` : ''}` : `تحتاج ${price} نقطة (رصيدك ${wallet.points})`}
            icon="flag"
            disabled={wallet.points < price}
            onPress={() => begin(nationId, price)}
          />
          <Button compact tone="secondary" icon="add-circle-outline" label="شراء نقاط · قريباً" disabled onPress={() => undefined} />
        </FloatingPanel>
      ) : null}
      <Sheet visible={randomOpen} title="دخول عشوائي" onClose={() => setRandomOpen(false)}>
        <Text style={[ui.text, { color: colors.mutedForeground }]}>
          بلا نقاط تحصل على دولة لا يطلبها أحد. وإن قدّمت نقاطاً تحصل على أقوى دولة متاحة يغطيها مبلغك، وتدفع سعرها فقط.
        </Text>
        <View style={[ui.row, { justifyContent: 'space-between' }]}>
          <Text style={[ui.text, { color: colors.mutedForeground }]}>النقاط المقدّمة (رصيدك {wallet.points})</Text>
          <QuantityInput value={Math.min(bid, wallet.points)} max={wallet.points} step={5} onChange={setBid} />
        </View>
        <View style={ui.wrap}>
          {[0, 10, 25, 50, 100, 150].filter((n) => n <= wallet.points).map((n) => (
            <Chip key={n} label={n ? `${n}` : 'مجاناً'} active={Math.min(bid, wallet.points) === n} onPress={() => setBid(n)} />
          ))}
        </View>
        <Button
          icon="shuffle"
          label="اختر لي دولة"
          onPress={() => {
            const pick = assignCountry(Math.min(bid, wallet.points), (id) => !!preview.nations[id], Math.random);
            setRandomOpen(false);
            if (pick) begin(pick.id, pick.price);
          }}
        />
      </Sheet>
    </>
  );
}

function ToastView({ campaign }: { campaign: Campaign }) {
  const colors = useColors();
  const layout = useLayout();
  const { toast, dismissToast } = campaign;
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(dismissToast, 3800);
    return () => clearTimeout(timer);
  }, [toast, dismissToast]);
  if (!toast?.text) return null;
  return (
    <Pressable
      onPress={dismissToast}
      style={[
        styles.toast,
        {
          top: layout.top + 54,
          backgroundColor: BACKDROP,
          borderColor: toast.ok ? colors.success : colors.destructive,
        },
      ]}
    >
      <Ionicons name={toast.ok ? 'checkmark-circle' : 'alert-circle'} size={16} color={toast.ok ? colors.success : colors.destructive} />
      <Text style={[ui.text, styles.toastText, { color: colors.foreground }]}>{toast.text}</Text>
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
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  hudButton: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.08)',
  },
  speedGroup: { flexDirection: 'row', backgroundColor: 'rgba(255,255,255,0.08)', borderRadius: 10, padding: 2, gap: 2 },
  speedButton: { width: 30, height: 30, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  hudStats: { flex: 1, flexDirection: 'row-reverse', flexWrap: 'wrap', justifyContent: 'center', gap: 10 },
  hudStat: { flexDirection: 'row-reverse', alignItems: 'center', gap: 4 },
  hudStatText: { fontSize: 12, fontWeight: '800' },
  hudTitle: { alignItems: 'flex-end', maxWidth: 160 },
  hudNation: { fontSize: 14, fontWeight: '800', writingDirection: 'rtl' },
  hudDate: { fontSize: 10, writingDirection: 'rtl' },
  menuBar: {
    position: 'absolute',
    alignSelf: 'center',
    flexDirection: 'row-reverse',
    borderRadius: 16,
    borderWidth: 1,
    paddingHorizontal: 6,
    paddingVertical: 4,
    gap: 2,
  },
  menuButton: { minWidth: 62, alignItems: 'center', paddingVertical: 5, paddingHorizontal: 6, gap: 2 },
  menuLabel: { fontSize: 10, fontWeight: '700', writingDirection: 'rtl' },
  badge: { position: 'absolute', top: 3, right: 12, width: 8, height: 8, borderRadius: 4 },
  panel: { position: 'absolute', borderRadius: 16, borderWidth: 1, overflow: 'hidden' },
  panelClose: { position: 'absolute', top: 8, left: 8, zIndex: 2, width: 28, height: 28, borderRadius: 9, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.08)' },
  panelBody: { padding: 12, gap: 8 },
  bannerWrap: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' },
  banner: { width: 340, maxWidth: '90%', borderRadius: 18, borderWidth: 1, padding: 16, gap: 12 },
  toast: {
    position: 'absolute',
    alignSelf: 'center',
    maxWidth: 520,
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 12,
    borderWidth: 1,
  },
  toastText: { flexShrink: 1 },
});
