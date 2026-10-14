import { useState, type ReactNode } from 'react';
import { Pressable, Text, View } from 'react-native';
import {
  CATEGORY_LABELS,
  CATEGORY_ORDER,
  PLAYER_RESPONSE_WEEKS,
  UNITS,
  UNIT_IDS,
  areAllied,
  licenseFee,
  monthLabel,
  nationName,
  placeArmsOffer,
  requestLicense,
  respondToOffer,
  sellersOf,
  type ArmsOffer,
  type UnitCategory,
  type UnitId,
  type World,
} from '@/engine';
import { useColors } from '@/hooks/useColors';
import type { Campaign } from '@/hooks/useCampaign';
import { count, money, percent, relationLabel } from './format';
import { Button, Card, Chip, Empty, Line, Pill, QuantityInput, Sheet, ui } from './ui';

type Segment = 'buy' | 'deals' | 'incoming';
const PRICE_LEVELS = [
  { ratio: 0.9, label: 'سعر منخفض 90٪' },
  { ratio: 1, label: 'سعر السوق' },
  { ratio: 1.15, label: 'سعر مغرٍ 115٪' },
];
const TRADABLE: UnitCategory[] = CATEGORY_ORDER.filter(
  (category) => !['infantry', 'heavyInfantry', 'special'].includes(category),
);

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
  const incoming = world.offers.filter((o) => o.sellerId === playerId);
  const pendingIncoming = incoming.filter((o) => o.status === 'pending').length;
  const mine = world.offers.filter((o) => o.buyerId === playerId);
  const units = UNIT_IDS.filter((id) => UNITS[id].category === category).filter((id) => {
    const sellers = sellersOf(world, id, playerId);
    return sellerFilter ? sellers.some((s) => s.nationId === sellerFilter) : sellers.length > 0;
  });

  return (
    <View style={ui.gap}>
      <View style={ui.wrap}>
        <Chip label="شراء أسلحة" active={segment === 'buy'} onPress={() => setSegment('buy')} />
        <Chip label={`صفقاتي (${mine.filter((o) => o.status === 'pending').length})`} active={segment === 'deals'} onPress={() => setSegment('deals')} />
        <Chip label={`طلبات واردة (${pendingIncoming})`} active={segment === 'incoming'} onPress={() => setSegment('incoming')} />
      </View>

      {segment === 'buy' ? (
        <>
          <Card>
            <Text style={[ui.small, { color: colors.mutedForeground }]}>
              يُخصم المبلغ ويُحجز عند إرسال العرض. إن وافق البائع تُسلَّم الأسلحة مع الأسبوع التالي، وإن رفض يُعاد المبلغ كاملاً.
            </Text>
            {sellerFilter ? (
              <View style={[ui.row, { justifyContent: 'space-between' }]}>
                <Text style={[ui.text, { color: colors.foreground }]}>البائع: {nationName(world, sellerFilter)}</Text>
                <Button compact tone="secondary" label="كل البائعين" onPress={onClearSeller} />
              </View>
            ) : null}
            <View style={ui.wrap}>
              {TRADABLE.map((c) => (
                <Chip key={c} label={CATEGORY_LABELS[c]} active={category === c} onPress={() => setCategory(c)} />
              ))}
            </View>
          </Card>
          {units.length ? (
            units.map((id) => {
              const sellers = sellersOf(world, id, playerId);
              return (
                <Pressable key={id} onPress={() => setUnitId(id)}>
                  <Card>
                    <View style={[ui.row, { justifyContent: 'space-between' }]}>
                      <Text style={[ui.strong, { color: colors.foreground }]}>{UNITS[id].name}</Text>
                      <Text style={[ui.strong, { color: colors.primary }]}>{money(UNITS[id].cost)}</Text>
                    </View>
                    <Text style={[ui.small, { color: colors.mutedForeground }]}>
                      {UNITS[id].nameEn} · البائعون: {sellers.map((s) => nationName(world, s.nationId)).slice(0, 4).join('، ')}
                    </Text>
                  </Card>
                </Pressable>
              );
            })
          ) : (
            <Empty icon="cart-outline" title="لا عروض في هذه الفئة" subtitle="جرّب فئة أخرى أو بائعاً آخر." />
          )}
        </>
      ) : null}

      {segment === 'deals' ? (
        mine.length ? (
          mine.map((offer) => <OfferCard key={offer.id} world={world} offer={offer} />)
        ) : (
          <Empty icon="document-text-outline" title="لا صفقات بعد" subtitle="أرسل أول عرض شراء من تبويب الشراء." />
        )
      ) : null}

      {segment === 'incoming' ? (
        incoming.length ? (
          incoming.map((offer) => (
            <OfferCard key={offer.id} world={world} offer={offer}>
              {offer.status === 'pending' ? (
                <View style={ui.wrap}>
                  <Button compact tone="success" icon="checkmark" label={`قبول واستلام ${money(offer.total)}`} onPress={() => campaign.apply(respondToOffer(world, offer.id, true))} />
                  <Button compact tone="danger" icon="close" label="رفض وإعادة المبلغ" onPress={() => campaign.apply(respondToOffer(world, offer.id, false))} />
                </View>
              ) : null}
            </OfferCard>
          ))
        ) : (
          <Empty
            icon="mail-outline"
            title="لا طلبات شراء واردة"
            subtitle="عندما تصنع أسلحة تطلبها دول أخرى ستصل طلباتها هنا، ولديك مهلة أربعة أسابيع للرد."
          />
        )
      ) : null}

      <UnitSheet campaign={campaign} world={world} unitId={unitId} sellerFilter={sellerFilter} onClose={() => setUnitId(null)} />
    </View>
  );
}

