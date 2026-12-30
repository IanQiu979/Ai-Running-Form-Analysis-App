import { FunctionsHttpError } from '@supabase/supabase-js';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import * as SecureStore from 'expo-secure-store';

import { Copy } from '@/constants/copy';
import { startGuestSession } from '@/lib/signup-with-captcha';
import { grantConsent, UPLOAD_HEALTH_CONSENT, FUTURE_UPLOADS_ATTESTATION_CONSENT } from '@/lib/consent';
import { supabase } from '@/lib/supabase';
import { handleSignupWithCaptcha } from '@shared/signup-with-captcha';
import { GuestEntry } from '../guest-entry';

jest.mock('react-native-safe-area-context', () =>
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  require('react-native-safe-area-context/jest/mock').default
);
jest.mock('@/hooks/use-reduced-motion', () => ({ useReducedMotion: () => true }));
jest.mock('expo-crypto', () => ({
  ...jest.requireActual('expo-crypto'),
  getRandomBytesAsync: async (count: number) => new Uint8Array(count).fill(10),
}));
jest.mock('expo-secure-store', () => ({
  WHEN_UNLOCKED_THIS_DEVICE_ONLY: 1,
  setItemAsync: jest.fn().mockResolvedValue(undefined),
  getItemAsync: jest.fn().mockResolvedValue('0a'.repeat(32)),
  deleteItemAsync: jest.fn().mockResolvedValue(undefined),
}));
jest.mock('@/lib/session-provider', () => ({
  useSession: () => ({ corruptedSessionError: null, clearCorruptedSessionError: jest.fn() }),
}));
jest.mock('@/lib/supabase', () => ({
  supabase: { auth: { setSession: jest.fn() }, functions: { invoke: jest.fn() } },
}));
jest.mock('@/lib/consent', () => ({
  ...jest.requireActual('@/lib/consent'),
  grantConsent: jest.fn(),
}));
jest.mock('@/lib/turnstile-config', () => ({
  resolveTurnstileConfig: () => ({ siteKey: 'test', baseUrl: 'https://example.com/' }),
}));
const mockChallenge = jest.fn<void, [(token: string) => void, () => void]>();
jest.mock('@/components/turnstile-widget', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { Pressable } = require('react-native');
  return {
    TurnstileWidget: ({ onToken, onError, onExpire }: {
      onToken: (token: string) => void;
      onError: () => void;
      onExpire: () => void;
    }) => {
      mockChallenge(onToken, onExpire);
      return (<>
        <Pressable testID="mock-token" onPress={() => onToken('challenge-token')} />
        <Pressable testID="mock-error" onPress={onError} />
        <Pressable testID="mock-expire" onPress={onExpire} />
      </>);
    },
  };
});

const invoke = supabase.functions.invoke as jest.Mock;
const setSession = supabase.auth.setSession as jest.Mock;
beforeEach(() => {
  jest.clearAllMocks();
  setSession.mockResolvedValue({ error: null });
});

async function press(id: string) {
  await fireEvent.press(screen.getByTestId(id));
}

async function openChecks() {
  await render(<GuestEntry />);
  await press('guest-continue');
}

async function acceptAsAdult() {
  await press('guest-age-18-plus');
  await press('guest-next');
  await press('guest-consent');
  await press('guest-future-uploads-consent');
}

