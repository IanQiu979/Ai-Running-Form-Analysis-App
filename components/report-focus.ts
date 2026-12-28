import { safetyNote } from '@/lib/pace-readout';
import { PACE_PILLARS, type PacePillarId, type PaceResult } from '@shared/pace';

type Focus = { id: PacePillarId; text: string; safety: boolean };

/**
 * The first line to surface on Home and in the report. A certified safety notice always
 * takes precedence, even when its pillar could not be scored. Otherwise, show the original
 * feedback for the lowest scored pillar with feedback. PACE order breaks ties.
 */
export function reportFocus({ pillars }: PaceResult): Focus | null {
  let focus: Focus | null = null;
  let lowest = Infinity;

  for (const id of PACE_PILLARS) {
    const pillar = pillars[id];
    const note = safetyNote(pillar);
    if (note) return { id, text: note, safety: true };
    const { score, feedback } = pillar;
    if (score === null || score >= lowest || !feedback?.trim()) continue;
    lowest = score;
    focus = { id, text: feedback, safety: false };
  }
  return focus;
}