function OfferCard({ world, offer, children }: { world: World; offer: ArmsOffer; children?: ReactNode }) {
  const colors = useColors();
  const tone = offer.status === 'accepted' ? colors.success : offer.status === 'rejected' ? colors.destructive : colors.warning;
  const label = offer.status === 'accepted' ? 'تمت' : offer.status === 'rejected' ? 'رُفضت · أعيد المبلغ' : 'بانتظار الرد';
  return (
    <Card>
      <View style={[ui.row, { justifyContent: 'space-between' }]}>
        <Text style={[ui.strong, { color: colors.foreground }]}>
          {count(offer.quantity)} × {UNITS[offer.unitId].name}
        </Text>
        <Pill label={label} color={tone} />
      </View>
      <Text style={[ui.small, { color: colors.mutedForeground }]}>
        {nationName(world, offer.buyerId)} ← {nationName(world, offer.sellerId)} · {money(offer.total)} · {monthLabel(offer.createdTick)}
        {offer.status === 'pending' && offer.sellerId === world.playerId
          ? ` · يُلغى تلقائياً بعد ${PLAYER_RESPONSE_WEEKS - (world.tick - offer.createdTick)} أسابيع`
          : ''}
      </Text>
      {offer.reason ? <Text style={[ui.small, { color: colors.destructive }]}>{offer.reason}</Text> : null}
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
  const [quantity, setQuantity] = useState(10);
  const [priceRatio, setPriceRatio] = useState(1);
  if (!unitId) return null;
  const playerId = world.playerId!;
  const def = UNITS[unitId];
  const sellers = sellersOf(world, unitId, playerId).filter((s) => !sellerFilter || s.nationId === sellerFilter);
  const unitPrice = def.cost * priceRatio;
  const treasury = world.nations[playerId].treasury;
  const amount = Math.min(quantity, Math.floor(treasury / unitPrice));
  return (
    <Sheet visible title={def.name} onClose={onClose}>
      <Card>
        <Line label="سعر التصدير" value={money(def.cost)} />
        <Line label="هجوم أرضي / دفاع / قتال جوي" value={`${def.ground} / ${def.defense} / ${def.air}`} />
        {def.antiAir ? <Line label="دفاع جوي" value={String(def.antiAir)} /> : null}
        {def.stealth ? <Line label="الشبحية" value={percent(def.stealth, 0)} /> : null}
        <Line label="سياسة التصدير" value={def.export === 'allies' ? 'للحلفاء والمقربين فقط' : 'مفتوحة'} />
        <View style={[ui.row, { justifyContent: 'space-between' }]}>
          <Text style={[ui.text, { color: colors.mutedForeground }]}>الكمية</Text>
          <QuantityInput value={amount} max={Math.max(0, Math.floor(treasury / unitPrice))} step={5} onChange={setQuantity} />
        </View>
        <View style={ui.wrap}>
          {PRICE_LEVELS.map((level) => (
            <Chip key={level.ratio} label={level.label} active={priceRatio === level.ratio} onPress={() => setPriceRatio(level.ratio)} />
          ))}
        </View>
        <Line label="المبلغ المحجوز" value={money(amount * unitPrice)} tone={colors.primary} />
      </Card>
      {sellers.map((seller) => {
        const allied = areAllied(world, seller.nationId, playerId);
        return (
          <Card key={seller.nationId}>
            <View style={[ui.row, { justifyContent: 'space-between' }]}>
              <Text style={[ui.strong, { color: colors.foreground }]}>{nationName(world, seller.nationId)}</Text>
              <Pill
                label={allied ? 'حليف' : `${Math.round(seller.relation)} · ${relationLabel(seller.relation)}`}
                color={allied || seller.relation >= 25 ? colors.success : seller.relation <= -25 ? colors.destructive : colors.mutedForeground}
              />
            </View>
            <Text style={[ui.small, { color: colors.mutedForeground }]}>طاقة التصدير: {count(seller.capacity)} سنوياً</Text>
            <View style={ui.wrap}>
              <Button
                compact
                icon="cart-outline"
                label="إرسال عرض شراء"
                disabled={amount <= 0}
                onPress={() => {
                  if (campaign.apply(placeArmsOffer(world, playerId, seller.nationId, unitId, amount, unitPrice)).ok) onClose();
                }}
              />
              {world.nations[seller.nationId].makers[unitId] ? (
                <Button
                  compact
                  tone="secondary"
                  icon="git-pull-request-outline"
                  label={`ترخيص إنتاج محلي · ${money(licenseFee(unitId))}`}
                  onPress={() => campaign.apply(requestLicense(world, playerId, seller.nationId, unitId))}
                />
              ) : null}
            </View>
          </Card>
        );
      })}
    </Sheet>
  );
}
