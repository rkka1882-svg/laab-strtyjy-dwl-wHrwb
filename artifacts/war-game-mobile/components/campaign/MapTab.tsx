import { Ionicons } from '@expo/vector-icons';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { WorldMap } from '@/components/WorldMap';
import { COUNTRY_BY_ID, getTerrainColor, type Country } from '@/constants/game';
import {
  alliancesOf,
  areAllied,
  diplomacyCost,
  enemiesOf,
  getRelation,
  isAtWar,
  militaryPower,
  nationGdp,
  proposeAlliance,
  proposePeace,
  improveRelations,
  signIntelPact,
  terrainOf,
  type World,
} from '@/engine';
import { useColors } from '@/hooks/useColors';
import type { Campaign } from '@/hooks/useCampaign';
import { BattleOverlay, focusViewBox } from './BattleOverlay';
import { count, money, nationColor, percent, power, relationLabel } from './format';
import { Button, Card, Chip, Line, Pill, ProgressBar, ui } from './ui';

export type MapMode = 'political' | 'powers' | 'terrain';

export function useTerritoryFill(world: World | null, mode: MapMode, selectedId: string) {
  const colors = useColors();
  const palette = colors as typeof colors & Record<string, string>;
  return useCallback(
    (id: string) => {
      if (id === selectedId) return colors.landSelected;
      if (mode === 'terrain') return getTerrainColor(id, palette);
      const territory = world?.territories[id];
      if (!world || !territory) return colors.land;
      const owner = territory.ownerId;
      const playerId = world.playerId;
      if (owner === playerId) return colors.landPlayer;
      if (mode === 'powers') return nationColor(owner);
      if (playerId && isAtWar(world, playerId, owner)) return colors.destructive;
      if (playerId && areAllied(world, playerId, owner)) return colors.landAlly;
      if (owner !== territory.originalOwnerId) return nationColor(owner);
      return colors.land;
    },
    [colors, palette, mode, selectedId, world],
  );
}

export function MapModes({ mode, onChange }: { mode: MapMode; onChange: (mode: MapMode) => void }) {
  return (
    <View style={ui.wrap}>
      <Chip label="سياسي" active={mode === 'political'} onPress={() => onChange('political')} />
      <Chip label="القوى" active={mode === 'powers'} onPress={() => onChange('powers')} />
      <Chip label="التضاريس" active={mode === 'terrain'} onPress={() => onChange('terrain')} />
    </View>
  );
}

type Props = {
  campaign: Campaign;
  world: World;
  selectedId: string;
  onSelect: (id: string) => void;
  mode: MapMode;
  onMode: (mode: MapMode) => void;
  onAttack: (territoryId: string) => void;
  onTrade: (nationId: string) => void;
};

