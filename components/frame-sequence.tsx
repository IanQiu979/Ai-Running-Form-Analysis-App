/**
 * A contact sheet for the on-device JPEGs only. The selection is local to this view.
 * Stepping through the stills neither seeks the source video nor changes the request.
 * Each image stays in the existing no-cache DeviceFrameImage pipeline.
 */
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';

import { DuotoneFrame } from '@/components/duotone-frame';
import { FrameStrip, FrameTile } from '@/components/loading-parts';
import { Copy } from '@/constants/copy';
import { Ink, Layout, Motion, Space, Type } from '@/constants/v23-theme';
import type { MediaKind } from '@/lib/loading-screens';

type PreviewStill = {
  base64: string;
  timestampMs?: number;
};

type FrameSequenceProps = {
  frames: readonly PreviewStill[];
  mediaKind: MediaKind;
  reduceMotion: boolean;
  screen: 'preparing' | 'analyzing';
  initialIndex?: number;
  autoPlay?: boolean;
};

export function FrameSequence({
  frames,
  mediaKind,
  reduceMotion,
  screen,
  initialIndex = 0,
  autoPlay = false,
}: FrameSequenceProps) {
  const { height, width } = useWindowDimensions();
  const photo = mediaKind === 'photo';
  const count = frames.length;
  const [selected, select] = useState(initialIndex);
  const [playing, setPlaying] = useState(autoPlay);
  const canPlay = !photo && count > 1 && !reduceMotion;
  const advancing = canPlay && playing;

  useEffect(() => {
    if (!advancing) return;
    const handle = setInterval(() => select((i) => (i + 1) % count), Motion.loading.frameCycle);
    return () => clearInterval(handle);
  }, [advancing, count]);

  const index = Math.min(count - 1, selected);
  const current = frames[index];
  if (!current) return null;

  // Keep portrait footage tall, with enough space for the contact sheet on compact phones.
  // No clipping at either orientation of the original clip.
  const viewerHeight = Math.round(Math.min(
    width + Space.xxxl,
    height * (photo ? 0.47 : count > 5 ? 0.31 : 0.37)
  ));
  const frame = Copy.upload.frame;
  const timecode = !photo && current.timestampMs != null ? frame.timestamp(current.timestampMs) : null;
  const control = playing ? frame.pause : frame.play;

  return (
    <View>
      <View style={[styles.viewer, { height: viewerHeight }]} testID={`${screen}-viewer`}>
        {/* A keyed render keeps a stale JPEG from appearing under a new timecode. */}
        <Animated.View
          key={index}
          entering={reduceMotion ? undefined : FadeIn.duration(Motion.duration.page)}
          style={StyleSheet.absoluteFill}>
          <DuotoneFrame
            deviceBase64={current.base64}
            contentFit="contain"
            accessibilityLabel={frame.label(index + 1, count)}
            style={StyleSheet.absoluteFill}
            testID={`${screen}-viewer-frame`}
          />
        </Animated.View>
        <View
          style={StyleSheet.absoluteFill}
          pointerEvents="none"
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants">
          <View style={[styles.corner, styles.topLeft]} />
          <View style={[styles.corner, styles.topRight]} />
          <View style={[styles.corner, styles.bottomLeft]} />
          <View style={[styles.corner, styles.bottomRight]} />
        </View>
      </View>

      {!photo ? (
        <>
          <View style={styles.transport}>
            {canPlay ? (
              <Pressable
                testID={`${screen}-playback`}
                accessibilityRole="button"
                accessibilityLabel={control}
                onPress={() => setPlaying((current) => !current)}
                style={({ pressed }) => [styles.playControl, pressed && styles.pressed]}>
                <Svg
                  viewBox="0 0 16 16"
                  width={Space.lg}
                  height={Space.lg}
                  accessibilityElementsHidden
                  importantForAccessibility="no-hide-descendants">
                  <Path
                    d={playing ? 'M2 1h4v14H2z M10 1h4v14h-4z' : 'M3 1l11 7-11 7z'}
                    fill={Ink.ink}
                  />
                </Svg>
              </Pressable>
            ) : null}
            <Text style={styles.index}>{frame.position(index + 1, count)}</Text>
            <View style={styles.rule} />
            {timecode ? <Text testID={`${screen}-time`} style={styles.time}>{timecode}</Text> : null}
          </View>
          <FrameStrip testID={`${screen}-strip`}>
            {frames.map((still, i) => (
              <FrameTile
                key={i}
                base64={still.base64}
                accessibilityLabel={frame.label(i + 1, count)}
                caption={still.timestampMs == null ? undefined : frame.timestamp(still.timestampMs)}
                selected={i === index}
                onSelect={() => {
                  setPlaying(false);
                  select(i);
                }}
                reduceMotion={reduceMotion}
                testID={`${screen}-tile-${i + 1}`}
              />
            ))}
          </FrameStrip>
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  viewer: {
    backgroundColor: Ink.bgRaised,
    borderWidth: Layout.hairline,
    borderColor: Ink.line,
  },
  corner: {
    position: 'absolute',
    width: Space.md,
    height: Space.md,
    borderColor: Ink.ink2,
  },
  topLeft: {
    left: -Layout.hairline,
    top: -Layout.hairline,
    borderTopWidth: Layout.hairline,
    borderLeftWidth: Layout.hairline,
  },
  topRight: {
    right: -Layout.hairline,
    top: -Layout.hairline,
    borderTopWidth: Layout.hairline,
    borderRightWidth: Layout.hairline,
  },
  bottomLeft: {
    left: -Layout.hairline,
    bottom: -Layout.hairline,
    borderBottomWidth: Layout.hairline,
    borderLeftWidth: Layout.hairline,
  },
  bottomRight: {
    right: -Layout.hairline,
    bottom: -Layout.hairline,
    borderBottomWidth: Layout.hairline,
    borderRightWidth: Layout.hairline,
  },
  transport: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    minHeight: Layout.hitTarget,
    columnGap: Space.sm,
    paddingVertical: Space.xs,
  },
  playControl: {
    width: Layout.hitTarget,
    height: Layout.hitTarget,
    marginLeft: -Layout.iconBleed,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: {
    opacity: Layout.loading.keptOpacity,
  },
  index: {
    ...Type.monoCaption,
    color: Ink.ink,
  },
  rule: {
    flexGrow: 1,
    height: Layout.hairline,
    backgroundColor: Ink.line,
  },
  time: {
    ...Type.monoClock,
    color: Ink.signal,
  },
});
