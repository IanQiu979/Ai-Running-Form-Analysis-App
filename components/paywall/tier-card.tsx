/**
 * Each plan has a fixed count of rules. This ornament is independent of the order the
 * server-confirmed tier appears in and has no bearing on quota. Keep it in its own row
 * above the price so large text can wrap freely. A current-plan label is a status only.
 */
import { StyleSheet, Text, View } from 'react-native';

import { SquareButton } from '@/components/ui/square-button';
import { SquareCard } from '@/components/ui/square-card';
import { TickIcon } from '@/components/ui/v23-icons';
import { Copy } from '@/constants/copy';
import { Ink, Layout, Space, Type } from '@/constants/v23-theme';

/** What this card's action currently is. `none` is a real state, not a placeholder: an Elite
 *  account is never offered "Upgrade to Pro" (that would be a downgrade wearing an upgrade's
 *  label), and a paid account is not told Free is its current plan — the page's Voluntary
 *  artboard draws the Free card with no control at all. */
export type TierCardCta =
  | { kind: 'none' }
  | { kind: 'current' }
  | { kind: 'upgrade'; label: string; busy: boolean; disabled: boolean; onPress: () => void };

/** The tier mark: a stack of rules at the top of the card's column. The page's own numbers
 *  (`width:28px;height:2px`, `gap:5px`); geometry is composition, not a token — it repeats
 *  nowhere else in the app. */
const MARK_RULE_WIDTH = 28;
const MARK_RULE_HEIGHT = 2;
const MARK_RULE_GAP = 5;
/** The tallest rung the ladder currently climbs to. Only the RESERVED height depends on it: a card
 *  handed more rules than this still draws all of them, it just makes its own lane taller. */
const MARK_LADDER_MAX = 3;
export const MARK_LANE_HEIGHT =
  MARK_LADDER_MAX * MARK_RULE_HEIGHT + (MARK_LADDER_MAX - 1) * MARK_RULE_GAP;

export type TierCardProps = {
  name: string;
  price: string;
  detail: string;
  /** How many rules this tier's mark carries — 1, 2, 3 up the ladder. Ornament only; see header. */
  marks: number;
  cta: TierCardCta;
  testID?: string;
};

export function TierCard({ name, price, detail, marks, cta, testID }: TierCardProps) {
  const isCurrent = cta.kind === 'current';

  return (
    <SquareCard
      testID={testID}
      padding={0}
      tone={isCurrent ? 'selected' : 'raised'}
      style={[styles.card, isCurrent && styles.selected]}>
      {/* Decorative and inert: hidden from the a11y tree entirely, because the ladder it draws is
          already stated in words by the tier name, price and detail below it. It takes no
          touches, and it takes a FIXED slice of layout that does not vary with `marks`. */}
      <View
        testID={testID ? `${testID}-mark` : undefined}
        style={styles.mark}
        pointerEvents="none"
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants">
        {Array.from({ length: marks }, (_, i) => (
          <View key={i} testID={testID ? `${testID}-mark-${i}` : undefined} style={[styles.markRule, isCurrent && styles.selectedRule]} />
        ))}
      </View>
      <View style={styles.headerRow}>
        <Text style={styles.name} accessibilityRole="header">{name}</Text>
        <Text style={styles.price}>{price}</Text>
      </View>
      <Text style={styles.detail}>{detail}</Text>

      {cta.kind === 'current' && (
        <View style={styles.currentPlan}>
          <TickIcon color={Ink.signal} />
          <Text style={styles.currentPlanText}>{Copy.paywall.cta.current}</Text>
        </View>
      )}

      {cta.kind === 'upgrade' && (
        <View style={styles.upgrade}>
          <SquareButton
            variant="primary"
            label={cta.label}
            accessibilityHint={cta.busy ? Copy.paywall.purchase.pending : undefined}
            disabled={cta.disabled}
            busy={cta.busy}
            onPress={cta.onPress}
          />
        </View>
      )}
    </SquareCard>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: Space.sm,
    borderWidth: 0,
    borderTopWidth: Layout.hairline,
    backgroundColor: Ink.bg,
    paddingVertical: Space.lg,
  },
  selected: {
    backgroundColor: Ink.bgRaised,
    paddingHorizontal: Layout.cardPadding,
    borderTopColor: Ink.signal,
  },
  selectedRule: {
    backgroundColor: Ink.signal,
  },
  // The tier mark — see this file's header. In the card's normal flow, so it cannot be drawn over
  // the price beside it, with a reserved lane height so the card's type does not move because a
  // tier carries one more rule than another.
  mark: {
    alignSelf: 'flex-start',
    alignItems: 'flex-end',
    justifyContent: 'flex-start',
    minHeight: MARK_LANE_HEIGHT,
    gap: MARK_RULE_GAP,
  },
  markRule: {
    width: MARK_RULE_WIDTH,
    height: MARK_RULE_HEIGHT,
    backgroundColor: Ink.ink2,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    // Wraps rather than squeezing the price off the card at large Dynamic Type.
    flexWrap: 'wrap',
    gap: Space.sm,
  },
  name: {
    ...Type.display,
    color: Ink.ink,
  },
  price: {
    ...Type.mono,
    flexShrink: 1,
    color: Ink.ink,
  },
  detail: {
    ...Type.lead,
    color: Ink.ink2,
  },
  currentPlan: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.sm,
    marginTop: Space.sm,
  },
  currentPlanText: {
    ...Type.eyebrow,
    color: Ink.signal,
    flexShrink: 1,
  },
  upgrade: {
    marginTop: Space.sm,
  },
});
