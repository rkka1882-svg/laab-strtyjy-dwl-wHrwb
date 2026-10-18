import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { CATEGORY_ICONS, Glyph, type GlyphName } from '@/components/campaign/ui';
import { count, money, percent, power, relationLabel } from '@/components/campaign/format';
import {
  CATEGORY_LABELS,
  CATEGORY_ORDER,
  CHOKEPOINTS,
  RESOURCE_LABELS,
  sitesIn,
  type ResourceKind,
  UNITS,
  alliancesOf,
  areAllied,
  diplomacyCost,
  getRelation,
  isAtWar,
  militaryPower,
  gdpTrend,
  nationGdp,
  nationPopulation,
  type GdpTrend,
  inflationOf,
  pendingRebuild,
  RESPONSE_LABELS,
  SUPPORT_LABELS,
  activeSupports,
  describe,
  enemiesOf,
  heldShare,
  canRequestSupport,
  supportRequestWait,
  pendingSupportResponses,
  type SupportResponse,
  peaceReparations,
  placeName,
  say,
  tr,
  truceWeeks,
  nationName,
  terrainOf,
  type Inventory,
  type TerrainKey,
  type UnitCategory,
  type UnitId,
  type World,
} from '@/engine';
import { useColors } from '@/hooks/useColors';
import { GrowthFactors } from './GrowthFactors';
import { NationFlag, nationFlagEmoji } from './NationFlag';
import { SupportSheet } from './SupportSheet';
import type { Campaign } from '@/hooks/useCampaign';

const SITE_ICONS: Record<ResourceKind, { icon: GlyphName; color: string }> = {
  oil: { icon: 'barrel', color: '#F5A524' },
  gas: { icon: 'fire', color: '#7FD1FF' },
  gold: { icon: 'gold', color: '#F5C542' },
  minerals: { icon: 'diamond-stone', color: '#B8C4CC' },
};
const TERRAIN_ICONS: Record<TerrainKey, GlyphName> = {
  desert: 'weather-sunny',
  mountain: 'image-filter-hdr',
  forest: 'pine-tree',
  jungle: 'palm-tree',
  plain: 'grass',
  tundra: 'snowflake',
};
const INK = '#E8EEF6';
const MUTED = '#9FB2C8';
const TILE = 'rgba(255,255,255,0.07)';

/** Totals per category, e.g. all tank models summed under one armour figure. */
export function forceSummary(inventory: Inventory): { category: UnitCategory; total: number }[] {
  const totals = new Map<UnitCategory, number>();
  for (const [unitId, n] of Object.entries(inventory) as [UnitId, number][]) {
    const category = UNITS[unitId].category;
    totals.set(category, (totals.get(category) ?? 0) + n);
  }
  return CATEGORY_ORDER.filter((c) => totals.get(c)).map((category) => ({ category, total: totals.get(category)! }));
}

type Props = {
  campaign: Campaign;
  world: World;
  territoryId: string;
  /** The tap landed in ground this nation holds inside another territory (shown on its panel). */
  zone?: { territoryId: string; holderId: string } | null;
  onAttack: (territoryId: string) => void;
  onTrade: (nationId: string) => void;
  onStrengthen: () => void;
  onInvest: () => void;
};

/** Small value with an icon: the card is read at a glance, not as sentences. */
export function Tile({ icon, value, color = INK, label }: { icon: GlyphName; value: string; color?: string; label: string }) {
  return (
    <View style={styles.tile} accessibilityLabel={`${label} ${value}`}>
      <Glyph name={icon} size={13} color={color === INK ? MUTED : color} />
      <Text style={[styles.tileText, { color }]} numberOfLines={1}>{value}</Text>
    </View>
  );
}

