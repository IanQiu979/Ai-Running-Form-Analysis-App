/** The newest delivered read, presented as a single route back to that report. The still is a
 *  preview of the submission. Findings come straight from the same selector as the full readout. */
import { ActivityIndicator, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import { FramePreview } from '@/components/history/frame-preview';
import { reportFocus } from '@/components/report-focus';
import { ArrowRightIcon } from '@/components/ui/v23-icons';
import { Copy } from '@/constants/copy';
import { ScoreBandLabel } from '@/constants/theme';
import { Ink, Layout, Space, Type } from '@/constants/v23-theme';
import { formatHistoryDate, formatHistoryItemA11yLabel, type HistoryListItem } from '@/lib/history';
import { countAssessedPillars, pillarA11yLabel, pillarLabel, pillarLetter } from '@/lib/pace-readout';
import { useSession } from '@/lib/session-provider';
import { PACE_PILLARS } from '@shared/pace';

export type RecentAnalysisState =
  | { status: 'loading' }
  | { status: 'empty' }
  | { status: 'unavailable' }
  | { status: 'ready'; item: HistoryListItem };

export function RecentAnalysis({
  state,
  onOpen,
}: {
  state: RecentAnalysisState;
  onOpen: (item: HistoryListItem) => void;
}) {
  if (state.status === 'loading') {
    return (
      <View style={styles.message}>
        <ActivityIndicator color={Ink.ink2} accessibilityLabel={Copy.history.loading} testID="home-recent-loading" />
      </View>
    );
  }
  if (state.status === 'unavailable') {
    return (
      <View style={styles.message} testID="home-recent-unavailable">
        <Text style={styles.note} accessibilityLiveRegion="polite">{Copy.history.latestUnavailable}</Text>
      </View>
    );
  }
  if (state.status === 'empty') {
    return (
      <View style={styles.message}>
        <Text style={styles.emptyTitle} testID="home-hero-line">{Copy.home.empty.caption}</Text>
        <Text style={styles.note}>{Copy.home.empty.body}</Text>
      </View>
    );
  }

  return <RecentReport key={state.item.id} item={state.item} onOpen={onOpen} />;
}

function RecentReport({ item, onOpen }: { item: HistoryListItem; onOpen: (item: HistoryListItem) => void }) {
  const { session } = useSession();
  const { width, fontScale } = useWindowDimensions();
  const { result } = item.outcome;
  const { overall, pillars } = result;
  const isPartial = countAssessedPillars(result) < PACE_PILLARS.length;
  const finding = reportFocus(result);
  const findingLabel = finding?.safety
    ? Copy.result.pillar.safetyLabel
    : finding && pillarLabel(finding.id);
  const date = formatHistoryDate(item.createdAt);
  const stacked = width / fontScale < Layout.canvas.width - Layout.gutter * 2;
  const spoken = [
    formatHistoryItemA11yLabel(item, date),
    isPartial && Copy.result.partial.banner.title,
    finding && `${findingLabel}. ${finding.text}`,
    ...PACE_PILLARS.map((id) => pillarA11yLabel(pillarLabel(id), pillars[id])),
  ].filter(Boolean).join(' ');

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={spoken}
      accessibilityHint={Copy.history.openHint}
      onPress={() => onOpen(item)}
      style={({ pressed }) => [styles.report, pressed && styles.pressed]}
      testID="home-recent">
      <View style={styles.header}>
        <Text style={styles.eyebrow}>{Copy.history.latest}</Text>
        <Text style={styles.date}>{date}</Text>
        <ArrowRightIcon color={Ink.ink} />
      </View>

      <View style={[styles.lead, stacked && styles.stacked]}>
        {item.mediaPaths.length > 0 && (
          <FramePreview
            item={item}
            owner={session?.user.id}
            style={stacked ? styles.wide : styles.portrait}
            testID="home-recent-frame"
          />
        )}
        <View style={styles.readout}>
          <Text style={styles.label}>{Copy.result.overall.label}</Text>
          {overall.score !== null && overall.band !== null ? (
            <>
              <Text testID="home-recent-score" style={styles.score}>{overall.score}</Text>
              <Text style={styles.band}>{ScoreBandLabel[overall.band]}</Text>
            </>
          ) : (
            <Text style={styles.note}>{Copy.result.pillar.notAssessed.generic}</Text>
          )}
          {isPartial && <Text style={styles.note}>{Copy.result.partial.banner.title}</Text>}
        </View>
      </View>

      {finding && (
        <View style={styles.finding}>
          <Text style={[styles.eyebrow, finding.safety && styles.danger]}>{findingLabel}</Text>
          <Text style={styles.feedback}>{finding.text}</Text>
        </View>
      )}

      <View style={styles.pillars}>
        {PACE_PILLARS.map((id) => (
          <View key={id} style={styles.cell}>
            <Text style={styles.label}>{pillarLetter(id)}</Text>
            <Text style={styles.pillarScore} testID={`home-recent-pillar-${id}`}>
              {pillars[id].score ?? '—'}
            </Text>
          </View>
        ))}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  message: {
    borderTopWidth: Layout.hairline,
    borderColor: Ink.line,
    paddingVertical: Space.lg,
    gap: Space.sm,
  },
  emptyTitle: { ...Type.h2, color: Ink.ink },
  note: { ...Type.bodySm, color: Ink.ink2 },
  report: { alignSelf: 'stretch', gap: Space.lg },
  pressed: { opacity: 0.6 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: Space.md,
    paddingTop: Space.lg,
    borderTopWidth: Layout.hairline,
    borderColor: Ink.line,
  },
  date: { ...Type.monoValue, color: Ink.ink2, marginLeft: 'auto' },
  eyebrow: { ...Type.eyebrow, color: Ink.signal },
  lead: { flexDirection: 'row', alignItems: 'center', gap: Space.xl },
  stacked: { flexDirection: 'column', alignItems: 'stretch', gap: Space.md },
  portrait: { width: '48%', aspectRatio: 4 / 5 },
  wide: { width: '100%', height: Layout.loading.viewer.video },
  readout: { flexShrink: 1, gap: Space.xs },
  label: { ...Type.label, color: Ink.ink2 },
  score: { ...Type.scoreMd, color: Ink.ink },
  band: { ...Type.h2, color: Ink.ink },
  finding: { gap: Space.xs },
  feedback: { ...Type.lead, color: Ink.ink },
  danger: { color: Ink.danger },
  pillars: {
    borderTopWidth: Layout.hairline,
    borderColor: Ink.line,
    paddingTop: Space.md,
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    gap: Space.sm,
  },
  cell: { flexDirection: 'row', alignItems: 'center', gap: Space.sm },
  pillarScore: { ...Type.metricSm, color: Ink.ink },
});
