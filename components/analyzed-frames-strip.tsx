/**
 * Report gallery. Only signed private frames can be opened, and every surface uses
 * PrivateFrameImage (no placeholder, memory cache or disk cache). Preserve source order
 * and unavailable positions. Stored frames have no timestamps or landmark coordinates.
 */
import { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';

import { PrivateFrameImage } from '@/components/private-frame-image';
import { SquareIconButton } from '@/components/ui/square-icon-button';
import { CloseIcon } from '@/components/ui/v23-icons';
import { Copy } from '@/constants/copy';
import { Ink, Layout, Motion, Space, Type } from '@/constants/v23-theme';
import { useReducedMotion } from '@/hooks/use-reduced-motion';
import { isSignedPrivateFrameUrl } from '@/lib/private-frame-image';
import type { AnalysisFrameSlot } from '@/lib/result-frames';

type Props = {
  slots: AnalysisFrameSlot[];
  reduceMotion?: boolean;
};

function frameLabel(index: number, count: number): string {
  return Copy.result.frames.frameA11yLabel
    .replace('{n}', String(index + 1))
    .replace('{total}', String(count));
}

function imageIdentity(index: number, slot: AnalysisFrameSlot): string | null {
  return slot.status === 'ready' ? `${index}:${slot.uri}` : null;
}

export function AnalyzedFramesStrip({ slots, reduceMotion: reduceMotionOverride }: Props) {
  const { width, height } = useWindowDimensions();
  const systemReduceMotion = useReducedMotion();
  const reduceMotion = reduceMotionOverride ?? systemReduceMotion;
  const [viewerIndex, setViewerIndex] = useState<number | null>(null);
  const [selected, setSelected] = useState(0);
  const [failedImages, setFailedImages] = useState<ReadonlySet<string>>(() => new Set());

  if (slots.length === 0) return null;

  function markUnavailable(index: number, slot: AnalysisFrameSlot) {
    const identity = imageIdentity(index, slot);
    if (!identity) return;
    setFailedImages((current) => {
      if (current.has(identity)) return current;
      const next = new Set(current);
      next.add(identity);
      return next;
    });
  }

  function isReady(index: number, slot: AnalysisFrameSlot): slot is Extract<AnalysisFrameSlot, { status: 'ready' }> {
    const identity = imageIdentity(index, slot);
    return (
      slot.status === 'ready' &&
      identity !== null &&
      !failedImages.has(identity) &&
      isSignedPrivateFrameUrl(slot.uri)
    );
  }

  // A failed download must not leave a blank main frame if another signed frame is available.
  const index = slots[selected] && isReady(selected, slots[selected])
    ? selected
    : slots.findIndex((slot, i) => isReady(i, slot));
  const current = slots[index];
  const pending = slots.some((slot) => slot.status === 'loading');
  const viewerHeight = Math.min(width, height * 0.38);
  const available = width - Layout.gutter * 2 - (slots.length - 1) * Space.xs;
  const tileWidth = Math.max(Layout.hitTarget, Math.min(Layout.recordButton.size, available / slots.length));
  const caption = Copy.result.frames;

  function open(at: number) {
    setSelected(at);
    setViewerIndex(at);
  }

  return (
    <View testID="analyzed-frames-strip">
      {current && isReady(index, current) ? (
        <Pressable
          testID="result-hero-open"
          accessibilityRole="button"
          accessibilityLabel={`${Copy.result.hero.altText} ${frameLabel(index, slots.length)}`}
          accessibilityHint={caption.expandHint}
          onPress={() => open(index)}
          style={({ pressed }) => pressed && styles.pressed}>
          <View style={[styles.stage, { height: viewerHeight }]}>
            <PrivateFrameImage
              key={current.path}
              testID="result-hero-image"
              uri={current.uri}
              contentFit="contain"
              transition={reduceMotion ? 0 : Motion.duration.page}
              accessible={false}
              style={StyleSheet.absoluteFill}
              onError={() => markUnavailable(index, current)}
            />
          </View>
          <View style={styles.caption}>
            <Text style={styles.label}>{caption.title}</Text>
            <View style={styles.rule} />
            <Text style={styles.counter}>{frameLabel(index, slots.length)}</Text>
            <Svg
              width={Space.lg}
              height={Space.lg}
              viewBox="0 0 16 16"
              accessible={false}
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants">
              <Path d="M1 6V1H6 M10 1H15V6 M15 10V15H10 M6 15H1V10" stroke={Ink.ink} fill="none" />
            </Svg>
          </View>
        </Pressable>
      ) : pending ? (
        <View style={[styles.stage, { height: viewerHeight }]} testID="result-hero-pending">
          <ActivityIndicator color={Ink.ink2} />
        </View>
      ) : (
        <Text testID="result-hero-placeholder" style={styles.unavailable}>{caption.unavailableAll}</Text>
      )}

      {/* A still already fills the stage. Repeating it as a single small tile adds no choice. */}
      {slots.length > 1 || !current ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.frameRow}>
          {slots.map((slot, i) => {
            const label = frameLabel(i, slots.length);
            const ready = isReady(i, slot);
            const busy = slot.status === 'loading';
            return (
              <Pressable
                key={`${slot.path}-${i}`}
                testID={`analyzed-frame-slot-${i}`}
                accessibilityRole="button"
                accessibilityLabel={ready || busy ? label : `${label}. ${caption.unavailable}`}
                accessibilityHint={ready ? caption.expandHint : undefined}
                accessibilityState={{ disabled: !ready, busy, selected: i === index }}
                disabled={!ready}
                onPress={() => open(i)}
                style={({ pressed }) => [
                  styles.thumbnail,
                  { width: tileWidth },
                  i === index && styles.selected,
                  pressed && styles.pressed,
                ]}>
                {ready ? (
                  <PrivateFrameImage
                    testID={`analyzed-frame-image-${i}`}
                    uri={slot.uri}
                    style={StyleSheet.absoluteFill}
                    contentFit="contain"
                    accessible={false}
                    onError={() => markUnavailable(i, slot)}
                  />
                ) : busy ? (
                  <ActivityIndicator testID={`analyzed-frame-loading-${i}`} color={Ink.ink2} />
                ) : (
                  <Text testID={`analyzed-frame-unavailable-${i}`} style={styles.label}>—</Text>
                )}
              </Pressable>
            );
          })}
        </ScrollView>
      ) : null}

      {viewerIndex !== null ? (
        <AnalyzedFrameViewer
          slots={slots}
          initialIndex={viewerIndex}
          reduceMotion={reduceMotion}
          failedImages={failedImages}
          isReady={isReady}
          onImageError={markUnavailable}
          onDismiss={(lastIndex) => {
            if (slots[lastIndex] && isReady(lastIndex, slots[lastIndex])) setSelected(lastIndex);
            setViewerIndex(null);
          }}
        />
      ) : null}
    </View>
  );
}

