/**
 * The age choice (2026-09-20) — two options and, under the second, the parent/guardian
 * attestation. Guest onboarding uses selectable cards. The sign-up and OAuth gates use rows.
 *
 * Controlled and stateless: the host owns `value` and `guardianConsent` because the host's submit
 * gate has to read them (the sign-up button, the gate's Continue), and a choice that lived in here
 * would have to be read back through a ref. `selectionOf()` is the one pure rule all hosts share —
 * "is this a complete, sendable choice?" — so the button gate and the request body cannot disagree.
 *
 * The drawn idiom is shared with `components/upload-consent-checkbox.tsx`: the V23 sheet draws one square for both a
 * checkbox and a radio (a smaller `ink` square when a radio is selected, a check glyph when a box is
 * ticked). Under 13 is not offered — `eligibility` says so in one line — so there is nothing to
 * disable and nothing to refuse client-side: a user who is under 13 has no option to pick.
 */
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { CheckIcon } from '@/components/ui/v23-icons';
import { Copy } from '@/constants/copy';
import { Ink, Layout, Space, Type } from '@/constants/v23-theme';
import type { AgeBand, AgeBandChoice } from '@shared/age-band';

type Props = {
  value: AgeBand | null;
  onChange: (band: AgeBand) => void;
  guardianConsent: boolean;
  onToggleGuardianConsent: () => void;
  disabled?: boolean;
  cards?: boolean;
  /** Prefix for the three testIDs (`-18-plus`, `-13-17`, `-guardian-consent`). */
  testIDPrefix: string;
};

/**
 * The complete choice a host may send, or `null` while the form is not sendable: no band picked,
 * or 13–17 picked without the attestation. One rule, shared by all hosts' submit gates.
 */
export function selectionOf(value: AgeBand | null, guardianConsent: boolean): AgeBandChoice | null {
  if (value === null) return null;
  if (value === '13_17' && !guardianConsent) return null;
  return { ageBand: value, guardianConsent: value === '13_17' };
}

export function AgeBandChoiceGroup({
  value,
  onChange,
  guardianConsent,
  onToggleGuardianConsent,
  disabled = false,
  cards = false,
  testIDPrefix,
}: Props) {
  return (
    <View style={styles.group} accessibilityRole="radiogroup" accessibilityLabel={Copy.auth.ageBand.legend}>
      {cards ? (
        <Text style={styles.instructions}>
          {Copy.auth.ageBand.eligibility} If you’re 13–17, a parent or guardian must agree.
        </Text>
      ) : (
        <Text style={styles.legend}>{Copy.auth.ageBand.legend}</Text>
      )}
      <RadioRow
        card={cards}
        testID={`${testIDPrefix}-18-plus`}
        selected={value === '18_plus'}
        label={Copy.auth.ageBand.option.adult}
        accessibilityLabel={Copy.auth.ageBand.a11y.adult}
        disabled={disabled}
        onPress={() => onChange('18_plus')}
      />
      <RadioRow
        card={cards}
        testID={`${testIDPrefix}-13-17`}
        selected={value === '13_17'}
        label={cards ? '13–17' : Copy.auth.ageBand.option.minor}
        accessibilityLabel={cards ? 'I am 13 to 17' : Copy.auth.ageBand.a11y.minor}
        disabled={disabled}
        onPress={() => onChange('13_17')}
      />
      {value === '13_17' && (
        // The attestation is drawn only once 13–17 is picked, and it is a separate, affirmative
        // tick — never pre-checked, never folded into the option itself. Choosing the option says
        // "I am 13–17"; ticking this says "and my parent or guardian agrees". The server requires
        // both (`guardian_consent_required`), and so does `selectionOf` above.
        <Pressable
          testID={`${testIDPrefix}-guardian-consent`}
          onPress={onToggleGuardianConsent}
          disabled={disabled}
          accessibilityRole="checkbox"
          accessibilityState={{ checked: guardianConsent, disabled }}
          accessibilityLabel={Copy.auth.ageBand.guardian.checkbox}
          style={[styles.row, !cards && styles.guardianRow]}
          hitSlop={Space.sm}>
          <View style={[styles.box, guardianConsent ? styles.boxChecked : styles.boxUnchecked,
            cards && (guardianConsent ? styles.guestChecked : styles.idleIndicator)]}>
            {guardianConsent ? <CheckIcon /> : null}
          </View>
          {/* Legal text wraps; it must never end in an ellipsis. */}
          <Text style={cards ? styles.rowLabel : styles.guardianLabel}>{Copy.auth.ageBand.guardian.checkbox}</Text>
        </Pressable>
      )}
      {!cards && <Text style={styles.eligibility}>{Copy.auth.ageBand.eligibility}</Text>}
    </View>
  );
}

