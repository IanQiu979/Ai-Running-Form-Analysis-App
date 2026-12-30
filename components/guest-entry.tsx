import { useRef, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AgeBandChoiceGroup, selectionOf } from '@/components/age-band-choice';
import { TurnstileWidget, type TurnstileWidgetHandle } from '@/components/turnstile-widget';
import { SquareButton } from '@/components/ui/square-button';
import { ArrowRightIcon, BackIcon, CheckIcon, InfoIcon } from '@/components/ui/v23-icons';
import { UploadConsentCheckbox } from '@/components/upload-consent-checkbox';
import { Copy } from '@/constants/copy';
import { ContentWidth } from '@/constants/theme';
import { Ink, Layout, Motion, Space, Type } from '@/constants/v23-theme';
import { useReducedMotion } from '@/hooks/use-reduced-motion';
import { mapSignupWithCaptchaError } from '@/lib/auth-errors';
import { FUTURE_UPLOADS_ATTESTATION_CONSENT, grantConsent, UPLOAD_HEALTH_CONSENT } from '@/lib/consent';
import { useSession } from '@/lib/session-provider';
import { applySignupSession, startGuestSession } from '@/lib/signup-with-captcha';
import { resolveTurnstileConfig } from '@/lib/turnstile-config';
import { useAnnounce } from '@/lib/use-announce';
import type { AgeBand } from '@shared/age-band';

const challenge = resolveTurnstileConfig(
  process.env.EXPO_PUBLIC_TURNSTILE_SITE_KEY,
  process.env.EXPO_PUBLIC_TURNSTILE_HOSTNAME,
  process.env.EXPO_PUBLIC_SUPABASE_URL,
);

export function GuestEntry() {
  const [open, setOpen] = useState(false);
  return (
    <View style={styles.entry} testID="guest-entry">
      <Text accessibilityRole="header" style={styles.title}>
        Ready when you are.
      </Text>
      <SquareButton label="Continue as guest" onPress={() => setOpen(true)} testID="guest-continue" />
      {open && <GuestChecks onClose={() => setOpen(false)} />}
    </View>
  );
}

