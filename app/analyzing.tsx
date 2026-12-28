/**
 * Analysing (`/analyzing`; issue #80, rebuilt 2026-10-06 to the captain's Claude Design page
 * "Preparing & Analysing — V23"): the wait while `analyze-form` is in flight, drawn around the
 * runner's own frames — the same frames being sent — in the app's duotone grade.
 *
 * STATE MACHINE: owned by `lib/analyzing-machine.ts` (pure, unit-tested there). This file's jobs
 * are (1) drive that reducer from real events — the `analyzeFormClient.submit()` call, a
 * client-side timeout timer, a foreground reconciliation read (issue #64), a Retry tap — and (2)
 * render each phase. The machine is honest about "waiting on a server-side job": a client-side
 * timeout does not cancel the underlying call, and Retry always reuses the SAME `idempotencyKey`,
 * so it can never double-run the model or double-burn quota.
 *
 * The transport supplies no upload fraction or server-side substeps. Separate the actual
 * connectivity check from the pending request, show elapsed time, and hand off on success.
 * Preview playback reflects only the runner's stills, never processing progress.
 *
 * ISSUE #64 — backgrounding recovery: if the app is backgrounded (not killed) while waiting, the
 * submit promise may never resolve though the server finishes regardless. The foreground effect
 * re-reads the row by idempotency key on every return to the foreground — see its comment. A
 * genuine KILL is issue #140's marker (`lib/pending-analysis.ts`), read by Home at startup.
 *
 * THE SESSION-EXPIRED RESUME (2026-10-06, `lib/resumable-analysis.ts`): when the server answers
 * `unauthorized`, the request — its frames and its idempotency key — is held in memory for the
 * user who started the attempt, even if this screen has already been unmounted by the route guard
 * (auth-js may end the session itself). "Sign in and retry" signs the dead session out, keeping the
 * hold; after the same user signs back in, Home stages the SAME request here again. Any other
 * account discards it. Cancel, Back, "Start new analysis" and a delivered result all discard it,
 * and a 401 that lands after the runner walked away is refused by the hold's attempt generation.
 *
 * isFallback: true (an honest partial result, issue #45) is routed through the exact same success
 * path as a full result. It is never treated as a failure.
 */
