import { useMemo, useState, type ReactNode } from 'react';
import { Pressable, Text, View } from 'react-native';
import {
  CATEGORY_LABELS,
  CATEGORY_ORDER,
  PLAYER_RESPONSE_WEEKS,
  UNITS,
  UNIT_IDS,
  areAllied,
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
import { Button, Card, Chip, Empty, Line, Pill, Sheet, Slider, ui } from './ui';

type Segment = 'buy' | 'deals' | 'incoming';
const PRICE_LEVELS = [
  { ratio: 0.9, label: () => tr('سعر منخفض 90٪', 'Low price 90%') },
  { ratio: 1, label: () => tr('سعر السوق', 'Market price') },
  { ratio: 1.15, label: () => tr('سعر مغرٍ 115٪', 'Generous 115%') },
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
          <Card>
            <Text style={[ui.small, { color: colors.mutedForeground }]}>
              {tr('يُخصم المبلغ ويُحجز عند إرسال العرض. إن وافق البائع تُسلَّم الأسلحة مع الأسبوع التالي، وإن رفض يُعاد المبلغ كاملاً.', 'The money is held when you send an offer. If the seller agrees the weapons arrive next week; if not, you are refunded in full.')}
            </Text>
            {sellerFilter ? (
              <View style={[ui.row, { justifyContent: 'space-between' }]}>
                <Text style={[ui.text, { color: colors.foreground }]}>{tr('البائع:', 'Seller:')} {nationName(world, sellerFilter)}</Text>
                <Button compact tone="secondary" label={tr('كل البائعين', 'All sellers')} onPress={onClearSeller} />
              </View>
            ) : null}
            <View style={ui.wrap}>
              {TRADABLE.map((c) => (
                <Chip key={c} label={CATEGORY_LABELS[c]} active={category === c} onPress={() => setCategory(c)} />
              ))}
            </View>
          </Card>
          {listings.length ? (
            listings.map(({ id, sellers }) => {
              return (
                <Pressable key={id} onPress={() => setUnitId(id)}>
                  <Card>
                    <View style={[ui.row, { justifyContent: 'space-between' }]}>
                      <View style={[ui.row, ui.flex, { gap: 8 }]}>
                        <UnitIcon unitId={id} size={26} color={colors.primary} />
                        <Text style={[ui.strong, ui.flex, { color: colors.foreground }]} numberOfLines={1}>{UNITS[id].name}</Text>
                      </View>
                      <Text style={[ui.strong, { color: colors.primary }]}>{money(UNITS[id].cost)}</Text>
                    </View>
                    <Text style={[ui.small, { color: colors.warning }]}>
                      {stars(survivability(id))} {tr('صعوبة الإسقاط:', 'Hard to kill:')} {survivabilityLabel(survivability(id))}
                    </Text>
                    {shipCapacity(id) ? <Text style={[ui.small, { color: colors.primary }]}>{shipCapacity(id)}</Text> : null}
                    <Text style={[ui.small, { color: colors.mutedForeground }]}>
                      {tr(`${UNITS[id].nameEn} · البائعون: ${sellers.map((s) => nationName(world, s.nationId)).slice(0, 4).join('، ')}`, `Sellers: ${sellers.map((s) => nationName(world, s.nationId)).slice(0, 4).join(', ')}`)}
                    </Text>
                  </Card>
                </Pressable>
              );
            })
          ) : (
            landlocked ? (
              <Empty icon="boat-outline" title={tr('دولتك بلا بحر', 'Your country is landlocked')} subtitle={tr('السفن الحربية تُباع فقط للدول التي تملك ساحلاً بحرياً. احتل أرضاً ساحلية لتبني أسطولاً.', 'Warships are sold only to nations with a sea coast. Take coastal land to build a fleet.')} />
            ) : (
              <Empty icon="cart-outline" title={tr('لا عروض في هذه الفئة', 'No offers in this category')} subtitle={tr('جرّب فئة أخرى أو بائعاً آخر.', 'Try another category or seller.')} />
            )
          )}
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
  const [share, setShare] = useState(0.25);
  const [priceRatio, setPriceRatio] = useState(1);
  if (!unitId) return null;
  const playerId = world.playerId!;
  const def = UNITS[unitId];
  const sellers = sellersOf(world, unitId, playerId).filter((s) => !sellerFilter || s.nationId === sellerFilter);
  const unitPrice = def.cost * priceRatio;
  const treasury = world.nations[playerId].treasury;
  // As many as the treasury covers: a seller ships a year of exports at once and the rest weekly.
  const max = sellers.length ? Math.max(0, Math.floor(treasury / unitPrice)) : 0;
  const amount = Math.round(share * max);
  return (
    <Sheet visible title={def.name} onClose={onClose}>
      <Card>
        <Line label={tr('سعر التصدير', 'Export price')} value={money(def.cost)} />
        <Line label={tr('هجوم أرضي / دفاع / قتال جوي', 'Ground attack / defence / air combat')} value={`${def.ground} / ${def.defense} / ${def.air}`} />
        {def.antiAir ? <Line label={tr('دفاع جوي', 'Air defence')} value={String(def.antiAir)} /> : null}
        {def.naval ? <Line label={tr('قوة بحرية', 'Naval strength')} value={String(def.naval)} /> : null}
        {def.stealth ? (
          <Line
            label={isNavalUnit(unitId) ? tr('التخفي عن الرصد', 'Hidden from detection') : tr('الشبحية (تتفادى الدفاع الجوي)', 'Stealth (evades air defence)')}
            value={percent(isNavalUnit(unitId) ? def.stealth * 0.6 : def.stealth, 0)}
          />
        ) : null}
        <Line
          label={tr('صعوبة الإسقاط / التدمير', 'Hard to kill')}
          value={`${stars(survivability(unitId))} ${survivabilityLabel(survivability(unitId))}`}
          tone={colors.warning}
        />
        <Line label={tr('سياسة التصدير', 'Export policy')} value={def.export === 'allies' ? tr('للحلفاء والمقربين فقط', 'Allies & close partners only') : tr('مفتوحة', 'Open')} />
        <View style={[ui.row, { justifyContent: 'space-between' }]}>
          <Text style={[ui.text, { color: colors.mutedForeground }]}>{tr('الكمية', 'Quantity')}</Text>
          <Text style={[ui.strong, { color: colors.primary }]}>{count(amount)} / {count(max)}</Text>
        </View>
        <Slider value={share} step={max ? 1 / Math.min(max, 100) : 0.05} onChange={setShare} />
        <View style={ui.wrap}>
          {PRICE_LEVELS.map((level) => (
            <Chip key={level.ratio} label={level.label()} active={priceRatio === level.ratio} onPress={() => setPriceRatio(level.ratio)} />
          ))}
        </View>
        <Line label={tr('المبلغ المحجوز', 'Amount held')} value={money(amount * unitPrice)} tone={colors.primary} />
      </Card>
      {sellers.map((seller) => {
        const allied = areAllied(world, seller.nationId, playerId);
        return (
          <Card key={seller.nationId}>
            <View style={[ui.row, { justifyContent: 'space-between' }]}>
              <Text style={[ui.strong, { color: colors.foreground }]}>{nationName(world, seller.nationId)}</Text>
              <Pill
                label={allied ? tr('حليف', 'Ally') : `${Math.round(seller.relation)} · ${relationLabel(seller.relation)}`}
                color={allied || seller.relation >= 25 ? colors.success : seller.relation <= -25 ? colors.destructive : colors.mutedForeground}
              />
            </View>
            <Text style={[ui.small, { color: colors.mutedForeground }]}>{tr(`طاقة التصدير: ${count(seller.capacity)} سنوياً`, `Export capacity: ${count(seller.capacity)} a year`)}</Text>
            {amount > 0 ? (
              <Text style={[ui.small, { color: colors.foreground }]}>
                {amount <= seller.capacity
                  ? tr(`تصل الكمية كلها مع الأسبوع القادم إن وافق.`, `All of it arrives next week if accepted.`)
                  : tr(
                    `يصل ${count(seller.capacity)} الأسبوع القادم، والباقي ${count(amount - seller.capacity)} خلال ~${Math.ceil((amount - seller.capacity) / weeklyShipment(world, { sellerId: seller.nationId, unitId }))} أسبوع.`,
                    `${count(seller.capacity)} arrive next week, the other ${count(amount - seller.capacity)} over ~${Math.ceil((amount - seller.capacity) / weeklyShipment(world, { sellerId: seller.nationId, unitId }))} weeks.`,
                  )}
              </Text>
            ) : null}
            <View style={ui.wrap}>
              <Button
                compact
                icon="cart-outline"
                label={tr('إرسال عرض شراء', 'Send purchase offer')}
                disabled={amount <= 0}
                onPress={() => {
                  if (campaign.act('placeArmsOffer', seller.nationId, unitId, amount, unitPrice).ok) onClose();
                }}
              />
              {world.nations[seller.nationId].makers[unitId] ? (
                <Button
                  compact
                  tone="secondary"
                  icon="git-pull-request-outline"
                  label={tr(`ترخيص إنتاج محلي · ${money(licenseFee(unitId))}`, `Local production licence · ${money(licenseFee(unitId))}`)}
                  onPress={() => campaign.act('requestLicense', seller.nationId, unitId)}
                />
              ) : null}
            </View>
          </Card>
        );
      })}
    </Sheet>
  );
}
