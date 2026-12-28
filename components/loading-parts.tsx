/** Shared preparation, analysis, captured frame and recovery controls. */
import { Children, memo, useEffect, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View, useWindowDimensions, type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  cancelAnimation,
  FadeIn,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';

import { DuotoneFrame } from '@/components/duotone-frame';
import {
  AlertIcon,
  ChevronLeftIcon,
  ClockIcon,
  GaugeIcon,
  LockIcon,
  TickIcon,
  WifiOffIcon,
} from '@/components/ui/v23-icons';
import { Ink, Layout, Motion, Space, Type } from '@/constants/v23-theme';

// -------------------------------------------------------------------------------------------
// Motion
// -------------------------------------------------------------------------------------------

/** Breathes its children between full and `Motion.loading.pulseFloor` opacity while `active`. */
export function Pulse({
  active,
  reduceMotion,
  children,
  style,
  testID,
}: {
  active: boolean;
  reduceMotion: boolean;
  children?: ReactNode;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}) {
  const opacity = useSharedValue(1);
  const running = active && !reduceMotion;

  useEffect(() => {
    if (!running) {
      cancelAnimation(opacity);
      opacity.value = 1;
      return;
    }
    opacity.value = withRepeat(
      withTiming(Motion.loading.pulseFloor, {
        duration: Motion.loading.pulse / 2,
        easing: Easing.inOut(Easing.ease),
      }),
      -1,
      true
    );
    return () => cancelAnimation(opacity);
  }, [running, opacity]);

  const animated = useAnimatedStyle(() => ({ opacity: opacity.value }));
  return (
    <Animated.View testID={testID} style={[style, animated]}>
      {children}
    </Animated.View>
  );
}

// -------------------------------------------------------------------------------------------
// Header
// -------------------------------------------------------------------------------------------

/** The pages' 56 pt header: a leading slot (Back, or an eyebrow) and a trailing mono readout. */
export function LoadingHeader({ leading, trailing }: { leading?: ReactNode; trailing?: ReactNode }) {
  return (
    <View style={styles.header}>
      {leading ?? <View />}
      {trailing}
    </View>
  );
}

/** The header's Back control: a 44 pt target around the page's chevron. */
export function HeaderBack({ label, onPress, testID }: { label: string; onPress: () => void; testID?: string }) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      hitSlop={Space.xs}
      style={({ pressed }) => [styles.headerBack, pressed && styles.pressed]}>
      <ChevronLeftIcon />
    </Pressable>
  );
}

// -------------------------------------------------------------------------------------------
// Frames
// -------------------------------------------------------------------------------------------

type FrameTileProps = {
  base64: string | null;
  accessibilityLabel: string;
  caption?: string;
  selected?: boolean;
  onSelect?: () => void;
  pulse?: boolean;
  reduceMotion: boolean;
  testID?: string;
};

export const FrameTile = memo(function FrameTile({
  base64,
  accessibilityLabel,
  caption,
  selected,
  onSelect,
  pulse,
  reduceMotion,
  testID,
}: FrameTileProps) {
  const body = (
    <>
      <View style={[styles.tile, selected && styles.selected]}>
        {base64 ? (
          <Animated.View
            entering={reduceMotion ? undefined : FadeIn.duration(Motion.duration.page)}
            style={StyleSheet.absoluteFill}>
            <DuotoneFrame
              deviceBase64={base64}
              contentFit="contain"
              accessibilityLabel={accessibilityLabel}
              style={StyleSheet.absoluteFill}
              testID={testID ? `${testID}-frame` : undefined}
            />
          </Animated.View>
        ) : pulse ? (
          <Pulse active reduceMotion={reduceMotion}>
            <View style={styles.rowMarkNow} />
          </Pulse>
        ) : null}
      </View>
      {caption ? (
        <Text style={[styles.tileCaption, selected && styles.selectedCaption]}>{caption}</Text>
      ) : null}
    </>
  );

  if (onSelect) {
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ selected }}
        accessibilityLabel={caption ? `${accessibilityLabel}, ${caption}` : accessibilityLabel}
        testID={testID}
        onPress={onSelect}
        style={({ pressed }) => pressed && styles.pressed}>
        {body}
      </Pressable>
    );
  }

  return (
    <View testID={testID} accessible={!base64} accessibilityLabel={base64 ? undefined : accessibilityLabel}>
      {body}
    </View>
  );
});

/** Keep each timecode legible. A longer burst wraps to two rows, and larger type
 * gets fewer columns instead of truncated timestamps or undersized targets. */
