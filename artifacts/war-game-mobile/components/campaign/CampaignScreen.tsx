import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { WorldMap } from '@/components/WorldMap';
import { COUNTRIES, COUNTRY_BY_ID } from '@/constants/game';
import {
  REAL_MS_PER_TICK,
  VICTORY_SHARE,
  alliancesOf,
  assignCountry,
  countryPrice,
  createWorld,
  dateLabel,
  launchAttack,
  militaryPower,
  nationGdp,
  nationName,
  playerDefeated,
  powerStandings,
  terrainOf,
  territoriesOf,
  type BattleReport,
  type Inventory,
  type World,
} from '@/engine';
import { useColors } from '@/hooks/useColors';
import type { Campaign } from '@/hooks/useCampaign';
import { VICTORY_REWARD, type Wallet } from '@/hooks/useWallet';
import { ChronicleTab } from './ChronicleTab';
import { BattleReportSheet, DeploySheet } from './DeploySheet';
import { ForcesTab } from './ForcesTab';
import { MapModes, MapTab, useTerritoryFill, type MapMode } from './MapTab';
import { MarketTab } from './MarketTab';
import { WorldTab } from './WorldTab';
import { money, percent, power } from './format';
import { Button, Card, Chip, Line, Pill, QuantityInput, Stat, ui, type IconName } from './ui';

type Tab = 'map' | 'forces' | 'market' | 'world' | 'chronicle';
const TABS: { key: Tab; label: string; icon: IconName }[] = [
  { key: 'map', label: 'الخريطة', icon: 'map-outline' },
  { key: 'forces', label: 'القوات', icon: 'shield-outline' },
  { key: 'market', label: 'السوق', icon: 'cart-outline' },
  { key: 'world', label: 'العالم', icon: 'globe-outline' },
  { key: 'chronicle', label: 'السجل', icon: 'time-outline' },
];
const DIFFICULTY_LABEL = { easy: 'سهل', normal: 'متوسط', hard: 'صعب' };

export function CampaignScreen({
  campaign,
  wallet,
  onExit,
}: {
  campaign: Campaign;
  wallet: Wallet;
  onExit: () => void;
}) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const safeTop = Platform.OS === 'web' ? Math.max(54, insets.top) : insets.top;
  const safeBottom = Platform.OS === 'web' ? 24 : insets.bottom;
  const { world } = campaign;

  return (
    <View style={[styles.screen, { backgroundColor: colors.background, paddingTop: safeTop }]}>
      {world?.playerId ? (
        <Command campaign={campaign} wallet={wallet} world={world} onExit={onExit} safeBottom={safeBottom} />
      ) : (
        <Picker campaign={campaign} wallet={wallet} onExit={onExit} safeBottom={safeBottom} />
      )}
      <ToastView campaign={campaign} />
    </View>
  );
}

function Header({ title, subtitle, right }: { title: string; subtitle: string; right?: ReactNode }) {
  const colors = useColors();
  return (
    <View style={styles.header}>
      <View style={[styles.seal, { backgroundColor: colors.accent, borderColor: colors.border }]}>
        <Ionicons name="globe-outline" size={19} color={colors.primary} />
      </View>
      <View style={ui.flex}>
        <Text style={[styles.eyebrow, { color: colors.mutedForeground }]}>{subtitle}</Text>
        <Text style={[styles.title, { color: colors.foreground }]}>{title}</Text>
      </View>
      {right}
    </View>
  );
}

