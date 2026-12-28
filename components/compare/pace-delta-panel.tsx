/** Chronologically ordered deltas. Keep both real scores visible alongside the change,
 *  including the available side of a partial read. Never infer a missing score or delta. */
import { useMemo } from 'react';
import { StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import { Copy } from '@/constants/copy';
import { Ink, Layout, Space, Type } from '@/constants/v23-theme';
import { computePaceDeltas, formatPillarDelta, pillarDeltaA11yLabel } from '@/lib/compare';
import { pillarLabel } from '@/lib/pace-readout';
import { PACE_PILLARS, type PaceResult } from '@shared/pace';

export type PaceDeltaPanelProps = {
  from: PaceResult;
  to: PaceResult;
  testID?: string;
};

export function PaceDeltaPanel({ from, to, testID }: PaceDeltaPanelProps) {
  const deltas = useMemo(() => computePaceDeltas(from, to), [from, to]);
  const { width, fontScale } = useWindowDimensions();
  const stacked = (width - Layout.gutter * 2) / fontScale < Layout.canvas.width - Layout.gutter * 3;

  return (
    <View testID={testID}>
      {!stacked && (
        <View style={styles.line} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <Text style={[styles.heading, styles.name]}>{Copy.compare.pillar}</Text>
          <Text style={[styles.heading, styles.score]}>{Copy.compare.earlier}</Text>
          <Text style={[styles.heading, styles.score]}>{Copy.compare.later}</Text>
          <Text style={[styles.heading, styles.change]}>{Copy.compare.change}</Text>
        </View>
      )}

      {PACE_PILLARS.map((id) => {
        const label = pillarLabel(id);
        const delta = deltas[id];
        const earlier = from.pillars[id].score;
        const later = to.pillars[id].score;
        // The table has a dedicated name column. Keep the app's own sign and wording.
        const change = formatPillarDelta('', delta).trim();
        return (
          <View
            key={id}
            testID={`compare-delta-row-${id}`}
            style={styles.row}
            accessible
            accessibilityLabel={pillarDeltaA11yLabel(label, delta)}>
            <View style={stacked ? styles.stacked : styles.line}>
              <Text style={[styles.label, !stacked && styles.name]}>{label}</Text>
              {stacked ? (
                <View style={styles.stackScores}>
                  <Text style={styles.reading}>{Copy.compare.earlier}  {earlier ?? '—'}</Text>
                  <Text style={styles.reading}>{Copy.compare.later}  {later ?? '—'}</Text>
                </View>
              ) : (
                <>
                  <Text style={[styles.value, styles.score]}>{earlier ?? '—'}</Text>
                  <Text style={[styles.value, styles.score]}>{later ?? '—'}</Text>
                </>
              )}
              {delta.kind === 'delta' ? (
                <Text
                  testID={`compare-change-${id}`}
                  style={[delta.delta === 0 ? styles.note : styles.delta, !stacked && styles.change]}>
                  {change}
                </Text>
              ) : !stacked ? (
                <Text style={[styles.value, styles.change]}>—</Text>
              ) : null}
            </View>
            {delta.kind === 'notAssessed' && <Text style={styles.note}>{change}</Text>}
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { borderBottomWidth: Layout.hairline, borderColor: Ink.line, paddingVertical: Space.md, gap: Space.xs },
  line: { flexDirection: 'row', gap: Space.xs, alignItems: 'center' },
  stacked: { gap: Space.sm },
  stackScores: { flexDirection: 'row', gap: Space.md, flexWrap: 'wrap' },
  heading: { ...Type.monoCaption, color: Ink.ink2 },
  label: { ...Type.bodySmSemi, color: Ink.ink },
  name: { flex: 1.6 },
  score: { flex: 1, textAlign: 'right' },
  change: { flex: 1.35, textAlign: 'right' },
  value: { ...Type.monoClock, color: Ink.ink },
  reading: { ...Type.bodySm, color: Ink.ink2 },
  delta: { ...Type.metricSm, color: Ink.ink },
  note: { ...Type.note, color: Ink.ink2 },
});
