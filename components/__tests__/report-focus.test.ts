import { reportFocus } from '../report-focus';
import {
  allNotAssessedResult,
  photoResult,
  proTierVideoResult,
  safetySignalPhotoResult,
  NOT_ASSESSED_SAFETY_NOTE_FIXTURE,
  SAFETY_NOTE_FIXTURE,
} from '@/lib/pace-fixtures';

it('puts a certified safety notice before any coaching', () => {
  expect(reportFocus(safetySignalPhotoResult)).toEqual({ id: 'posture', text: SAFETY_NOTE_FIXTURE, safety: true });
});

it('keeps a safety note from an unassessed pillar in the lead', () => {
  expect(reportFocus({
    ...photoResult,
    pillars: { ...photoResult.pillars, elasticity: safetySignalPhotoResult.pillars.elasticity },
  })).toEqual({ id: 'elasticity', text: NOT_ASSESSED_SAFETY_NOTE_FIXTURE, safety: true });
});

it('surfaces the original feedback for the lowest assessed score', () => {
  expect(reportFocus(proTierVideoResult)).toEqual({
    id: 'cadence',
    text: proTierVideoResult.pillars.cadence.feedback,
    safety: false,
  });
});

it('preserves PACE order on a tie and ignores absent feedback', () => {
  const { pillars } = proTierVideoResult;
  expect(reportFocus({
    ...proTierVideoResult,
    pillars: {
      ...pillars,
      posture: { ...pillars.armSwing, feedback: pillars.posture.feedback },
      cadence: { ...pillars.cadence, feedback: '  ' },
    },
  })?.id).toBe('posture');
});

it('does not convert a null score into a finding', () => {
  expect(reportFocus(allNotAssessedResult)).toBeNull();
});