export function MapTab({ campaign, world, selectedId, onSelect, mode, onMode, onAttack, onTrade }: Props) {
  const colors = useColors();
  const playerId = world.playerId!;
  const fillFor = useTerritoryFill(world, mode, selectedId);
  const territory = world.territories[selectedId];
  const ownerId = territory?.ownerId;
  const owner = ownerId ? world.nations[ownerId] : undefined;
  const terrain = terrainOf(selectedId);
  const mine = ownerId === playerId;
  const allied = !mine && !!ownerId && areAllied(world, playerId, ownerId);
  const atWar = !!ownerId && isAtWar(world, playerId, ownerId);
  const relation = ownerId ? getRelation(world, playerId, ownerId) : 0;
  const country = COUNTRY_BY_ID.get(selectedId);
  const enemies = enemiesOf(world, playerId);
  const [focus, setFocus] = useState<'front' | 'world'>(enemies.length ? 'front' : 'world');
  const viewBox = useMemo(() => {
    if (focus === 'world') return undefined;
    const ids = Object.values(world.territories)
      .filter((t) => t.ownerId === playerId || enemies.includes(t.ownerId))
      .map((t) => t.id);
    return focusViewBox([...ids, selectedId]);
  }, [focus, world, playerId, enemies.join(','), selectedId]);
  const zoom = viewBox ? Number(viewBox.split(' ')[2]) / 1000 : 1;
  const atWarAnywhere = enemies.length > 0;
  useEffect(() => {
    if (atWarAnywhere) setFocus('front');
  }, [atWarAnywhere]);

  return (
    <View style={ui.gap}>
      <View style={[styles.modesRow, { justifyContent: 'space-between' }]}>
        <MapModes mode={mode} onChange={onMode} />
        <View style={ui.wrap}>
          <Chip label="تكبير الجبهة" active={focus === 'front'} onPress={() => setFocus('front')} />
          <Chip label="العالم" active={focus === 'world'} onPress={() => setFocus('world')} />
        </View>
      </View>
      <Card style={styles.mapCard}>
        <WorldMap
          mode={mode === 'terrain' ? 'terrain' : 'political'}
          selectedId={selectedId}
          playerId={playerId}
          heldIds={[]}
          allyIds={[]}
          hasCampaign
          onSelect={(c: Country) => onSelect(c.id)}
          fillFor={fillFor}
          overlay={<BattleOverlay world={world} zoom={zoom} />}
          viewBox={viewBox}
        />
        <View style={ui.wrap}>
          <Legend color={colors.landPlayer} label="أراضيك" />
          <Legend color={colors.landAlly} label="حلفاء" />
          <Legend color={colors.destructive} label="في حرب معك" />
          <Legend color={colors.landSelected} label="المحدد" />
          <Legend color="#FF8A3D" label="منطقة متنازع عليها · نسبة السيطرة" />
        </View>
      </Card>

      {territory && owner ? (
        <Card>
          <View style={ui.row}>
            <View style={[styles.mark, { backgroundColor: mine ? colors.primary : colors.accent }]}>
              <Ionicons name={mine ? 'flag' : 'location-outline'} size={16} color={mine ? colors.primaryForeground : colors.accentForeground} />
            </View>
            <View style={ui.flex}>
              <Text style={[ui.strong, { color: colors.foreground, fontSize: 16 }]}>{territory.name}</Text>
              <Text style={[ui.small, { color: colors.mutedForeground }]}>
                {country?.nameEn.toUpperCase()}
                {territory.ownerId !== territory.originalOwnerId ? ` · تحت سيطرة ${owner.name}` : ''}
              </Text>
            </View>
          </View>
          <View style={ui.wrap}>
            {mine ? <Pill label="تحت سيطرتك" color={colors.primary} /> : null}
            {allied ? <Pill label="حليف" color={colors.success} /> : null}
            {atWar ? <Pill label="في حرب معك" color={colors.destructive} /> : null}
            <Pill label={terrain.label} color={colors.warning} />
            {terrain.river ? <Pill label={`نهر ${terrain.river}`} color={colors.accentForeground} /> : null}
            {alliancesOf(world, owner.id)
              .filter((a) => a.kind === 'bloc')
              .map((a) => (
                <Pill key={a.id} label={a.name} color={colors.mutedForeground} />
              ))}
          </View>
          <Line label="الدولة الحاكمة" value={owner.name} />
          <Line label="ناتج الإقليم" value={money(territory.gdp)} />
          <Line label="السكان" value={`${count(territory.population * 1e6)} نسمة`} />
          {!mine ? (
            <>
              <Line label={`اقتصاد ${owner.name}`} value={money(nationGdp(world, owner.id))} />
              <Line label="القوة العسكرية" value={power(militaryPower(world, owner.id))} />
              <Line label="العلاقات معك" value={`${Math.round(relation)} · ${relationLabel(relation)}`} tone={relation >= 25 ? colors.success : relation <= -25 ? colors.destructive : undefined} />
            </>
          ) : null}
          <Line label="دفاع التضاريس" value={`+${terrain.defense}٪${terrain.river ? ' · عبور نهر' : ''}`} />
          <View style={styles.control}>
            <Text style={[ui.small, { color: colors.mutedForeground }]}>
              سيطرة الحكومة على الإقليم {percent(territory.control / 100, 0)}
            </Text>
            <ProgressBar value={territory.control / 100} color={territory.control < 50 ? colors.destructive : colors.success} />
          </View>

          {!mine ? (
            <View style={ui.gap}>
              {!allied ? (
                <Button
                  label={atWar ? 'هجوم جديد' : 'تجهيز هجوم'}
                  icon="flash-outline"
                  tone="danger"
                  onPress={() => onAttack(selectedId)}
                />
              ) : null}
              <View style={ui.wrap}>
                {atWar ? (
                  <Button compact tone="success" icon="leaf-outline" label="عرض سلام" onPress={() => campaign.apply(proposePeace(world, playerId, owner.id))} />
                ) : null}
                {!allied && !atWar ? (
                  <Button compact tone="success" icon="people-outline" label="تحالف دفاعي" onPress={() => campaign.apply(proposeAlliance(world, playerId, owner.id))} />
                ) : null}
                {!atWar ? (
                  <Button
                    compact
                    tone="secondary"
                    icon="chatbubbles-outline"
                    label={`بعثة دبلوماسية · ${money(diplomacyCost(world, playerId))}`}
                    onPress={() => campaign.apply(improveRelations(world, playerId, owner.id))}
                  />
                ) : null}
                {!atWar && !world.nations[playerId].intelPartners.includes(owner.id) ? (
                  <Button compact tone="secondary" icon="eye-outline" label="تبادل معلومات" onPress={() => campaign.apply(signIntelPact(world, playerId, owner.id))} />
                ) : null}
                {!atWar ? (
                  <Button compact tone="secondary" icon="cart-outline" label="شراء أسلحة" onPress={() => onTrade(owner.id)} />
                ) : null}
              </View>
            </View>
          ) : null}
        </Card>
      ) : null}
    </View>
  );
}

function Legend({ color, label }: { color: string; label: string }) {
  const colors = useColors();
  return (
    <View style={styles.legend}>
      <View style={[styles.legendDot, { backgroundColor: color }]} />
      <Text style={[ui.small, { color: colors.mutedForeground }]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  modesRow: { flexDirection: 'row-reverse' },
  mapCard: { padding: 8 },
  mark: { width: 34, height: 34, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  control: { gap: 5, marginTop: 2 },
  legend: { flexDirection: 'row-reverse', alignItems: 'center', gap: 4 },
  legendDot: { width: 7, height: 7, borderRadius: 3 },
});
