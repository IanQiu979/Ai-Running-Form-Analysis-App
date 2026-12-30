/** Illustration only. The guides are projected from the same rig as the runner. */
import { useVideoPlayer, VideoView } from 'expo-video';
import { useEffect, useState } from 'react';
import { Image, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Copy } from '@/constants/copy';
import { Ink, Layout, Space, Type } from '@/constants/v23-theme';
import { PACE_PILLARS, type PacePillarId } from '@shared/pace';

const labels = Copy.entry.hero;
const films = {
  full: { film: require('@/assets/stride/stride.mp4'), poster: require('@/assets/stride/poster.jpg') },
  posture: { film: require('@/assets/stride/posture.mp4'), poster: require('@/assets/stride/posture.jpg') },
  armSwing: { film: require('@/assets/stride/armSwing.mp4'), poster: require('@/assets/stride/armSwing.jpg') },
  cadence: { film: require('@/assets/stride/cadence.mp4'), poster: require('@/assets/stride/cadence.jpg') },
  elasticity: { film: require('@/assets/stride/elasticity.mp4'), poster: require('@/assets/stride/elasticity.jpg') },
} as const;

// Square windows in the original 1000px rig. Keep the full contact path in view.
const windows = {
  full: [0, 0, 1000],
  posture: [275, 110, 480],
  armSwing: [340, 115, 440],
  cadence: [175, 350, 650],
  elasticity: [200, 420, 580],
} as const;

function Film({ source, onError }: { source: number; onError: () => void }) {
  const [ready, setReady] = useState(false);
  const player = useVideoPlayer(source, (p) => {
    p.muted = true;
    p.audioMixingMode = 'mixWithOthers';
    p.loop = true;
  });
  useEffect(() => {
    const sub = player.addListener('statusChange', ({ status }) => {
      if (status === 'error') onError();
    });
    if (player.status === 'error') onError();
    else player.play();
    return () => sub.remove();
  }, [player, onError]);
  return (
    <VideoView player={player} style={[StyleSheet.absoluteFill, !ready && styles.hidden]}
      onFirstFrameRender={() => setReady(true)} nativeControls={false} surfaceType="textureView"
      contentFit="contain" pointerEvents="none" />
  );
}

export function StrideHero({ reduceMotion = false, active = true, height, testID, focus = null }: {
  reduceMotion?: boolean; active?: boolean; height?: number; testID?: string; focus?: PacePillarId | null;
}) {
  const { width, height: windowHeight, fontScale } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [failed, setFailed] = useState(false);
  const { film, poster } = films[focus ?? 'full'];
  const size = Math.min(width, 580, Math.max(210, (height ?? windowHeight) - insets.top - insets.bottom - 300 * fontScale));
  const [left, top, span] = windows[focus ?? 'full'];
  const zoom = size / span;
  const index = focus === null ? -1 : PACE_PILLARS.indexOf(focus);
  const expanded = width / fontScale < 350;
  return (
    <View style={[styles.root, { paddingTop: insets.top + Space.sm }]} testID={testID}>
      <View style={[styles.header, !focus && { minHeight: 24 }]}>
        <Text style={styles.brand}>{labels.brand}</Text>
        {!focus && <Text style={styles.caption}>{labels.example}</Text>}
        {focus && <Text style={styles.caption}>{String(index + 1).padStart(2, '0')} / 04</Text>}
      </View>
      <Text accessibilityRole="header" style={styles.headline}>{focus ? labels.callout[focus].name : labels.title}</Text>
      <View accessible accessibilityRole="image" accessibilityLabel={labels.a11yLabel}
        style={[styles.viewer, { width: size, height: size }]}>
        <View style={{ position: 'absolute', width: 1000 * zoom, height: 1000 * zoom,
          left: -left * zoom, top: -top * zoom }}
          pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <Image source={poster} style={styles.still} />
          {active && !reduceMotion && !failed && <Film source={film} onError={() => setFailed(true)} />}
        </View>
      </View>
      {focus && <Text style={[styles.caption, styles.example]}>{labels.example}</Text>}
      {focus === null ? (
        <View style={styles.rail}>
          {PACE_PILLARS.map((id) => (
            <View key={id} style={[styles.tab, { width: expanded ? '50%' : '25%' }]}>
              <Text style={styles.letter}>{labels.callout[id].name[0]}</Text>
              <Text style={styles.name}>{labels.callout[id].name}</Text>
            </View>
          ))}
        </View>
      ) : (
        <View style={styles.focusRail}>
          {PACE_PILLARS.map((id) => <View key={id} style={[styles.segment, id === focus && styles.activeSegment]} />)}
        </View>
      )}
      {focus && <Text style={styles.description}>{labels.callout[focus].sub}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { width: '100%', maxWidth: 580, alignSelf: 'center', flexGrow: 1, justifyContent: 'space-evenly', gap: Space.sm },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', marginHorizontal: Layout.gutter, minHeight: Layout.hitTarget },
  brand: { ...Type.eyebrow, color: Ink.signal },
  headline: { ...Type.displayLg, color: Ink.ink, marginHorizontal: Layout.gutter, marginBottom: Space.sm },
  viewer: { overflow: 'hidden', alignSelf: 'center', backgroundColor: Ink.bgRaised },
  still: { width: '100%', height: '100%' },
  hidden: { opacity: 0 },
  example: { marginHorizontal: Layout.gutter, marginVertical: Space.sm },
  caption: { ...Type.monoCaption, color: Ink.ink2 },
  rail: { flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: Space.lg },
  tab: { borderTopWidth: 2, borderColor: Ink.line, alignItems: 'center', paddingVertical: Space.sm },
  focusRail: { flexDirection: 'row', gap: Space.sm, marginHorizontal: Layout.gutter },
  segment: { height: 2, flex: 1, backgroundColor: Ink.line },
  activeSegment: { backgroundColor: Ink.signal },
  letter: { ...Type.letter, color: Ink.ink },
  name: { ...Type.small, color: Ink.ink, textAlign: 'center' },
  description: { ...Type.bodySm, color: Ink.ink2, marginHorizontal: Layout.gutter, minHeight: 48, marginBottom: Space.sm },
});
