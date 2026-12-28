/**
 * The offline banner (issue #93) — `Copy.offline.banner`, "Persistent light banner while offline"
 * (`docs/design/copy-deck.md` § Cross-cutting — Offline). Mounted once, globally, in
 * `app/_layout.tsx` — the deck names "Source picker / Capture screens" as where it's needed, but
 * a banner that only watches connectivity on two of many screens would just move the "confusing
 * hang" this issue exists to close from those two screens onto every other one; a single global
 * mount is the honest version of "persistent" the deck actually describes. Renders nothing at all
 * while online — never a disabled/empty banner shell, the same discipline
 * `components/partial-result-banner.tsx` uses (only ever mounted when there's something true to
 * say).
 *
 * This is a passive NOTICE, not a gate: its own copy says so ("capture still works"). The gate is
 * `lib/connectivity.ts`'s `checkConnectivity()`, called at the specific network-dependent call
 * sites this issue's report hands off — this component never blocks anything itself, it only
 * tells the user their state.
 *
 * M4 (v23-ux-audit-r1): this used to render as an absolutely-positioned overlay above the Stack,
 * which meant it covered every screen's own top row — on `/capture/extracting` it sat directly
 * over the screen's own "PREPARING YOUR ANALYSIS" title. It is now a normal-flow sibling rendered
 * BEFORE `<Stack>` in `app/_layout.tsx`'s column, so while it's visible it pushes the Stack (and
 * therefore every screen's content) down by its own height instead of drawing over it, and while
 * it's hidden (`isOffline: false`) it contributes nothing to layout, same as before.
 */
import { StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { WifiOffIcon } from '@/components/ui/v23-icons';
import { Copy } from '@/constants/copy';
import { Ink, Layout, Space, Type } from '@/constants/v23-theme';
import { useIsOffline } from '@/lib/connectivity';
import { useAnnounce } from '@/lib/use-announce';

export function OfflineBanner() {
  // expo-router's root wraps the whole app in a SafeAreaProvider (ExpoRoot.js), so this resolves
  // real insets from anywhere under app/ with no provider of its own to set up here.
  const insets = useSafeAreaInsets();
  const isOffline = useIsOffline();
  // Issue #11: `accessibilityLiveRegion="polite"` on the Text below is Android-only — this is the
  // iOS complement, same pattern as app/(auth)/sign-in.tsx. Called before the early return below
  // (React's hook-order rule), so it always runs; `null` while online is a no-op.
  useAnnounce(isOffline ? Copy.offline.banner : null);

  if (!isOffline) {
    return null;
  }

  return (
    <View style={[styles.container, { paddingTop: insets.top + Space.md }]}>
      <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <WifiOffIcon color={Ink.ink} size={Space.xl} />
      </View>
      <Text
        testID="offline-banner-text"
        style={styles.text}
        accessibilityRole="text"
        accessibilityLiveRegion="polite">
        {Copy.offline.banner}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Ink.bgRaised,
    borderBottomWidth: Layout.hairline,
    borderBottomColor: Ink.line,
    gap: Space.md,
    paddingHorizontal: Layout.gutter,
    paddingBottom: Space.md,
  },
  text: {
    flex: 1,
    color: Ink.ink,
    ...Type.bodySmMedium,
  },
});
