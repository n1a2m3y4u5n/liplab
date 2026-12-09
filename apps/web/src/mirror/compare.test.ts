import { describe, expect, it } from 'vitest';
import type { Shape } from './features';
import { ATTEMPT, AttemptDetector, CLOSED_OPEN, activity, analyseAttempt, classify, cueFor, cueText, dtwPath, type CueKey, type Sample } from './compare';
import { CLASSES, planFor, prototypes } from './targets';

const P = prototypes();
const t1 = (text: string) => planFor(text).syllables[0]!;

describe('classify', () => {
  it('puts every prototype in its own class', () => {
    for (const c of CLASSES) expect(classify(P[c]).cls).toBe(c);
  });
  it('reads a slightly weaker or wider ㅏ as ㅏ and the resting face as closed lips', () => {
    expect(classify({ open: P.ㅏ.open * 0.88, spread: 0, round: 0 }).cls).toBe('ㅏ');
    expect(classify({ open: P.ㅏ.open * 1.6, spread: 0.02, round: -0.1 }).cls).toBe('ㅏ');
    expect(classify({ open: 0.005, spread: 0.01, round: 0.02 }).cls).toBe('ㅁ');
  });
});

describe('cueFor', () => {
  const cue = (seen: Partial<Shape>, text: string, closed: boolean | null = null): CueKey => {
    const t = t1(text);
    return cueFor({ ...t.shape, ...seen }, t, closed).key;
  };
  it('says the target itself is similar', () => {
    for (const w of ['아', '어', '오', '우', '으', '이']) expect(cue({}, w)).toBe('similar');
  });
  it('asks for one concrete change', () => {
    expect(cueFor(P.ㅓ, t1('아')).key).toBe('open-more'); // an ㅓ for ㅏ, though inside ㅏ's 보통 band
    expect(cue({ open: P.ㅓ.open - 0.06 }, '아')).toBe('open-more');
    expect(cue({ open: P.ㅏ.open }, '어')).toBe('open-less');
    expect(cue({ round: P.ㅗ.round }, '어')).toBe('round-less');
    expect(cue({ round: 0, spread: 0 }, '오')).toBe('round-more');
    expect(cue({ spread: P.ㅡ.spread - 0.06 }, '이')).toBe('spread-more');
    expect(cue({ spread: P.ㅣ.spread + 0.1 }, '으')).toBe('spread-less');
    expect(cue({ spread: 0.05 }, '아')).toBe('similar'); // corners a touch wide on ㅏ: not worth a cue
    expect(cueFor(P.ㅗ, t1('으')).key).toBe('round-less'); // an ㅗ for ㅡ: un-round (that also widens the corners)
    expect(cue({}, '마', false)).toBe('close-lips');
    expect(cue({}, '마', true)).toBe('similar');
  });
  it('accepts everyday (보통) articulation', () => {
    for (const w of ['아', '어', '오', '우', '으', '이']) expect(cueFor(t1(w).soft, t1(w)).key).toBe('similar');
  });
  it('never corrects more of what the vowel wants', () => {
    expect(cue({ open: P.ㅏ.open + 0.2 }, '아')).toBe('similar');
    expect(cue({ round: 1.2 }, '우')).toBe('similar');
    expect(cue({ spread: P.ㅣ.spread + 0.15 }, '이')).toBe('similar');
  });
  it('never uses judging words', () => {
    const banned = /정확|점수|합격|정상|평가|틀렸|실패/;
    const keys: CueKey[] = ['close-lips', 'open-more', 'open-less', 'round-more', 'round-less', 'spread-more', 'spread-less', 'similar'];
    for (const k of keys) for (const c of CLASSES) expect(cueText(k, c)).not.toMatch(banned);
  });
});

const REST: Shape = { open: 0, spread: 0, round: 0 };
/** A synthetic attempt: the engine's own expected curve for `text`, time-stretched, with rest before and after. */
function attempt(text: string, stretch = 1, fps = 30, edit?: (s: Sample) => Sample): Sample[] {
  const curve = planFor(text).curve;
  const dur = (curve[curve.length - 1]!.t - curve[0]!.t) * stretch;
  const out: Sample[] = [];
  let t = 0;
  const step = 1000 / fps;
  for (; t < 400; t += step) out.push({ t, shape: REST, openRaw: 0 });
  for (let u = 0; u <= dur * 1000; u += step, t += step) {
    const tt = curve[0]!.t + u / 1000 / stretch;
    const c = curve.reduce((a, b) => (Math.abs(b.t - tt) < Math.abs(a.t - tt) ? b : a));
    const s = { t, shape: c.shape, openRaw: c.shape.open };
    out.push(edit ? edit(s) : s);
  }
  for (const end = t + 700; t < end; t += step) out.push({ t, shape: REST, openRaw: 0 });
  return out;
}
function cut(samples: Sample[]) {
  const d = new AttemptDetector();
  const got: Sample[][] = [];
  for (const s of samples) {
    const a = d.push(s);
    if (a) got.push(a);
  }
  return got;
}

