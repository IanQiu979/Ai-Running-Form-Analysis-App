/** Interactive stride, filming guidance and the existing keyboard-aware account form. */
import { useRef, useEffect, useState } from 'react';
import {
  Keyboard,
  ScrollView,
  TextInput,
  StyleSheet,

  useWindowDimensions,
  View,
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { SquareButton } from '@/components/ui/square-button';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AuthForm } from '@/components/auth-form';
import { Reveal, StoryIntro } from '@/components/pillar-story';
import { StrideHero } from '@/components/stride-hero';
import { Copy } from '@/constants/copy';
import { Ink, Layout, Space } from '@/constants/v23-theme';
import { useReducedMotion } from '@/hooks/use-reduced-motion';
import { revealedSectionCount } from '@/lib/entry-story';

const SECTION = { hero: 0, intro: 1, getStarted: 2 } as const;
/** The form's column: the design canvas less its gutters, centred on anything wider — the
 *  story's column, so the intro and the form share one measure. */
const FORM_WIDTH = Layout.canvas.width - 2 * Layout.gutter;
/** Scroll events at frame rate: the reveal count is what needs them, and it only re-renders
 *  when it changes. */
const SCROLL_THROTTLE_MS = 16;

/** Whether any text field has focus. react-native-web's `TextInput.State` has no
 *  `currentlyFocusedInput` (only `currentlyFocusedField`, which native deprecates), so the
 *  native call alone threw on every web resize. */
function fieldFocused(): boolean {
  const state = TextInput.State;
  if (typeof state.currentlyFocusedInput === 'function') return state.currentlyFocusedInput() != null;
  return state.currentlyFocusedField?.() != null;
}

export default function HeroScreen() {
  const reduceMotion = useReducedMotion();
  const window = useWindowDimensions();
  const ref = useRef<ScrollView>(null);
  const [visible, setVisible] = useState(true);
  const [formTop, setFormTop] = useState(0);
  const flexible = window.fontScale > 1.08 || window.width < 350 || window.height < 730;
  // One section's height: the scroll view's measured height, the window's until it reports.
  const [sectionHeight, setSectionHeight] = useState(window.height);
  // How many sections (the hero first) have scrolled far enough to arrive. Never decreases.
  const [revealedCount, setRevealedCount] = useState(SECTION.hero + 1);

  const keyboardShown = useKeyboardShown();

  function measure(event: LayoutChangeEvent) {
    const next = event.nativeEvent.layout.height;
    // A keyboard that resizes the window (Android's adjustResize) shrinks this view while a
    // field has focus; re-measuring then would shrink every section under the user's thumb and
    // move every snap point. The app is portrait-only, so a shrink with a field focused is
    // always the keyboard.
    if (next < sectionHeight && fieldFocused()) return;
    if (next > 0 && next !== sectionHeight) setSectionHeight(next);
  }

  function onScroll(event: NativeSyntheticEvent<NativeScrollEvent>) {
    setVisible(event.nativeEvent.contentOffset.y < sectionHeight);
    const reached = revealedSectionCount(event.nativeEvent.contentOffset.y, sectionHeight);
    setRevealedCount((current) => (reached > current ? reached : current));
  }

  return (
    <View style={styles.screen}>
      <ScrollView
        style={styles.scroll}
        onLayout={measure}
        onScroll={onScroll}
        scrollEventThrottle={SCROLL_THROTTLE_MS}
        ref={ref}
        scrollEnabled
        snapToOffsets={
          keyboardShown || flexible
            ? undefined
            : [SECTION.hero, SECTION.intro, SECTION.getStarted].map((index) => index * sectionHeight)
        }
        snapToEnd={false}
        decelerationRate="fast"
        disableIntervalMomentum
        automaticallyAdjustKeyboardInsets
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        testID="entry-scroll">
        <View style={flexible ? { minHeight: sectionHeight } : { height: sectionHeight }} testID="entry-hero-section">
          <StrideHero reduceMotion={reduceMotion} active={visible} height={sectionHeight} testID="entry-hero" />
          <SquareButton label={Copy.entry.hero.cue} testID="entry-hero-cue" style={styles.cue}
            onPress={() => {
              setRevealedCount(3);
              ref.current?.scrollTo({ y: formTop || sectionHeight * 2, animated: !reduceMotion });
            }} />
        </View>
        <StoryIntro
          sectionHeight={sectionHeight}
          revealed={revealedCount > SECTION.intro}
          reduceMotion={reduceMotion}
        />
        <View onLayout={(e) => setFormTop(e.nativeEvent.layout.y)}>
        <GetStartedSection
          sectionHeight={sectionHeight}
          revealed={revealedCount > SECTION.getStarted}
          announceErrors={reduceMotion || revealedCount > SECTION.getStarted}
          reduceMotion={reduceMotion}
        />
        </View>
      </ScrollView>
    </View>
  );
}

/** Whether a keyboard is on screen or on its way: iOS sends the `Will` events first, Android only
 *  the `Did` ones, so both are heard. */
function useKeyboardShown() {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const subscriptions = [
      Keyboard.addListener('keyboardWillShow', () => setShown(true)),
      Keyboard.addListener('keyboardDidShow', () => setShown(true)),
      Keyboard.addListener('keyboardWillHide', () => setShown(false)),
      Keyboard.addListener('keyboardDidHide', () => setShown(false)),
    ];
    return () => subscriptions.forEach((subscription) => subscription.remove());
  }, []);
  return shown;
}

/** Get started: the form (`components/auth-form.tsx`), arriving with the story's rise. At least
 *  a section tall so the snap to its top fills the screen, and free to grow past that once the
 *  sign-up rows appear. Top-aligned, not centred like the story's sections: centring would move
 *  the field the user just focused when the rows below it appear. */
function GetStartedSection({
  sectionHeight,
  revealed,
  announceErrors,
  reduceMotion,
}: {
  sectionHeight: number;
  revealed: boolean;
  announceErrors: boolean;
  reduceMotion: boolean;
}) {
  const insets = useSafeAreaInsets();
  return (
    <View
      style={[
        styles.getStarted,
        {
          minHeight: sectionHeight,
          paddingTop: Math.max(insets.top, Layout.canvas.safeTop) + Space.xxl,
          paddingBottom: Math.max(insets.bottom, Layout.canvas.safeBottom),
        },
      ]}
      testID="entry-get-started">
      <Reveal order={0} revealed={revealed} reduceMotion={reduceMotion} style={styles.form}>
        <AuthForm announceErrors={announceErrors} testID="entry-get-started-form" />
      </Reveal>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: Ink.bg,
  },
  scroll: {
    flex: 1,
  },
  cue: { marginHorizontal: Layout.gutter, marginBottom: Layout.canvas.safeBottom },
  getStarted: {
    paddingHorizontal: Layout.gutter,
  },
  form: {
    width: '100%',
    maxWidth: FORM_WIDTH,
    alignSelf: 'center',
  },
});
