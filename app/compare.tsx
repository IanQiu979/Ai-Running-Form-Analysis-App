/**
 * Elite comparison uses two stored outcomes, ordered by time. Server tier is checked on each
 * mount before the picker, summaries or signed previews appear. The pair, selection and image
 * state all belong to this session only. The existing delta helpers own arithmetic and nulls.
 */
import { router } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { PaceDeltaPanel } from '@/components/compare/pace-delta-panel';
import { FramePreview } from '@/components/history/frame-preview';
import { PaceReadout } from '@/components/pace-readout';
import { SquareButton } from '@/components/ui/square-button';
import { SquareIconButton } from '@/components/ui/square-icon-button';
import { TopBar } from '@/components/ui/top-bar';
import { AlertIcon, BackIcon, CheckIcon, LockIcon } from '@/components/ui/v23-icons';
import { Copy } from '@/constants/copy';
import { ScoreBandLabel } from '@/constants/theme';
import { Ink, Layout, Space, Type } from '@/constants/v23-theme';
import { orderByCreatedAt } from '@/lib/compare';
import { fetchHistoryList, formatHistoryDate, formatHistoryItemA11yLabel, type HistoryListItem } from '@/lib/history';
import { countAssessedPillars, overallA11yLabel } from '@/lib/pace-readout';
import { useSession } from '@/lib/session-provider';
import { getQuotaStatus } from '@/lib/subscription';
import { useAnnounce } from '@/lib/use-announce';
import { PACE_PILLARS } from '@shared/pace';

const MAX_SELECTED = 2;

const PRESSED_OPACITY = 0.6;
const DISABLED_OPACITY = 0.6;

type ListState =
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'locked' }
  | { status: 'ready'; items: HistoryListItem[] };

/** Mirrors `app/(tabs)/history.tsx`'s own `ActiveFlag` pattern: minted per load attempt, flipped
 * off on unmount/re-load, so a slow or superseded request can never overwrite newer state. */
type ActiveFlag = { active: boolean };

export default function CompareScreen() {
  const { session } = useSession();
  const owner = session?.user.id;
  // An identity change invalidates both the selected reports and the previous Elite check.
  return <CompareContent key={owner} owner={owner} />;
}

