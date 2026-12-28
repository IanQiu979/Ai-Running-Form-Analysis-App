/**
 * Fresh and reopened reports share one view. The one-shot result can be complete even
 * without a persisted row (e.g. a released, unassessable clip). Storage resolution only
 * adds frames. A deleted row or changed owner always takes precedence over a handoff.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated from 'react-native-reanimated';

import { AnalyzedFramesStrip } from '@/components/analyzed-frames-strip';
import { PartialResultBanner } from '@/components/partial-result-banner';
import { PaceReadout } from '@/components/pace-readout';
import { ResultDisclaimer } from '@/components/result-disclaimer';
import { SquareButton } from '@/components/ui/square-button';
import { SquareIconButton } from '@/components/ui/square-icon-button';
import { BackIcon } from '@/components/ui/v23-icons';
import { Copy } from '@/constants/copy';
import { Ink, Layout, Space, Type } from '@/constants/v23-theme';
import { readAnalysisRow, type AnalysisRow } from '@/lib/analysis-result';
import { countAssessedPillars } from '@/lib/pace-readout';
import {
  takePendingAnalysisResult,
  type PendingAnalysisResult,
} from '@/lib/pending-analysis-result';
import {
  buildPendingAnalysisFrameSlots,
  signAnalysisFrames,
  type AnalysisFrameSlot,
} from '@/lib/result-frames';
import { useSession } from '@/lib/session-provider';
import { supabase } from '@/lib/supabase';
import { useAnnounce } from '@/lib/use-announce';
import type { PaceAnalysisOutcome } from '@shared/pace';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type ScreenState =
  | { status: 'loading' }
  | { status: 'loadFailed' }
  | { status: 'unavailable' }
  | {
      status: 'ready';
      /** A result is scoped to both route and authenticated owner. A stale async completion from
       * another account or analysis never gets one render under the new identity. */
      contentKey: string;
      outcome: PaceAnalysisOutcome;
      frameSlots: AnalysisFrameSlot[];
      /** The row or the signed URL batch is pending. */
      heroPending: boolean;
      /** M3 (v23-ux-audit-r1): threaded through to `<PartialResultBanner>` so its copy can say
       * "photo" instead of always "clip". */
      mediaType: 'photo' | 'video';
    };

/** Mirrors `app/(tabs)/index.tsx`'s own `ActiveFlag` pattern: minted per fetch attempt, flipped
 * off on unmount/re-fetch, so a slow or stale request can never overwrite a newer one's state. */
type ActiveFlag = { active: boolean };
type HandoffClaim = { contentKey: string; value: PendingAnalysisResult };

/**
 * Ends a row lookup that produced no readable analysis (review r7-4).
 *
 * WITH a handoff, the failure only means there are no stored frames to add — the result itself
 * is already on screen and stays there, because the server computed it and sent it to us. WITHOUT
 * one, the fallback is unchanged: the screen says it could not load or could not find the
 * analysis, which is still the whole truth for a re-open from Past Analyses.
 */
function settleWithoutStoredFrames(
  handoff: PendingAnalysisResult | null,
  setState: (updater: (current: ScreenState) => ScreenState) => void,
  fallback: ScreenState
): void {
  if (!handoff) {
    setState(() => fallback);
    return;
  }
  setState((current) =>
    current.status === 'ready' ? { ...current, frameSlots: [], heroPending: false } : current
  );
}

