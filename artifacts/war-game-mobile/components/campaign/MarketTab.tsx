import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import {
  CATEGORY_LABELS,
  CATEGORY_ORDER,
  PLAYER_RESPONSE_WEEKS,
  UNITS,
  UNIT_IDS,
  areAllied,
  exportDecision,
  isArabic,
  isHuman,
  isNavalUnit,
  nationHasCoast,
  survivability,
  survivabilityLabel,
  licenseFee,
  monthLabel,
  nationName,
  sellersOf,
  weeklyShipment,
  type ArmsOffer,
  type UnitCategory,
  type UnitId,
  type World,
  say,
  tr,
} from '@/engine';
import { UnitIcon } from '@/components/game/unitIcons';
import { useColors } from '@/hooks/useColors';
import type { Campaign } from '@/hooks/useCampaign';
import { count, money, percent, relationLabel, shipCapacity, stars } from './format';
import { Button, CATEGORY_ICONS, Card, Chip, Empty, Glyph, Line, NAVY, Pill, Sheet, Slider, ui } from './ui';

type Segment = 'buy' | 'deals' | 'incoming';
// The seller refuses below 90% of the export price; 115% counts as +15 of goodwill when it decides.
const PRICE_LEVELS = [
  { ratio: 0.9, label: () => tr('منخفض 90٪', 'Low 90%'), hint: () => tr('توفّر 10٪', 'Saves 10%') },
  { ratio: 1, label: () => tr('سعر السوق', 'Market'), hint: () => tr('سعر التصدير', 'Export price') },
  { ratio: 1.15, label: () => tr('مغرٍ 115٪', 'Generous 115%'), hint: () => tr('يقنع المترددين', 'Wins over the hesitant') },
];
const TRADABLE: UnitCategory[] = CATEGORY_ORDER.filter(
  (category) => !['infantry', 'heavyInfantry', 'special'].includes(category),
);
const NAVAL: UnitCategory[] = ['warship', 'submarine', 'carrier'];
/** Finished deals drawn at first; waiting orders always sort to the top of the list. */
const HISTORY_PAGE = 12;

