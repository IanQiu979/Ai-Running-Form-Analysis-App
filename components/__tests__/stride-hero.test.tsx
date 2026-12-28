import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { StrideHero } from '../stride-hero';
import { Copy } from '@/constants/copy';
import { PACE_PILLARS } from '@shared/pace';

const mockPlay = jest.fn();
const mockPause = jest.fn();
jest.mock('expo-video', () => ({
  VideoView: () => null,
  useVideoPlayer: () => ({ play: mockPlay, pause: mockPause, addListener: () => ({ remove: jest.fn() }) }),
}));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) }));

const copy = Copy.entry.hero;
it('keeps each focus available on a labeled still without autoplay or measured values', async () => {
  mockPlay.mockClear();
  await render(<StrideHero reduceMotion />);
  expect(screen.getByLabelText(copy.a11yLabel)).toBeTruthy();
  for (const id of PACE_PILLARS) {
    await act(async () => { fireEvent.press(screen.getByTestId('focus-' + id)); });
    expect(screen.getByText(copy.callout[id].sub)).toBeTruthy();
    expect(screen.getByTestId('focus-' + id).props.accessibilityState.selected).toBe(true);
  }
  expect(screen.queryByText(/°|spm|\d+ ms/)).toBeNull();
  expect(mockPlay).not.toHaveBeenCalled();
});
it('lets the viewer pause and return to the full stride', async () => {
  await render(<StrideHero />);
  expect(mockPlay).toHaveBeenCalled();
  await act(async () => { fireEvent.press(screen.getByText(copy.pause)); });
  expect(mockPause).toHaveBeenCalled();
  await act(async () => { fireEvent.press(screen.getByTestId('focus-armSwing')); });
  await act(async () => { fireEvent.press(screen.getByText(copy.full)); });
  expect(screen.getByText(copy.title)).toBeTruthy();
});