import { Redirect, useRouter, type Href } from 'expo-router';
import { useEffect, useReducer, useRef, useState } from 'react';
import { BackHandler, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { FrameSequence } from '@/components/frame-sequence';
import {
  FrameStrip,
  FrameTile,
  HeaderBack,
  LoadingHeader,
  NotCounted,
  Pulse,
  StopHeadline,
  type StopIconName,
} from '@/components/loading-parts';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { SquareButton } from '@/components/ui/square-button';
import { Copy } from '@/constants/copy';
import { Ink, Layout, Space, Type } from '@/constants/v23-theme';
import { useReducedMotion } from '@/hooks/use-reduced-motion';
import {
  analyzeFormClient,
  takePendingAnalyzeFormRequest,
  type AnalyzeFormRequest,
} from '@/lib/analyze-form';
import {
  ANALYZING_TIMEOUT_MS,
  INITIAL_ANALYZING_STATE,
  analyzingReducer,
} from '@/lib/analyzing-machine';
import { onAppForeground } from '@/lib/app-state';
import { resolveAnalysisRequest } from '@/lib/analysis-resolver';
import { checkConnectivity } from '@/lib/connectivity';
import { cooldownEndsIn } from '@/lib/cooldown';
import {
  analysingStop,
  formatElapsed,
  stopIsRetryable,
  stopIsUncounted,
  type AnalysingStop,
} from '@/lib/loading-screens';
import { clearPendingAnalysisMarker, setPendingAnalysisMarker } from '@/lib/pending-analysis';
import { setPendingAnalysisResult } from '@/lib/pending-analysis-result';
import { currentResumeGeneration, discardResumableAnalysis, holdForResume } from '@/lib/resumable-analysis';
import { useSession } from '@/lib/session-provider';
import { signOut } from '@/lib/sign-out';
import { useAnnounce } from '@/lib/use-announce';
import { isPaceAnalysisOutcome } from '@shared/pace';

/** The clock's tick: one per second, the smallest unit it shows (`mm:ss`). */
const CLOCK_TICK_MS = 1000;

/** A wording change after a long wait; this never gates the result. */
const LONG_WAIT_MS = 30_000;
type RequestPhase = 'checking' | 'waiting' | 'longWait' | 'done';

export default function AnalyzingScreen() {
  const router = useRouter();
  const reduceMotion = useReducedMotion();
  const { session } = useSession();
  const userId = session?.user.id ?? null;

  // Taken exactly once, on first render — see lib/analyze-form.ts's mailbox doc comment. Retry
  // re-submits THIS same object (same idempotencyKey), never re-reads the (now-empty) mailbox.
  // Bound to the signed-in user: a request staged for another account is refused (null).
  // CAVEAT: this app does not render under React.StrictMode; a lazy initializer runs twice per
  // mount there, which would drain this one-shot mailbox. Revisit before enabling StrictMode.
  const [request] = useState<AnalyzeFormRequest | null>(() => takePendingAnalyzeFormRequest(userId));
  // The account the request was staged for — the mailbox only hands it to that user, so it is the
  // user signed in at mount. Every hold is made for THIS account, never for whoever is signed in
  // when a later answer lands, and none is made at all if the signed-in user has since changed.
  const [ownerUserId] = useState(userId);
  // The resume hold's generation as of this screen's start — see `lib/resumable-analysis.ts`.
  const [resumeGeneration] = useState(currentResumeGeneration);
  const [state, dispatch] = useReducer(analyzingReducer, INITIAL_ANALYZING_STATE);
  const [submittedAttempt, setSubmittedAttempt] = useState<number | null>(null);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [signOutStuck, setSignOutStuck] = useState(false);
  const [isSigningOut, setIsSigningOut] = useState(false);

  // The latest session, readable from inside the submit effect without making it a dependency.
  const userIdRef = useRef(userId);
  userIdRef.current = userId;
  const isMountedRef = useRef(true);
  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const mediaType = request?.mediaType ?? 'photo';
  const frameCount = request?.frames.length ?? 0;
  const phase: RequestPhase | null =
    state.phase === 'succeeded' ? 'done'
      : state.phase !== 'waiting' ? null
        : submittedAttempt !== state.attempt ? 'checking'
          : elapsedMs >= LONG_WAIT_MS ? 'longWait' : 'waiting';
  const stop = analysingStop(state);

  // Issue #140: persist a marker of this analysis (keyed by idempotency key) the moment a real
  // request exists, so a process KILL during the wait can still be reconciled on the next cold
  // launch. Fire-and-forget.
  useEffect(() => {
    if (!request || !session?.user.id) return;
    setPendingAnalysisMarker({ idempotencyKey: request.idempotencyKey, userId: session.user.id });
  }, [request, session]);

  // Drives the reducer: fires the submit call for the current attempt, races it against the
  // client-side timeout, and dispatches whichever settles first. Issue #93's connectivity read runs
  // FIRST, immediately before the call: an offline reading dispatches 'offline' without ever
  // calling submit(), so "nothing was sent" is true by construction.
  useEffect(() => {
    if (state.phase !== 'waiting' || !request) {
      return;
    }
    const attempt = state.attempt;
    // A 401 that lands after the session has gone must still be held for the account that owns
    // this request, never for whoever is signed in later — and not at all if this attempt is
    // running under a different account than the owner.
    const attemptUserId = userIdRef.current === ownerUserId ? ownerUserId : null;
    let cancelled = false;
    let timeoutHandle: ReturnType<typeof setTimeout> | undefined;

    checkConnectivity().then((online) => {
      if (cancelled) return;

      if (!online) {
        dispatch({ type: 'offline', attempt });
        return;
      }

      setSubmittedAttempt(attempt);
      analyzeFormClient
        .submit(request)
        .then((result) => {
          if (!result.ok) {
            // Held even if this screen has been unmounted: auth-js may already have ended the
            // session itself and the route guard torn this screen down. The generation check
            // inside `holdForResume` refuses it if the runner had already walked away. Re-checked
            // NOW: no session at all (the expired case) still holds for the owner, but a session
            // for a DIFFERENT account that appeared mid-attempt holds nothing.
            const userNow = userIdRef.current;
            if (
              result.error.code === 'unauthorized' &&
              attemptUserId &&
              (userNow === null || userNow === attemptUserId)
            ) {
              holdForResume(request, attemptUserId, resumeGeneration);
            }
            // Issue #136: carry the server's code through, so a 402 opens the paywall instead of
            // a Retry that would resubmit into the same exhausted quota.
            dispatch({
              type: 'failed',
              attempt,
              code: result.error.code,
              message: result.error.error,
              retryAfterSeconds: result.error.retryAfterSeconds,
            });
            return;
          }

          dispatch({
            type: 'succeeded',
            attempt,
            outcome: { result: result.data.result, isFallback: result.data.isFallback },
            analysisId: result.data.analysisId,
          });
        })
        .catch(() => {
          // Folded into the same failure as a documented error — every analyze-form failure path
          // releases the reservation before returning (docs/architecture.md step 9).
          dispatch({ type: 'failed', attempt });
        });

      timeoutHandle = setTimeout(() => {
        dispatch({ type: 'timedOut', attempt });
      }, ANALYZING_TIMEOUT_MS);
    });

    return () => {
      cancelled = true;
      if (timeoutHandle) clearTimeout(timeoutHandle);
    };
  }, [state, request, resumeGeneration, ownerUserId]);

  // Issue #64: reconcile against the persisted row whenever the app returns to the foreground
  // while still waiting. No row / a read error / `reserved` -> do nothing (still in flight; never
  // resubmit here). `delivered` -> the existing `succeeded` event. `released` -> the one case that
  // would otherwise spin forever.
  useEffect(() => {
    if (state.phase !== 'waiting' || !request) {
      return;
    }
    const attempt = state.attempt;
    const req = request;

    async function reconcile() {
      try {
        const data = await resolveAnalysisRequest(req.idempotencyKey);
        if (!data) return;

        if (data.status === 'delivered') {
          const outcome = { result: data.result, isFallback: data.is_fallback };
          // Structural validation before trusting a row read outside the normal response path.
          if (isPaceAnalysisOutcome(outcome)) {
            dispatch({ type: 'succeeded', attempt, outcome, analysisId: data.id });
          }
          return;
        }

        if (data.status === 'released') {
          // Issue #140: a terminal outcome — clear the cross-restart marker.
          clearPendingAnalysisMarker();
          dispatch({ type: 'reconciledReleased', attempt, analysisId: data.id });
        }
      } catch {
        // A supplementary check, not the source of truth: a thrown read is not surfaced.
      }
    }

    return onAppForeground(() => {
      reconcile();
    });
  }, [state, request]);

  // The elapsed clock ticks only while `waiting`; every other phase leaves the last value on
  // screen ("Stopped at"). A Retry restarts it from zero.
  useEffect(() => {
    if (state.phase !== 'waiting') return;
    setElapsedMs(0);
    const startedAt = Date.now();
    const handle = setInterval(() => setElapsedMs(Date.now() - startedAt), CLOCK_TICK_MS);
    return () => clearInterval(handle);
  }, [state]);

  // The response is the only gate. Keep the marker cleanup, one-shot handoff and navigation
  // in the same effect, guarded even if a router identity changes during the transition.
  const handedOff = useRef(false);
  useEffect(() => {
    if (state.phase !== 'succeeded' || handedOff.current) return;
    handedOff.current = true;
    discardResumableAnalysis();
    clearPendingAnalysisMarker();
    if (request) {
      setPendingAnalysisResult({
        analysisId: state.analysisId,
        outcome: state.outcome,
        mediaType: request.mediaType,
      });
    }
    router.replace({
      pathname: '/result/[id]',
      params: { id: state.analysisId, justAnalyzed: '1' },
    } as Href);
  }, [state, router, request]);

  // Issue #136: a real 402 quota_exceeded opens the paywall rather than a retryable panel.
  useEffect(() => {
    if (state.phase !== 'failed' || state.code !== 'quota_exceeded') return;
    router.replace('/paywall');
  }, [state, router]);

  // Android's hardware back leaves through the same door as the on-screen Back, so it drops a held
  // resume too (swipe-back is disabled on this route in `app/_layout.tsx` for the same reason).
  const handleCancelRef = useRef<() => void>(() => {});
  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      handleCancelRef.current();
      return true;
    });
    return () => subscription.remove();
  }, []);

  function handleRetry() {
    dispatch({ type: 'retry' });
  }

  /** Every way off this screen that is not a resume: the runner chose to stop. */
  function leave() {
    // Issue #140: nothing should resurface on a later launch. Deliberately NOT cleared on
    // `failed`/`timedOut` themselves — a client-perceived timeout does not prove the server
    // stopped, so the marker survives until the runner walks away (here) or a later check learns
    // the truth.
    clearPendingAnalysisMarker();
    discardResumableAnalysis();
  }

  function handleCancel() {
    leave();
    router.replace('/');
  }
  handleCancelRef.current = handleCancel;

  // A released reservation (409 `previous_attempt_failed`, or #64's `released`): re-submitting
  // this key can only return the same released row, so the way forward is a NEW analysis.
  function handleStartNew() {
    leave();
    router.replace('/capture');
  }

  // The session-expired panel's action: sign the dead session out, KEEPING the held request, so the
  // runner signs back in and the same analysis resumes from Home. A successful sign-out lets the
  // route guard redirect to sign-in on its own; this screen does not navigate.
  async function handleSignInAndRetry() {
    if (isSigningOut || !request) return;
    // Normally already held by the 401 handler; re-placing the same request is harmless, and it
    // still passes through the same user and generation checks.
    if (ownerUserId && userId === ownerUserId) holdForResume(request, ownerUserId, resumeGeneration);
    setIsSigningOut(true);
    const result = await signOut({ keepResumableAnalysis: true });
    if (!isMountedRef.current) return;
    setIsSigningOut(false);
    // `globalRevokeFailed` means the LOCAL session is gone — the guard is already tearing this
    // screen down and the runner lands on sign-in, which is the whole point here; the revoke that
    // failed was for a session that had already ended. Only `stillSignedIn` leaves the runner
    // here, and gets the same notice Settings shows for it.
    if (!result.ok && result.reason === 'stillSignedIn') setSignOutStuck(true);
  }

  // The server's 429 `zero_pillar_cooldown` body: its own sentence plus the clock time its
  // `retryAfterSeconds` names — or no time at all when that field was unreadable.
  const zeroPillarBody =
    state.phase === 'failed' && state.code === 'zero_pillar_cooldown'
      ? buildCooldownBody(state.message, cooldownEndsIn(state.retryAfterSeconds))
      : '';

  const announcement =
    phase !== null
      ? phaseTitleAndBody(phase, mediaType, frameCount).join('. ')
      : stop !== null
        ? (() => {
            const c = stopContent(stop, mediaType, zeroPillarBody);
            return `${c.title}. ${c.body}`;
          })()
        : null;
  useAnnounce(announcement);

  if (!request) {
    // A direct or cold navigation with nothing staged (module state does not survive a kill). A
    // declarative `<Redirect>` defers the navigation until the root navigator is ready (H4).
    return <Redirect href="/" />;
  }

  return (
    <View style={styles.screen}>
      <AnalysingView
        request={request}
        phase={phase}
        stop={stop}
        elapsedMs={elapsedMs}
        activeIndex={0}
        stepping={!reduceMotion && frameCount > 1}
        reduceMotion={reduceMotion}
        zeroPillarBody={zeroPillarBody}
        uncounted={stop !== null && stopIsUncounted(stop, state)}
        busy={isSigningOut}
        onRetry={handleRetry}
        onSignInAndRetry={() => {
          void handleSignInAndRetry();
        }}
        onStartNew={handleStartNew}
        onBack={handleCancel}
      />

      <ConfirmDialog
        visible={signOutStuck}
        title={Copy.settings.signOutError.stillSignedIn.title}
        body={Copy.settings.signOutError.stillSignedIn.body}
        primary={{
          label: Copy.settings.signOutError.stillSignedIn.cta.primary,
          onPress: () => {
            setSignOutStuck(false);
            void handleSignInAndRetry();
          },
        }}
        secondary={{
          label: Copy.settings.signOutError.stillSignedIn.cta.secondary,
          onPress: () => setSignOutStuck(false),
        }}
        testID="analyzing-signout-stuck"
      />
    </View>
  );
}