export function MarketTab({
  campaign,
  world,
  sellerFilter,
  onClearSeller,
}: {
  campaign: Campaign;
  world: World;
  sellerFilter: string | null;
  onClearSeller: () => void;
}) {
  const colors = useColors();
  const { width } = useWindowDimensions();
  const playerId = world.playerId!;
  const [segment, setSegment] = useState<Segment>('buy');
  const [category, setCategory] = useState<UnitCategory>('fighter');
  const [unitId, setUnitId] = useState<UnitId | null>(null);
  // Waiting orders first, then the most recent outcomes.
  const incoming = world.offers.filter((o) => o.sellerId === playerId)
    .sort((a, b) => Number(b.status === 'pending') - Number(a.status === 'pending'));
  const pendingIncoming = incoming.filter((o) => o.status === 'pending').length;
  const pendingValue = incoming.filter((o) => o.status === 'pending').reduce((sum, o) => sum + o.total, 0);
  const mine = world.offers.filter((o) => o.buyerId === playerId);
  const [historyLimit, setHistoryLimit] = useState(HISTORY_PAGE);
  const landlocked = NAVAL.includes(category) && !nationHasCoast(world, playerId);
  // Checking every seller's production lines is slow on a phone: only on the buy page, once per week.
  const listings = useMemo(
    () => segment !== 'buy' ? [] : UNIT_IDS.filter((id) => UNITS[id].category === category).flatMap((id) => {
      const sellers = sellersOf(world, id, playerId);
      const listed = sellerFilter ? sellers.some((s) => s.nationId === sellerFilter) : sellers.length > 0;
      return listed ? [{ id, sellers }] : [];
    }),
    [segment, world, category, playerId, sellerFilter],
  );

  return (
    <View style={ui.gap}>
      <View style={ui.wrap}>
        <Chip label={tr('شراء أسلحة', 'Buy weapons')} active={segment === 'buy'} onPress={() => setSegment('buy')} />
        <Chip label={tr(`صفقاتي (${mine.filter((o) => o.status === 'pending').length})`, `My deals (${mine.filter((o) => o.status === 'pending').length})`)} active={segment === 'deals'} onPress={() => setSegment('deals')} />
        <Chip label={tr(`طلبات واردة (${pendingIncoming})`, `Incoming (${pendingIncoming})`)} active={segment === 'incoming'} onPress={() => setSegment('incoming')} />
      </View>

      {segment === 'buy' ? (
        <>
          {/* One swipeable row of weapon families instead of two rows of chips. */}
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.cats}>
            {TRADABLE.map((c) => (
              <Pressable
                key={c}
                onPress={() => setCategory(c)}
                accessibilityRole="tab"
                accessibilityState={{ selected: category === c }}
                style={({ pressed }) => [styles.cat, category === c && styles.catOn, pressed && styles.pressed]}
              >
                <Glyph name={CATEGORY_ICONS[c]} size={15} color={category === c ? NAVY.brass : NAVY.soft} />
                <Text style={[styles.catText, { color: category === c ? NAVY.brass : colors.foreground }]} numberOfLines={1}>{CATEGORY_LABELS[c]}</Text>
              </Pressable>
            ))}
          </ScrollView>
          {sellerFilter ? (
            <View style={[ui.row, { justifyContent: 'space-between' }]}>
              <Text style={[ui.text, { color: colors.foreground }]}>{tr('البائع:', 'Seller:')} {nationName(world, sellerFilter)}</Text>
              <Button compact tone="secondary" label={tr('كل البائعين', 'All sellers')} onPress={onClearSeller} />
            </View>
          ) : null}
          {listings.length ? (
            // A slim tile per weapon, two to a row on a wide screen: what it is, how tough, who sells
            // it, what it costs. Tap to buy.
            <View style={styles.list}>
              {listings.map(({ id, sellers }) => (
                <Pressable
                  key={id}
                  onPress={() => setUnitId(id)}
                  accessibilityRole="button"
                  accessibilityLabel={`${UNITS[id].name} · ${money(UNITS[id].cost)}`}
                  style={({ pressed }) => [styles.item, { flexBasis: width >= 640 ? '48%' : '100%' }, pressed && styles.pressed]}
                >
                  <View style={styles.itemIcon}><UnitIcon unitId={id} size={20} color={NAVY.brass} /></View>
                  <View style={ui.flex}>
                    <Text style={[styles.itemName, { color: colors.foreground }]} numberOfLines={1}>{UNITS[id].name}</Text>
                    <Text style={[styles.itemSub, { color: NAVY.soft }]} numberOfLines={1}>
                      <Text style={{ color: colors.warning }}>{stars(survivability(id))}</Text>
                      {tr(`  ·  البائعون ${sellers.length}`, `  ·  ${sellers.length} sellers`)}
                      {shipCapacity(id) ? `  ·  ${shipCapacity(id)}` : ''}
                    </Text>
                  </View>
                  <Text style={[styles.itemPrice, { color: colors.foreground }]} numberOfLines={1}>{money(UNITS[id].cost)}</Text>
                  <Glyph name={isArabic() ? 'chevron-left' : 'chevron-right'} size={16} color={NAVY.soft} />
                </Pressable>
              ))}
            </View>
          ) : (
            landlocked ? (
              <Empty icon="boat-outline" title={tr('دولتك بلا بحر', 'Your country is landlocked')} subtitle={tr('السفن الحربية تُباع فقط للدول التي تملك ساحلاً بحرياً. احتل أرضاً ساحلية لتبني أسطولاً.', 'Warships are sold only to nations with a sea coast. Take coastal land to build a fleet.')} />
            ) : (
              <Empty icon="cart-outline" title={tr('لا عروض في هذه الفئة', 'No offers in this category')} subtitle={tr('جرّب فئة أخرى أو بائعاً آخر.', 'Try another category or seller.')} />
            )
          )}
          <Text style={[ui.small, { color: NAVY.soft }]}>
            {tr('يُحجز المبلغ عند إرسال العرض، ويُعاد كاملاً إن رفض البائع.', 'The money is held when you send an offer and refunded in full if the seller says no.')}
          </Text>
        </>
      ) : null}

      {segment === 'deals' ? (
        mine.length ? (
          <>
            {mine.slice(0, historyLimit).map((offer) => <OfferCard key={offer.id} world={world} offer={offer} />)}
            {mine.length > historyLimit ? <MoreButton left={mine.length - historyLimit} onPress={() => setHistoryLimit((n) => n + HISTORY_PAGE)} /> : null}
          </>
        ) : (
          <Empty icon="document-text-outline" title={tr('لا صفقات بعد', 'No deals yet')} subtitle={tr('أرسل أول عرض شراء من تبويب الشراء.', 'Send your first purchase offer from the Buy tab.')} />
        )
      ) : null}

      {segment === 'incoming' ? (
        incoming.length ? (
          <>
          {pendingIncoming ? (
            <Card>
              <Line label={tr('طلبات بانتظارك', 'Orders waiting')} value={`${pendingIncoming} · ${money(pendingValue)}`} tone={colors.warning} />
              <Text style={[ui.small, { color: colors.mutedForeground }]}>
                {tr(`لا داعي للرد فوراً: كل طلب ينتظر ${PLAYER_RESPONSE_WEEKS} أسبوعاً (~5 دقائق بالسرعة العادية). بِعها عندما تحتاج مالاً لتقوية اقتصادك.`,
                  `No need to answer at once: each order waits ${PLAYER_RESPONSE_WEEKS} weeks (~5 minutes at normal speed). Sell when you need cash to boost your economy.`)}
              </Text>
              <Button icon="cash-outline" tone="success" label={tr(`بيع الكل · ${money(pendingValue)}`, `Sell all · ${money(pendingValue)}`)}
                onPress={() => campaign.act('sellAllOrders')} />
            </Card>
          ) : null}
          {incoming.slice(0, historyLimit).map((offer) => (
            <OfferCard key={offer.id} world={world} offer={offer}>
              {offer.status === 'pending' ? (
                <View style={ui.wrap}>
                  <Button compact tone="success" icon="checkmark" label={tr(`قبول واستلام ${money(offer.total)}`, `Accept ${money(offer.total)}`)} onPress={() => campaign.act('respondToOffer', offer.id, true)} />
                  <Button compact tone="danger" icon="close" label={tr('رفض وإعادة المبلغ', 'Decline & refund')} onPress={() => campaign.act('respondToOffer', offer.id, false)} />
                </View>
              ) : null}
            </OfferCard>
          ))}
          {incoming.length > historyLimit ? <MoreButton left={incoming.length - historyLimit} onPress={() => setHistoryLimit((n) => n + HISTORY_PAGE)} /> : null}
          </>
        ) : (
          <Empty
            icon="mail-outline"
            title={tr('لا طلبات شراء واردة', 'No incoming orders')}
            subtitle={tr('عندما تصنع أسلحة تطلبها دول أخرى ستصل طلباتها هنا، وتنتظرك هنا حتى تقرر البيع.', 'When other nations want weapons you make, their orders wait here until you decide to sell.')}
          />
        )
      ) : null}

      <UnitSheet campaign={campaign} world={world} unitId={unitId} sellerFilter={sellerFilter} onClose={() => setUnitId(null)} />
    </View>
  );
}