export function FrameStrip({ children, testID }: { children: ReactNode; testID?: string }) {
  const { width, fontScale } = useWindowDimensions();
  const gap = Layout.loading.tileGap;
  const usable = width - 2 * Layout.loading.gutter;
  const minimum = Layout.controlHeight * Math.max(1, fontScale);
  const capacity = Math.max(1, Math.floor((usable + gap) / (minimum + gap)));
  const count = Children.count(children);
  const columns = Math.min(capacity, count > 5 ? 4 : Math.max(3, count));
  const cell = Math.floor((usable - (columns - 1) * gap) / columns);

  return (
    <View testID={testID} style={styles.strip}>
      {Children.map(children, (child) => (
        <View style={{ width: cell }}>{child}</View>
      ))}
    </View>
  );
}

// -------------------------------------------------------------------------------------------
// Checklist
// -------------------------------------------------------------------------------------------

export type ChecklistItem = {
  key: string;
  label: string;
  value: string;
  status: 'done' | 'now' | 'todo';
  /** The state in words for a screen reader ("done", "in progress", "not started"). */
  stateLabel: string;
};

/** Preparing's three steps on one raised card, hairline-ruled between rows. */
export function Checklist({ items, reduceMotion, testID }: { items: ChecklistItem[]; reduceMotion: boolean; testID?: string }) {
  return (
    <View style={styles.card} testID={testID}>
      {items.map((item, i) => (
        <View
          key={item.key}
          testID={testID ? `${testID}-${item.key}` : undefined}
          accessible
          accessibilityLabel={`${item.label}, ${item.value}, ${item.stateLabel}`}
          accessibilityState={{ busy: item.status === 'now' }}
          style={[styles.row, i > 0 && styles.rowRule]}>
          <View style={styles.rowGlyph}>
            {item.status === 'done' ? <TickIcon /> : null}
            {item.status === 'now' ? (
              <Pulse active reduceMotion={reduceMotion}>
                <View style={styles.rowMarkNow} />
              </Pulse>
            ) : null}
            {item.status === 'todo' ? <View style={styles.rowMarkTodo} /> : null}
          </View>
          <Text style={[styles.rowLabel, item.status === 'todo' && styles.rowLabelTodo]}>{item.label}</Text>
          <Text style={styles.rowValue}>{item.value}</Text>
        </View>
      ))}
    </View>
  );
}

/** A key / value card (the out-of-analyses panel). */
export function KeyValueCard({ rows, testID }: { rows: { key: string; label: string; value: string }[]; testID?: string }) {
  return (
    <View style={styles.card} testID={testID}>
      {rows.map((row, i) => (
        <View
          key={row.key}
          accessible
          accessibilityLabel={`${row.label}, ${row.value}`}
          style={[styles.row, styles.rowBetween, i > 0 && styles.rowRule]}>
          <Text style={styles.kvLabel}>{row.label}</Text>
          <Text style={styles.kvValue}>{row.value}</Text>
        </View>
      ))}
    </View>
  );
}

// -------------------------------------------------------------------------------------------
// Stop states
// -------------------------------------------------------------------------------------------

export type StopIconName = 'quota' | 'clock' | 'wifi' | 'alert' | 'lock';

function StopGlyph({ name, color, size, strokeWidth }: { name: StopIconName; color: string; size: number; strokeWidth: number }) {
  switch (name) {
    case 'quota':
      return <GaugeIcon color={color} size={size} strokeWidth={strokeWidth} />;
    case 'clock':
      return <ClockIcon color={color} size={size} strokeWidth={strokeWidth} />;
    case 'wifi':
      return <WifiOffIcon color={color} size={size} strokeWidth={strokeWidth} />;
    case 'alert':
      return <AlertIcon color={color} size={size} strokeWidth={strokeWidth} />;
    case 'lock':
      return <LockIcon color={color} size={size} strokeWidth={strokeWidth} />;
  }
}

/** Preparing's 48 pt hairline box around a stop state's icon. */
export function StopIconBox({ name, danger = false }: { name: StopIconName; danger?: boolean }) {
  return (
    <View style={styles.iconBox} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <StopGlyph name={name} color={danger ? Ink.danger : Ink.ink} size={24} strokeWidth={1.75} />
    </View>
  );
}

/**
 * A stop state's eyebrow, headline and body. The eyebrow takes `danger` only for a real failure;
 * a pause, an expired session, or a lost connection reads in `ink2`. `inlineIcon` is Analysing's
 * 16 pt glyph set before the eyebrow (Preparing draws `<StopIconBox>` above it instead).
 */