function Picker({
  campaign,
  wallet,
  onExit,
  safeBottom,
}: {
  campaign: Campaign;
  wallet: Wallet;
  onExit: () => void;
  safeBottom: number;
}) {
  const colors = useColors();
  const preview = useMemo(() => createWorld(COUNTRIES), []);
  const [selectedId, setSelectedId] = useState('682');
  const [mode, setMode] = useState<MapMode>('political');
  const [bid, setBid] = useState(0);
  const fillFor = useTerritoryFill(preview, mode, selectedId);
  const territory = preview.territories[selectedId];
  const nationId = territory?.ownerId ?? selectedId;
  const nation = preview.nations[nationId];
  const rank = powerStandings(preview).findIndex((row) => row.id === nationId) + 1;
  const terrain = terrainOf(nationId);
  const price = countryPrice(nationId);
  const affordable = wallet.points >= price;

  function begin(id: string, cost: number) {
    if (!wallet.spend(cost)) {
      campaign.notify('رصيد النقاط لا يكفي لهذه الدولة.', false);
      return;
    }
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    campaign.start(id);
    campaign.notify(
      cost ? `بدأت قيادة ${preview.nations[id].name} مقابل ${cost} نقطة.` : `بدأت قيادة ${preview.nations[id].name}.`,
    );
  }

  function randomEntry() {
    const pick = assignCountry(Math.min(bid, wallet.points), (id) => !!preview.nations[id], Math.random);
    if (pick) begin(pick.id, pick.price);
  }

  return (
    <ScrollView contentContainerStyle={[styles.content, { paddingBottom: safeBottom + 24 }]}>
      <Header
        title="اختر دولتك"
        subtitle={`حملة 2020 · صعوبة ${DIFFICULTY_LABEL[campaign.difficulty]}`}
        right={<Button compact tone="secondary" icon="arrow-forward" label="رجوع" onPress={onExit} />}
      />
      <Text style={[ui.text, { color: colors.mutedForeground }]}>
        كل دولة تبدأ باقتصادها وجيشها الحقيقيين لعام 2020. الهدف: بلوغ 60٪ من قوة العالم.
      </Text>
      <Card>
        <View style={[ui.row, { justifyContent: 'space-between' }]}>
          <Text style={[ui.strong, { color: colors.foreground }]}>رصيدك {wallet.points} نقطة</Text>
          <Button compact tone="secondary" icon="add-circle-outline" label="شراء نقاط · قريباً" disabled onPress={() => undefined} />
        </View>
        <Text style={[ui.small, { color: colors.mutedForeground }]}>
          كل فوز بالهيمنة يمنحك {VICTORY_REWARD} نقطة. الدول القوية تتطلب نقاطاً: أمريكا 150، الصين 100، القوى الكبرى 50.
        </Text>
      </Card>
      <MapModes mode={mode} onChange={setMode} />
      <Card style={{ padding: 8 }}>
        <WorldMap
          mode={mode === 'terrain' ? 'terrain' : 'political'}
          selectedId={nationId}
          playerId={null}
          heldIds={[]}
          allyIds={[]}
          hasCampaign={false}
          onSelect={(country) => setSelectedId(country.id)}
          fillFor={fillFor}
        />
      </Card>
      {nation ? (
        <Card>
          <View style={[ui.row, { justifyContent: 'space-between' }]}>
            <View>
              <Text style={[ui.strong, { color: colors.foreground, fontSize: 17 }]}>{nation.name}</Text>
              <Text style={[ui.small, { color: colors.mutedForeground }]}>{COUNTRY_BY_ID.get(nationId)?.nameEn.toUpperCase()}</Text>
            </View>
            <Pill label={price ? `${price} نقطة` : 'مجانية'} color={price ? colors.warning : colors.success} />
          </View>
          <View style={ui.wrap}>
            <Pill label={terrain.label} color={colors.warning} />
            {alliancesOf(preview, nationId).map((a) => (
              <Pill key={a.id} label={a.name} color={colors.success} />
            ))}
          </View>
          <Line label="الناتج المحلي 2020" value={money(nationGdp(preview, nationId))} tone={colors.primary} />
          <Line label="القوة العسكرية" value={`${power(militaryPower(preview, nationId))} · المرتبة ${rank}`} />
          <Line label="الإنفاق العسكري" value={percent(nation.milShare)} />
          <Line label="الأقاليم" value={String(territoriesOf(preview, nationId).length)} />
          <Button
            label={
              affordable
                ? `ابدأ قيادة ${nation.name}${price ? ` · ${price} نقطة` : ''}`
                : `تحتاج ${price} نقطة (رصيدك ${wallet.points})`
            }
            icon="flag-outline"
            disabled={!affordable}
            onPress={() => begin(nationId, price)}
          />
        </Card>
      ) : null}
      <Card>
        <Text style={[ui.strong, { color: colors.foreground }]}>دخول عشوائي</Text>
        <Text style={[ui.small, { color: colors.mutedForeground }]}>
          بلا نقاط تحصل على دولة لا يطلبها أحد. وإن قدّمت نقاطاً تحصل على أقوى دولة متاحة يغطيها مبلغك، وتدفع سعرها فقط.
        </Text>
        <View style={[ui.row, { justifyContent: 'space-between' }]}>
          <Text style={[ui.text, { color: colors.mutedForeground }]}>النقاط المقدّمة</Text>
          <QuantityInput value={Math.min(bid, wallet.points)} max={wallet.points} step={5} onChange={setBid} />
        </View>
        <View style={ui.wrap}>
          {[0, 10, 25, 50, 100, 150].filter((n) => n <= wallet.points).map((n) => (
            <Chip key={n} label={n ? `${n}` : 'مجاناً'} active={Math.min(bid, wallet.points) === n} onPress={() => setBid(n)} />
          ))}
        </View>
        <Button tone="secondary" icon="shuffle-outline" label="اختر لي دولة" onPress={randomEntry} />
      </Card>
    </ScrollView>
  );
}

