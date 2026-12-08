import { describe, expect, it } from 'vitest';
import { parseScorer } from './score';

const therapist = {
  raw: 41.2, display: 63.1, scale: 'display-2026-09-25', mdc95: 20.9, calibratedValue: 63.1, calibrated: false,
  calibration: 'placeholder-identity-0', phones: [],
};
const scored = {
  status: 'scored', band: 'mid', abstain: null, therapist,
  quality: { snrDb: 18.2, speechMs: 1500, mismatch: 0.2, noisy: true },
  scorerVersion: 'x', timing: { inferMs: 180, totalMs: 190 },
};

describe('parseScorer', () => {
  it('keeps the band, the noisy flag and the therapist numbers apart', () => {
    expect(parseScorer(scored)).toEqual({
      kind: 'scored', band: 'mid', noisy: true,
      therapist: { raw: 41.2, display: 63.1, mdc95: 20.9, calibrated: false, calibration: 'placeholder-identity-0', scale: 'display-2026-09-25' },
    });
  });

  it('passes known abstentions through', () => {
    for (const reason of ['no_speech', 'low_snr', 'too_short', 'too_long', 'alignment', 'mismatch', 'busy', 'unavailable'] as const) {
      expect(parseScorer({ status: 'abstain', abstain: reason })).toEqual({ kind: 'abstain', reason });
    }
  });

  it('anything unexpected is "unavailable", never a guessed score', () => {
    const bad: unknown[] = [
      null, 'x', [], {}, { status: 'abstain', abstain: 'new_reason' }, { ...scored, band: 'excellent' },
      { ...scored, therapist: null }, { ...scored, therapist: { ...therapist, raw: 'NaN' } },
    ];
    for (const b of bad) expect(parseScorer(b)).toEqual({ kind: 'abstain', reason: 'unavailable' });
  });
});