function RadioRow({
  card,
  testID,
  selected,
  label,
  accessibilityLabel,
  disabled,
  onPress,
}: {
  card: boolean;
  testID: string;
  selected: boolean;
  label: string;
  accessibilityLabel: string;
  disabled: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="radio"
      accessibilityState={{ checked: selected, disabled }}
      accessibilityLabel={accessibilityLabel}
      style={[styles.row, card && styles.card, card && selected && styles.cardSelected]}
      hitSlop={card ? undefined : Space.sm}>
      <View style={[
        styles.box,
        selected ? styles.radioSelected : styles.boxUnchecked,
        card && (selected ? styles.activeIndicator : styles.idleIndicator),
      ]}>
        {selected ? <View style={[styles.radioMark, card && styles.activeMark]} /> : null}
      </View>
      <Text style={[styles.rowLabel, card && styles.cardLabel]}>{label}</Text>
    </Pressable>
  );
}

// Shared with upload-consent-checkbox.tsx: the 20 pt square sits 2 pt down so it centres on the first line
// of a bodySm label; the selected-radio mark is a 10 pt `ink` square inside it.
const BOX_TOP_OFFSET = 2;
const RADIO_MARK_SIZE = 10;

const styles = StyleSheet.create({
  group: {
    gap: Space.md,
  },
  legend: {
    ...Type.label,
    color: Ink.ink2,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Space.md,
    minHeight: Layout.hitTarget,
  },
  instructions: {
    ...Type.body,
    color: Ink.ink2,
    marginBottom: Space.sm,
  },
  card: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    paddingHorizontal: Layout.cardPadding,
    paddingVertical: Space.xl,
    borderWidth: Layout.hairline,
    borderColor: Ink.line,
    backgroundColor: Ink.bgRaised,
  },
  cardSelected: {
    borderColor: Ink.signal,
    backgroundColor: Ink.bgSelected,
  },
  cardLabel: { ...Type.h2 },
  guestChecked: { backgroundColor: Ink.signal, borderColor: Ink.signal },
  activeIndicator: { borderColor: Ink.signal },
  idleIndicator: { borderColor: Ink.ink2 },
  activeMark: { backgroundColor: Ink.signal },
  guardianRow: {
    // Indented under the 13–17 option it belongs to: the square's width plus the row gap.
    paddingStart: Layout.consentCheckbox + Space.md,
  },
  box: {
    width: Layout.consentCheckbox,
    height: Layout.consentCheckbox,
    marginTop: BOX_TOP_OFFSET,
    borderWidth: Layout.hairline,
    borderRadius: Layout.radius,
    alignItems: 'center',
    justifyContent: 'center',
  },
  boxUnchecked: {
    borderColor: Ink.line,
    backgroundColor: Ink.bgRaised,
  },
  boxChecked: {
    borderColor: Ink.ink,
    backgroundColor: Ink.ink,
  },
  radioSelected: {
    borderColor: Ink.ink,
    backgroundColor: Ink.bgRaised,
  },
  radioMark: {
    width: RADIO_MARK_SIZE,
    height: RADIO_MARK_SIZE,
    backgroundColor: Ink.ink,
  },
  rowLabel: {
    ...Type.bodySm,
    color: Ink.ink,
    flex: 1,
  },
  guardianLabel: {
    ...Type.small,
    color: Ink.ink2,
    flex: 1,
  },
  eligibility: {
    ...Type.small,
    color: Ink.ink2,
  },
});