function useNow(intervalMs: number): number {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(timer);
  }, [intervalMs]);
  return now;
}

function Command({
  campaign,
  wallet,
  world,
  onExit,
  safeBottom,
}: {
  campaign: Campaign;
  wallet: Wallet;
  world: World;
  onExit: () => void;
  safeBottom: number;
}) {
  const colors = useColors();
  const playerId = world.playerId!;
  const nation = world.nations[playerId];
  const [tab, setTab] = useState<Tab>('map');
  const [selectedId, setSelectedId] = useState(playerId);
  const [mapMode, setMapMode] = useState<MapMode>('political');
  const [attackTarget, setAttackTarget] = useState<string | null>(null);
  const [report, setReport] = useState<BattleReport | null>(null);
  const [sellerFilter, setSellerFilter] = useState<string | null>(null);
  const now = useNow(15_000);
  const standings = useMemo(() => powerStandings(world), [world]);
  const share = standings.find((row) => row.id === playerId)?.share ?? 0;
  const minutesLeft = Math.max(0, Math.ceil((REAL_MS_PER_TICK - (now - world.lastTickAt)) / 60_000));
  const defeated = playerDefeated(world);
  const pendingIncoming = world.offers.filter((o) => o.sellerId === playerId && o.status === 'pending').length;
  const pendingPeace = world.proposals.filter((p) => p.toId === playerId).length;
  const seenBattleTick = useRef(world.tick);
  const { notify } = campaign;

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
    setSelectedId(latest.territoryId);
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
  }, [world, playerId, notify]);

  function launch(force: Inventory) {
    if (!attackTarget) return;
    const result = campaign.apply(launchAttack(world, playerId, attackTarget, force));
    if (result.ok && result.data) {
      setAttackTarget(null);
      setReport(result.data);
      void Haptics.notificationAsync(
        result.data.attackerWon ? Haptics.NotificationFeedbackType.Success : Haptics.NotificationFeedbackType.Error,
      );
    }
  }

  return (
    <>
      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: safeBottom + 96 }]} showsVerticalScrollIndicator={false}>
        <Header
          title={nation.name}
          subtitle={dateLabel(world.tick)}
          right={
            world.clock === 'manual' ? (
              <Button compact icon="play-forward-outline" label="أسبوع" onPress={campaign.advance} disabled={!!world.winnerId || defeated} />
            ) : (
              <View style={[styles.clock, { backgroundColor: colors.card }]}>
                {campaign.simulating ? (
                  <ActivityIndicator size="small" color={colors.primary} />
                ) : (
                  <View style={[styles.liveDot, { backgroundColor: colors.success }]} />
                )}
                <Text style={[styles.clockText, { color: colors.foreground }]}>
                  {campaign.simulating ? `محاكاة ${campaign.simulating}` : `الأسبوع القادم ${minutesLeft} د`}
                </Text>
              </View>
            )
          }
        />

        {world.winnerId || defeated ? (
          <Card style={{ borderColor: world.winnerId === playerId ? colors.success : colors.destructive }}>
            <Text style={[ui.strong, { color: world.winnerId === playerId ? colors.success : colors.destructive, fontSize: 15 }]}>
              {world.winnerId === playerId
                ? 'انتصرت! أصبحت القوة العظمى المهيمنة.'
                : defeated
                  ? 'سقطت دولتك. انتهت حملتك.'
                  : `انتهت الجولة: ${nationName(world, world.winnerId!)} هيمنت على العالم.`}
            </Text>
            <Button tone="secondary" icon="refresh-outline" label="حملة جديدة" onPress={onExit} />
          </Card>
        ) : null}

        <View style={ui.row}>
          <Stat icon="cash-outline" label="الخزينة الحربية" value={money(nation.treasury)} tone={colors.primary} />
          <Stat icon="trending-up-outline" label="الناتج المحلي" value={money(nationGdp(world, playerId))} />
        </View>
        <View style={ui.row}>
          <Stat icon="pie-chart-outline" label={`من قوة العالم · الهدف ${percent(VICTORY_SHARE, 0)}`} value={percent(share)} tone={colors.success} />
          <Stat icon="flag-outline" label="الأقاليم" value={String(territoriesOf(world, playerId).length)} />
        </View>
        {pendingPeace || pendingIncoming ? (
          <Pressable onPress={() => setTab(pendingPeace ? 'world' : 'market')}>
            <Card style={{ borderColor: colors.warning }}>
              <Text style={[ui.text, { color: colors.warning }]}>
                {pendingPeace ? `${pendingPeace} عرض سلام بانتظار ردك. ` : ''}
                {pendingIncoming ? `${pendingIncoming} طلب شراء أسلحة منك بانتظار ردك.` : ''}
              </Text>
            </Card>
          </Pressable>
        ) : null}

        {tab === 'map' ? (
          <MapTab
            campaign={campaign}
            world={world}
            selectedId={selectedId}
            onSelect={setSelectedId}
            mode={mapMode}
            onMode={setMapMode}
            onAttack={setAttackTarget}
            onTrade={(id) => {
              setSellerFilter(id);
              setTab('market');
            }}
          />
        ) : null}
        {tab === 'forces' ? <ForcesTab campaign={campaign} world={world} /> : null}
        {tab === 'market' ? (
          <MarketTab campaign={campaign} world={world} sellerFilter={sellerFilter} onClearSeller={() => setSellerFilter(null)} />
        ) : null}
        {tab === 'world' ? <WorldTab campaign={campaign} world={world} onExit={onExit} /> : null}
        {tab === 'chronicle' ? <ChronicleTab world={world} /> : null}
        {campaign.saveError ? (
          <Text style={[ui.small, { color: colors.destructive, textAlign: 'center' }]}>تعذر حفظ الحملة على هذا الجهاز.</Text>
        ) : null}
      </ScrollView>

      <View style={[styles.nav, { backgroundColor: colors.card, borderColor: colors.border, bottom: safeBottom + 8 }]}>
        {TABS.map((item) => {
          const active = tab === item.key;
          return (
            <Pressable
              key={item.key}
              onPress={() => {
                setTab(item.key);
                void Haptics.selectionAsync();
              }}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
              style={styles.navItem}
            >
              <Ionicons name={item.icon} size={18} color={active ? colors.primary : colors.mutedForeground} />
              <Text style={[styles.navLabel, { color: active ? colors.primary : colors.mutedForeground }]}>{item.label}</Text>
            </Pressable>
          );
        })}
      </View>

      <DeploySheet world={world} territoryId={attackTarget} onClose={() => setAttackTarget(null)} onLaunch={launch} />
      <BattleReportSheet world={world} report={report} onClose={() => setReport(null)} />
    </>
  );
}