/** Square action: icon over one short word. */
function Action({ icon, label, color, onPress, disabled, strong }: {
  icon: GlyphName; label: string; color: string; onPress: () => void; disabled?: boolean; strong?: boolean;
}) {
  return (
    <Pressable
      disabled={disabled}
      onPress={() => {
        void Haptics.selectionAsync();
        onPress();
      }}
      style={[styles.action, { backgroundColor: strong ? color : `${color}26`, borderColor: `${color}66`, opacity: disabled ? 0.45 : 1 }, strong && styles.actionStrong]}
      accessibilityRole="button"
      accessibilityLabel={label}
    >
      <Glyph name={icon} size={strong ? 18 : 16} color={strong ? '#FFFFFF' : color} />
      <Text style={[styles.actionText, { color: strong ? '#FFFFFF' : INK }]} numberOfLines={1}>{label}</Text>
    </Pressable>
  );
}

/** GDP per person, in whole dollars. */
function perCapita(gdpMillions: number, populationMillions: number): string {
  const usd = populationMillions > 0 ? gdpMillions / populationMillions : 0;
  const text = Math.round(usd).toLocaleString('en-US');
  return tr(`${text} $`, `$${text}`);
}

function signed(share: number | null): string {
  if (share === null) return '—';
  const sign = share > 0 ? '+' : share < 0 ? '−' : '';
  return `${sign}${percent(Math.abs(share), Math.abs(share) < 0.01 ? 2 : 1)}`;
}

/** Rising or falling: the latest recorded change, else the growth the economy is heading for. */
function direction(trend: GdpTrend): number {
  return trend.quarter ?? trend.weekly ?? trend.outlook;
}

/** Economy card opened by tapping the GDP tile: arrow, recent change, outlook and a small chart. */
function EconomyTrend({ world, nationId, trend, population }: { world: World; nationId: string; trend: GdpTrend; population: number }) {
  const colors = useColors();
  const nation = world.nations[nationId];
  const inflation = inflationOf(nation);
  const rebuild = pendingRebuild(world, nationId);
  const sanctioners = (nation.sanctionedBy ?? []).slice(0, 3).map((id) => nationName(world, id)).join(tr('، ', ', '));
  const rising = direction(trend) >= 0;
  const tone = rising ? colors.success : colors.destructive;
  const points = trend.history.slice(-26);
  const low = Math.min(...points);
  const high = Math.max(...points);
  const tone2 = (share: number | null) => (share === null ? MUTED : share >= 0 ? colors.success : colors.destructive);
  return (
    <View style={[styles.trend, { borderColor: `${tone}66`, backgroundColor: `${tone}14` }]}>
      <View style={styles.trendHead}>
        <Glyph name={rising ? 'trending-up' : 'trending-down'} size={22} color={tone} />
        <View style={{ flexShrink: 1 }}>
          <Text style={[styles.trendTitle, { color: tone }]}>
            {rising ? tr('الاقتصاد في صعود', 'Economy rising') : tr('الاقتصاد في نزول', 'Economy falling')}
          </Text>
          <Text style={styles.sub}>
            {money(trend.gdp)} · {tr('للفرد', 'per person')} {perCapita(trend.gdp, population)}
          </Text>
        </View>
        {points.length > 1 ? (
          <View style={styles.spark}>
            {points.map((value, index) => {
              const prev = points[index - 1] ?? value;
              const height = high > low ? 4 + ((value - low) / (high - low)) * 22 : 14;
              return <View key={index} style={[styles.sparkBar, { height, backgroundColor: value >= prev ? colors.success : colors.destructive }]} />;
            })}
          </View>
        ) : null}
      </View>
      <View style={styles.trendRow}>
        <Text style={styles.trendCell}>{tr('أسبوع', 'Week')} <Text style={{ color: tone2(trend.weekly) }}>{signed(trend.weekly)}</Text></Text>
        <Text style={styles.trendCell}>{tr('3 أشهر', '3 months')} <Text style={{ color: tone2(trend.quarter) }}>{signed(trend.quarter)}</Text></Text>
        <Text style={styles.trendCell}>{tr('سنة', 'Year')} <Text style={{ color: tone2(trend.year) }}>{signed(trend.year)}</Text></Text>
        <Text style={styles.trendCell}>{tr('النمو المتوقع', 'Outlook')} <Text style={{ color: tone2(trend.outlook) }}>{signed(trend.outlook)}{tr('/سنة', '/yr')}</Text></Text>
        <Text style={styles.trendCell}>{tr('التضخم', 'Inflation')} <Text style={{ color: inflation > 0.06 ? colors.destructive : inflation > 0.035 ? colors.warning : colors.success }}>{percent(inflation, 1)}</Text></Text>
      </View>
      {nation.sanctions ? (
        <Text style={[styles.trendNote, { color: colors.destructive }]}>
          {tr(`عقوبات (${percent(nation.sanctions, 0)} من اقتصاد العالم)`, `Sanctions (${percent(nation.sanctions, 0)} of the world economy)`)}{sanctioners ? `: ${sanctioners}` : ''}
        </Text>
      ) : null}
      {nation.blockade ? (
        <Text style={[styles.trendNote, { color: colors.destructive }]}>
          {tr(`حصار بحري ${percent(nation.blockade, 0)}: الموانئ مغلقة وصادرات النفط متوقفة جزئياً`, `Naval blockade ${percent(nation.blockade, 0)}: ports closed, oil exports partly halted`)}
        </Text>
      ) : null}
      {rebuild > 1 ? (
        <Text style={[styles.trendNote, { color: colors.warning }]}>
          {tr(`أضرار تنتظر الإعمار: ${money(rebuild)}`, `Damage awaiting reconstruction: ${money(rebuild)}`)}
          {nation.displaced ? tr(` · نازحون ${count(nation.displaced * 1e6)}`, ` · ${count(nation.displaced * 1e6)} displaced`) : ''}
        </Text>
      ) : nation.displaced ? (
        <Text style={[styles.trendNote, { color: colors.warning }]}>{tr(`نازحون ${count(nation.displaced * 1e6)}`, `${count(nation.displaced * 1e6)} displaced`)}</Text>
      ) : null}
      {nation.bondDebt ? (
        <Text style={styles.trendNote}>{tr(`سندات حرب مستحقة: ${money(nation.bondDebt)}`, `War bonds owed: ${money(nation.bondDebt)}`)}</Text>
      ) : null}
      <GrowthFactors world={world} nationId={nationId} />
    </View>
  );
}