// -------------------------------------------------------------------------------------------
// The view has no network access. Playback state lives entirely in FrameSequence.
// -------------------------------------------------------------------------------------------

export type AnalysingViewProps = {
  request: AnalyzeFormRequest;
  phase: RequestPhase | null;
  stop: AnalysingStop | null;
  elapsedMs: number;
  /** Initial frame and playback preference. They never drive request state. */
  activeIndex: number;
  stepping: boolean;
  reduceMotion: boolean;
  zeroPillarBody: string;
  /** Whether "Not counted against your quota" is true for this stop (`stopIsUncounted`). */
  uncounted: boolean;
  busy: boolean;
  onRetry: () => void;
  onSignInAndRetry: () => void;
  onStartNew: () => void;
  onBack: () => void;
};

export function AnalysingView({ phase, stop, ...rest }: AnalysingViewProps) {
  const insets = useSafeAreaInsets();
  return (
    <ScrollView
      style={styles.scroll}
      contentContainerStyle={[
        styles.content,
        { paddingTop: insets.top, paddingBottom: Math.max(insets.bottom, Space.xl) },
      ]}>
      {phase !== null ? (
        <ProgressBody
          request={rest.request}
          phase={phase}
          elapsedMs={rest.elapsedMs}
          activeIndex={rest.activeIndex}
          stepping={rest.stepping}
          reduceMotion={rest.reduceMotion}
        />
      ) : stop !== null ? (
        <StopBody
          request={rest.request}
          stop={stop}
          elapsedMs={rest.elapsedMs}
          zeroPillarBody={rest.zeroPillarBody}
          uncounted={rest.uncounted}
          reduceMotion={rest.reduceMotion}
          busy={rest.busy}
          onRetry={rest.onRetry}
          onSignInAndRetry={rest.onSignInAndRetry}
          onStartNew={rest.onStartNew}
          onBack={rest.onBack}
        />
      ) : null}
    </ScrollView>
  );
}