function AnalyzedFrameViewer({
  slots,
  initialIndex,
  reduceMotion,
  failedImages,
  isReady,
  onImageError,
  onDismiss,
}: {
  slots: AnalysisFrameSlot[];
  initialIndex: number;
  reduceMotion: boolean;
  failedImages: ReadonlySet<string>;
  isReady: (
    index: number,
    slot: AnalysisFrameSlot
  ) => slot is Extract<AnalysisFrameSlot, { status: 'ready' }>;
  onImageError: (index: number, slot: AnalysisFrameSlot) => void;
  onDismiss: (lastIndex: number) => void;
}) {
  const insets = useSafeAreaInsets();
  const { width, height: windowHeight } = useWindowDimensions();
  const [current, setCurrent] = useState(initialIndex);
  const [pageHeight, setPageHeight] = useState<number | null>(null);
  const listExtraData = useMemo(() => ({ failedImages, pageHeight }), [failedImages, pageHeight]);
  const close = () => onDismiss(current);

  return (
    <Modal
      visible
      animationType={reduceMotion ? 'none' : 'fade'}
      presentationStyle="fullScreen"
      statusBarTranslucent
      onRequestClose={close}
      testID="analyzed-frame-viewer">
      <View
        testID="analyzed-frame-viewer-surface"
        style={[styles.viewer, { paddingTop: Math.max(insets.top, Space.xl), paddingBottom: insets.bottom }]}
        accessibilityViewIsModal
        onAccessibilityEscape={close}>
        <View style={styles.caption}>
          <Text style={styles.counter} accessibilityLiveRegion="polite">
            {frameLabel(current, slots.length)}
          </Text>
          <View style={styles.rule} />
          <SquareIconButton
            testID="analyzed-frame-viewer-close"
            accessibilityLabel={Copy.result.frames.close}
            onPress={close}
            bleed="right">
            <CloseIcon />
          </SquareIconButton>
        </View>
        <FlatList
          testID="analyzed-frame-viewer-list"
          style={styles.viewerList}
          onLayout={(event) => setPageHeight(event.nativeEvent.layout.height)}
          onMomentumScrollEnd={({ nativeEvent }) => {
            const i = Math.round(nativeEvent.contentOffset.x / width);
            if (i >= 0 && i < slots.length) setCurrent(i);
          }}
          data={slots}
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          initialScrollIndex={initialIndex}
          initialNumToRender={1}
          maxToRenderPerBatch={2}
          windowSize={3}
          extraData={listExtraData}
          keyExtractor={(slot, index) => `${slot.path}-${index}`}
          getItemLayout={(_, index) => ({ length: width, offset: width * index, index })}
          renderItem={({ item, index }) => {
            const label = frameLabel(index, slots.length);
            return (
              <View style={[styles.viewerPage, { width, height: pageHeight ?? windowHeight }]}>
                {isReady(index, item) ? (
                  <PrivateFrameImage
                    testID={`analyzed-frame-viewer-image-${index}`}
                    uri={item.uri}
                    style={StyleSheet.absoluteFill}
                    contentFit="contain"
                    accessible
                    accessibilityRole="image"
                    accessibilityLabel={label}
                    onError={() => onImageError(index, item)}
                  />
                ) : item.status === 'loading' ? (
                  <ActivityIndicator testID={`analyzed-frame-viewer-loading-${index}`} accessibilityLabel={label} color={Ink.ink2} />
                ) : (
                  <Text
                    testID={`analyzed-frame-viewer-unavailable-${index}`}
                    style={styles.unavailable}
                    accessibilityLabel={`${label}. ${Copy.result.frames.unavailable}`}>
                    {Copy.result.frames.unavailable}
                  </Text>
                )}
              </View>
            );
          }}
        />
        {slots.length > 1 ? <Text style={styles.hint}>{Copy.result.frames.pageHint}</Text> : null}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  stage: {
    backgroundColor: Ink.bgRaised,
    alignItems: 'center',
    justifyContent: 'center',
  },
  caption: {
    paddingHorizontal: Layout.gutter,
    minHeight: Layout.hitTarget,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.md,
    flexWrap: 'wrap',
    paddingVertical: Space.xs,
  },
  rule: { flexGrow: 1, backgroundColor: Ink.line, height: Layout.hairline },
  label: { ...Type.monoCaption, color: Ink.ink2, flexShrink: 1 },
  counter: { ...Type.monoCaption, color: Ink.signal, flexShrink: 1 },
  frameRow: {
    gap: Space.xs,
    paddingHorizontal: Layout.gutter,
    flexGrow: 1,
    justifyContent: 'center',
  },
  thumbnail: {
    height: Layout.controlHeight,
    backgroundColor: Ink.bgRaised,
    alignItems: 'center',
    justifyContent: 'center',
    borderColor: Ink.line,
    borderWidth: Layout.hairline,
    overflow: 'hidden',
  },
  selected: {
    borderColor: Ink.signal,
    borderWidth: Layout.scoreBar,
  },
  unavailable: {
    ...Type.bodySm,
    color: Ink.ink2,
    padding: Space.lg,
    textAlign: 'center',
    backgroundColor: Ink.bgRaised,
  },
  hint: {
    ...Type.bodySm,
    color: Ink.ink2,
    paddingVertical: Space.xl,
    paddingHorizontal: Layout.gutter,
    textAlign: 'center',
  },
  viewer: { flex: 1, backgroundColor: Ink.bg },
  viewerList: { flex: 1 },
  viewerPage: { alignItems: 'center', justifyContent: 'center' },
  pressed: { opacity: Layout.loading.keptOpacity },
});