export function CountryPanel({ campaign, world, territoryId, zone, onAttack, onTrade, onStrengthen, onInvest }: Props) {
  const colors = useColors();
  const [economyOf, setEconomyOf] = useState<string | null>(null);
  const [supportFor, setSupportFor] = useState<string | null>(null);
  const playerId = world.playerId!;
  const territory = world.territories[territoryId];
  const owner = world.nations[territory?.ownerId ?? ''];
  if (!territory || !owner) return null;
  const terrain = terrainOf(territoryId);
  const mine = owner.id === playerId;
  const allied = !mine && areAllied(world, playerId, owner.id);
  const atWar = isAtWar(world, playerId, owner.id);
  const peaceWar = atWar ? world.wars.find((war) => (war.a === playerId && war.b === owner.id) || (war.a === owner.id && war.b === playerId)) : undefined;
  const peaceDue = atWar ? peaceReparations(world, playerId, owner.id) : 0;
  const peacePayer = (peaceWar?.initiatorId ?? peaceWar?.a) === playerId;
  const relation = getRelation(world, playerId, owner.id);
  const forces = forceSummary(owner.inventory);
  const trend = gdpTrend(world, owner.id);
  const rising = direction(trend) >= 0;
  const population = nationPopulation(world, owner.id);
  const showEconomy = economyOf === owner.id;
  // Support exposed against the player that awaits an answer, and the player's own programmes here.
  const exposedAgainstMe = pendingSupportResponses(world, playerId).filter((s) => s.supporterId === owner.id);
  const myPrograms = activeSupports(world).filter((s) => s.supporterId === playerId && s.recipientId === owner.id);
  // What the world knows: open or exposed help flowing to this nation (plus the player's own).
  const knownHelp = activeSupports(world).filter((s) => s.recipientId === owner.id && (s.exposed || s.supporterId === playerId));
  // At war yourself: ask an ally or close friend to help; it decides to join, send aid, or refuse.
  const canAsk = !mine && canRequestSupport(world, playerId, owner.id);
  const askWait = canAsk ? supportRequestWait(world, playerId, owner.id) : 0;
  const canSupport = !mine && !atWar && enemiesOf(world, owner.id).some((id) => id !== playerId);
  const chokepoint = CHOKEPOINTS[territoryId];
  // الطرف الآخر في جبهة هذا الإقليم بالنسبة للاعب، أياً كان المهاجم أو المحتل.
  // The player's own front comes first when it shares the territory with a stronger ally.
  const contester = heldShare(territory, playerId) > 0 ? playerId
    : territory.contestedBy && world.nations[territory.contestedBy]?.alive ? territory.contestedBy : null;
  // Every nation's share of this land: invaders' fronts and partners' settled zones.
  const shares = [
    ...Object.entries(territory.holds ?? {}).map(([id, hold]) => ({ id, share: hold.share, settled: false })),
    ...Object.entries(territory.zones ?? {}).map(([id, zone]) => ({ id, share: zone.share, settled: true })),
  ].filter((row) => row.share >= 0.5 && world.nations[row.id]?.alive).sort((a, b) => b.share - a.share);
  const ownerShare = Math.max(0, 100 - shares.reduce((sum, row) => sum + row.share, 0));
  const sideTone = (id: string) => id === playerId ? colors.landPlayer
    : areAllied(world, playerId, id) ? colors.landAlly
    : isAtWar(world, playerId, id) ? colors.destructive
    : '#5B6B7D';
  // Opened from a tap in this nation's occupied ground elsewhere: say which land it took.
  const zoneLand = zone && zone.holderId === owner.id ? world.territories[zone.territoryId] : undefined;
  const spot = zoneLand ? {
    id: owner.id,
    territoryId: zoneLand.id,
    share: zoneLand.holds?.[owner.id]?.share ?? zoneLand.zones?.[owner.id]?.share ?? 0,
  } : undefined;
  const occupied = territory.ownerId !== territory.originalOwnerId;
  const other = contester === playerId ? owner.id
    : contester && owner.id === playerId ? contester
    : !mine && atWar ? owner.id
    : null;
  const otherAtWar = !!other && isAtWar(world, playerId, other);
  const truceLeft = other ? truceWeeks(world, playerId, other) : 0;
  const myOp = world.operations.find((op) => op.status === 'active' && op.attackerId === playerId && op.territoryId === territoryId);
  const otherWar = other ? world.wars.find((war) => (war.a === playerId && war.b === other) || (war.a === other && war.b === playerId)) : undefined;
  const otherDue = other && otherAtWar ? peaceReparations(world, playerId, other) : 0;
  const otherPayer = (otherWar?.initiatorId ?? otherWar?.a) === playerId;
  const recentBattle = world.battles.find((battle) => battle.defenderId === owner.id && battle.defenderLosses);
  const recentLosses = recentBattle
    ? Object.values(recentBattle.defenderLosses ?? {}).reduce((n, v) => n + (v ?? 0), 0)
    : 0;
  const tone = mine ? colors.landPlayer : atWar ? colors.destructive : allied ? colors.landAlly : MUTED;
  const flag = nationFlagEmoji(owner.id);
  // Online: another commander leads this nation.
  const commander = mine ? undefined : campaign.online?.players.find((player) => player.countryId === owner.id && !player.eliminated);
  const relationText = mine ? tr('دولتك', 'Yours')
    : atWar ? tr('حرب', 'At war')
    : allied ? tr('حليف', 'Ally')
    : `${Math.round(relation)} · ${relationLabel(relation)}`;
  const status = commander ? `${commander.displayName} · ${relationText}` : relationText;
  const kinds = [...new Set(sitesIn(territoryId).map((site) => site.kind))];
  const peace = (to: string, due: number, payer: boolean) => (
    <Action icon="handshake" color={colors.success}
      label={payer && due > 0 ? money(due) : tr('سلام', 'Peace')}
      disabled={payer && due > 0 && world.nations[playerId].treasury < due}
      onPress={() => campaign.act('proposePeace', to)} />
  );

  return (
    <View style={{ gap: 7 }}>
      {/* الصف الأول: الاسم والحالة وصفات الأرض بأيقونات. */}
      <View style={styles.header}>
        {flag ? (
          <NationFlag nationId={owner.id} size={30} fontSize={21} border={tone} />
        ) : (
          <View style={[styles.mark, { backgroundColor: tone }]}>
            <Glyph name={mine ? 'flag' : atWar ? 'fire' : allied ? 'shield-check' : 'map-marker'} size={15} color="#FFFFFF" />
          </View>
        )}
        <View style={{ flexShrink: 1 }}>
          {/* أرض مضمومة لم تعد دولة: تظهر باسم الدولة التي ضمّتها فقط. */}
          <Text style={styles.name} numberOfLines={1}>{occupied ? nationName(world, owner.id) : placeName(world, territoryId)}</Text>
          {!occupied && territoryId !== owner.id ? <Text style={styles.sub} numberOfLines={1}>{nationName(world, owner.id)}</Text> : null}
        </View>
        <View style={[styles.status, { backgroundColor: `${tone}33`, borderColor: `${tone}88` }]}>
          <Text style={[styles.statusText, { color: mine || atWar || allied ? '#FFFFFF' : INK }]} numberOfLines={1}>{status}</Text>
        </View>
      </View>

      {spot ? (
        <View style={[styles.spot, { borderColor: sideTone(spot.id), backgroundColor: `${sideTone(spot.id)}22` }]}>
          <Glyph name={spot.id === playerId ? 'flag' : 'flag-outline'} size={14} color={sideTone(spot.id)} />
          <Text style={[styles.spotText, { color: '#FFFFFF' }]} numberOfLines={2}>
            {spot.id === playerId
              ? tr(`أرضك: سيطرت قواتك على ${percent(spot.share / 100, 0)} من ${placeName(world, spot.territoryId)}.`,
                `Your land: your forces hold ${percent(spot.share / 100, 0)} of ${placeName(world, spot.territoryId)}.`)
              : tr(`أرض ${nationName(world, spot.id)}: سيطرت على ${percent(spot.share / 100, 0)} من ${placeName(world, spot.territoryId)}.`,
                `${nationName(world, spot.id)}'s land: it holds ${percent(spot.share / 100, 0)} of ${placeName(world, spot.territoryId)}.`)}
          </Text>
        </View>
      ) : null}

      {/* الصف الثاني: أرقام مختصرة بأيقونات، تمرَّر أفقياً إن زادت. */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.strip}>
        <Pressable
          onPress={() => {
            void Haptics.selectionAsync();
            setEconomyOf(showEconomy ? null : owner.id);
          }}
          accessibilityRole="button"
          style={showEconomy ? styles.tileActive : undefined}
        >
          <Tile
            icon={rising ? 'trending-up' : 'trending-down'}
            value={money(nationGdp(world, owner.id))}
            color={rising ? colors.success : colors.destructive}
            label={tr('الاقتصاد', 'Economy')}
          />
        </Pressable>
        <Tile icon="account-multiple" value={count(population * 1e6)} label={tr('السكان', 'Population')} />
        <Tile icon="account-cash" value={perCapita(nationGdp(world, owner.id), population)} label={tr('الناتج للفرد', 'GDP per person')} />
        {knownHelp.length ? <Tile icon="hand-heart" value={String(knownHelp.length)} color="#7FB3FF" label={tr('دعم خارجي معروف', 'Known foreign support')} /> : null}
        {owner.sanctions ? <Tile icon="cancel" value={percent(owner.sanctions, 0)} color={colors.destructive} label={tr('عقوبات', 'Sanctions')} /> : null}
        {owner.blockade ? <Tile icon="ferry" value={percent(owner.blockade, 0)} color={colors.destructive} label={tr('حصار بحري', 'Blockade')} /> : null}
        {inflationOf(owner) > 0.04 ? <Tile icon="cash-minus" value={percent(inflationOf(owner), 0)} color={colors.warning} label={tr('التضخم', 'Inflation')} /> : null}
        <Tile icon="shield-half-full" value={power(militaryPower(world, owner.id))} label={tr('القوة', 'Power')} />
        <Tile icon={TERRAIN_ICONS[terrain.key]} value={`+${terrain.defense}%`} color={colors.warning} label={terrain.label} />
        {territory.control < 100 ? (
          <Tile icon="flag-variant" value={percent(territory.control / 100, 0)} color={territory.control < 50 ? colors.destructive : colors.success} label={tr('السيطرة', 'Control')} />
        ) : null}
        {territory.reserves > 0 ? <Tile icon="barrel" value={`${territory.reserves.toFixed(0)}B`} color="#F5A524" label={tr('احتياطي النفط', 'Oil reserves')} /> : null}
        {kinds.filter((kind) => kind !== 'oil').map((kind) => (
          <Tile key={kind} icon={SITE_ICONS[kind].icon} value="" color={SITE_ICONS[kind].color} label={RESOURCE_LABELS[kind]} />
        ))}
        {chokepoint ? <Tile icon="anchor" value="" color="#7FB3FF" label={chokepoint.name} /> : null}
        {recentLosses ? <Tile icon="target" value={`−${count(recentLosses)}`} color={colors.destructive} label={tr('آخر خسائرها', 'Latest losses')} /> : null}
        {forces.slice(0, 6).map(({ category, total }) => (
          <Tile key={category} icon={CATEGORY_ICONS[category]} value={count(total)} label={CATEGORY_LABELS[category]} />
        ))}
      </ScrollView>

      {exposedAgainstMe.map((support) => (
        <View key={support.id} style={[styles.alert, { borderColor: colors.destructive }]}>
          <Text style={[styles.alertText, { color: colors.destructive }]}>
            {support.covert
              ? tr(`انكشف: ${nationName(world, owner.id)} ترسل سراً ${describe(support)} إلى ${nationName(world, support.recipientId)} ضدك.`, `Exposed: ${nationName(world, owner.id)} is secretly sending ${describe(support)} to ${nationName(world, support.recipientId)} against you.`)
              : tr(`${nationName(world, owner.id)} تدعم علناً ${nationName(world, support.recipientId)} ضدك: ${describe(support)}.`, `${nationName(world, owner.id)} openly backs ${nationName(world, support.recipientId)} against you: ${describe(support)}.`)}
          </Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.actions}>
            {(['protest', 'sanctions', 'war', 'ignored'] as SupportResponse[]).map((response) => (
              <Action key={response}
                icon={response === 'protest' ? 'bullhorn' : response === 'sanctions' ? 'cancel' : response === 'war' ? 'lightning-bolt' : 'eye-off'}
                label={RESPONSE_LABELS[response]}
                color={response === 'war' ? colors.destructive : response === 'sanctions' ? colors.warning : '#7FB3FF'}
                onPress={() => campaign.act('respondToSupport', support.id, response)} />
            ))}
          </ScrollView>
        </View>
      ))}

      {myPrograms.map((support) => (
        <View key={support.id} style={styles.program}>
          <Glyph name="hand-heart" size={14} color={support.exposed ? colors.warning : colors.success} />
          <Text style={styles.programText} numberOfLines={2}>
            {describe(support)} · {support.covert
              ? support.exposed ? tr('سري · انكشف', 'covert · exposed') : tr('سري · لم يُكشف', 'covert · hidden')
              : tr('علني', 'open')} · {tr(`${Math.max(0, support.untilTick - world.tick)} أسبوع`, `${Math.max(0, support.untilTick - world.tick)} wk`)}
          </Text>
          {support.kind !== 'arms' ? (
            <Pressable onPress={() => campaign.act('recallSupport', support.id)} style={styles.recall} accessibilityLabel={tr('إيقاف الدعم', 'Stop support')}>
              <Glyph name="undo-variant" size={13} color={colors.destructive} />
              <Text style={[styles.programText, { color: colors.destructive, flex: 0 }]}>{support.kind === 'troops' ? tr('سحب', 'Recall') : tr('إيقاف', 'Stop')}</Text>
            </Pressable>
          ) : null}
        </View>
      ))}

      {showEconomy ? <EconomyTrend world={world} nationId={owner.id} trend={trend} population={population} /> : null}

      {/* من يسيطر على الأرض: حصة كل دولة بلونها، حتى يُعرف لمن يتبع كل تقدم. */}
      {shares.length ? (
        <View style={{ gap: 4 }}>
          <View style={styles.front}>
            <View style={[styles.split, { backgroundColor: sideTone(owner.id) }]}>
              {shares.map((row) => (
                <View key={row.id} style={{ width: `${row.share}%`, backgroundColor: sideTone(row.id) }} />
              ))}
            </View>
            {truceLeft ? <Glyph name="timer-sand" size={14} color={colors.warning} /> : myOp?.halted ? <Glyph name="pause-circle" size={14} color={colors.warning} /> : null}
          </View>
          <View style={styles.legend}>
            {[...shares, { id: owner.id, share: ownerShare, settled: false }].map((row) => (
              <View key={row.id} style={styles.legendItem}>
                <View style={[styles.legendDot, { backgroundColor: sideTone(row.id) }]} />
                <Text style={[styles.legendText, row.id === playerId && { color: colors.landPlayer }]} numberOfLines={1}>
                  {row.id === playerId ? tr('أنت', 'You') : nationName(world, row.id)} {percent(row.share / 100, 0)}
                </Text>
              </View>
            ))}
          </View>
        </View>
      ) : null}

      {/* الصف الأخير: كل الأفعال أيقونات بكلمة واحدة في سطر واحد. من خرج من المباراة يشاهد فقط. */}
      {campaign.online?.spectating ? null : (
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.actions}>
        {mine ? (
          <>
            <Action strong icon="shield-plus" label={tr('الجيش', 'Army')} color={colors.landPlayer} onPress={onStrengthen} />
            <Action icon="trending-up" label={tr('استثمار', 'Invest')} color={colors.success} onPress={onInvest} />
          </>
        ) : null}
        {!mine && !allied && myOp ? (
          <Action strong icon="shield-plus" label={tr('تعزيز', 'Reinforce')} color={colors.success} onPress={() => onAttack(territoryId)} />
        ) : null}
        {!mine && !allied && !myOp ? (
          <Action strong icon="lightning-bolt" label={tr('هجوم', 'Attack')} color={colors.destructive} onPress={() => onAttack(territoryId)} />
        ) : null}
        {other && otherAtWar && myOp ? (
          <Action icon={myOp.halted ? 'play' : 'pause'} label={myOp.halted ? tr('تقدّم', 'Advance') : tr('ثبّت', 'Hold')} color={colors.warning}
            onPress={() => campaign.act('haltOperation', myOp.id, !myOp.halted)} />
        ) : null}
        {other && otherAtWar ? (
          <Action icon="timer-sand" label={truceLeft ? `${truceLeft}w` : tr('هدنة', 'Truce')} color={colors.warning} disabled={truceLeft > 0}
            onPress={() => campaign.act('proposeTruce', other)} />
        ) : null}
        {other && otherAtWar ? peace(other, otherDue, otherPayer) : atWar ? peace(owner.id, peaceDue, peacePayer) : null}
        {other && otherAtWar && myOp ? (
          <Action icon="undo-variant" label={tr('انسحاب', 'Pull out')} color={colors.destructive}
            onPress={() => campaign.act('withdrawOperation', myOp.id)} />
        ) : null}
        {!mine && !allied && !atWar ? (
          <Action icon="account-multiple-plus" label={tr('تحالف', 'Ally')} color={colors.success} onPress={() => campaign.act('proposeAlliance', owner.id)} />
        ) : null}
        {!mine && !atWar ? (
          <Action icon="message-text" label={money(diplomacyCost(world, playerId))} color="#7FB3FF" onPress={() => campaign.act('improveRelations', owner.id)} />
        ) : null}
        {!mine && !atWar && !world.nations[playerId].intelPartners.includes(owner.id) ? (
          <Action icon="eye" label={tr('استخبارات', 'Intel')} color="#7FB3FF" onPress={() => campaign.act('signIntelPact', owner.id)} />
        ) : null}
        {canAsk ? (
          <Action icon="bullhorn" label={askWait ? tr(`طلب دعم ${askWait}w`, `Ask help ${askWait}w`) : tr('طلب دعم', 'Ask for help')} color={colors.success}
            disabled={askWait > 0} onPress={() => campaign.act('requestSupport', owner.id)} />
        ) : null}
        {canSupport ? <Action icon="hand-heart" label={tr('دعم', 'Support')} color="#7FB3FF" onPress={() => setSupportFor(owner.id)} /> : null}
        {!mine && !atWar ? <Action icon="cart" label={tr('شراء', 'Buy')} color="#C9D6E6" onPress={() => onTrade(owner.id)} /> : null}
      </ScrollView>
      )}
      {supportFor === owner.id ? <SupportSheet campaign={campaign} world={world} recipientId={owner.id} onClose={() => setSupportFor(null)} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingEnd: 34 },
  mark: { width: 30, height: 30, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  name: { color: INK, fontSize: 15, fontWeight: '800', textAlign: 'auto' },
  sub: { color: MUTED, fontSize: 10, textAlign: 'auto' },
  status: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 8, paddingVertical: 3, flexShrink: 1 },
  statusText: { fontSize: 10, fontWeight: '800' },
  strip: { gap: 5, paddingEnd: 4 },
  tile: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: TILE, borderRadius: 9, paddingHorizontal: 7, height: 26 },
  tileText: { fontSize: 11, fontWeight: '800' },
  tileActive: { borderRadius: 9, borderWidth: 1, borderColor: '#FFFFFF55' },
  trend: { borderWidth: 1, borderRadius: 12, padding: 8, gap: 6 },
  trendHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  trendTitle: { fontSize: 13, fontWeight: '800', textAlign: 'auto' },
  trendRow: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 12, rowGap: 2 },
  trendCell: { color: MUTED, fontSize: 11, fontWeight: '700' },
  alert: { borderWidth: 1, borderRadius: 12, padding: 7, gap: 6, backgroundColor: 'rgba(255,80,80,0.08)' },
  alertText: { fontSize: 11, fontWeight: '800', textAlign: 'auto' },
  program: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: TILE, borderRadius: 9, paddingHorizontal: 8, paddingVertical: 5 },
  programText: { flex: 1, color: INK, fontSize: 10, fontWeight: '700', textAlign: 'auto' },
  recall: { flexDirection: 'row', alignItems: 'center', gap: 3, flex: 0 },
  trendNote: { color: MUTED, fontSize: 10, fontWeight: '700', textAlign: 'auto' },
  spark: { marginStart: 'auto', flexDirection: 'row', alignItems: 'flex-end', gap: 1.5, height: 26 },
  sparkBar: { width: 3, borderRadius: 1.5 },
  front: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  legendDot: { width: 8, height: 8, borderRadius: 4 },
  legendText: { fontSize: 10, fontWeight: '700', color: INK },
  spot: { flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 1, borderRadius: 10, paddingHorizontal: 8, paddingVertical: 5 },
  spotText: { flex: 1, fontSize: 11, fontWeight: '800', textAlign: 'auto' },
  frontPct: { fontSize: 11, fontWeight: '800', minWidth: 30, textAlign: 'center' },
  split: { flex: 1, height: 6, borderRadius: 3, overflow: 'hidden', flexDirection: 'row' },
  actions: { gap: 6, paddingEnd: 4 },
  action: { width: 62, height: 50, borderRadius: 12, borderWidth: 1, alignItems: 'center', justifyContent: 'center', gap: 3 },
  actionStrong: { width: 86 },
  actionText: { fontSize: 10, fontWeight: '800' },
});