// -------------------------------------------------------------------------------------------
// The request and the stills submitted with it.
// -------------------------------------------------------------------------------------------

function ProgressBody({
  request,
  phase,
  elapsedMs,
  activeIndex,
  stepping,
  reduceMotion,
}: {
  request: AnalyzeFormRequest;
  phase: RequestPhase;
  elapsedMs: number;
  activeIndex: number;
  stepping: boolean;
  reduceMotion: boolean;
}) {
  const [title, body] = phaseTitleAndBody(phase, request.mediaType, request.frames.length);

  return (
    <View style={styles.body}>
      <LoadingHeader
        leading={
          <View style={styles.heading}>
            <Pulse active={phase !== 'done'} reduceMotion={reduceMotion}>
              <View style={styles.signal} />
            </Pulse>
            <Text style={styles.headerEyebrow}>{Copy.analyzing.title}</Text>
          </View>
        }
        trailing={<Clock label={Copy.analyzing.clock.elapsed} elapsedMs={elapsedMs} />}
      />

      <FrameSequence
        screen="analyzing"
        frames={request.frames.map((base64, i) => ({ base64, timestampMs: request.timestamps[i] }))}
        mediaKind={request.mediaType}
        initialIndex={activeIndex}
        autoPlay={stepping}
        reduceMotion={reduceMotion}
      />

      <View style={styles.phaseBlock}>
        <Text
          style={styles.phaseTitle}
          accessibilityRole="header"
          accessibilityState={{ busy: phase !== 'done' }}
          testID="analyzing-phase-title">
          {title}
        </Text>
        <Text style={styles.phaseBody} accessibilityLiveRegion="polite">
          {body}
        </Text>
      </View>
    </View>
  );
}