function CompareContent({ owner }: { owner?: string }) {
  const insets = useSafeAreaInsets();
  const safeTop = Math.max(insets.top, Space.lg);
  const safeBottom = Math.max(insets.bottom, Layout.canvas.safeBottom);
  const headerStyle = useMemo(() => [styles.header, { paddingTop: safeTop }], [safeTop]);
  const stickyCtaStyle = useMemo(() => [styles.stickyCta, { marginBottom: safeBottom }], [safeBottom]);
  const centerStyle = useMemo(() => [styles.centerBlock, { paddingBottom: safeBottom }], [safeBottom]);

  const [state, setState] = useState<ListState>({ status: 'loading' });
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [comparing, setComparing] = useState(false);
  const activeFlagRef = useRef<ActiveFlag>({ active: false });
  // Issue #11: the loading/error captions below carry `accessibilityLiveRegion="polite"`, which
  // is Android-only — this is the iOS complement, same pattern as app/(tabs)/index.tsx.
  useAnnounce(
    state.status === 'loading'
      ? Copy.compare.loading
      : state.status === 'error'
        ? Copy.compare.error.loadFailed
        : null
  );

  const load = useCallback(async (active: ActiveFlag) => {
    setState({ status: 'loading' });
    setSelectedIds([]);
    setComparing(false);

    // Tier and the analyses list are two independent reads with no ordering dependency between
    // them, so they run concurrently rather than one waiting on the other.
    const [quotaResult, historyResult] = await Promise.all([
      getQuotaStatus(),
      fetchHistoryList().then(
        (items) => ({ ok: true as const, items }),
        () => ({ ok: false as const })
      ),
    ]);

    if (!active.active) return;

    if (!quotaResult.ok) {
      setState({ status: 'error' });
      return;
    }
    // The one non-negotiable gate this screen enforces on itself, freshly, every load — see this
    // file's header on why a route param or a prior screen's own gate is never trusted instead.
    if (quotaResult.data.tier !== 'elite') {
      setState({ status: 'locked' });
      return;
    }
    if (!historyResult.ok) {
      setState({ status: 'error' });
      return;
    }
    setState({ status: 'ready', items: historyResult.items });
  }, []);

  useEffect(() => {
    if (!owner) return;
    const active: ActiveFlag = { active: true };
    activeFlagRef.current = active;
    load(active);
    return () => {
      active.active = false;
    };
  }, [load, owner]);

  function retry() {
    load(activeFlagRef.current);
  }

  function goPaywall() {
    router.push('/paywall');
  }

  /** While comparing, "Back" returns to the picker with the same two rows still checked (a
   * "change selection" affordance, not a second copy key — see constants/copy.ts's `compare.back`
   * doc comment). Otherwise it leaves the screen entirely. */
  function goBack() {
    if (comparing) {
      setComparing(false);
      return;
    }
    router.back();
  }

  function toggleSelect(id: string) {
    setSelectedIds((current) => {
      if (current.includes(id)) return current.filter((existing) => existing !== id);
      if (current.length >= MAX_SELECTED) return current; // the row is disabled once the cap is hit
      return [...current, id];
    });
  }

  function startComparing() {
    if (selectedIds.length === MAX_SELECTED) setComparing(true);
  }

  const selectedItems =
    state.status === 'ready' ? state.items.filter((item) => selectedIds.includes(item.id)) : [];
  const pair = selectedItems.length === MAX_SELECTED ? orderByCreatedAt(selectedItems[0], selectedItems[1]) : null;

  return (
    <View style={styles.screen}>
      <View style={headerStyle}>
        <TopBar
          align="leading"
          title={Copy.compare.title}
          titleRole="displaySm"
          leading={
            <SquareIconButton accessibilityLabel={Copy.compare.back} bleed="left" onPress={goBack}>
              <BackIcon />
            </SquareIconButton>
          }
        />
      </View>

      {state.status === 'loading' && (
        <ScrollView contentContainerStyle={centerStyle}>
          <ActivityIndicator color={Ink.ink2} testID="compare-loading" />
          <Text style={styles.caption} accessibilityLiveRegion="polite">
            {Copy.compare.loading}
          </Text>
        </ScrollView>
      )}

      {state.status === 'error' && (
        <ScrollView contentContainerStyle={centerStyle}>
          <AlertIcon />
          <Text style={styles.caption} accessibilityLiveRegion="polite">
            {Copy.compare.error.loadFailed}
          </Text>
          <SquareButton variant="link" label={Copy.compare.error.retry} onPress={retry} />
        </ScrollView>
      )}

      {state.status === 'locked' && (
        <ScrollView contentContainerStyle={centerStyle}>
          <LockIcon color={Ink.signal} size={Space.xl} />
          <Text style={styles.emptyTitle}>{Copy.compare.locked.title}</Text>
          <Text style={styles.caption}>{Copy.compare.locked.body}</Text>
          <View style={styles.centerCta}>
            <SquareButton label={Copy.compare.locked.cta} onPress={goPaywall} testID="compare-locked-cta" />
          </View>
        </ScrollView>
      )}

      {state.status === 'ready' && state.items.length < MAX_SELECTED && (
        <ScrollView contentContainerStyle={centerStyle}>
          <Text style={styles.emptyTitle}>{Copy.compare.empty.title}</Text>
          <Text style={styles.caption}>{Copy.compare.empty.body}</Text>
        </ScrollView>
      )}

      {state.status === 'ready' && state.items.length >= MAX_SELECTED && !comparing && (
        <View style={styles.pickerContainer}>
          <FlatList
            keyExtractor={(item) => item.id}
            ListHeaderComponent={
              <View style={styles.instructions}>
                <Text style={styles.prompt}>{Copy.compare.picker.prompt}</Text>
                <Text style={styles.counter} accessibilityLiveRegion="polite">
                  {Copy.compare.picker.selected.replace('{count}', String(selectedIds.length))}
                </Text>
              </View>
            }
            data={state.items}
            contentContainerStyle={styles.listContent}
            renderItem={({ item }) => (
              <PickerRow
                item={item}
                owner={owner}
                selected={selectedIds.includes(item.id)}
                disabled={!selectedIds.includes(item.id) && selectedIds.length >= MAX_SELECTED}
                onToggle={() => toggleSelect(item.id)}
              />
            )}
          />
          <View style={stickyCtaStyle}>
            <SquareButton
              label={Copy.compare.picker.cta}
              disabled={selectedIds.length !== MAX_SELECTED}
              onPress={startComparing}
              testID="compare-picker-cta"
            />
          </View>
        </View>
      )}

      {state.status === 'ready' && comparing && pair && <CompareView pair={pair} owner={owner} bottomInset={safeBottom} />}
    </View>
  );
}

