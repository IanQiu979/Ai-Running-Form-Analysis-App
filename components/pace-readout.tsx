/**
 * Editorial PACE report. Never infer an observation, band or score. A null result gets
 * its reason and a broken rule, and a certified safety notice keeps its own alert node
 * ahead of the coaching. The server supplies all drill and flag content.
 */
import { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';

import { PillarDetailModal } from '@/components/pillar-detail-modal';
import { reportFocus } from '@/components/report-focus';
import { ArrowRightIcon } from '@/components/ui/v23-icons';
import { Copy } from '@/constants/copy';
import { ScoreBandLabel } from '@/constants/theme';
import { Ink, Layout, Motion, Space, Type } from '@/constants/v23-theme';
import { useReducedMotion } from '@/hooks/use-reduced-motion';
import {
  isRevealTriggered,
  notAssessedCopy,
  overallA11yLabel,
  pillarA11yLabel,
  pillarDetailA11yLabel,
  pillarLabel,
  pillarLetter,
  safetyNote,
} from '@/lib/pace-readout';
import { PACE_PILLARS, type PacePillarId, type PacePillarResult, type PaceResult } from '@shared/pace';

type Props = {
  result: PaceResult;
  /** Only a fresh analysis animates the pillar fills. */
  firstReveal?: boolean;
  revealReady?: boolean;
};

export function PaceReadout({ result, firstReveal = false, revealReady = true }: Props) {
  const { width, fontScale } = useWindowDimensions();
  const reduceMotion = useReducedMotion();
  const animate = firstReveal && !reduceMotion;
  const [hasLaidOut, setHasLaidOut] = useState(false);
  const handleFirstLayout = useCallback(() => setHasLaidOut(true), []);
  const revealed = isRevealTriggered(hasLaidOut, revealReady);
  const [detail, setDetail] = useState<PacePillarId | null>(null);

  const { overall } = result;
  const focus = reportFocus(result);
  const stacked = width / fontScale < Layout.canvas.width - Layout.gutter * 2;
  const showColumns = !!focus && !stacked && !focus.safety;

  return (
    <View testID="pace-readout" style={styles.readout} onLayout={animate ? handleFirstLayout : undefined}>
      <View style={[styles.summary, showColumns && styles.columns]}>
        <View
          style={styles.overall}
          accessible
          accessibilityRole="header"
          accessibilityLabel={overallA11yLabel(overall)}>
          <Text style={styles.eyebrow}>{Copy.result.overall.label}</Text>
          {overall.score !== null && overall.band !== null ? (
            <>
              <Text
                testID="overall-score"
                style={[Type.score, styles.ink]}
                adjustsFontSizeToFit
                numberOfLines={1}>
                {overall.score}
              </Text>
              <Text testID="overall-band" style={[Type.bodySmSemi, styles.ink]}>
                {ScoreBandLabel[overall.band]}
              </Text>
            </>
          ) : (
            <Text testID="overall-not-assessed" style={[Type.h2, styles.ink]}>
              {Copy.result.pillar.notAssessed.generic}
            </Text>
          )}
        </View>

        {focus && (
          <Pressable
            onPress={() => setDetail(focus.id)}
            testID="report-focus"
            accessibilityRole="button"
            accessibilityHint={Copy.result.pillar.detail.a11yHint}
            style={({ pressed }) => [
              styles.feature,
              showColumns && styles.featureColumn,
              pressed && styles.pressed,
            ]}>
            <View style={styles.focusLabel}>
              <Text style={[styles.eyebrow, focus.safety ? styles.danger : styles.signal]}>
                {focus.safety ? Copy.result.pillar.safetyLabel : Copy.result.focus}
              </Text>
              <ArrowRightIcon color={focus.safety ? Ink.ink : Ink.signal} />
            </View>
            <Text style={[Type.h1, styles.ink]}>{pillarLabel(focus.id)}</Text>
            <Text testID="report-focus-text" style={[Type.lead, styles.ink]}>{focus.text}</Text>
          </Pressable>
        )}
      </View>

      <Text accessibilityRole="header" style={styles.breakdown}>{Copy.result.breakdown}</Text>
      {PACE_PILLARS.map((id, index) => (
        <PillarRow
          key={id}
          pillarId={id}
          pillar={result.pillars[id]}
          animate={animate}
          index={index}
          triggered={revealed}
          stacked={stacked}
          onOpen={() => setDetail(id)}
        />
      ))}

      {detail && (
        <PillarDetailModal
          visible
          onDismiss={() => setDetail(null)}
          pillarId={detail}
          pillar={result.pillars[detail]}
        />
      )}
    </View>
  );
}

function PillarRow({
  pillarId,
  pillar,
  animate,
  index,
  triggered,
  stacked,
  onOpen,
}: {
  pillarId: PacePillarId;
  pillar: PacePillarResult;
  animate: boolean;
  index: number;
  triggered: boolean;
  stacked: boolean;
  onOpen: () => void;
}) {
  const label = pillarLabel(pillarId);
  const scored = pillar.score !== null && pillar.band !== null ? { score: pillar.score, band: pillar.band } : null;
  const hasScore = scored !== null;
  const note = safetyNote(pillar);

  // Layout width is always the actual score. Only the transform moves, once on first reveal.
  const fillScale = useSharedValue(animate ? 0 : 1);
  useEffect(() => {
    if (!animate) {
      fillScale.value = 1;
      return;
    }
    if (!triggered || !hasScore) return;
    fillScale.value = withDelay(
      index * Motion.stagger.item,
      withTiming(1, {
        duration: Motion.duration.rise,
        easing: Easing.bezier(...Motion.curve.move),
      })
    );
  }, [animate, triggered, index, fillScale, hasScore]);
  const fillStyle = useAnimatedStyle(() => ({
    transform: [{ scaleX: fillScale.value }],
  }));

  return (
    <View testID={`pillar-row-${pillarId}`} style={styles.pillar}>
      {/* Group only the readout. VoiceOver must reach the advice, alerts and action separately. */}
      <View
        testID={`pillar-header-${pillarId}`}
        style={styles.header}
        accessible
        accessibilityRole="header"
        accessibilityLabel={pillarA11yLabel(label, pillar)}>
        <View style={styles.headerLine}>
          <Text style={styles.letter}>{pillarLetter(pillarId)}</Text>
          <Text style={[Type.h2, styles.name]}>{label}</Text>
          {scored && !stacked && (
            <Text testID={`pillar-band-${pillarId}`} style={[Type.monoCaption, styles.ink2]}>
              {ScoreBandLabel[scored.band]}
            </Text>
          )}
          {scored ? (
            <Text testID={`pillar-score-${pillarId}`} style={[Type.metric, styles.ink]}>
              {scored.score}
            </Text>
          ) : (
            <Text style={[Type.metric, styles.ink3]}>—</Text>
          )}
        </View>
        {scored ? (
          stacked && (
            <Text testID={`pillar-band-${pillarId}`} style={[Type.monoCaption, styles.ink2]}>
              {ScoreBandLabel[scored.band]}
            </Text>
          )
        ) : (
          <Text
            testID={`pillar-not-assessed-${pillarId}`}
            style={[Type.body, styles.ink]}
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants">
            {notAssessedCopy(pillar.notAssessedReason)}
          </Text>
        )}
      </View>

      {scored ? (
        <View testID={`pillar-bar-track-${pillarId}`} style={styles.barTrack}>
          <Animated.View
            testID={`pillar-bar-${pillarId}`}
            style={[styles.barFill, { width: `${scored.score}%` }, fillStyle]}
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
          />
        </View>
      ) : (
        <View testID={`pillar-bar-track-${pillarId}`} style={styles.barTrackNotAssessed} />
      )}

      {note && (
        <View
          testID={`pillar-safety-${pillarId}`}
          style={styles.safetyBlock}
          accessible
          accessibilityRole="alert"
          accessibilityLabel={`${Copy.result.pillar.safetyLabel}. ${note}`}>
          <Text style={[Type.label, styles.danger]}>{Copy.result.pillar.safetyLabel}</Text>
          <Text testID={`pillar-safety-note-${pillarId}`} style={[Type.body, styles.ink]}>
            {note}
          </Text>
        </View>
      )}

      {pillar.feedback ? (
        <Text testID={`pillar-feedback-${pillarId}`} style={[Type.body, styles.ink2]}>
          {pillar.feedback}
        </Text>
      ) : null}

      <Pressable
        testID={`pillar-detail-button-${pillarId}`}
        accessibilityRole="button"
        accessibilityLabel={pillarDetailA11yLabel(label)}
        accessibilityHint={Copy.result.pillar.detail.a11yHint}
        onPress={onOpen}
        style={({ pressed }) => [styles.details, pressed && styles.pressed]}>
        <Text style={styles.link}>
          {pillar.drills.length > 0 ? Copy.result.pillar.detail.withDrills : Copy.result.pillar.detail.read}
        </Text>
        <ArrowRightIcon color={Ink.ink} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  readout: { alignSelf: 'stretch' },
  ink: { color: Ink.ink },
  ink2: { color: Ink.ink2 },
  ink3: { color: Ink.ink3 },
  danger: { color: Ink.danger },
  signal: { color: Ink.signal },
  pressed: { opacity: Layout.loading.keptOpacity },
  summary: { gap: Space.xl },
  columns: { flexDirection: 'row', alignItems: 'flex-start' },
  overall: { gap: Space.xs },
  eyebrow: { ...Type.eyebrow, color: Ink.ink2, flexShrink: 1 },
  feature: { gap: Space.xs, minHeight: Layout.hitTarget },
  featureColumn: {
    flex: 1,
    borderLeftColor: Ink.line,
    borderLeftWidth: Layout.hairline,
    paddingLeft: Space.lg,
  },
  focusLabel: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Space.sm,
  },
  breakdown: {
    ...Type.displaySm,
    color: Ink.ink,
    marginTop: Layout.sectionGap,
    paddingBottom: Space.md,
  },
  pillar: {
    gap: Space.md,
    paddingTop: Space.xl,
    paddingBottom: Space.lg,
    borderTopWidth: Layout.hairline,
    borderColor: Ink.line,
  },
  header: { gap: Space.sm },
  headerLine: { flexDirection: 'row', alignItems: 'center', gap: Space.md },
  letter: { ...Type.mono, color: Ink.signal },
  name: { color: Ink.ink, flex: 1 },
  safetyBlock: {
    gap: Space.xs,
    paddingLeft: Space.md,
    borderLeftColor: Ink.danger,
    borderLeftWidth: Layout.scoreBar,
  },
  barTrack: { backgroundColor: Ink.line, height: Layout.scoreBar },
  barFill: { backgroundColor: Ink.ink, height: Layout.scoreBar, transformOrigin: 'left' },
  barTrackNotAssessed: {
    borderColor: Ink.line,
    borderStyle: 'dashed',
    borderTopWidth: Layout.scoreBar,
    height: 0,
  },
  details: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.sm,
    minHeight: Layout.hitTarget,
    marginTop: -Space.sm,
  },
  link: { ...Type.bodySmSemi, color: Ink.ink, flexShrink: 1 },
});