function phaseTitleAndBody(
  phase: RequestPhase,
  mediaType: AnalyzeFormRequest['mediaType'],
  frameCount: number
): [string, string] {
  const p = Copy.analyzing.phase;
  switch (phase) {
    case 'checking':
      return [p.checking.title, p.checking.body];
    case 'waiting':
      return [p.waiting.title, mediaType === 'photo' || frameCount === 1 ? p.waiting.still : p.waiting.video];
    case 'longWait':
      return [p.longWait.title, p.longWait.body];
    case 'done':
      return [p.done.title, p.done.body];
  }
}

function Clock({ label, elapsedMs }: { label: string; elapsedMs: number }) {
  const value = formatElapsed(elapsedMs);
  return (
    <View style={styles.clock} accessible accessibilityLabel={`${label} ${value}`} testID="analyzing-clock">
      <Text style={styles.clockLabel}>{label}</Text>
      <Text style={styles.clockValue}>{value}</Text>
    </View>
  );
}

// -------------------------------------------------------------------------------------------
// The stop states.
// -------------------------------------------------------------------------------------------

type StopContent = {
  icon: StopIconName;
  danger: boolean;
  eyebrow: string;
  title: string;
  body: string;
};

function stopContent(stop: AnalysingStop, mediaType: AnalyzeFormRequest['mediaType'], zeroPillarBody: string): StopContent {
  const e = Copy.analyzing.error;
  const pick = (copy: { photo: string; video: string }) => (mediaType === 'photo' ? copy.photo : copy.video);
  switch (stop) {
    case 'failed':
      return { icon: 'alert', danger: true, eyebrow: e.failed.eyebrow, title: e.failed.title, body: pick(e.failed) };
    case 'timeout':
      return { icon: 'clock', danger: true, eyebrow: e.timeout.eyebrow, title: e.timeout.title, body: pick(e.timeout) };
    case 'unauthorized':
      return { icon: 'lock', danger: false, eyebrow: e.unauthorized.eyebrow, title: e.unauthorized.title, body: pick(e.unauthorized) };
    case 'offline':
      return { icon: 'wifi', danger: false, eyebrow: e.offline.eyebrow, title: e.offline.title, body: pick(e.offline) };
    case 'inProgress':
      return { icon: 'clock', danger: false, ...e.inProgress };
    case 'deleted':
      return { icon: 'alert', danger: false, ...e.deleted };
    case 'released':
      return { icon: 'alert', danger: false, ...e.previousAttemptFailed };
    case 'paused':
      return { icon: 'clock', danger: false, ...e.paused };
    case 'zeroPillarCooldown':
      return {
        icon: 'clock',
        danger: false,
        eyebrow: e.zeroPillarCooldown.eyebrow,
        title: e.zeroPillarCooldown.title,
        body: zeroPillarBody,
      };
  }
}