function PickerRow({
  item,
  owner,
  selected,
  disabled,
  onToggle,
}: {
  item: HistoryListItem;
  owner?: string;
  selected: boolean;
  disabled: boolean;
  onToggle: () => void;
}) {
  const dateLabel = formatHistoryDate(item.createdAt);
  const { width, fontScale } = useWindowDimensions();
  const stacked = width / fontScale < Layout.canvas.width - Layout.gutter * 2;
  const { overall } = item.outcome.result;

  return (
    <Pressable
      testID={`compare-picker-row-${item.id}`}
      accessibilityRole="checkbox"
      accessibilityLabel={`${formatHistoryItemA11yLabel(item, dateLabel)} ${Copy.history.media[item.mediaType]}`}
      accessibilityState={{ checked: selected, disabled }}
      disabled={disabled}
      onPress={onToggle}
      style={({ pressed }) => [
        styles.pickerRow,
        stacked && styles.stacked,
        selected && styles.pickerRowSelected,
        disabled && styles.disabled,
        pressed && !disabled && styles.pressed,
      ]}>
      <FramePreview
        item={item}
        owner={owner}
        style={styles.pickerFrame}
        compact
        testID={`compare-picker-frame-${item.id}`}
      />
      <View style={styles.rowInfo}>
        <Text style={styles.dateText}>{dateLabel}</Text>
        <Text style={styles.meta}>{Copy.history.media[item.mediaType]}</Text>
        {overall.score !== null && overall.band !== null ? (
          <View style={styles.scoreRow}>
            <Text style={styles.scoreText}>{overall.score}</Text>
            <Text style={styles.bandWord}>{ScoreBandLabel[overall.band]}</Text>
          </View>
        ) : (
          <Text style={styles.notAssessedText}>{Copy.result.pillar.notAssessed.generic}</Text>
        )}
      </View>
      <View style={[styles.checkbox, selected && styles.checkboxChecked]}>{selected ? <CheckIcon /> : null}</View>
    </Pressable>
  );
}

/** Real previews, followed by the four comparisons and then each report in full. Stored media
 *  carries no timing or phase metadata, so no synchronization or matching of poses is implied. */
function CompareView({
  pair,
  owner,
  bottomInset,
}: {
  pair: [HistoryListItem, HistoryListItem];
  owner?: string;
  bottomInset: number;
}) {
  const [older, newer] = pair;
  const { width, fontScale } = useWindowDimensions();
  const stacked = width / fontScale < Layout.canvas.width - Layout.gutter * 2;
  return (
    <ScrollView contentContainerStyle={[styles.compareContent, { paddingBottom: bottomInset + Layout.gutter }]}>
      <View style={[styles.pair, stacked && styles.stacked]}>
        <CompareStill item={older} owner={owner} label={Copy.compare.earlier} stacked={stacked} />
        <Text style={styles.vsText}>{Copy.compare.vs}</Text>
        <CompareStill item={newer} owner={owner} label={Copy.compare.later} stacked={stacked} />
      </View>

      <PaceDeltaPanel testID="compare-delta-panel" from={older.outcome.result} to={newer.outcome.result} />

      {pair.map((item, index) => (
        <View key={item.id} style={styles.pane}>
          <Text style={styles.reportHeading} accessibilityRole="header">
            {index === 0 ? Copy.compare.earlierReport : Copy.compare.laterReport}
          </Text>
          <Text style={styles.meta}>{formatHistoryDate(item.createdAt)}</Text>
          <PaceReadout result={item.outcome.result} />
        </View>
      ))}
    </ScrollView>
  );
}

