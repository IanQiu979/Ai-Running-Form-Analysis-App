/** An incomplete report can be a perfectly valid response to a photo. Show its coverage
 *  ahead of the score regardless of whether it was also a fallback response. */
import { StyleSheet, Text, View } from 'react-native';

import { Copy } from '@/constants/copy';
import { Ink, Layout, Space, Type } from '@/constants/v23-theme';
import { formatPartialBannerBody } from '@/lib/pace-readout';

type Props = {
  assessedCount: number;
  mediaType: 'photo' | 'video';
};

export function PartialResultBanner({ assessedCount, mediaType }: Props) {
  return (
    <View testID="partial-result-banner" style={styles.notice}>
      <Text testID="partial-banner-title" accessibilityRole="header" style={styles.title}>
        {Copy.result.partial.banner.title}
      </Text>
      <Text testID="partial-banner-body" style={styles.body}>
        {formatPartialBannerBody(assessedCount, mediaType)}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  notice: {
    gap: Space.sm,
    paddingLeft: Space.lg,
    borderLeftColor: Ink.signal,
    borderLeftWidth: Layout.scoreBar,
  },
  title: { ...Type.eyebrow, color: Ink.signal },
  body: { ...Type.lead, color: Ink.ink },
});