it('offers just guest entry and discards age, consent and challenge state when closed', async () => {
  await render(<GuestEntry />);
  expect(screen.getByText('Ready when you are.')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Continue as guest' })).toBeTruthy();
  expect(screen.getAllByRole('button')).toHaveLength(1);
  expect(screen.queryByText(/sample|demo|sign in|create account/i)).toBeNull();
  await press('guest-continue');
  await acceptAsAdult();
  await press('mock-token');
  expect(screen.getByTestId('guest-submit')).toBeEnabled();
  await press('guest-close');
  await press('guest-close');
  await press('guest-continue');
  expect(screen.getByTestId('guest-next')).toBeDisabled();
  await press('guest-age-18-plus');
  await press('guest-next');
  expect(screen.getByTestId('guest-consent')).not.toBeChecked();
  expect(screen.getByTestId('guest-future-uploads-consent')).not.toBeChecked();
  await press('guest-consent');
  await press('guest-future-uploads-consent');
  expect(screen.getByTestId('guest-submit')).toBeDisabled();
  expect(invoke).not.toHaveBeenCalled();
});

it('keeps verification and submission off the age page and requires a complete age choice', async () => {
  await openChecks();
  expect(screen.queryByTestId('mock-token')).toBeNull();
  expect(screen.queryByTestId('guest-submit')).toBeNull();
  expect(screen.queryByTestId('guest-consent')).toBeNull();
  expect(screen.getByTestId('guest-next')).toBeDisabled();
  await press('guest-next');
  await press('guest-age-13-17');
  expect(screen.getByTestId('guest-next')).toBeDisabled();
  await press('guest-next');
  await press('guest-age-guardian-consent');
  expect(screen.getByTestId('guest-next')).toBeEnabled();
  await press('guest-age-18-plus');
  await press('guest-age-13-17');
  expect(screen.getByTestId('guest-age-guardian-consent')).not.toBeChecked();
  expect(screen.getByTestId('guest-next')).toBeDisabled();
  expect(invoke).not.toHaveBeenCalled();
});

it('preserves age and agreements on Back but requires fresh verification', async () => {
  await openChecks();
  await press('guest-age-13-17');
  await press('guest-age-guardian-consent');
  await press('guest-next');
  await press('guest-consent');
  await press('guest-future-uploads-consent');
  await press('mock-token');
  expect(screen.getByTestId('guest-submit')).toBeEnabled();
  await press('guest-close');
  expect(screen.getByTestId('guest-age-guardian-consent')).toBeChecked();
  expect(screen.queryByTestId('mock-token')).toBeNull();
  await press('guest-next');
  expect(screen.getByTestId('guest-consent')).toBeChecked();
  expect(screen.getByTestId('guest-future-uploads-consent')).toBeChecked();
  expect(screen.getByTestId('guest-submit')).toBeDisabled();
  await press('mock-token');
  expect(screen.getByTestId('guest-submit')).toBeEnabled();
  expect(invoke).not.toHaveBeenCalled();
});

it('ignores late messages from verification that was dismissed with Back', async () => {
  await openChecks();
  await acceptAsAdult();
  const [lateToken, lateExpiry] = mockChallenge.mock.calls[mockChallenge.mock.calls.length - 1];
  await press('guest-close');
  await press('guest-next');
  await act(async () => lateToken('stale-token'));
  expect(screen.getByTestId('guest-submit')).toBeDisabled();
  await press('mock-token');
  await act(async () => lateExpiry());
  expect(screen.getByTestId('guest-submit')).toBeEnabled();
  expect(invoke).not.toHaveBeenCalled();
});

it.each(['guest-consent', 'guest-future-uploads-consent'])('blocks submission when %s is withdrawn', async id => {
  await openChecks();
  await acceptAsAdult();
  await press('mock-token');
  await press(id);
  expect(screen.getByTestId('guest-submit')).toBeDisabled();
  await press('guest-submit');
  expect(invoke).not.toHaveBeenCalled();
  expect(grantConsent).not.toHaveBeenCalled();
});

it.each([
  ['mock-error', Copy.auth.error.captchaLoadFailed],
  ['mock-expire', Copy.auth.error.captchaExpired],
])('invalidates verification on %s and lets the user retry', async (event, message) => {
  await openChecks();
  await acceptAsAdult();
  await press('mock-token');
  expect(screen.getByTestId('guest-submit')).toBeEnabled();
  await press(event);
  expect(screen.getByText(message)).toBeTruthy();
  expect(screen.getByTestId('guest-submit')).toBeDisabled();
  await fireEvent.press(screen.getByRole('button', { name: 'Retry verification' }));
  expect(screen.queryByText(message)).toBeNull();
  expect(screen.getByTestId('guest-submit')).toBeDisabled();
  await press('mock-token');
  expect(screen.getByTestId('guest-submit')).toBeEnabled();
  expect(invoke).not.toHaveBeenCalled();
});

it('requires both consents, CAPTCHA and guardian approval before applying the session returned by the edge handler', async () => {
  const record = jest.fn().mockResolvedValue({ outcome: 'recorded' });
  invoke.mockImplementationOnce(async (_name, options) => {
    const result = await handleSignupWithCaptcha({
      captchaVerifier: { verify: async token => token === 'challenge-token' },
      reserveGuest: async () => true,
      signUpClient: {
        signUp: async email => ({
          outcome: 'created',
          user: { id: 'guest-id', email },
          session: {
            accessToken: 'access', refreshToken: 'refresh', tokenType: 'bearer', expiresIn: 3600, expiresAt: null,
          },
        }),
        deleteUser: jest.fn(),
      },
      ageBandRecorder: { record },
    }, options.body, '192.0.2.1');
    return { data: result.body, error: null };
  });
  await openChecks();
  await press('guest-age-13-17');
  await press('guest-age-guardian-consent');
  await press('guest-next');
  await press('guest-consent');
  await press('guest-future-uploads-consent');
  expect(screen.getByTestId('guest-submit')).toBeDisabled();
  await press('mock-token');
  expect(invoke).not.toHaveBeenCalled();
  await act(async () => {
    await press('guest-submit');
    // WebCrypto hashes the device proof asynchronously inside the real handler.
    await invoke.mock.results[0].value;
  });
  const choice = { ageBand: '13_17', guardianConsent: true };
  expect(invoke).toHaveBeenCalledWith('signup-with-captcha', {
    method: 'POST', body: { mode: 'guest', guestProof: '0a'.repeat(32), captchaToken: 'challenge-token', ...choice },
  });
  await waitFor(() => expect(setSession).toHaveBeenCalledWith({ access_token: 'access', refresh_token: 'refresh' }));
  expect(SecureStore.setItemAsync).toHaveBeenCalledWith('pace.guest.guest-id', '0a'.repeat(32), {
    keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
  });
  expect(record).toHaveBeenCalledWith('guest-id', choice);
  expect(grantConsent).toHaveBeenCalledWith(UPLOAD_HEALTH_CONSENT);
  expect(grantConsent).toHaveBeenCalledWith(FUTURE_UPLOADS_ATTESTATION_CONSENT);
});

it.each([
  ['guest_rate_limited', 'Too many guest sessions. Please try again later.'],
  ['guest_unavailable', 'Guest access is unavailable right now. Please try again later.'],
  ['invalid_body', 'Guest access is unavailable right now. Please try again later.'],
])('fails closed for %s and requires a new CAPTCHA before retry', async (code, message) => {
  invoke.mockResolvedValueOnce({
    data: null, error: new FunctionsHttpError({ json: async () => ({ code, error: 'refused' }) }),
  });
  await openChecks();
  await acceptAsAdult();
  expect(screen.getByTestId('guest-submit')).toBeDisabled();
  await press('mock-token');
  await press('guest-submit');
  expect(await screen.findByText(message)).toBeTruthy();
  expect(setSession).not.toHaveBeenCalled();
  expect(grantConsent).not.toHaveBeenCalled();
  expect(screen.getByTestId('guest-submit')).toBeDisabled();
  await press('mock-token');
  expect(screen.getByTestId('guest-submit')).toBeEnabled();
});

it.each(['write', 'read', 'mismatch', 'cleanup'])(
  'does not request a guest slot if the device storage %s check fails',
  async failure => {
    const unavailable = new Error('Keychain unavailable');
    if (failure === 'write') jest.mocked(SecureStore.setItemAsync).mockRejectedValueOnce(unavailable);
    if (failure === 'read') jest.mocked(SecureStore.getItemAsync).mockRejectedValueOnce(unavailable);
    if (failure === 'mismatch') jest.mocked(SecureStore.getItemAsync).mockResolvedValueOnce('ab'.repeat(32));
    if (failure === 'cleanup') jest.mocked(SecureStore.deleteItemAsync).mockRejectedValueOnce(unavailable);
    const result = await startGuestSession('challenge-token', { ageBand: '18_plus', guardianConsent: false });
    expect(result).toEqual({ ok: false, code: 'guest_storage_unavailable' });
    expect(invoke).not.toHaveBeenCalled();
    expect(setSession).not.toHaveBeenCalled();
    expect(SecureStore.deleteItemAsync).toHaveBeenCalledWith('pace.guest.preflight');
  }
);
