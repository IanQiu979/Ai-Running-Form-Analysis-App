import { act, fireEvent, render, screen } from '@testing-library/react-native';

import { AnalyzedFramesStrip } from '../analyzed-frames-strip';
import type { AnalysisFrameSlot } from '@/lib/result-frames';

jest.mock('react-native-safe-area-context', () =>
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  require('react-native-safe-area-context/jest/mock').default
);

const SLOTS: AnalysisFrameSlot[] = [
  { path: 'user/analysis/frame-001.jpg', uri: 'https://project.supabase.co/storage/v1/object/sign/media/user/analysis/frame-001.jpg?token=token-001', status: 'ready' },
  { path: 'user/analysis/frame-002.jpg', uri: null, status: 'loading' },
  { path: 'user/analysis/frame-003.jpg', uri: null, status: 'unavailable' },
  { path: 'user/analysis/frame-004.jpg', uri: 'https://project.supabase.co/storage/v1/object/sign/media/user/analysis/frame-004.jpg?token=token-004', status: 'ready' },
];

describe('AnalyzedFramesStrip', () => {
  it('preserves frame count and order across ready, loading, and unavailable slots', async () => {
    await render(<AnalyzedFramesStrip slots={SLOTS} />);

    expect(screen.getByText('Frames analyzed')).toBeTruthy();
    expect(screen.getAllByTestId(/^analyzed-frame-slot-/)).toHaveLength(4);
    expect(screen.getByTestId('analyzed-frame-image-0').props.source[0]).toEqual({
      uri: 'https://project.supabase.co/storage/v1/object/sign/media/user/analysis/frame-001.jpg?token=token-001',
    });
    expect(screen.getByTestId('analyzed-frame-loading-1')).toBeTruthy();
    expect(screen.getByTestId('analyzed-frame-unavailable-2')).toBeTruthy();
    expect(screen.getByTestId('analyzed-frame-image-3').props.source[0]).toEqual({
      uri: 'https://project.supabase.co/storage/v1/object/sign/media/user/analysis/frame-004.jpg?token=token-004',
    });
    expect(screen.getByLabelText('Frame 1 of 4')).toBeTruthy();
    expect(screen.getByLabelText('Frame 4 of 4')).toBeTruthy();
  });

  it('renders nothing when there are no stored frame slots', async () => {
    await render(<AnalyzedFramesStrip slots={[]} />);

    expect(screen.queryByTestId('analyzed-frames-strip')).toBeNull();
    expect(screen.queryByText('Frames analyzed')).toBeNull();
  });

  it('opens the tapped ready frame in the paged viewer and closes from both controls', async () => {
    await render(<AnalyzedFramesStrip slots={SLOTS} reduceMotion={false} />);

    await act(async () => {
      fireEvent.press(screen.getByLabelText('Frame 4 of 4'));
    });

    const modal = screen.getByTestId('analyzed-frame-viewer');
    expect(modal.props.animationType).toBe('fade');
    expect(screen.getByTestId('analyzed-frame-viewer-surface').props.accessibilityViewIsModal).toBe(true);
    expect(screen.getByTestId('analyzed-frame-viewer-list').props.initialScrollIndex).toBe(3);
    expect(screen.getByTestId('analyzed-frame-viewer-image-3').props.contentFit).toBe('contain');
    expect(screen.getByTestId('analyzed-frame-viewer-image-3').props.cachePolicy).toBe('none');

    await act(async () => {
      fireEvent.press(screen.getByTestId('analyzed-frame-viewer-close'));
    });
    expect(screen.queryByTestId('analyzed-frame-viewer')).toBeNull();

    await act(async () => {
      fireEvent.press(screen.getByLabelText('Frame 1 of 4'));
    });
    await act(async () => {
      screen.getByTestId('analyzed-frame-viewer').props.onRequestClose();
    });
    expect(screen.queryByTestId('analyzed-frame-viewer')).toBeNull();
  });

  it('disables the modal transition when reduced motion is requested', async () => {
    await render(<AnalyzedFramesStrip slots={SLOTS} reduceMotion />);

    await act(async () => {
      fireEvent.press(screen.getByLabelText('Frame 1 of 4'));
    });

    expect(screen.getByTestId('analyzed-frame-viewer').props.animationType).toBe('none');
  });

  it('replaces an image that fails to load with the fallback without removing its slot', async () => {
    await render(<AnalyzedFramesStrip slots={SLOTS} />);

    expect(screen.getByTestId('analyzed-frame-image-0').props.cachePolicy).toBe('none');
    await act(async () => {
      fireEvent(screen.getByTestId('analyzed-frame-image-0'), 'onError', {
        nativeEvent: { error: 'signed URL expired' },
      });
    });

    expect(screen.queryByTestId('analyzed-frame-image-0')).toBeNull();
    expect(screen.getByTestId('analyzed-frame-unavailable-0')).toBeTruthy();
    expect(screen.getAllByTestId(/^analyzed-frame-slot-/)).toHaveLength(4);
    expect(screen.getByTestId('result-hero-image').props.source[0].uri).toBe(SLOTS[3].uri);
  });

  it('opens the full-screen viewer from the large frame and keeps the last viewed selection', async () => {
    await render(<AnalyzedFramesStrip slots={SLOTS} reduceMotion />);
    expect(screen.getByTestId('result-hero-image').props.transition.duration).toBe(0);
    expect(screen.getByTestId('analyzed-frame-slot-0').props.accessibilityState.selected).toBe(true);
    await act(async () => {
      fireEvent.press(screen.getByTestId('result-hero-open'));
    });
    const list = screen.getByTestId('analyzed-frame-viewer-list');
    expect(list.props.initialScrollIndex).toBe(0);
    const { offset } = list.props.getItemLayout(null, 3);
    await act(async () => {
      fireEvent(list, 'momentumScrollEnd', { nativeEvent: { contentOffset: { x: offset } } });
    });
    await act(async () => {
      fireEvent.press(screen.getByTestId('analyzed-frame-viewer-close'));
    });
    expect(screen.getByTestId('result-hero-image').props.source[0].uri).toBe(SLOTS[3].uri);
    expect(screen.getByTestId('analyzed-frame-slot-3').props.accessibilityState.selected).toBe(true);
  });

  it('treats a ready slot whose URL is not a signed media link as unavailable', async () => {
    await render(
      <AnalyzedFramesStrip
        slots={[
          {
            path: 'user/analysis/frame-001.jpg',
            uri: 'https://project.supabase.co/storage/v1/object/public/media/user/analysis/frame-001.jpg',
            status: 'ready',
          },
        ]}
      />
    );

    expect(screen.queryByTestId('analyzed-frame-image-0')).toBeNull();
    expect(screen.getByTestId('analyzed-frame-unavailable-0')).toBeTruthy();
    expect(screen.getByTestId('analyzed-frame-slot-0').props.accessibilityState.disabled).toBe(true);
  });
});