// Mount only on demand. Closing the modal discards the age and consent selections and the one-use challenge.
function GuestChecks({ onClose }: { onClose: () => void }) {
  const insets = useSafeAreaInsets();
  const reduceMotion = useReducedMotion();
  const { corruptedSessionError, clearCorruptedSessionError } = useSession();
  const [privacy, setPrivacy] = useState(false);
  const [age, setAge] = useState<AgeBand | null>(null);
  const [guardian, setGuardian] = useState(false);
  const [terms, setTerms] = useState(false);
  const [uploads, setUploads] = useState(false);
  const [token, setToken] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [challengeKey, setChallengeKey] = useState(0);
  const generation = useRef(0);
  const widget = useRef<TurnstileWidgetHandle>(null);
  const submitting = useRef(false);
  const choice = selectionOf(age, guardian);
  const unavailable = mapSignupWithCaptchaError('guest_unavailable');
  const challengeFailed =
    error === Copy.auth.error.captchaExpired || error === Copy.auth.error.captchaLoadFailed;
  useAnnounce(error);

  useAnnounce(privacy ? 'Step 2 of 2. Your privacy comes first.' : 'Step 1 of 2. Before your first run.');

  function restartChallenge() {
    // A departing WebView can still deliver a message after Back or Retry.
    setChallengeKey(++generation.current);
    setToken(null);
    setError(null);
  }

  function back() {
    if (submitting.current) return;
    if (!privacy) return onClose();
    restartChallenge();
    setPrivacy(false);
  }

  async function submit() {
    if (
      !privacy ||
      corruptedSessionError ||
      submitting.current ||
      !choice ||
      !terms ||
      !uploads ||
      !token ||
      !challenge
    )
      return;
    submitting.current = true;
    setBusy(true);
    setError(null);
    try {
      const result = await startGuestSession(token, choice);
      if (!result.ok) {
        const message = mapSignupWithCaptchaError(result.code);
        setError(message === Copy.auth.error.generic ? unavailable : message);
        return;
      }
      // SIGNED_IN drives the existing protected routes and SecureStore-backed session restore.
      await applySignupSession(result.session);
      // Capture retries missing grants. The server still refuses analysis without consent.
      await Promise.allSettled([
        grantConsent(UPLOAD_HEALTH_CONSENT),
        grantConsent(FUTURE_UPLOADS_ATTESTATION_CONSENT),
      ]);
    } catch {
      setError(unavailable);
    } finally {
      setToken(null);
      widget.current?.reset();
      submitting.current = false;
      setBusy(false);
    }
  }

  return (
    <Modal
      visible
      animationType={reduceMotion ? 'none' : 'slide'}
      onRequestClose={back}
      testID="guest-checks"
    >
      <View style={[styles.screen, { paddingTop: insets.top }]}>
        <View style={styles.header}>
          <Pressable
            testID="guest-close"
            accessibilityRole="button"
            accessibilityLabel="Back"
            disabled={busy}
            onPress={back}
            style={styles.back}
          >
            <BackIcon size={16} />
            <Text style={styles.label}>Back</Text>
          </Pressable>
          <Text style={styles.progress}>
            <Text style={styles.signal}>{privacy ? '02' : '01'}</Text> / 02
          </Text>
        </View>
        <ScrollView key={privacy ? 'privacy' : 'age'} contentContainerStyle={styles.scroll}>
          <Animated.View
            entering={reduceMotion ? undefined : FadeIn.duration(Motion.duration.page)}
            style={[styles.content, { paddingBottom: insets.bottom + Space.xl }]}
          >
            <Text accessibilityRole="header" style={styles.heading}>
              {privacy ? 'YOUR PRIVACY\nCOMES FIRST' : 'BEFORE YOUR\nFIRST RUN'}
            </Text>
            {corruptedSessionError && (
              <View>
                <Text style={styles.error} accessibilityRole="alert">
                  We couldn’t restore your previous session. A new guest session won’t include your previous
                  history.
                </Text>
                <SquareButton label="Start fresh" variant="secondary" onPress={clearCorruptedSessionError} />
              </View>
            )}
            {privacy ? (
              <>
                <View style={styles.agreements}>
                  <Pressable
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: terms, disabled: busy }}
                    onPress={() => setTerms((value) => !value)}
                    disabled={busy}
                    style={styles.terms}
                    testID="guest-consent"
                  >
                    <View style={[styles.box, terms && styles.checked]}>{terms && <CheckIcon />}</View>
                    <Text style={styles.body}>I agree to the Terms of Service and Privacy Policy.</Text>
                  </Pressable>
                  <UploadConsentCheckbox
                    checked={uploads}
                    onToggle={() => setUploads((value) => !value)}
                    disabled={busy}
                    testID="guest-future-uploads-consent"
                    guest
                  />
                </View>
                {challenge ? (
                  <TurnstileWidget
                    key={challengeKey}
                    ref={widget}
                    siteKey={challenge.siteKey}
                    baseUrl={challenge.baseUrl}
                    onToken={(next) => {
                      if (generation.current !== challengeKey || submitting.current) return;
                      setToken(next);
                      setError((current) =>
                        current === Copy.auth.error.captchaExpired ||
                        current === Copy.auth.error.captchaLoadFailed
                          ? null
                          : current,
                      );
                    }}
                    onExpire={() => {
                      if (generation.current !== challengeKey) return;
                      setToken(null);
                      setError(Copy.auth.error.captchaExpired);
                    }}
                    onError={() => {
                      if (generation.current !== challengeKey) return;
                      setToken(null);
                      setError(Copy.auth.error.captchaLoadFailed);
                    }}
                  />
                ) : (
                  <Text style={styles.body}>{unavailable}</Text>
                )}
                {error && (
                  <Text style={styles.error} accessibilityLiveRegion="polite">
                    {error}
                  </Text>
                )}
                {challengeFailed && (
                  <SquareButton
                    label="Retry verification"
                    variant="secondary"
                    disabled={busy}
                    onPress={restartChallenge}
                  />
                )}
              </>
            ) : (
              <>
                <AgeBandChoiceGroup
                  cards
                  value={age}
                  onChange={(band) => {
                    setAge(band);
                    setGuardian(false);
                  }}
                  guardianConsent={guardian}
                  onToggleGuardianConsent={() => setGuardian((value) => !value)}
                  disabled={busy}
                  testIDPrefix="guest-age"
                />
                <View style={styles.note}>
                  <InfoIcon />
                  <Text style={styles.body}>
                    Your guest history stays linked to this device. Signing out will end your access to it.
                  </Text>
                </View>
              </>
            )}
            <View style={styles.footer}>
              {privacy ? (
                <SquareButton
                  key="submit"
                  label="Continue"
                  testID="guest-submit"
                  busy={busy}
                  trailing={<ArrowRightIcon />}
                  style={styles.primary}
                  disabled={
                    !!corruptedSessionError || busy || !challenge || !choice || !terms || !uploads || !token
                  }
                  onPress={submit}
                />
              ) : (
                <SquareButton
                  key="next"
                  label="Continue"
                  testID="guest-next"
                  trailing={<ArrowRightIcon />}
                  style={styles.primary}
                  disabled={!choice || !!corruptedSessionError}
                  onPress={() => {
                    if (choice && !corruptedSessionError) setPrivacy(true);
                  }}
                />
              )}
            </View>
          </Animated.View>
        </ScrollView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  entry: { width: '100%', gap: Space.lg },
  title: { ...Type.display, color: Ink.ink },
  screen: { flex: 1, backgroundColor: Ink.bg },
  scroll: { flexGrow: 1 },
  content: {
    flexGrow: 1,
    width: '100%',
    alignSelf: 'center',
    maxWidth: ContentWidth.readable,
    paddingHorizontal: Layout.gutter,
    paddingTop: Space.xl,
    gap: Space.xl,
  },
  header: {
    width: '100%',
    maxWidth: ContentWidth.readable,
    alignSelf: 'center',
    paddingHorizontal: Layout.gutter,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  back: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, minHeight: Layout.hitTarget },
  label: { ...Type.label, color: Ink.ink },
  progress: { ...Type.label, color: Ink.ink2, fontVariant: ['tabular-nums'] },
  signal: { color: Ink.signal },
  heading: { ...Type.displayLg, color: Ink.ink },
  body: { ...Type.bodySm, color: Ink.ink2, flexShrink: 1 },
  note: { flexDirection: 'row', gap: Space.md, alignItems: 'flex-start' },
  agreements: { gap: Space.lg },
  terms: {
    flexDirection: 'row',
    gap: Space.md,
    minHeight: Layout.hitTarget,
    alignItems: 'flex-start',
    borderBottomWidth: Layout.hairline,
    borderColor: Ink.line,
    paddingVertical: Space.lg,
  },
  box: {
    width: Layout.consentCheckbox,
    height: Layout.consentCheckbox,
    borderWidth: Layout.hairline,
    borderColor: Ink.ink2,
    backgroundColor: Ink.bgRaised,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checked: { borderColor: Ink.signal, backgroundColor: Ink.signal },
  footer: { marginTop: 'auto' },
  primary: { backgroundColor: Ink.signal },
  error: { ...Type.bodySm, color: Ink.danger },
});
