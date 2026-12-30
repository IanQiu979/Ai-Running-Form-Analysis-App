import { useRef, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AgeBandChoiceGroup, selectionOf } from '@/components/age-band-choice';
import { TurnstileWidget, type TurnstileWidgetHandle } from '@/components/turnstile-widget';
import { SquareButton } from '@/components/ui/square-button';
import { CheckIcon } from '@/components/ui/v23-icons';
import { UploadConsentCheckbox } from '@/components/upload-consent-checkbox';
import { Copy } from '@/constants/copy';
import { ContentWidth } from '@/constants/theme';
import { Ink, Layout, Space, Type } from '@/constants/v23-theme';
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
  process.env.EXPO_PUBLIC_SUPABASE_URL
);

export function GuestEntry() {
  const [open, setOpen] = useState(false);
  return (
    <View style={styles.entry} testID="guest-entry">
      <Text accessibilityRole="header" style={styles.title}>Ready when you are.</Text>
      <SquareButton label="Continue as guest" onPress={() => setOpen(true)} testID="guest-continue" />
      {open && <GuestChecks onClose={() => setOpen(false)} />}
    </View>
  );
}

// Mount only on demand. Back discards the age and consent selections and the one-use challenge.
function GuestChecks({ onClose }: { onClose: () => void }) {
  const insets = useSafeAreaInsets();
  const reduceMotion = useReducedMotion();
  const { corruptedSessionError, clearCorruptedSessionError } = useSession();
  const [age, setAge] = useState<AgeBand | null>(null);
  const [guardian, setGuardian] = useState(false);
  const [terms, setTerms] = useState(false);
  const [uploads, setUploads] = useState(false);
  const [token, setToken] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [challengeKey, setChallengeKey] = useState(0);
  const widget = useRef<TurnstileWidgetHandle>(null);
  const submitting = useRef(false);
  const choice = selectionOf(age, guardian);
  const unavailable = mapSignupWithCaptchaError('guest_unavailable');
  const challengeFailed = error === Copy.auth.error.captchaExpired || error === Copy.auth.error.captchaLoadFailed;
  useAnnounce(error);

  function close() {
    if (!submitting.current) onClose();
  }

  async function submit() {
    if (corruptedSessionError || submitting.current || !choice || !terms || !uploads || !token || !challenge) return;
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
    <Modal visible animationType={reduceMotion ? 'none' : 'slide'} onRequestClose={close} testID="guest-checks">
      <View style={[styles.screen, { paddingTop: insets.top }]}>
        <ScrollView contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + Space.xl }]}>
          <View style={styles.header}>
            <Text style={styles.eyebrow}>{Copy.entry.hero.brand}</Text>
            <SquareButton label="Back" variant="link" onPress={close} disabled={busy} testID="guest-close" />
          </View>
          <Text accessibilityRole="header" style={styles.heading}>Before your first run</Text>
          {corruptedSessionError && (
            <View>
              <Text style={styles.error} accessibilityRole="alert">
                We couldn’t restore your previous session. A new guest session won’t include your previous history.
              </Text>
              <SquareButton label="Start fresh" variant="secondary" onPress={clearCorruptedSessionError} />
            </View>
          )}
          <Text style={styles.body}>Your guest history stays linked to this device. Signing out will end your access to it.</Text>
          <AgeBandChoiceGroup value={age} onChange={(band) => { setAge(band); setGuardian(false); }}
            guardianConsent={guardian} onToggleGuardianConsent={() => setGuardian(value => !value)}
            disabled={busy} testIDPrefix="guest-age" />
          <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: terms, disabled: busy }}
            onPress={() => setTerms(value => !value)} disabled={busy} style={styles.terms} testID="guest-consent">
            <View style={[styles.box, terms && styles.checked]}>{terms && <CheckIcon />}</View>
            <Text style={styles.body}>{Copy.auth.consent.a11yLabel}</Text>
          </Pressable>
          <UploadConsentCheckbox checked={uploads} onToggle={() => setUploads(value => !value)}
            disabled={busy} testID="guest-future-uploads-consent" />
          {challenge ? (
            <TurnstileWidget key={challengeKey} ref={widget} siteKey={challenge.siteKey} baseUrl={challenge.baseUrl}
              onToken={(next) => {
                setToken(next);
                setError(current => current === Copy.auth.error.captchaExpired ||
                  current === Copy.auth.error.captchaLoadFailed ? null : current);
              }}
              onExpire={() => { setToken(null); setError(Copy.auth.error.captchaExpired); }}
              onError={() => { setToken(null); setError(Copy.auth.error.captchaLoadFailed); }} />
          ) : <Text style={styles.body}>{unavailable}</Text>}
          {error && <Text style={styles.error} accessibilityLiveRegion="polite">{error}</Text>}
          {challengeFailed && (
            <SquareButton label="Retry verification" variant="secondary" disabled={busy}
              onPress={() => { setError(null); setChallengeKey(key => key + 1); }} />
          )}
          <SquareButton label="Continue" testID="guest-submit" busy={busy}
            disabled={!!corruptedSessionError || busy || !challenge || !choice || !terms || !uploads || !token} onPress={submit} />
        </ScrollView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  entry: { width: '100%', gap: Space.lg },
  title: { ...Type.display, color: Ink.ink },
  screen: { flex: 1, backgroundColor: Ink.bg },
  content: {
    width: '100%', alignSelf: 'center', maxWidth: ContentWidth.readable,
    paddingHorizontal: Layout.gutter, paddingTop: Space.sm, gap: Space.lg,
  },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap' },
  eyebrow: { ...Type.label, color: Ink.signal },
  heading: { ...Type.h1, color: Ink.ink },
  body: { ...Type.bodySm, color: Ink.ink2, flexShrink: 1 },
  terms: { flexDirection: 'row', gap: Space.md, minHeight: Layout.hitTarget, alignItems: 'center' },
  box: {
    width: Layout.consentCheckbox, height: Layout.consentCheckbox,
    borderWidth: Layout.hairline, borderColor: Ink.line, backgroundColor: Ink.bgRaised,
    alignItems: 'center', justifyContent: 'center',
  },
  checked: { borderColor: Ink.ink, backgroundColor: Ink.ink },
  error: { ...Type.bodySm, color: Ink.danger },
});
