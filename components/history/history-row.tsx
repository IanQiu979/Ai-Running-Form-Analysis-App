/** Up to three real frames per report. Missing objects keep their own place in the sequence.
 *  The deletion control is always a separate, labelled target. */
import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { usePreviewFrames } from '@/components/history/frame-preview';
import { PrivateFrameImage } from '@/components/private-frame-image';
import { ArrowRightIcon } from '@/components/ui/v23-icons';
import { Copy } from '@/constants/copy';
import { ScoreBandLabel } from '@/constants/theme';
import { Ink, Layout, Motion, Space, Type } from '@/constants/v23-theme';
import { useReducedMotion } from '@/hooks/use-reduced-motion';
import {
  formatHistoryDate,
  formatHistoryItemA11yLabel,
  formatHistoryItemDeleteA11yLabel,
  type HistoryListItem,
} from '@/lib/history';
import { countAssessedPillars } from '@/lib/pace-readout';
import { isSignedPrivateFrameUrl } from '@/lib/private-frame-image';
import { PACE_PILLARS } from '@shared/pace';

const HISTORY_PREVIEW_CAP = 3;

type RowProps = {
  item: HistoryListItem;
  isDeleting: boolean;
  onPress: () => void;
  onDelete: () => void;
};

/** Let FlatList bound signing and media lifetime to the mounted rows. A removed row drops
 *  its signed links immediately, and a late response cannot resurrect a deleted preview. */
export function ArchiveRow({ owner, ...row }: RowProps & { owner?: string }) {
  const urls = usePreviewFrames(row.item, owner, HISTORY_PREVIEW_CAP);
  return <HistoryRow {...row} thumbnailUris={urls ?? []} />;
}

export function HistoryRow({
  item,
  thumbnailUris,
  isDeleting,
  onPress,
  onDelete,
}: RowProps & { thumbnailUris: (string | null)[] }) {
  const dateLabel = formatHistoryDate(item.createdAt);
  const { overall } = item.outcome.result;
  const partial = countAssessedPillars(item.outcome.result) < PACE_PILLARS.length;
  const count = Math.min(item.mediaPaths.length, HISTORY_PREVIEW_CAP);
  const [failed, setFailed] = useState<string[]>([]);
  const reduceMotion = useReducedMotion();
  const label = [formatHistoryItemA11yLabel(item, dateLabel), Copy.history.media[item.mediaType],
    partial && Copy.result.partial.banner.title].filter(Boolean).join(' ');

  return (
    <View style={styles.row} testID={`history-row-${item.id}`}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityHint={Copy.history.openHint}
        onPress={onPress}
        style={({ pressed }) => [styles.open, pressed && styles.pressed]}>
        <View style={styles.header}>
          <Text style={styles.date}>{dateLabel}</Text>
          <View style={styles.kind}>
            <Text style={styles.medium}>{Copy.history.media[item.mediaType]}</Text>
            <ArrowRightIcon color={Ink.signal} />
          </View>
        </View>

        {count > 0 && (
          <View style={styles.strip} testID={`history-frame-strip-${item.id}`}>
            {Array.from({ length: count }, (_, index) => {
              const uri = thumbnailUris[index];
              return isSignedPrivateFrameUrl(uri) && !failed.includes(uri) ? (
                <PrivateFrameImage
                  key={index}
                  uri={uri}
                  style={styles.frame}
                  contentFit="contain"
                  accessible={false}
                  transition={reduceMotion ? 0 : Motion.duration.page}
                  onError={() => setFailed((current) => [...current, uri])}
                  testID={`history-frame-${item.id}-${index}`}
                />
              ) : (
                <View key={index} style={styles.frame} testID={`history-frame-placeholder-${item.id}-${index}`}>
                  <Text style={styles.medium}>—</Text>
                </View>
              );
            })}
          </View>
        )}
      </Pressable>
      <View style={styles.actions}>
        <Pressable
          accessible={false}
          importantForAccessibility="no"
          onPress={onPress}
          style={({ pressed }) => [styles.scoreRow, pressed && styles.pressed]}>
          <Text style={styles.figure} testID={`history-score-${item.id}`}>{overall.score ?? '—'}</Text>
          <View style={styles.status}>
            {overall.band !== null ? (
              <Text style={styles.band}>{ScoreBandLabel[overall.band]}</Text>
            ) : (
              <Text style={styles.notice}>{Copy.result.pillar.notAssessed.generic}</Text>
            )}
            {partial && <Text style={styles.notice}>{Copy.result.partial.banner.title}</Text>}
          </View>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={formatHistoryItemDeleteA11yLabel(item, dateLabel)}
          accessibilityState={{ disabled: isDeleting, busy: isDeleting }}
          disabled={isDeleting}
          onPress={onDelete}
          style={({ pressed }) => [styles.deleteButton, pressed && styles.pressed]}
          testID={`history-delete-${item.id}`}>
          {isDeleting ? (
            <ActivityIndicator color={Ink.ink2} testID={`history-delete-busy-${item.id}`} />
          ) : (
            <Text style={styles.deleteText}>{Copy.history.item.deleteCta}</Text>
          )}
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    borderBottomColor: Ink.line,
    borderBottomWidth: Layout.hairline,
    paddingBottom: Space.sm,
  },
  open: { minHeight: Layout.hitTarget, gap: Space.md, paddingBottom: Space.sm },
  header: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: Space.sm, alignItems: 'baseline' },
  date: { ...Type.h2, color: Ink.ink },
  medium: { ...Type.monoCaption, color: Ink.ink2 },
  strip: { flexDirection: 'row', gap: Space.xs, aspectRatio: 5 / 2, maxHeight: Layout.loading.viewer.video },
  frame: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: Ink.bgRaised },
  scoreRow: { minHeight: Layout.hitTarget, flexGrow: 1, flexBasis: '65%', flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Space.md },
  figure: { ...Type.displayFigure, color: Ink.ink },
  status: { flexShrink: 1, gap: Space.xs },
  band: { ...Type.label, color: Ink.ink },
  notice: { ...Type.note, color: Ink.ink2 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: Space.sm },
  kind: { flexDirection: 'row', alignItems: 'center', gap: Space.sm },
  deleteButton: {
    minHeight: Layout.hitTarget, minWidth: Layout.hitTarget,
    marginLeft: 'auto', alignItems: 'flex-end', justifyContent: 'center',
  },
  deleteText: { ...Type.bodySmMedium, color: Ink.ink2, textDecorationLine: 'underline' },
  pressed: { opacity: 0.6 },
});