function StopBody({
  request,
  stop,
  elapsedMs,
  zeroPillarBody,
  uncounted,
  reduceMotion,
  busy,
  onRetry,
  onSignInAndRetry,
  onStartNew,
  onBack,
}: {
  request: AnalyzeFormRequest;
  stop: AnalysingStop;
  elapsedMs: number;
  zeroPillarBody: string;
  /** Whether "Not counted against your quota" is true here (`stopIsUncounted`). */
  uncounted: boolean;
  reduceMotion: boolean;
  busy: boolean;
  onRetry: () => void;
  onSignInAndRetry: () => void;
  onStartNew: () => void;
  onBack: () => void;
}) {
  const content = stopContent(stop, request.mediaType, zeroPillarBody);
  const photo = request.mediaType === 'photo';
  const total = request.frames.length;
  // "Ready to retry" only where a retry with these same frames is genuinely on offer.
  const keepsFrames = stopIsRetryable(stop) || stop === 'unauthorized';
  const cta = Copy.analyzing.error.cta;

  let primary: { label: string; onPress: () => void; testID: string } | null = null;
  let showBack = true;
  if (stopIsRetryable(stop)) {
    primary = { label: cta.retry, onPress: onRetry, testID: 'analyzing-retry' };
  } else if (stop === 'unauthorized') {
    primary = { label: Copy.analyzing.error.unauthorized.cta, onPress: onSignInAndRetry, testID: 'analyzing-sign-in-retry' };
  } else if (stop === 'released' || stop === 'deleted') {
    primary = { label: cta.startNew, onPress: onStartNew, testID: 'analyzing-start-new' };
  } else {
    // Both cooldowns: neither Retry nor a new analysis can work inside the window, so the one
    // honest way forward is out of this screen — and a second exit would duplicate it.
    primary = { label: cta.backHome, onPress: onBack, testID: 'analyzing-back-home' };
    showBack = false;
  }

  return (
    <View style={styles.body} testID={`analyzing-stop-${stop}`}>
      <LoadingHeader
        leading={<HeaderBack label={cta.back} onPress={onBack} testID="analyzing-header-back" />}
        trailing={<Clock label={Copy.analyzing.clock.stoppedAt} elapsedMs={elapsedMs} />}
      />

      <View style={styles.stopFrames}>
        <FrameStrip testID="analyzing-kept-strip">
          {request.frames.map((base64, i) => (
            <FrameTile
              key={i}
              base64={base64}
              accessibilityLabel={Copy.analyzing.frameLabel(i + 1, total)}
              caption={!photo && request.timestamps[i] != null ? Copy.upload.frame.timestamp(request.timestamps[i]) : undefined}
              reduceMotion={reduceMotion}
            />
          ))}
        </FrameStrip>
        {keepsFrames ? (
          <Text style={styles.keptLabel} testID="analyzing-kept-label">
            {photo ? Copy.analyzing.kept.photo : Copy.analyzing.kept.video(total)}
          </Text>
        ) : null}
      </View>

      <StopHeadline
        eyebrow={content.eyebrow}
        title={content.title}
        body={content.body}
        danger={content.danger}
        inlineIcon={content.icon}
        testID="analyzing-stop-headline"
      />

      <View style={styles.spacer} />

      <View style={styles.actions}>
        {uncounted ? (
          <NotCounted label={Copy.analyzing.notCounted} boxed testID="analyzing-not-counted" />
        ) : null}
        {primary ? (
          <SquareButton label={primary.label} onPress={primary.onPress} busy={busy && stop === 'unauthorized'} testID={primary.testID} />
        ) : null}
        {showBack ? (
          <SquareButton variant="secondary" label={cta.back} onPress={onBack} testID="analyzing-back" />
        ) : null}
      </View>
    </View>
  );
}