describe('AttemptDetector', () => {
  it('cuts one attempt per utterance, keeping the lead-in', () => {
    const got = cut(attempt('바다'));
    expect(got.length).toBe(1);
    // the attempt opens on frames from before the mouth started moving (the closed lips before ㅂ)
    expect(activity(got[0]![0]!.shape)).toBeLessThan(ATTEMPT.start);
  });
  it('ignores small jitter', () => {
    const jitter = Array.from({ length: 90 }, (_, i) => ({ t: i * 33, shape: { open: (i % 2) * 0.02, spread: 0.02, round: 0.05 }, openRaw: 0 }));
    expect(cut(jitter).length).toBe(0);
  });
  it('stops a held shape after 4 s', () => {
    const held = Array.from({ length: 200 }, (_, i) => ({ t: i * 33, shape: P.ㅏ, openRaw: P.ㅏ.open }));
    const got = cut(held);
    expect(got.length).toBe(1);
    expect(got[0]![got[0]!.length - 1]!.t - got[0]![0]!.t).toBeGreaterThanOrEqual(ATTEMPT.maxMs);
  });
});

describe('dtwPath', () => {
  it('aligns a sequence with a slowed copy of itself, end to end', () => {
    const a: Shape[] = [REST, P.ㅏ, P.ㅏ, REST, P.ㅜ, REST];
    const b: Shape[] = [REST, REST, P.ㅏ, P.ㅏ, P.ㅏ, P.ㅏ, REST, P.ㅜ, P.ㅜ, REST];
    const path = dtwPath(a, b);
    expect(path[0]).toEqual([0, 0]);
    expect(path[path.length - 1]).toEqual([a.length - 1, b.length - 1]);
    for (const [i, j] of path) expect(a[i]).toBe(b[j]);
  });
});

describe('analyseAttempt', () => {
  const keys = (text: string, samples: Sample[]) => analyseAttempt(cut(samples)[0]!, planFor(text))!.map((r) => r.cue.key);

  it('finds the target itself similar at any speed', () => {
    for (const w of ['아', '오', '이', '마', '아마', '아파', '엄마', '바다', '오이', '우유']) {
      expect(keys(w, attempt(w, 1))).toEqual(planFor(w).syllables.map(() => 'similar'));
      expect(keys(w, attempt(w, 1.7))).toEqual(planFor(w).syllables.map(() => 'similar'));
    }
  });

  it('asks for the closure in 엄마 when the lips never meet', () => {
    const noSeal = (s: Sample): Sample => (s.shape.open < CLOSED_OPEN * 2 ? { ...s, shape: { ...s.shape, open: 0.07 }, openRaw: 0.07 } : s);
    const samples = attempt('엄마', 1, 30, noSeal);
    // the lead-in and the tail are rest; only the middle of the word is edited
    const res = analyseAttempt(cut(samples)[0]!, planFor('엄마'))!;
    expect(res.map((r) => r.closed)).toEqual([false, false]);
    expect(res.map((r) => r.cue.key)).toEqual(['close-lips', 'close-lips']);
    const ama = analyseAttempt(cut(attempt('아마', 1, 30, noSeal))[0]!, planFor('아마'))!;
    expect(ama.map((r) => [r.closed, r.cue.key])).toEqual([
      [null, 'similar'],
      [false, 'close-lips'],
    ]);
  });

  it('sees the closure inside a word but does not claim one from silence', () => {
    expect(analyseAttempt(cut(attempt('엄마'))[0]!, planFor('엄마'))!.map((r) => r.closed)).toEqual([true, true]);
    expect(analyseAttempt(cut(attempt('아바'))[0]!, planFor('아바'))!.map((r) => r.closed)).toEqual([null, true]);
    // 마 from a closed resting mouth looks like 아 from one: not checked either way
    expect(analyseAttempt(cut(attempt('아'))[0]!, planFor('마'))![0]!.closed).toBeNull();
    expect(analyseAttempt(cut(attempt('다'))[0]!, planFor('바다'))!.map((r) => r.closed)).toEqual([null, null]);
  });

  it('gives the fix when another vowel is said', () => {
    expect(keys('오', attempt('어'))).toEqual(['round-more']);
    expect(keys('어', attempt('오'))).toEqual(['round-less']);
    expect(keys('아', attempt('어'))).toEqual(['open-more']);
    expect(keys('어', attempt('아'))).toEqual(['open-less']); // read at the learner's peak, not where it looks like ㅓ
    expect(keys('으', attempt('오'))).toEqual(['round-less']);
    expect(keys('우유', attempt('이유'))).toEqual(['round-more', 'similar']);
    expect(keys('이', attempt('으'))).toEqual(['spread-more']);
    expect(keys('우', attempt('이'))).toEqual(['round-more']);
  });

  it('returns null when the mouth barely moved', () => {
    const still = Array.from({ length: 30 }, (_, i) => ({ t: i * 33, shape: { open: 0.01, spread: 0, round: 0 }, openRaw: 0.01 }));
    expect(analyseAttempt(still, planFor('아'))).toBeNull();
  });
});
