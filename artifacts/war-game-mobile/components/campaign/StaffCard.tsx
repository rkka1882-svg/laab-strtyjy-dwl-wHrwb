import { memo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import {
  BRANCHES,
  BRANCH_LABELS,
  DOCTRINES,
  DOCTRINE_ORDER,
  DOCTRINE_RETRAIN,
  DRILL_CAP,
  DRILL_GAIN,
  RALLY_GAIN,
  corpsEdge,
  corpsView,
  doctrineOf,
  doctrineWait,
  drillBlocker,
  drillCost,
  moraleLabel,
  rallyCost,
  rallyWait,
  tr,
  xpRank,
  type Branch,
  type Doctrine,
  type World,
} from '@/engine';
import { useColors } from '@/hooks/useColors';
import type { Campaign } from '@/hooks/useCampaign';
import { money } from './format';
import { Button, Glyph, ProgressBar, ui, type GlyphName } from './ui';

const BRANCH_ICONS: Record<Branch, GlyphName> = { land: 'tank', air: 'airplane', sea: 'ferry' };

/**
 * هيئة الأركان: the state of the army at a glance — each branch's experience and morale and what
 * they do to its fighting strength — with the three levers the staff controls: manoeuvres,
 * soldiers' bonuses, and the national doctrine.
 */
export const StaffCard = memo(function StaffCard({ campaign, world }: { campaign: Campaign; world: World }) {
  const colors = useColors();
  const nation = world.nations[world.playerId!];
  const corps = corpsView(nation);
  const current = doctrineOf(nation);
  const [picked, setPicked] = useState<Doctrine | null>(null);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const doctrineLock = doctrineWait(world, nation);
  const bonusWait = rallyWait(world, nation);
  const bonusCost = rallyCost(world, nation);
  const shown = picked ?? current;
  const run = (result: { ok: boolean; message: string }) => setNote({ ok: result.ok, text: result.message });

  return (
    <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.primary }]}>
      <View style={[ui.row, { gap: 8 }]}>
        <Glyph name="star-four-points" size={18} color={colors.warning} />
        <View style={ui.flex}>
          <Text style={[ui.strong, { color: colors.foreground }]}>{tr('هيئة الأركان · حالة الجيش', 'General Staff · army condition')}</Text>
          <Text style={[ui.small, { color: colors.mutedForeground }]}>
            {tr('الخبرة والمعنويات تضاعف قوة كل سلاح أو تضعفها: جيش متمرس بمعنويات عالية يهزم ترسانة أكبر منه.',
              'Experience and morale multiply or sap every weapon: a seasoned army in high spirits beats a bigger arsenal.')}
          </Text>
        </View>
      </View>

      {BRANCHES.map((branch) => {
        const row = corps[branch];
        const edge = corpsEdge(row);
        const blocker = drillBlocker(world, nation, branch);
        const moraleTone = row.morale >= 65 ? colors.success : row.morale >= 45 ? colors.warning : colors.destructive;
        return (
          <View key={branch} style={[styles.branch, { backgroundColor: colors.secondary }]}>
            <View style={[ui.row, { gap: 8 }]}>
              <Glyph name={BRANCH_ICONS[branch]} size={18} color={colors.primary} />
              <Text style={[ui.strong, ui.flex, { color: colors.foreground }]} numberOfLines={1}>{BRANCH_LABELS[branch]}</Text>
              <Text style={[styles.edge, { color: edge >= 1 ? colors.success : colors.destructive }]}>×{edge.toFixed(2)}</Text>
            </View>
            <View style={styles.meter}>
              <Text style={[styles.meterLabel, { color: colors.mutedForeground }]} numberOfLines={1}>
                {tr('الخبرة', 'Experience')} · <Text style={{ color: colors.foreground, fontWeight: '800' }}>{xpRank(row.xp)} {Math.round(row.xp)}</Text>
              </Text>
              <ProgressBar value={row.xp / 100} color={colors.primary} marker={DRILL_CAP / 100} />
            </View>
            <View style={styles.meter}>
              <Text style={[styles.meterLabel, { color: colors.mutedForeground }]} numberOfLines={1}>
                {tr('المعنويات', 'Morale')} · <Text style={{ color: moraleTone, fontWeight: '800' }}>{moraleLabel(row.morale)} {Math.round(row.morale)}</Text>
              </Text>
              <ProgressBar value={row.morale / 100} color={moraleTone} />
            </View>
            <View style={[ui.row, { gap: 8 }]}>
              <Text style={[ui.small, ui.flex, { color: colors.mutedForeground }]} numberOfLines={2}>
                {blocker ?? tr(`مناورات: خبرة +${DRILL_GAIN} حتى ${DRILL_CAP}`, `Manoeuvres: experience +${DRILL_GAIN} up to ${DRILL_CAP}`)}
              </Text>
              <Button compact tone="secondary" icon="fitness-outline" label={tr(`مناورات · ${money(drillCost(nation, branch))}`, `Drill · ${money(drillCost(nation, branch))}`)}
                disabled={!!blocker} onPress={() => run(campaign.act('drillBranch', branch))} />
            </View>
          </View>
        );
      })}

      <View style={[ui.row, { gap: 8 }]}>
        <Text style={[ui.small, ui.flex, { color: colors.mutedForeground }]} numberOfLines={2}>
          {bonusWait > 0
            ? tr(`المكافآت التالية بعد ${bonusWait} أسبوع.`, `Next bonuses in ${bonusWait} weeks.`)
            : tr(`مكافآت وإجازات للجنود: المعنويات +${RALLY_GAIN} في كل الفروع.`, `Bonuses and leave: morale +${RALLY_GAIN} in every branch.`)}
        </Text>
        <Button compact tone="success" icon="medal-outline" label={tr(`مكافآت · ${money(bonusCost)}`, `Bonuses · ${money(bonusCost)}`)}
          disabled={bonusWait > 0 || nation.treasury < bonusCost} onPress={() => run(campaign.act('rallyTroops'))} />
      </View>

      <Text style={[ui.strong, { color: colors.foreground, marginTop: 2 }]}>{tr('العقيدة القتالية', 'Combat doctrine')}</Text>
      <View style={styles.doctrines}>
        {DOCTRINE_ORDER.map((key) => {
          const active = key === current;
          const chosen = key === shown;
          return (
            <Pressable key={key} onPress={() => setPicked(key === current ? null : key)}
              style={[styles.doctrine, {
                backgroundColor: active ? colors.primary : colors.secondary,
                borderColor: chosen ? colors.warning : active ? colors.primary : colors.border,
              }]}>
              <Text style={[styles.doctrineText, { color: active ? colors.primaryForeground : colors.foreground }]} numberOfLines={1}>
                {DOCTRINES[key].name}
              </Text>
            </Pressable>
          );
        })}
      </View>
      <Text style={[ui.small, { color: colors.foreground }]}>{DOCTRINES[shown].description}</Text>
      {picked && picked !== current ? (
        <Button tone="primary" icon="swap-horizontal"
          label={doctrineLock > 0
            ? tr(`الجيش يتأقلم مع عقيدته (${doctrineLock} أسبوع)`, `Army still adapting (${doctrineLock} wk)`)
            : tr(`اعتمد «${DOCTRINES[picked].name}» · الخبرة −${DOCTRINE_RETRAIN}`, `Adopt "${DOCTRINES[picked].name}" · experience −${DOCTRINE_RETRAIN}`)}
          disabled={doctrineLock > 0}
          onPress={() => {
            run(campaign.act('setDoctrine', picked));
            setPicked(null);
          }} />
      ) : null}
      {note ? (
        <Text style={[ui.small, { color: note.ok ? colors.success : colors.destructive, fontWeight: '700' }]} numberOfLines={3}>{note.text}</Text>
      ) : null}
    </View>
  );
});

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: 14, padding: 11, gap: 8 },
  branch: { borderRadius: 11, padding: 9, gap: 6 },
  edge: { fontSize: 15, fontWeight: '800' },
  meter: { gap: 3 },
  meterLabel: { fontSize: 10 },
  doctrines: { flexDirection: 'row', flexWrap: 'wrap', gap: 5 },
  doctrine: { borderWidth: 1, borderRadius: 9, paddingHorizontal: 9, paddingVertical: 6 },
  doctrineText: { fontSize: 11, fontWeight: '800' },
});