export function StopHeadline({
  eyebrow,
  title,
  body,
  danger = false,
  inlineIcon,
  testID,
}: {
  eyebrow: string;
  title: string;
  body: string;
  danger?: boolean;
  inlineIcon?: StopIconName;
  testID?: string;
}) {
  const tone = danger ? Ink.danger : Ink.ink2;
  return (
    <View style={styles.stopHeadline} testID={testID}>
      <View style={styles.eyebrowRow}>
        {inlineIcon ? (
          <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            <StopGlyph name={inlineIcon} color={tone} size={16} strokeWidth={2} />
          </View>
        ) : null}
        <Text style={[Type.eyebrow, { color: tone, flexShrink: 1 }]}>{eyebrow}</Text>
      </View>
      <Text style={styles.stopTitle} accessibilityRole="header" accessibilityLabel={title}>
        {title}
      </Text>
      <Text style={styles.stopBody}>{body}</Text>
    </View>
  );
}

/** "Not counted against your quota" — boxed above Analysing's buttons, a centred note under Preparing's. */
export function NotCounted({ label, boxed, testID }: { label: string; boxed: boolean; testID?: string }) {
  return (
    <View testID={testID} style={boxed ? styles.notCountedBox : styles.notCountedNote} accessible accessibilityLabel={label}>
      <TickIcon color={boxed ? Ink.ink : Ink.ink2} size={boxed ? 16 : 14} />
      <Text style={boxed ? styles.notCountedBoxText : styles.notCountedNoteText}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  pressed: {
    opacity: 0.6,
  },
  header: {
    minHeight: Layout.loading.headerHeight,
    flexWrap: 'wrap',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  headerBack: {
    width: Layout.hitTarget,
    height: Layout.hitTarget,
    marginLeft: -Space.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  strip: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Layout.loading.tileGap,
    justifyContent: 'center',
  },
  tile: {
    aspectRatio: 1,
    minHeight: Layout.hitTarget,
    maxHeight: Layout.controlHeight + Space.xl,
    backgroundColor: Ink.bgRaised,
    borderWidth: Layout.hairline,
    borderColor: Ink.line,
    overflow: 'hidden',
    justifyContent: 'center',
    alignItems: 'center',
  },
  selected: {
    borderWidth: Layout.scoreBar,
    borderColor: Ink.signal,
  },
  tileCaption: {
    ...Type.monoCaption,
    textTransform: 'none',
    letterSpacing: 0,
    textAlign: 'center',
    marginTop: Space.xs,
    color: Ink.ink2,
  },
  selectedCaption: {
    color: Ink.signal,
    textDecorationLine: 'underline',
  },
  card: {
    backgroundColor: Ink.bgRaised,
    borderWidth: Layout.hairline,
    borderColor: Ink.line,
  },
  row: {
    minHeight: Layout.loading.row,
    paddingVertical: Space.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.md,
    paddingHorizontal: Layout.loading.rowPadding,
  },
  rowBetween: {
    flexWrap: 'wrap',
    justifyContent: 'space-between',
  },
  rowRule: {
    borderTopWidth: Layout.hairline,
    borderTopColor: Ink.line,
  },
  rowGlyph: {
    width: Layout.loading.rowGlyph,
    height: Layout.loading.rowGlyph,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowMarkNow: {
    width: Layout.loading.rowMark,
    height: Layout.loading.rowMark,
    backgroundColor: Ink.signal,
  },
  rowMarkTodo: {
    width: Layout.loading.rowMark,
    height: Layout.loading.rowMark,
    borderWidth: Layout.hairline,
    borderColor: Ink.ink3,
  },
  rowLabel: {
    ...Type.bodySm,
    flex: 1,
    color: Ink.ink,
  },
  rowLabelTodo: {
    color: Ink.ink2,
  },
  rowValue: {
    flexShrink: 1,
    ...Type.monoValue,
    color: Ink.ink2,
    textTransform: 'uppercase',
  },
  kvLabel: {
    ...Type.bodySm,
    color: Ink.ink2,
  },
  kvValue: {
    flexShrink: 1,
    ...Type.mono,
    color: Ink.ink,
    textTransform: 'uppercase',
  },
  iconBox: {
    width: Layout.loading.iconBox,
    height: Layout.loading.iconBox,
    borderWidth: Layout.hairline,
    borderColor: Ink.line,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stopHeadline: {
    gap: Layout.loading.stackGap,
  },
  eyebrowRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.sm,
  },
  stopTitle: {
    ...Type.display,
    color: Ink.ink,
  },
  stopBody: {
    ...Type.lead,
    color: Ink.ink2,
  },
  notCountedBox: {
    minHeight: Layout.loading.row,
    paddingVertical: Space.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Layout.loading.stackGap,
    paddingHorizontal: Layout.loading.rowPadding,
    backgroundColor: Ink.bgRaised,
    borderWidth: Layout.hairline,
    borderColor: Ink.line,
  },
  notCountedBoxText: {
    flexShrink: 1,
    ...Type.bodySm,
    color: Ink.ink,
  },
  notCountedNote: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Layout.loading.noteGap,
  },
  notCountedNoteText: {
    flexShrink: 1,
    ...Type.small,
    color: Ink.ink2,
  },
});