function CompareStill({
  item,
  owner,
  label,
  stacked,
}: {
  item: HistoryListItem;
  owner?: string;
  label: string;
  stacked: boolean;
}) {
  const { result } = item.outcome;
  const { overall } = result;
  const partial = countAssessedPillars(result) < PACE_PILLARS.length;
  const date = formatHistoryDate(item.createdAt);
  const spoken = [label, date, Copy.history.media[item.mediaType], overallA11yLabel(overall),
    partial && Copy.result.partial.banner.title].filter(Boolean).join('. ');
  return (
    <View style={[styles.summary, !stacked && styles.column]} accessible accessibilityLabel={spoken}>
      <Text style={styles.direction}>{label}</Text>
      <Text style={styles.meta}>{date}</Text>
      <FramePreview
        item={item}
        owner={owner}
        style={stacked ? styles.wide : styles.still}
        testID={`compare-frame-${item.id}`}
      />
      <Text style={styles.meta}>{Copy.compare.overall}</Text>
      {overall.score !== null && overall.band !== null ? (
        <View style={styles.scoreRow}>
          <Text style={styles.figure}>{overall.score}</Text>
          <Text style={styles.bandWord}>{ScoreBandLabel[overall.band]}</Text>
        </View>
      ) : (
        <Text style={styles.notAssessedText}>{Copy.result.pillar.notAssessed.generic}</Text>
      )}
      {partial && <Text style={styles.notAssessedText}>{Copy.result.partial.banner.title}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Ink.bg },
  header: { paddingHorizontal: Layout.gutter, paddingBottom: Space.md },
  centerBlock: {
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: Space.lg,
    padding: Layout.gutter,
  },
  caption: { ...Type.body, color: Ink.ink2, textAlign: 'center' },
  emptyTitle: { ...Type.displaySm, color: Ink.ink, textAlign: 'center' },
  centerCta: { alignSelf: 'stretch' },
  pressed: { opacity: PRESSED_OPACITY },
  disabled: { opacity: DISABLED_OPACITY },
  pickerContainer: { flex: 1 },
  instructions: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: Space.sm,
    paddingVertical: Space.lg,
  },
  prompt: { ...Type.lead, color: Ink.ink },
  counter: { ...Type.monoCaption, color: Ink.signal },
  listContent: { paddingHorizontal: Layout.gutter, paddingBottom: Space.xl },
  stickyCta: { marginHorizontal: Layout.gutter, paddingTop: Space.md },
  pickerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.lg,
    borderTopWidth: Layout.hairline,
    borderColor: Ink.line,
    paddingVertical: Space.lg,
    paddingEnd: Space.md,
  },
  pickerRowSelected: { borderColor: Ink.signal, backgroundColor: Ink.bgRaised },
  pickerFrame: { width: Layout.hitTarget * 2, aspectRatio: 4 / 5 },
  checkbox: {
    alignItems: 'center',
    justifyContent: 'center',
    width: Layout.consentCheckbox,
    height: Layout.consentCheckbox,
    borderWidth: Layout.hairline,
    borderColor: Ink.ink2,
  },
  checkboxChecked: { borderColor: Ink.signal, backgroundColor: Ink.signal },
  rowInfo: { flexGrow: 1, flexShrink: 1, gap: Space.xs },
  dateText: { ...Type.bodySmSemi, color: Ink.ink },
  scoreRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', gap: Space.sm },
  scoreText: { ...Type.metric, color: Ink.ink },
  bandWord: { ...Type.label, color: Ink.ink },
  notAssessedText: { ...Type.note, color: Ink.ink2 },
  compareContent: { flexGrow: 1, paddingHorizontal: Layout.gutter, paddingTop: Space.md, gap: Space.xl },
  pair: { flexDirection: 'row', gap: Space.sm },
  stacked: { flexDirection: 'column', alignItems: 'stretch' },
  summary: { gap: Space.xs },
  column: { flex: 1 },
  direction: { ...Type.eyebrow, color: Ink.signal },
  meta: { ...Type.monoCaption, color: Ink.ink2 },
  still: { width: '100%', aspectRatio: 4 / 5, marginVertical: Space.sm, maxHeight: Layout.loading.viewer.photo },
  wide: { width: '100%', height: Layout.loading.viewer.video, marginVertical: Space.sm },
  figure: { ...Type.displayFigure, color: Ink.ink },
  pane: { gap: Space.md, marginTop: Space.lg },
  reportHeading: { ...Type.displaySm, color: Ink.ink },
  vsText: { ...Type.monoCaption, color: Ink.ink2, alignSelf: 'center' },
});
