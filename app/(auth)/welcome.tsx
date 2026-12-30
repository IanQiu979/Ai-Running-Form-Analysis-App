/** A scroll-led introduction: full stride, recording guidance, four illustrative close-ups, then guest entry. */
import { useRef, useState } from 'react';
import {
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { GuestEntry } from '@/components/guest-entry';
import { StrideHero } from '@/components/stride-hero';
import { Copy } from '@/constants/copy';
import { Font, Ink, Layout, Space, Type } from '@/constants/v23-theme';
import { useReducedMotion } from '@/hooks/use-reduced-motion';
import { PACE_PILLARS } from '@shared/pace';

const CHAPTERS = [null, 'instruction', ...PACE_PILLARS] as const;
const FORM_WIDTH = Layout.canvas.width - 2 * Layout.gutter;

type ChapterLayout = { y: number; height: number };

export default function HeroScreen() {
  const reduceMotion = useReducedMotion();
  const window = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [sectionHeight, setSectionHeight] = useState(window.height);
  const [active, setActive] = useState(0);
  const activeRef = useRef(0);
  const scrollY = useRef(0);
  const chapterLayouts = useRef<Record<number, ChapterLayout>>({});

  // Only the chapter containing the viewport centre owns a native player. Real section
  // measurements account for taller accessibility text and small screens without fixed heights.
  function selectChapter(y: number, height: number) {
    const middle = Math.max(0, y) + height / 2;
    let next = CHAPTERS.length;
    for (let i = 0; i < CHAPTERS.length; i++) {
      const layout = chapterLayouts.current[i] ?? { y: i * height, height };
      if (middle < layout.y + layout.height) { next = i; break; }
    }
    if (next !== activeRef.current) {
      activeRef.current = next;
      setActive(next);
    }
  }

  function measureViewport(event: LayoutChangeEvent) {
    const next = event.nativeEvent.layout.height;
    if (next > 0 && next !== sectionHeight) {
      setSectionHeight(next);
      selectChapter(scrollY.current, next);
    }
  }

  function measureChapter(index: number, event: LayoutChangeEvent) {
    const { y, height } = event.nativeEvent.layout;
    chapterLayouts.current[index] = { y, height };
    selectChapter(scrollY.current, sectionHeight);
  }

  function onScroll(event: NativeSyntheticEvent<NativeScrollEvent>) {
    scrollY.current = event.nativeEvent.contentOffset.y;
    selectChapter(scrollY.current, sectionHeight);
  }

  return (
    <View style={styles.screen}>
      <ScrollView style={styles.scroll} onLayout={measureViewport} onScroll={onScroll}
        scrollEventThrottle={16} scrollEnabled showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets testID="entry-scroll">
        {CHAPTERS.map((id, index) => id === 'instruction' ? (
          <View key={id} testID="entry-instruction" onLayout={(event) => measureChapter(index, event)}
            style={[styles.instructionPage, { minHeight: sectionHeight, paddingVertical: Math.max(insets.top, insets.bottom, Space.xl) }]}>
            <Text style={styles.instruction}>{Copy.entry.details.lede}</Text>
          </View>
        ) : (
          <View key={id ?? 'hero'}
            style={[styles.chapter, { minHeight: sectionHeight, paddingBottom: id === 'elasticity' ? 0 : Math.max(insets.bottom, Layout.canvas.safeBottom) }]}
            onLayout={(event) => measureChapter(index, event)} testID={id ? `story-section-${id}` : 'entry-hero-section'}>
            <StrideHero reduceMotion={reduceMotion} active={active === index} height={sectionHeight}
              focus={id} testID={id ? `entry-pillar-${id}` : 'entry-hero'} />
            {index === 0 && (
              <View style={styles.cue}>
                <Text style={styles.cueText}>{Copy.entry.hero.cue}</Text>
                <Text style={styles.arrow} accessible={false} importantForAccessibility="no">↓</Text>
              </View>
            )}
          </View>
        ))}
        <View style={[styles.entry, {
          paddingTop: Space.xl,
          paddingBottom: Math.max(insets.bottom, Layout.canvas.safeBottom) + Space.xl,
        }]} testID="entry-get-started">
          <View style={styles.form}>
            <GuestEntry />
          </View>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Ink.bg },
  scroll: { flex: 1 },
  instructionPage: { justifyContent: 'center', alignItems: 'center', paddingHorizontal: Layout.gutter },
  instruction: { maxWidth: 540, textAlign: 'center', fontFamily: Font.condensed.bold, fontSize: 42, lineHeight: 46, color: Ink.ink },
  chapter: { borderBottomWidth: 1, borderBottomColor: Ink.line },
  cue: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: Space.sm },
  cueText: { ...Type.monoCaption, color: Ink.ink2 },
  arrow: { ...Type.h2, color: Ink.signal },
  entry: { paddingHorizontal: Layout.gutter },
  form: { width: '100%', maxWidth: FORM_WIDTH, alignSelf: 'center', gap: Space.lg },
});
