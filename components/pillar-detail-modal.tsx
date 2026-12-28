/**
 * A focused, scrollable reading view for one pillar. The close control stays in reach
 * while reading. A fuller analysis is only valid for a scored pillar. Earlier reports
 * may have concise feedback only. Drill and flag sections follow the returned arrays.
 */
import { Modal, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { SquareIconButton } from '@/components/ui/square-icon-button';
import { CloseIcon } from '@/components/ui/v23-icons';
import { Copy } from '@/constants/copy';
import { ScoreBandLabel } from '@/constants/theme';
import { Ink, Layout, Space, Type } from '@/constants/v23-theme';
import { useReducedMotion } from '@/hooks/use-reduced-motion';
import { notAssessedCopy, pillarLabel, pillarLetter, safetyNote } from '@/lib/pace-readout';
import type { PacePillarId, PacePillarResult } from '@shared/pace';

type Props = {
  visible: boolean;
  onDismiss: () => void;
  pillarId: PacePillarId;
  pillar: PacePillarResult;
};

export function PillarDetailModal({ visible, onDismiss, pillarId, pillar }: Props) {
  const insets = useSafeAreaInsets();
  const reduceMotion = useReducedMotion();
  const label = pillarLabel(pillarId);
  const assessed = pillar.score !== null && pillar.band !== null;
  const hasAnalysis = typeof pillar.analysis === 'string' && pillar.analysis.trim().length > 0;
  const detailAnalysis = assessed && hasAnalysis ? pillar.analysis : pillar.feedback;
  const note = safetyNote(pillar);
  const copy = Copy.result.pillar;

  return (
    <Modal
      visible={visible}
      animationType={reduceMotion ? 'none' : 'slide'}
      onRequestClose={onDismiss}
      testID={`pillar-detail-modal-${pillarId}`}>
      <View
        style={[styles.screen, { paddingTop: Math.max(insets.top, Space.lg) }]}
        accessibilityViewIsModal
        onAccessibilityEscape={onDismiss}>
        <View style={styles.header}>
          <View
            testID={`pillar-detail-heading-${pillarId}`}
            accessible
            accessibilityLabel={label}
            accessibilityRole="header"
            style={styles.heading}>
            <Text style={styles.letter}>{pillarLetter(pillarId)}</Text>
            <Text style={styles.title}>{label}</Text>
          </View>
          <SquareIconButton
            testID={`pillar-detail-close-${pillarId}`}
            accessibilityLabel={copy.detail.close}
            onPress={onDismiss}
            bleed="right">
            <CloseIcon />
          </SquareIconButton>
        </View>
        <ScrollView
          contentContainerStyle={[styles.content, { paddingBottom: Math.max(insets.bottom, Space.xxl) }]}>
          <View testID={`pillar-detail-card-${pillarId}`} style={styles.report}>
            {pillar.score !== null && pillar.band !== null ? (
              <View style={styles.scoreRow}>
                <Text testID={`pillar-detail-score-${pillarId}`} style={[Type.scoreMd, styles.ink]}>
                  {pillar.score}
                </Text>
                <Text style={[Type.mono, styles.ink2]}>{Copy.result.overall.scale}</Text>
                <Text testID={`pillar-detail-band-${pillarId}`} style={styles.band}>
                  {ScoreBandLabel[pillar.band]}
                </Text>
              </View>
            ) : (
              <Text testID={`pillar-detail-not-assessed-${pillarId}`} style={[Type.h2, styles.ink]}>
                {notAssessedCopy(pillar.notAssessedReason)}
              </Text>
            )}

            {note && (
              <View
                testID={`pillar-detail-safety-${pillarId}`}
                style={styles.safetyBlock}
                accessible
                accessibilityRole="alert"
                accessibilityLabel={`${copy.safetyLabel}. ${note}`}>
                <Text style={[Type.label, styles.danger]}>{copy.safetyLabel}</Text>
                <Text testID={`pillar-detail-safety-note-${pillarId}`} style={[Type.body, styles.ink]}>
                  {note}
                </Text>
              </View>
            )}

            {detailAnalysis ? (
              <View style={styles.block}>
                <Text style={styles.eyebrow} accessibilityRole="header">
                  {assessed ? copy.detail.observation : copy.detail.limitation}
                </Text>
                <Text testID={`pillar-detail-analysis-${pillarId}`} style={[Type.body, styles.ink]}>
                  {detailAnalysis}
                </Text>
              </View>
            ) : null}

            {pillar.flags.length > 0 && (
              <View style={styles.section} testID={`pillar-detail-flags-${pillarId}`}>
                <Text style={styles.eyebrow} accessibilityRole="header">{copy.flagsLabel}</Text>
                {pillar.flags.map((flag, index) => (
                  <View key={index} style={styles.listItem}>
                    <Text style={[Type.h2, styles.ink]}>{flag.pattern}</Text>
                    <Text style={[Type.body, styles.ink2]}>{flag.detail}</Text>
                  </View>
                ))}
              </View>
            )}

            {pillar.drills.length > 0 && (
              <View style={[styles.section, styles.drills]} testID={`pillar-detail-drills-${pillarId}`}>
                <Text style={[styles.eyebrow, styles.signal]} accessibilityRole="header">{copy.drillsLabel}</Text>
                {pillar.drills.map((drill, index) => (
                  <View key={index} style={styles.listItem}>
                    <Text style={[Type.h1, styles.ink]}>{drill.name}</Text>
                    <Text style={[Type.body, styles.ink]}>{drill.instructions}</Text>
                  </View>
                ))}
              </View>
            )}
          </View>
        </ScrollView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Ink.bg },
  header: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: Space.md,
    paddingHorizontal: Layout.gutter,
    paddingBottom: Space.sm,
    borderBottomWidth: Layout.hairline,
    borderBottomColor: Ink.line,
  },
  heading: { alignItems: 'center', flex: 1, flexDirection: 'row', gap: Space.md },
  letter: { ...Type.mono, color: Ink.signal },
  title: { ...Type.displaySm, color: Ink.ink, flexShrink: 1 },
  content: { paddingHorizontal: Layout.gutter, paddingTop: Space.xl },
  report: { gap: Space.xl },
  scoreRow: {
    alignItems: 'baseline',
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Space.sm,
  },
  band: { ...Type.h2, color: Ink.ink, marginLeft: 'auto' },
  ink: { color: Ink.ink },
  ink2: { color: Ink.ink2 },
  signal: { color: Ink.signal },
  danger: { color: Ink.danger },
  safetyBlock: {
    gap: Space.xs,
    paddingLeft: Space.md,
    borderLeftColor: Ink.danger,
    borderLeftWidth: Layout.scoreBar,
  },
  block: { gap: Space.md },
  eyebrow: { ...Type.eyebrow, color: Ink.ink2 },
  section: {
    gap: Space.lg,
    paddingTop: Space.xl,
    borderTopWidth: Layout.hairline,
    borderTopColor: Ink.line,
  },
  listItem: { gap: Space.sm },
  drills: {
    marginHorizontal: -Layout.gutter,
    paddingHorizontal: Layout.gutter,
    paddingBottom: Space.xl,
    backgroundColor: Ink.bgRaised,
    borderTopColor: Ink.signal,
  },
});