export default function ResultScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const params = useLocalSearchParams<{ id: string | string[]; justAnalyzed?: string | string[] }>();
  const id = Array.isArray(params.id) ? params.id[0] : params.id;
  const { session } = useSession();
  const userId = session?.user.id;
  const contentKey = typeof id === 'string' && userId ? `${userId}:${id}` : null;
  const justAnalyzed = (Array.isArray(params.justAnalyzed) ? params.justAnalyzed[0] : params.justAnalyzed) === '1';
  const [state, setState] = useState<ScreenState>({ status: 'loading' });
  const activeFlagRef = useRef<ActiveFlag>({ active: false });
  // Review r7-4: the result `app/analyzing.tsx` was just handed, if this is that navigation.
  // Claimed ONCE, on the first render of this mount (a `useRef` initialised lazily, not an
  // effect — the very first `load()` has to already know whether it has an answer in hand), and
  // one-shot at the source, so a later Retry or a re-open never replays it. `null` for every
  // ordinary open from Past Analyses, which reads the persisted row exactly as it always has.
  const handoffRef = useRef<HandoffClaim | null | undefined>(undefined);
  if (handoffRef.current === undefined) {
    if (!justAnalyzed || typeof id !== 'string') {
      handoffRef.current = null;
    } else if (contentKey) {
      const value = takePendingAnalysisResult(id);
      handoffRef.current = value ? { contentKey, value } : null;
    }
  }
  // Issue #11: the loading/error captions below carry `accessibilityLiveRegion="polite"`, which
  // is Android-only — this is the iOS complement, same pattern as app/(tabs)/index.tsx.
  useAnnounce(
    state.status === 'loading'
      ? Copy.result.loadingFromHistory
      : state.status === 'loadFailed'
        ? Copy.result.error.loadFailed
        : state.status === 'unavailable'
          ? Copy.result.error.notFound
          : null
  );

  const load = useCallback(
    async (active: ActiveFlag) => {
      if (!id || !UUID_PATTERN.test(id) || !userId) {
        if (active.active) setState({ status: 'unavailable' });
        return;
      }
      const nextContentKey = `${userId}:${id}`;

      // THE SERVER'S OWN ANSWER FIRST, when we have it. A zero-pillars-assessed 200 returns a
      // complete, honest all-null readout for a reservation that was RELEASED rather than settled
      // — nobody is charged for a result carrying nothing (cd8bf97 / PR #194) — so there is no
      // readable row behind that id, and rendering the fetch's verdict would turn a real answer
      // into "we couldn't find this analysis." The row lookup below still runs, but from here it
      // can only ADD stored frames; it can no longer take the result away (except when the row
      // itself proves this analysis was soft-deleted — handled explicitly below).
      const handoffClaim = handoffRef.current;
      const handoff = handoffClaim?.contentKey === nextContentKey ? handoffClaim.value : null;
      if (handoff) {
        setState({
          status: 'ready',
          contentKey: nextContentKey,
          outcome: handoff.outcome,
          frameSlots: [],
          heroPending: true,
          mediaType: handoff.mediaType,
        });
      } else {
        setState({ status: 'loading' });
      }

      let row: AnalysisRow | null;
      try {
        const { data, error } = await supabase
          .from('analyses')
          .select('status, result, is_fallback, media_paths, media_type, deleted_at')
          .eq('id', id)
          .maybeSingle();

        if (error) {
          if (active.active) settleWithoutStoredFrames(handoff, setState, { status: 'loadFailed' });
          return;
        }
        row = data;
      } catch {
        if (active.active) settleWithoutStoredFrames(handoff, setState, { status: 'loadFailed' });
        return;
      }

      const read = readAnalysisRow(row);
      if (!active.active) return;

      if (read.kind === 'notFound') {
        settleWithoutStoredFrames(handoff, setState, { status: 'unavailable' });
        return;
      }
      if (read.kind === 'invalid') {
        // Structurally malformed stored data is at least as "nothing to show" as a missing row —
        // collapsed into the same copy rather than a separate, more alarming message (the fetch
        // itself succeeded; the payload just isn't a valid PaceAnalysisOutcome).
        settleWithoutStoredFrames(handoff, setState, { status: 'unavailable' });
        return;
      }
      if (read.kind === 'deleted') {
        // A soft-deleted row always wins over the ephemeral handoff. Neither its result nor its
        // media may remain visible, and no path from it may reach the signer.
        setState({ status: 'unavailable' });
        return;
      }

      const pendingFrameSlots = buildPendingAnalysisFrameSlots(read.mediaPaths, userId, id);
      setState({
        // The persisted row and the handoff describe the same analysis; the handoff wins only
        // where there is no row to read. Preferring the row for a delivered analysis keeps a
        // fresh open and a re-open from Past Analyses rendering byte-identical content.
        status: 'ready',
        contentKey: nextContentKey,
        outcome: read.outcome,
        frameSlots: pendingFrameSlots,
        heroPending: pendingFrameSlots.length > 0,
        mediaType: read.mediaType,
      });

      if (pendingFrameSlots.length === 0) return;

      let frameSlots: AnalysisFrameSlot[];
      try {
        frameSlots = await signAnalysisFrames(read.mediaPaths, userId, id);
      } catch {
        // The library normally converts per-path and batch failures to unavailable slots. Keep
        // this final boundary defensive too: a thrown transport error must not collapse the row,
        // reorder frames, or take the PACE result away.
        frameSlots = pendingFrameSlots.map(({ path }) => ({ path, uri: null, status: 'unavailable' }));
      }
      if (active.active) {
        setState((current) =>
          current.status === 'ready' && current.contentKey === nextContentKey
            ? { ...current, frameSlots, heroPending: false }
            : current
        );
      }
    },
    [id, userId]
  );

  useEffect(() => {
    const active: ActiveFlag = { active: true };
    activeFlagRef.current = active;
    load(active);
    return () => {
      active.active = false;
    };
  }, [load]);

  function goHome() {
    router.replace('/');
  }

  function goToCapture() {
    router.push('/capture');
  }

  function retry() {
    load(activeFlagRef.current);
  }

  const paddingTop = Math.max(insets.top, Space.lg);
  const paddingBottom = Math.max(insets.bottom, Space.xl);

  if (state.status === 'loading' || (state.status === 'ready' && state.contentKey !== contentKey)) {
    return (
      <View style={[styles.screen, styles.centerBlock, { paddingTop, paddingBottom }]}>
        <ActivityIndicator color={Ink.signal} testID="result-loading" />
        <Text style={styles.message} accessibilityLiveRegion="polite">
          {Copy.result.loadingFromHistory}
        </Text>
      </View>
    );
  }

  if (state.status === 'loadFailed' || state.status === 'unavailable') {
    const message = state.status === 'loadFailed' ? Copy.result.error.loadFailed : Copy.result.error.notFound;
    return (
      <ScrollView style={styles.screen} contentContainerStyle={[styles.centerBlock, { paddingTop, paddingBottom }]}>
        <Text style={styles.meta}>{Copy.result.title}</Text>
        <Text style={styles.error} accessibilityLiveRegion="polite">{message}</Text>
        <SquareButton label={Copy.result.error.retry} onPress={retry} />
        <SquareButton variant="link" label={Copy.result.cta.done} onPress={goHome} />
      </ScrollView>
    );
  }

  const { outcome, frameSlots, heroPending, mediaType } = state;
  const assessedCount = countAssessedPillars(outcome.result);

  // A fresh report replaces the analysis flow. Never return to a stale capture route.
  function back() {
    if (!justAnalyzed && router.canGoBack()) router.back();
    else goHome();
  }

  return (
    <View style={[styles.screen, { paddingTop }]}>
      <Animated.ScrollView contentContainerStyle={{ paddingBottom }} key={state.contentKey}>
        <View style={styles.header}>
          <SquareIconButton
            testID="result-back"
            accessibilityLabel={justAnalyzed ? Copy.result.cta.done : Copy.result.back}
            bleed="left"
            onPress={back}>
            <BackIcon />
          </SquareIconButton>
          <Text style={styles.title} accessibilityRole="header">{Copy.result.title}</Text>
          <Text style={styles.meta}>{mediaType === 'photo' ? Copy.result.photo : Copy.result.video}</Text>
        </View>

        {frameSlots.length > 0 ? (
          <AnalyzedFramesStrip slots={frameSlots} />
        ) : heroPending ? (
          <ActivityIndicator testID="result-hero-pending" style={styles.pending} color={Ink.ink2} />
        ) : (
          <Text testID="result-hero-placeholder" style={styles.noFrame}>{Copy.result.frames.noMedia}</Text>
        )}

        <View style={styles.column}>
          {/* Count scored pillars even for a structurally complete photo response. */}
          {assessedCount < 4 && <PartialResultBanner assessedCount={assessedCount} mediaType={mediaType} />}

          {assessedCount === 0 && (
            <SquareButton label={Copy.result.cta.tryAnother} onPress={goToCapture} testID="result-try-another" />
          )}

          <PaceReadout result={outcome.result} firstReveal={justAnalyzed} />
          <ResultDisclaimer />
          <SquareButton
            variant={assessedCount === 0 ? 'link' : 'primary'}
            label={Copy.result.cta.done}
            onPress={goHome}
            testID="result-done"
          />
        </View>
      </Animated.ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Ink.bg },
  header: {
    minHeight: Layout.loading.headerHeight,
    alignItems: 'center',
    flexDirection: 'row',
    paddingHorizontal: Layout.gutter,
    gap: Space.md,
    paddingBottom: Space.sm,
  },
  title: { ...Type.displaySm, color: Ink.ink, flex: 1 },
  meta: { ...Type.monoCaption, color: Ink.ink2, flexShrink: 1 },
  pending: { padding: Space.lg },
  noFrame: {
    ...Type.note,
    color: Ink.ink2,
    paddingHorizontal: Layout.gutter,
    paddingVertical: Space.lg,
    backgroundColor: Ink.bgRaised,
  },
  column: {
    gap: Space.xl,
    paddingHorizontal: Layout.gutter,
    paddingTop: Space.xl,
  },
  centerBlock: {
    flexGrow: 1,
    gap: Space.lg,
    justifyContent: 'center',
    paddingHorizontal: Layout.gutter,
  },
  message: { ...Type.body, color: Ink.ink, textAlign: 'center' },
  error: { ...Type.display, color: Ink.ink, marginBottom: Space.xl },
});
