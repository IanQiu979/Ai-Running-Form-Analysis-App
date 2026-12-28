import { act, fireEvent, render, screen } from '@testing-library/react-native';

import { Copy } from '@/constants/copy';
import type { HistoryListItem } from '@/lib/history';
import { proTierOutcome } from '@/lib/pace-fixtures';
import { supabase } from '@/lib/supabase';
import { FramePreview } from '../frame-preview';

// Only mock the network. The preview must enforce both the canonical object paths
// before signing and the private URL policy when the signed batch comes back.
jest.mock('@/lib/supabase', () => ({
  supabase: { storage: { from: jest.fn() } },
}));

const createSignedUrls = jest.fn();
const storage = supabase.storage.from as jest.MockedFunction<typeof supabase.storage.from>;

function clip(owner: string): HistoryListItem {
  return {
    id: 'run',
    createdAt: '2026-09-05T00:00:00.000Z',
    mediaType: 'video',
    mediaPaths: ['01', '02', '03'].map((n) => `${owner}/run/frame-${n}.jpg`),
    outcome: proTierOutcome,
  };
}

function signed(path: string) {
  return {
    path,
    signedUrl: `https://project.supabase.co/storage/v1/object/sign/media/${path}?token=sample`,
    error: null,
  };
}

const preview = (item: HistoryListItem, owner?: string) => (
  <FramePreview item={item} owner={owner} testID="preview" style={{}} />
);

beforeEach(() => {
  createSignedUrls.mockReset();
  storage.mockReturnValue({ createSignedUrls } as never);
});

it('does not sign or display frames for a missing or mismatched owner', async () => {
  const item = clip('runner-a');
  const { rerender } = await render(preview(item));
  expect(screen.getByText(Copy.history.frameUnavailable)).toBeTruthy();

  await rerender(preview(item, 'runner-b'));
  expect(screen.getByText(Copy.history.frameUnavailable)).toBeTruthy();
  expect(screen.queryByTestId('preview')).toBeNull();
  expect(createSignedUrls).not.toHaveBeenCalled();
});

it('keeps a late response from a previous account out of the new preview', async () => {
  const previous = clip('runner-a');
  const current = clip('runner-b');
  let finish!: () => void;
  createSignedUrls.mockReturnValueOnce(new Promise((resolve) => {
    finish = () => resolve({ data: previous.mediaPaths.map(signed), error: null });
  })).mockResolvedValueOnce({ data: current.mediaPaths.map(signed), error: null });
  const { rerender } = await render(preview(previous, 'runner-a'));
  await rerender(preview(current, 'runner-b'));

  const expected = [{ uri: signed(current.mediaPaths[0]).signedUrl }];
  expect((await screen.findByTestId('preview')).props.source).toEqual(expected);
  await act(async () => { finish(); });
  expect(screen.getByTestId('preview').props.source).toEqual(expected);

  await rerender(preview(current));
  expect(screen.queryByTestId('preview')).toBeNull();
});

it('skips unsigned URLs, falls back in clip order on image failure, and stops when none remain', async () => {
  const item = clip('runner-a');
  const [first, second, third] = item.mediaPaths.map(signed);
  first.signedUrl = first.signedUrl.split('?')[0];
  createSignedUrls.mockResolvedValue({ data: [third, first, second], error: null });
  await render(preview(item, 'runner-a'));

  const image = await screen.findByTestId('preview');
  expect(image.props.source).toEqual([{ uri: second.signedUrl }]);
  expect(image.props.cachePolicy).toBe('none');
  await act(async () => {
    fireEvent(image, 'onError', { nativeEvent: { error: 'Expired' } });
  });
  expect(screen.getByTestId('preview').props.source).toEqual([{ uri: third.signedUrl }]);
  await act(async () => {
    fireEvent(screen.getByTestId('preview'), 'onError', { nativeEvent: { error: 'Missing' } });
  });
  expect(screen.queryByTestId('preview')).toBeNull();
  expect(screen.getByText(Copy.history.frameUnavailable)).toBeTruthy();
});
