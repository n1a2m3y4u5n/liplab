import { afterEach, describe, expect, it, vi } from 'vitest';
import { busyWaitSeconds, MAX_AUTO_WAIT_S, parseScorer, requestScore } from './score';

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

describe('busy line', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('reads the wait from the body first, then Retry-After', () => {
    expect(busyWaitSeconds({ waitS: 4 }, '9')).toBe(4);
    expect(busyWaitSeconds({}, '7')).toBe(7);
    expect(busyWaitSeconds({ waitS: 0.2 }, null)).toBe(1);
    expect(busyWaitSeconds(null, 'Wed, 21 Oct 2026 07:28:00 GMT')).toBeNull();
  });

  function stub(answers: Array<{ status: number; body: unknown; retryAfter?: string }>) {
    const calls: string[] = [];
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      calls.push(String(url));
      if (String(url).includes('/auth/session')) return new Response(JSON.stringify({ csrfToken: 't' }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      const a = answers.shift()!;
      return new Response(JSON.stringify(a.body), { status: a.status, headers: { 'Content-Type': 'application/json', ...(a.retryAfter ? { 'Retry-After': a.retryAfter } : {}) } });
    }));
    return calls;
  }

  it('waits out a short busy answer once, telling the card how long', async () => {
    vi.useFakeTimers();
    const calls = stub([
      { status: 503, body: { code: 'SCORER_BUSY', waitS: 3 }, retryAfter: '3' },
      { status: 200, body: { scorer: scored } },
    ]);
    const waits: number[] = [];
    const p = requestScore({ learnerId: 'l1', wav: new ArrayBuffer(8), text: '안녕하세요.', onWait: (s) => waits.push(s) });
    await vi.advanceTimersByTimeAsync(3000);
    const out = await p;
    vi.useRealTimers();
    expect(waits).toEqual([3]);
    expect(out.kind).toBe('scored');
    expect(calls.filter((u) => u.includes('/speaking/check'))).toHaveLength(2);
  });

  it('a long wait, or a second busy answer, ends as "busy" without a loop', async () => {
    stub([{ status: 503, body: { code: 'SCORER_BUSY', waitS: MAX_AUTO_WAIT_S + 1 } }]);
    expect(await requestScore({ learnerId: 'l1', wav: new ArrayBuffer(8), text: '안녕하세요.' })).toEqual({ kind: 'abstain', reason: 'busy' });
    vi.useFakeTimers();
    const calls = stub([
      { status: 503, body: { code: 'SCORER_BUSY', waitS: 1 } },
      { status: 503, body: { code: 'SCORER_BUSY', waitS: 1 } },
    ]);
    const p = requestScore({ learnerId: 'l1', wav: new ArrayBuffer(8), text: '안녕하세요.' });
    await vi.advanceTimersByTimeAsync(1000);
    expect(await p).toEqual({ kind: 'abstain', reason: 'busy' });
    vi.useRealTimers();
    expect(calls.filter((u) => u.includes('/speaking/check'))).toHaveLength(2);
  });
});