function MoreButton({ left, onPress }: { left: number; onPress: () => void }) {
  return <Button compact tone="secondary" icon="chevron-down" label={tr(`عرض صفقات أقدم (${left})`, `Show older deals (${left})`)} onPress={onPress} />;
}

function OfferCard({ world, offer, children }: { world: World; offer: ArmsOffer; children?: ReactNode }) {
  const colors = useColors();
  const tone = offer.status === 'accepted' ? colors.success : offer.status === 'rejected' ? colors.destructive : colors.warning;
  const label = offer.status === 'accepted' ? tr('تمت', 'Done') : offer.status === 'rejected' ? tr('رُفضت · أعيد المبلغ', 'Rejected · refunded') : tr('بانتظار الرد', 'Awaiting reply');
  return (
    <Card>
      <View style={[ui.row, { justifyContent: 'space-between' }]}>
        <View style={[ui.row, ui.flex, { gap: 8 }]}>
          <UnitIcon unitId={offer.unitId} size={22} color={colors.foreground} />
          <Text style={[ui.strong, ui.flex, { color: colors.foreground }]} numberOfLines={1}>
            {count(offer.quantity)} × {UNITS[offer.unitId].name}
          </Text>
        </View>
        <Pill label={label} color={tone} />
      </View>
      <Text style={[ui.small, { color: colors.mutedForeground }]}>
        {tr(`${nationName(world, offer.buyerId)} ← ${nationName(world, offer.sellerId)}`, `${nationName(world, offer.sellerId)} → ${nationName(world, offer.buyerId)}`)} · {money(offer.total)} · {monthLabel(offer.createdTick)}
        {offer.status === 'pending' && offer.sellerId === world.playerId
          ? tr(` · ينتظر ${PLAYER_RESPONSE_WEEKS - (world.tick - offer.createdTick)} أسبوعاً أخرى`, ` · waits ${PLAYER_RESPONSE_WEEKS - (world.tick - offer.createdTick)} more weeks`)
          : ''}
      </Text>
      {offer.remaining ? (
        <Text style={[ui.small, { color: colors.warning }]}>
          {tr(`في الطريق: ${count(offer.remaining)} وحدة تصل بشحنات أسبوعية`, `On the way: ${count(offer.remaining)} units in weekly shipments`)}
        </Text>
      ) : null}
      {offer.reason ? <Text style={[ui.small, { color: colors.destructive }]}>{say(offer.reason)}</Text> : null}
      {children}
    </Card>
  );
}

