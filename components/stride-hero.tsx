/** Studio illustration only. All guide marks are baked from the demo rig. The player
 * never receives a capture URI or a runner's report. */
import { useVideoPlayer, VideoView } from 'expo-video';
import { useEffect, useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Copy } from '@/constants/copy';
import { Ink, Layout, Motion, Space, Type } from '@/constants/v23-theme';
import { PACE_PILLARS, type PacePillarId } from '@shared/pace';

const labels = Copy.entry.hero;
const views = {
  full: [1, 0, 0],
  posture: [1.72, -.09, .35],
  armSwing: [1.98, -.16, .34],
  cadence: [1.33, 0, -.16],
  elasticity: [1.53, 0, -.26],
} as const;

function Film({ play, onError }: { play: boolean; onError: () => void }) {
  const [ready, setReady] = useState(false);
  const player = useVideoPlayer(require('@/assets/stride/stride.mp4'), (p) => {
    p.muted = true;
    p.audioMixingMode = 'mixWithOthers';
    p.loop = true;
  });
  useEffect(() => {
    const sub = player.addListener('statusChange', ({ status }) => {
      if (status === 'error') onError();
    });
    if (player.status === 'error') onError();
    else if (play) player.play();
    else player.pause();
    return () => sub.remove();
  }, [player, play, onError]);
  return <VideoView player={player} style={[StyleSheet.absoluteFill, !ready && styles.hidden]}
    onFirstFrameRender={() => setReady(true)} nativeControls={false} surfaceType="textureView"
    contentFit="contain" pointerEvents="none" />;
}

export function StrideHero({ reduceMotion = false, active = true, height, testID }: {
  reduceMotion?: boolean; active?: boolean; height?: number; testID?: string;
}) {
  const { width, height: windowHeight, fontScale } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [focus, setFocus] = useState<PacePillarId | null>(null);
  const [paused, setPaused] = useState(false);
  const [failed, setFailed] = useState(false);
  const [scale, x, y] = views[focus ?? 'full'];
  const size = Math.min(width, Math.max(210, (height ?? windowHeight) - insets.top - insets.bottom - 320 * fontScale));
  const lens = useSharedValue({ scale: 1, x: 0, y: 0 });
  useEffect(() => {
    const target = { scale, x, y };
    lens.value = reduceMotion ? target : withTiming(target, {
      duration: Motion.duration.arriveMin, easing: Easing.bezier(...Motion.curve.arrive),
    });
  }, [lens, scale, x, y, reduceMotion]);
  const framing = useAnimatedStyle(() => ({
    transform: [{ translateX: size * lens.value.x }, { translateY: size * lens.value.y }, { scale: lens.value.scale }],
  }));
  const still = reduceMotion || failed;
  const expanded = width / fontScale < 350;
  return (
    <View style={[styles.root, { paddingTop: insets.top + Space.sm }]} testID={testID}>
      <View style={styles.header}>
        <Text style={styles.brand}>{labels.brand}</Text>
        {!still && <Pressable accessibilityRole="button" onPress={() => setPaused(!paused)} style={styles.control}>
          <Text style={styles.action}>{paused ? labels.play : labels.pause}</Text>
        </Pressable>}
      </View>
      <Text accessibilityRole="header" style={styles.headline}>{focus ? labels.callout[focus].name : labels.title}</Text>
      <View accessible accessibilityRole="image" accessibilityLabel={labels.a11yLabel}
        style={[styles.viewer, { width: size, height: size }]}>
        <Animated.View style={[StyleSheet.absoluteFill, framing]} pointerEvents="none" accessibilityElementsHidden>
          <Image source={require('@/assets/stride/poster.jpg')} style={styles.still} />
          {!still && <Film play={active && !paused} onError={() => setFailed(true)} />}
        </Animated.View>
      </View>
      <View style={styles.header}>
        <Text style={styles.caption}>{labels.example}</Text>
        {focus && <Pressable style={styles.control} accessibilityRole="button" onPress={() => setFocus(null)}>
          <Text style={styles.action}>{labels.full}</Text>
        </Pressable>}
      </View>
      <View style={styles.rail}>
        {PACE_PILLARS.map((id) => (
          <Pressable key={id} testID={'focus-' + id} accessibilityRole="button"
            accessibilityLabel={labels.callout[id].name} accessibilityState={{ selected: focus === id }}
            onPress={() => setFocus(id === focus ? null : id)}
            style={[styles.tab, { width: expanded ? '50%' : '25%' }, focus === id && styles.selected]}>
            <Text style={[styles.letter, focus === id && { color: Ink.signal }]}>{labels.callout[id].name[0]}</Text>
            <Text style={styles.name}>{labels.callout[id].name}</Text>
          </Pressable>
        ))}
      </View>
      <Text accessibilityLiveRegion="polite" style={styles.description}>
        {focus ? labels.callout[focus].sub : labels.hint}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { width: '100%', maxWidth: 580, alignSelf: 'center', flexGrow: 1, justifyContent: 'space-evenly' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', marginHorizontal: Layout.gutter, minHeight: Layout.hitTarget },
  brand: { ...Type.eyebrow, color: Ink.signal },
  control: { minHeight: Layout.hitTarget, minWidth: Layout.hitTarget, justifyContent: 'center' },
  action: { ...Type.monoCaption, color: Ink.signal },
  headline: { ...Type.displayLg, lineHeight: 54, color: Ink.ink, marginHorizontal: Layout.gutter, marginBottom: Space.sm },
  viewer: { overflow: 'hidden', alignSelf: 'center', backgroundColor: Ink.bgRaised },
  still: { width: '100%', height: '100%' },
  hidden: { opacity: 0 },
  caption: { ...Type.monoCaption, color: Ink.ink2 },
  rail: { flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: Space.lg },
  tab: { borderTopWidth: 2, borderColor: Ink.line, alignItems: 'center', paddingVertical: Space.sm },
  selected: { borderColor: Ink.signal, backgroundColor: Ink.bgRaised },
  letter: { ...Type.letter, color: Ink.ink },
  name: { ...Type.small, color: Ink.ink, textAlign: 'center' },
  description: { ...Type.bodySm, color: Ink.ink2, marginHorizontal: Layout.gutter, minHeight: 48, marginTop: Space.sm },
});