function ToastView({ campaign }: { campaign: Campaign }) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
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
          top: (Platform.OS === 'web' ? 16 : insets.top) + 8,
          backgroundColor: colors.card,
          borderColor: toast.ok ? colors.success : colors.destructive,
        },
      ]}
    >
      <Ionicons name={toast.ok ? 'checkmark-circle-outline' : 'alert-circle-outline'} size={16} color={toast.ok ? colors.success : colors.destructive} />
      <Text style={[ui.text, styles.toastText, { color: colors.foreground }]}>{toast.text}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { paddingHorizontal: 16, paddingTop: 12, gap: 10 },
  header: { flexDirection: 'row-reverse', alignItems: 'center', gap: 10, marginBottom: 4 },
  seal: { width: 40, height: 40, borderRadius: 13, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  eyebrow: { fontSize: 9, fontWeight: '700', textAlign: 'right', writingDirection: 'rtl' },
  title: { fontSize: 20, fontWeight: '800', textAlign: 'right', writingDirection: 'rtl' },
  clock: { flexDirection: 'row-reverse', alignItems: 'center', gap: 6, paddingHorizontal: 10, paddingVertical: 8, borderRadius: 18 },
  liveDot: { width: 6, height: 6, borderRadius: 3 },
  clockText: { fontSize: 10, fontWeight: '700', writingDirection: 'rtl' },
  nav: {
    position: 'absolute',
    left: 14,
    right: 14,
    minHeight: 60,
    borderWidth: 1,
    borderRadius: 19,
    flexDirection: 'row-reverse',
    justifyContent: 'space-around',
    alignItems: 'center',
    paddingHorizontal: 6,
    shadowColor: '#000',
    shadowOpacity: 0.26,
    shadowRadius: 18,
    elevation: 9,
  },
  navItem: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 3, paddingVertical: 8 },
  navLabel: { fontSize: 9, fontWeight: '700', writingDirection: 'rtl' },
  toast: {
    position: 'absolute',
    left: 16,
    right: 16,
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: 8,
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
    shadowColor: '#000',
    shadowOpacity: 0.3,
    shadowRadius: 12,
    elevation: 12,
  },
  toastText: { flex: 1 },
});
