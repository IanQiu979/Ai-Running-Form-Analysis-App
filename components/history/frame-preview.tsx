/** A representative still from a stored analysis. No time or gait phase can be inferred from
 *  a stored file name. Keep a still independent of feedback and of any other clip's timeline. */
import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';

import { PrivateFrameImage } from '@/components/private-frame-image';
import { Copy } from '@/constants/copy';
import { Ink, Motion, Space, Type } from '@/constants/v23-theme';
import { useReducedMotion } from '@/hooks/use-reduced-motion';
import type { HistoryListItem } from '@/lib/history';
import { isSignedPrivateFrameUrl } from '@/lib/private-frame-image';
import { signAnalysisFrames } from '@/lib/result-frames';

/** Sign canonical, owner-scoped paths only. Scope the state by identity as well as ignoring
 *  late responses so a rerender never paints another runner's previous still, even for one frame. */
export function usePreviewFrames(item: HistoryListItem, owner: string | undefined, maxFrames?: number) {
  const { id, mediaPaths } = item;
  const [resolved, setResolved] = useState<{ owner: string; id: string; urls: (string | null)[] }>();
  useEffect(() => {
    if (!owner || mediaPaths.length === 0) return;
    let active = true;
    void signAnalysisFrames(mediaPaths.slice(0, maxFrames), owner, id).then((slots) => {
      if (!active) return;
      setResolved({ owner, id, urls: slots.map(({ uri }) => isSignedPrivateFrameUrl(uri) ? uri : null) });
    });
    return () => {
      active = false;
    };
  }, [owner, id, mediaPaths, maxFrames]);

  if (!owner || !mediaPaths.length) return [];
  return resolved?.owner === owner && resolved.id === id ? resolved.urls : undefined;
}

export function FramePreview({
  item,
  owner,
  style,
  testID,
  compact = false,
}: {
  item: HistoryListItem;
  owner: string | undefined;
  style: StyleProp<ViewStyle>;
  testID: string;
  compact?: boolean;
}) {
  const urls = usePreviewFrames(item, owner);
  const [failed, setFailed] = useState<string[]>([]);
  const index = urls?.findIndex((candidate) => candidate !== null && !failed.includes(candidate)) ?? -1;
  const uri = urls?.[index];
  const reduceMotion = useReducedMotion();

  return (
    <View style={[styles.preview, style]}>
      {uri ? (
        <PrivateFrameImage
          key={`${item.id}-${index}`}
          uri={uri}
          style={StyleSheet.absoluteFill}
          contentFit="contain"
          accessible={false}
          transition={reduceMotion ? 0 : Motion.duration.page}
          onError={() => setFailed((previous) => [...previous, uri])}
          testID={testID}
        />
      ) : !urls ? (
        <ActivityIndicator color={Ink.ink2} />
      ) : (
        <Text style={styles.unavailable} testID={`${testID}-unavailable`}>
          {compact ? '—' : Copy.history.frameUnavailable}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  preview: {
    justifyContent: 'center',
    alignItems: 'center',
    overflow: 'hidden',
    backgroundColor: Ink.bgRaised,
  },
  unavailable: {
    ...Type.note,
    color: Ink.ink2,
    textAlign: 'center',
    paddingHorizontal: Space.sm,
  },
});
