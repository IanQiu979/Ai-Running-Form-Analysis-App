import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Copy } from '@/constants/copy';
import { PACE_PILLARS } from '@shared/pace';

jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: () => ({ width: 393, height: 852, fontScale: 1, scale: 3 }),
}));
jest.mock('react-native-safe-area-context', () =>
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  require('react-native-safe-area-context/jest/mock').default
);
jest.mock('expo-router', () => ({ router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() }, useLocalSearchParams: () => ({}) }));

jest.mock('@/components/stride-hero', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { View } = require('react-native');
  return {
    StrideHero: ({ testID, active, focus }: { testID: string; active?: boolean; focus?: string }) => (
      <View testID={testID} accessibilityState={{ selected: active }} accessibilityLabel={focus ?? 'full'} />
    ),
  };
});
jest.mock('@/components/guest-entry', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { View } = require('react-native');
  return { GuestEntry: () => <View testID="mock-guest-entry" /> };
}, { virtual: true });
jest.mock('@/lib/auth', () => ({ signInWithGoogle: jest.fn() }));
jest.mock('@/lib/hibp', () => ({ checkPasswordBreached: jest.fn() }));
jest.mock('@/lib/signup-with-captcha', () => ({ signUpWithCaptcha: jest.fn(), applySignupSession: jest.fn() }));
jest.mock('@/lib/supabase', () => ({ supabase: { auth: { signInWithPassword: jest.fn() } } }));
jest.mock('@/lib/session-provider', () => ({ useSession: () => ({ deepLinkAuthError: null, clearDeepLinkAuthError: jest.fn(), corruptedSessionError: null, clearCorruptedSessionError: jest.fn() }) }));
jest.mock('@/components/turnstile-widget', () => ({ TurnstileWidget: () => null }));
const mockUseReducedMotion = jest.fn(() => false);
jest.mock('@/hooks/use-reduced-motion', () => ({ useReducedMotion: () => mockUseReducedMotion() }));

// eslint-disable-next-line @typescript-eslint/no-require-imports
const HeroScreen = require('../welcome').default;
const H = 800;
const scroll = () => screen.getByTestId('entry-scroll');
const hero = () => screen.getByTestId('entry-hero');
const focused = (id: string) => screen.getByTestId(`entry-pillar-${id}`);

beforeEach(() => mockUseReducedMotion.mockReturnValue(false));

async function scrollTo(y: number) {
  await act(async () => { fireEvent.scroll(scroll(), { nativeEvent: { contentOffset: { y, x: 0 } } }); });
}

it('shows a noninteractive Scroll down cue, recording instructions, the four runner chapters in order, then guest entry', async () => {
  await render(<HeroScreen />);
  expect(screen.getByText('Scroll down')).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Scroll down' })).toBeNull();
  expect(screen.queryByTestId('entry-hero-cue')).toBeNull();
  expect(screen.queryByText(Copy.entry.pillars.open)).toBeNull();
  expect(screen.queryByPlaceholderText(Copy.auth.email.placeholder)).toBeNull();
  expect(screen.getAllByText(Copy.entry.details.lede)).toHaveLength(1);
  const sections = screen.getAllByTestId(/^(entry-hero-section|entry-instruction|story-section-(posture|armSwing|cadence|elasticity)|entry-get-started)$/).map(n => n.props.testID);
  expect(sections).toEqual(['entry-hero-section', 'entry-instruction', ...PACE_PILLARS.map(id => 'story-section-' + id), 'entry-get-started']);
  expect(screen.getByTestId('mock-guest-entry')).toBeTruthy();
});

it('activates just the nearest runner chapter as the story scrolls in either direction', async () => {
  await render(<HeroScreen />);
  await act(async () => fireEvent(scroll(), 'layout', { nativeEvent: { layout: { height: H, width: 393, x: 0, y: 0 } } }));
  expect(hero().props.accessibilityState.selected).toBe(true);
  await scrollTo(H);
  expect(hero().props.accessibilityState.selected).toBe(false);
  for (const id of PACE_PILLARS) expect(focused(id).props.accessibilityState.selected).toBe(false);
  for (let i = 0; i < PACE_PILLARS.length; i++) {
    const id = PACE_PILLARS[i];
    await scrollTo((i + 2) * H);
    expect(hero().props.accessibilityState.selected).toBe(false);
    expect(focused(id).props.accessibilityLabel).toBe(id);
    for (const other of PACE_PILLARS) expect(focused(other).props.accessibilityState.selected).toBe(other === id);
  }
  await scrollTo(0);
  expect(hero().props.accessibilityState.selected).toBe(true);
  for (const id of PACE_PILLARS) expect(focused(id).props.accessibilityState.selected).toBe(false);
});

it('removes forced paging and preserves a scrollable story with reduced motion', async () => {
  mockUseReducedMotion.mockReturnValue(true);
  await render(<HeroScreen />);
  expect(scroll().props.snapToOffsets).toBeUndefined();
  expect(scroll().props.scrollEnabled).toBe(true);
  expect(screen.getByTestId('mock-guest-entry')).toBeTruthy();
});
