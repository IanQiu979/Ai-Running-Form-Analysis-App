import { render, screen } from '@testing-library/react-native';
import { StrideHero } from '../stride-hero';
import { Copy } from '@/constants/copy';
import { PACE_PILLARS } from '@shared/pace';

const mockPlay = jest.fn();
const mockPause = jest.fn();
const mockPlayer = { play: mockPlay, pause: mockPause, addListener: () => ({ remove: jest.fn() }) };
jest.mock('expo-video', () => ({
  VideoView: () => null,
  useVideoPlayer: () => mockPlayer,
}));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) }));

const copy = Copy.entry.hero;
beforeEach(() => { mockPlay.mockClear(); mockPause.mockClear(); });

it('introduces the four pillars as static labels, without pause or focus buttons', async () => {
  await render(<StrideHero />);
  expect(screen.getByLabelText(copy.a11yLabel)).toBeTruthy();
  expect(screen.queryByText(Copy.entry.details.lede)).toBeNull();
  for (const id of PACE_PILLARS) {
    expect(screen.getByText(copy.callout[id].name)).toBeTruthy();
  }
  expect(screen.queryByRole('button')).toBeNull();
  expect(screen.queryByText(copy.pause)).toBeNull();
  expect(mockPlay).toHaveBeenCalled();
});

it.each(PACE_PILLARS)('shows the %s focus as a labeled still with reduced motion', async (id) => {
  // The welcome story determines the focus from scroll position, not a button tap.
  await render(<StrideHero reduceMotion focus={id} />);
  expect(screen.queryByText(Copy.entry.details.lede)).toBeNull();
  expect(screen.getByText(copy.callout[id].sub)).toBeTruthy();
  expect(screen.queryByRole('button')).toBeNull();
  expect(screen.queryByText(/°|spm|\d+ ms/)).toBeNull();
  expect(mockPlay).not.toHaveBeenCalled();
});

it('does not start a video player for an off-screen story chapter', async () => {
  await render(<StrideHero active={false} />);
  expect(screen.getByLabelText(copy.a11yLabel)).toBeTruthy();
  expect(mockPlay).not.toHaveBeenCalled();
  expect(mockPause).not.toHaveBeenCalled();
});