/**
 * The zero-pillar cooldown body: the server's own sentence, then when to come back — and no time
 * at all when `retryAfterSeconds` was unreadable, because a guessed "try again at" is worse than
 * none. Falls back to the local sentence when the server sent none, so the panel is never empty.
 */
function buildCooldownBody(message: string | undefined, time: string | null): string {
  const sentence = message?.trim() || Copy.analyzing.error.zeroPillarCooldown.fallbackMessage;
  const template = time
    ? Copy.analyzing.error.zeroPillarCooldown.body.replace('{time}', time)
    : Copy.analyzing.error.zeroPillarCooldown.bodyUnknownTime;
  return template.replace('{message}', sentence);
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: Ink.bg,
  },
  // `flex` ONLY — child-layout props are illegal on a ScrollView's `style` (issue #63).
  scroll: {
    flex: 1,
  },
  content: {
    flexGrow: 1,
    paddingHorizontal: Layout.loading.gutter,
  },
  body: {
    flexGrow: 1,
  },
  headerEyebrow: {
    ...Type.eyebrow,
    color: Ink.ink2,
  },
  clock: {
    flexWrap: 'wrap',
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: Space.sm,
  },
  clockLabel: {
    ...Type.monoCaption,
    color: Ink.ink2,
  },
  clockValue: {
    ...Type.monoClock,
    color: Ink.ink,
  },
  heading: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.sm,
  },
  signal: {
    width: Layout.loading.rowMark,
    height: Layout.loading.rowMark,
    backgroundColor: Ink.signal,
  },
  phaseBlock: {
    gap: Space.sm,
    marginTop: Space.xl,
    borderTopWidth: Layout.hairline,
    borderTopColor: Ink.line,
    paddingTop: Space.lg,
  },
  phaseTitle: {
    ...Type.display,
    color: Ink.ink,
  },
  phaseBody: {
    ...Type.lead,
    color: Ink.ink2,
  },
  spacer: {
    flexGrow: 1,
    minHeight: Space.xl,
  },
  stopFrames: {
    gap: Space.sm,
    paddingTop: Space.xs,
    marginBottom: Space.xl,
  },
  keptLabel: {
    ...Type.monoCaption,
    color: Ink.ink2,
  },
  actions: {
    gap: Layout.loading.stackGap,
    paddingTop: Space.md,
  },
});