/** One figure of the weapon's sheet: a big number over its name. */
function Stat({ label, value }: { label: string; value: string | number }) {
  const colors = useColors();
  return (
    <View style={styles.stat}>
      <Text style={[styles.statValue, { color: colors.foreground }]} numberOfLines={1}>{value}</Text>
      <Text style={[styles.caption, { color: NAVY.soft }]} numberOfLines={1}>{label}</Text>
    </View>
  );
}

/** Small text action that sets the quantity in one tap. */
function QuickChip({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => [styles.quick, active && styles.quickOn, pressed && styles.pressed]}>
      <Text style={[styles.quickText, { color: active ? NAVY.brass : NAVY.soft }]}>{label}</Text>
    </Pressable>
  );
}

/**
 * Buying one weapon, laid out like the war room: what it is and who sells it on one side, each
 * seller's likely answer shown before the offer goes; how many and at what price on the other.
 */
function UnitSheet({
  campaign,
  world,
  unitId,
  sellerFilter,
  onClose,
}: {
  campaign: Campaign;
  world: World;
  unitId: UnitId | null;
  sellerFilter: string | null;
  onClose: () => void;
}) {
  const colors = useColors();
  const { width } = useWindowDimensions();
  const [share, setShare] = useState(0.25);
  const [priceRatio, setPriceRatio] = useState(1);
  const [sellerId, setSellerId] = useState<string | null>(null);
  // A new weapon starts from its best-related seller again.
  useEffect(() => setSellerId(null), [unitId]);
  if (!unitId) return null;
  const playerId = world.playerId!;
  const def = UNITS[unitId];
  const sellers = sellersOf(world, unitId, playerId).filter((s) => !sellerFilter || s.nationId === sellerFilter);
  const seller = sellers.find((s) => s.nationId === sellerId) ?? sellers[0] ?? null;
  const unitPrice = def.cost * priceRatio;
  const treasury = world.nations[playerId].treasury;
  // As many as the treasury covers: a seller ships a year of exports at once and the rest weekly.
  const max = sellers.length ? Math.max(0, Math.floor(treasury / unitPrice)) : 0;
  const amount = Math.round(share * max);
  const setAmount = (n: number) => setShare(max ? Math.min(1, n / max) : 0);
  const twoPane = width >= 640;
  // The seller's own rule, run now: who would say yes at this price, and why not.
  const answer = (nationId: string) => exportDecision(world, { buyerId: playerId, sellerId: nationId, unitId, quantity: Math.max(1, amount), total: Math.max(1, amount) * unitPrice });
  const chosen = seller && !isHuman(world, seller.nationId) ? answer(seller.nationId) : null;

  const info = (
    <>
      <View style={styles.hero}>
        <View style={styles.heroIcon}><UnitIcon unitId={unitId} size={30} color={NAVY.brass} /></View>
        <View style={ui.flex}>
          <Text style={[styles.heroName, { color: colors.foreground }]} numberOfLines={1}>{def.name}</Text>
          <Text style={[styles.caption, { color: NAVY.soft }]} numberOfLines={1}>{isArabic() ? `${def.nameEn} · ` : ''}{CATEGORY_LABELS[def.category]}</Text>
        </View>
        <View style={styles.heroPriceBox}>
          <Text style={[styles.heroPrice, { color: colors.foreground }]}>{money(def.cost)}</Text>
          <Text style={[styles.caption, { color: NAVY.soft }]}>{tr('للوحدة', 'per unit')}</Text>
        </View>
      </View>
      <View style={styles.statGrid}>
        <Stat label={tr('هجوم أرضي', 'Ground attack')} value={def.ground} />
        <Stat label={tr('دفاع', 'Defence')} value={def.defense} />
        <Stat label={tr('قتال جوي', 'Air combat')} value={def.air} />
        {def.antiAir ? <Stat label={tr('دفاع جوي', 'Air defence')} value={def.antiAir} /> : null}
        {def.naval ? <Stat label={tr('قوة بحرية', 'Naval')} value={def.naval} /> : null}
        {def.stealth ? (
          <Stat
            label={isNavalUnit(unitId) ? tr('التخفي', 'Hidden') : tr('الشبحية', 'Stealth')}
            value={percent(isNavalUnit(unitId) ? def.stealth * 0.6 : def.stealth, 0)}
          />
        ) : null}
      </View>
      <View style={styles.infoLine}>
        <Text style={[styles.infoText, { color: colors.warning }]}>{stars(survivability(unitId))}</Text>
        <Text style={[styles.infoText, { color: colors.foreground }]}>{tr('صعوبة الإسقاط:', 'Hard to kill:')} {survivabilityLabel(survivability(unitId))}</Text>
      </View>
      {shipCapacity(unitId) ? <Text style={[styles.infoText, { color: colors.foreground }]}>{shipCapacity(unitId)}</Text> : null}
      <Text style={[styles.caption, { color: NAVY.soft }]}>
        {tr('سياسة التصدير:', 'Export policy:')} {def.export === 'allies' ? tr('للحلفاء والمقربين فقط', 'Allies & close partners only') : tr('مفتوحة', 'Open')}
      </Text>
      <View style={styles.block}>
        <Text style={[styles.headingText, { color: colors.foreground }]}>{tr('البائع', 'Seller')}</Text>
        {sellers.length ? sellers.map((s) => {
          const on = seller?.nationId === s.nationId;
          const allied = areAllied(world, s.nationId, playerId);
          // Computer nations decide by this same rule next week; a human player answers in person.
          const human = isHuman(world, s.nationId);
          const likely = answer(s.nationId).accept;
          return (
            <Pressable key={s.nationId} onPress={() => setSellerId(s.nationId)} accessibilityRole="radio" accessibilityState={{ selected: on }}
              style={({ pressed }) => [styles.seller, on && styles.sellerOn, pressed && !on && styles.pressed]}>
              <View style={[styles.radio, on && styles.radioOn]}>{on ? <View style={styles.radioDot} /> : null}</View>
              <View style={ui.flex}>
                <Text style={[styles.sellerName, { color: colors.foreground }]} numberOfLines={1}>{nationName(world, s.nationId)}</Text>
                <Text style={[styles.caption, { color: NAVY.soft }]} numberOfLines={1}>
                  {allied ? tr('حليف', 'Ally') : `${relationLabel(s.relation)} ${Math.round(s.relation)}`} · {tr(`يصدّر ${count(s.capacity)} سنوياً`, `exports ${count(s.capacity)} a year`)}
                </Text>
              </View>
              <Text style={[styles.likely, { color: human ? NAVY.soft : likely ? colors.success : colors.destructive }]} numberOfLines={1}>
                {human ? tr('لاعب · يقرر بنفسه', 'Player · decides') : likely ? tr('سيقبل غالباً', 'Likely yes') : tr('سيرفض', 'Will refuse')}
              </Text>
            </Pressable>
          );
        }) : (
          <Text style={[ui.small, { color: colors.destructive }]}>{tr('لا أحد يبيع هذا السلاح لك الآن.', 'Nobody sells you this weapon now.')}</Text>
        )}
        {seller && world.nations[seller.nationId].makers[unitId] ? (
          <Pressable onPress={() => campaign.act('requestLicense', seller.nationId, unitId)} accessibilityRole="button" style={({ pressed }) => [styles.license, pressed && styles.pressed]}>
            <Glyph name="factory" size={13} color={NAVY.brass} />
            <Text style={[styles.licenseText, { color: NAVY.brass }]} numberOfLines={1}>
              {tr(`أو اطلب ترخيص تصنيعه محلياً · ${money(licenseFee(unitId))}`, `Or ask for a licence to make it at home · ${money(licenseFee(unitId))}`)}
            </Text>
          </Pressable>
        ) : null}
      </View>
    </>
  );

  const order = (
    <>
      <View style={styles.block}>
        <View style={styles.heading}>
          <Text style={[styles.headingText, { color: colors.foreground }]}>{tr('الكمية', 'Quantity')}</Text>
          <View style={ui.flex} />
          <Text style={[styles.amount, { color: colors.foreground }]}>
            {count(amount)}<Text style={[styles.amountOf, { color: NAVY.soft }]}> / {count(max)}</Text>
          </Text>
        </View>
        <Slider value={share} color={NAVY.brass} step={max ? 1 / Math.min(max, 100) : 0.05} onChange={setShare} />
        <View style={styles.quickRow}>
          {[10, 50, 100, 500].filter((n) => n < max).map((n) => (
            <QuickChip key={n} label={count(n)} active={amount === n} onPress={() => setAmount(n)} />
          ))}
          <QuickChip label={tr('كل ما تقدر عليه', 'All you can afford')} active={max > 0 && amount === max} onPress={() => setShare(1)} />
        </View>
      </View>

      <View style={styles.block}>
        <Text style={[styles.headingText, { color: colors.foreground }]}>{tr('السعر المعروض', 'Price offered')}</Text>
        <View style={styles.segment}>
          {PRICE_LEVELS.map((level) => {
            const on = priceRatio === level.ratio;
            return (
              <Pressable key={level.ratio} onPress={() => setPriceRatio(level.ratio)} accessibilityRole="radio" accessibilityState={{ selected: on }}
                style={({ pressed }) => [styles.segmentItem, on && styles.segmentOn, pressed && !on && styles.pressed]}>
                <Text style={[styles.segmentTitle, { color: on ? NAVY.brass : colors.foreground }]} numberOfLines={1}>{level.label()}</Text>
                <Text style={[styles.caption, { color: NAVY.soft }]} numberOfLines={1}>{level.hint()}</Text>
              </Pressable>
            );
          })}
        </View>
      </View>
    </>
  );

  const footer = (
    <View style={styles.footer}>
      {seller && amount > 0 ? (
        <Text style={[styles.caption, { color: chosen && !chosen.accept ? colors.destructive : NAVY.soft }]} numberOfLines={2}>
          {chosen && !chosen.accept
            ? say(chosen.reason)
            : amount <= seller.capacity
              ? tr('تصل الكمية كلها مع الأسبوع القادم إن وافق.', 'All of it arrives next week if accepted.')
              : tr(
                `يصل ${count(seller.capacity)} الأسبوع القادم، والباقي ${count(amount - seller.capacity)} خلال ~${Math.ceil((amount - seller.capacity) / weeklyShipment(world, { sellerId: seller.nationId, unitId }))} أسبوع.`,
                `${count(seller.capacity)} arrive next week, the other ${count(amount - seller.capacity)} over ~${Math.ceil((amount - seller.capacity) / weeklyShipment(world, { sellerId: seller.nationId, unitId }))} weeks.`,
              )}
        </Text>
      ) : null}
      <View style={styles.footerRow}>
        <View style={styles.totalBox}>
          <Text style={[styles.total, { color: colors.foreground }]} numberOfLines={1}>{money(amount * unitPrice)}</Text>
          <Text style={[styles.caption, { color: NAVY.soft }]} numberOfLines={1}>{tr(`من ${money(treasury)}`, `of ${money(treasury)}`)}</Text>
        </View>
        <View style={ui.flex}>
          <Button
            icon="cart-outline"
            haptic="impact"
            label={seller ? tr(`أرسل العرض إلى ${nationName(world, seller.nationId)}`, `Offer to ${nationName(world, seller.nationId)}`) : tr('لا بائعين', 'No sellers')}
            disabled={!seller || amount <= 0}
            onPress={() => {
              if (seller && campaign.act('placeArmsOffer', seller.nationId, unitId, amount, unitPrice).ok) onClose();
            }}
          />
        </View>
      </View>
    </View>
  );

  return (
    <Sheet large bare visible title={tr(`شراء ${def.name}`, `Buy ${def.name}`)} onClose={onClose}>
      {twoPane ? (
        <View style={styles.panes}>
          <ScrollView style={styles.paneInfo} contentContainerStyle={styles.paneBody} showsVerticalScrollIndicator={false}>{info}</ScrollView>
          <View style={styles.paneRule} />
          <View style={styles.paneOrder}>
            <ScrollView style={ui.flex} contentContainerStyle={styles.paneBody} showsVerticalScrollIndicator={false}>{order}</ScrollView>
            {footer}
          </View>
        </View>
      ) : (
        <View style={ui.flex}>
          <ScrollView style={ui.flex} contentContainerStyle={styles.paneBody}>{info}{order}</ScrollView>
          {footer}
        </View>
      )}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  pressed: { backgroundColor: NAVY.pressed },
  caption: { fontSize: 9, lineHeight: 14, textAlign: 'auto' },

  cats: { gap: 6, paddingVertical: 1 },
  cat: { flexDirection: 'row', alignItems: 'center', gap: 5, borderWidth: 1, borderColor: NAVY.edge, backgroundColor: NAVY.glass, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 7 },
  catOn: { borderColor: NAVY.brass, backgroundColor: NAVY.tint },
  catText: { fontSize: 11, fontWeight: '700' },

  list: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  item: {
    flexGrow: 1, flexDirection: 'row', alignItems: 'center', gap: 9, paddingHorizontal: 10, paddingVertical: 8,
    borderWidth: 1, borderColor: NAVY.edge, backgroundColor: NAVY.glass, borderRadius: 10,
  },
  itemIcon: { width: 34, height: 34, borderRadius: 8, alignItems: 'center', justifyContent: 'center', backgroundColor: NAVY.tint },
  itemName: { fontSize: 12, fontWeight: '800', textAlign: 'auto' },
  itemSub: { fontSize: 9, lineHeight: 14, textAlign: 'auto' },
  itemPrice: { fontSize: 11, fontWeight: '800', fontVariant: ['tabular-nums'] },

  panes: { flex: 1, flexDirection: 'row' },
  paneInfo: { flex: 1 },
  paneOrder: { flex: 1.2 },
  paneRule: { width: StyleSheet.hairlineWidth, backgroundColor: 'rgba(255,255,255,0.12)', marginVertical: 10 },
  paneBody: { paddingHorizontal: 12, paddingTop: 2, paddingBottom: 10, gap: 10 },

  hero: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  heroIcon: { width: 48, height: 48, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: NAVY.tint, borderWidth: 1, borderColor: NAVY.tintEdge },
  heroName: { fontSize: 15, fontWeight: '800', textAlign: 'auto' },
  heroPriceBox: { alignItems: 'flex-end' },
  heroPrice: { fontSize: 13, fontWeight: '800', fontVariant: ['tabular-nums'] },
  statGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  stat: { flexGrow: 1, flexBasis: '30%', borderWidth: 1, borderColor: NAVY.edge, backgroundColor: NAVY.glass, borderRadius: 8, paddingHorizontal: 9, paddingVertical: 6 },
  statValue: { fontSize: 15, fontWeight: '800', fontVariant: ['tabular-nums'], textAlign: 'auto' },
  infoLine: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  infoText: { fontSize: 10, fontWeight: '700', textAlign: 'auto' },

  block: { gap: 6 },
  heading: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  headingText: { fontSize: 11, fontWeight: '800', textAlign: 'auto' },
  amount: { fontSize: 14, fontWeight: '800', fontVariant: ['tabular-nums'] },
  amountOf: { fontSize: 10, fontWeight: '600' },
  quickRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 5 },
  quick: { borderRadius: 6, borderWidth: 1, borderColor: NAVY.edge, paddingHorizontal: 9, paddingVertical: 4 },
  quickOn: { borderColor: NAVY.tintEdge, backgroundColor: NAVY.tint },
  quickText: { fontSize: 10, fontWeight: '700', fontVariant: ['tabular-nums'] },

  segment: { flexDirection: 'row', gap: 5 },
  segmentItem: { flex: 1, borderWidth: 1, borderColor: NAVY.edge, backgroundColor: NAVY.glass, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 6 },
  segmentOn: { borderColor: NAVY.brass, backgroundColor: NAVY.tint },
  segmentTitle: { fontSize: 11, fontWeight: '800', textAlign: 'auto' },

  seller: { flexDirection: 'row', alignItems: 'center', gap: 9, borderWidth: 1, borderColor: NAVY.edge, backgroundColor: NAVY.glass, borderRadius: 9, paddingHorizontal: 10, paddingVertical: 7 },
  sellerOn: { borderColor: NAVY.brass, backgroundColor: NAVY.tint },
  sellerName: { fontSize: 12, fontWeight: '800', textAlign: 'auto' },
  radio: { width: 16, height: 16, borderRadius: 8, borderWidth: 1.5, borderColor: NAVY.soft, alignItems: 'center', justifyContent: 'center' },
  radioOn: { borderColor: NAVY.brass },
  radioDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: NAVY.brass },
  likely: { fontSize: 9, fontWeight: '800' },

  footer: { borderTopWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(255,255,255,0.12)', paddingHorizontal: 12, paddingVertical: 8, gap: 6 },
  footerRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  totalBox: { alignItems: 'flex-start', maxWidth: '40%' },
  total: { fontSize: 15, fontWeight: '800', fontVariant: ['tabular-nums'] },
  license: { flexDirection: 'row', alignItems: 'center', gap: 5, alignSelf: 'flex-start', borderRadius: 6, paddingHorizontal: 2, paddingVertical: 2 },
  licenseText: { fontSize: 10, fontWeight: '700' },
});
