import { describe, expect, it } from 'vitest';
import { LADDER } from '../session/plan';
import type { Profile } from '../state/profile';
import fixtures from './audibility.fixtures.json';
import { PHONEME_KEYS, contrastDifficulty, emphasisFor, hearingNote, hearingPrior, itemPrior, soundDifficulty, standOut } from './audibility';

type Pts = NonNullable<Profile['audiogram']>;
const GRID = [250, 500, 1000, 2000, 3000, 4000, 6000, 8000];
const ag = (db: number[]): Pts => GRID.map((hz, i) => ({ hz, left: db[i], right: db[i] }));
const SETS = LADDER.flatMap((s) => s.sets);
const model = (db: number[], device: Profile['device'] = null) => soundDifficulty({ audiogram: ag(db), device }, SETS)!;

const NORMAL = [0, 0, 0, 0, 0, 0, 0, 0];
const FLAT_MILD = [30, 30, 30, 30, 30, 30, 30, 30];
const FLAT_MOD = [50, 50, 50, 50, 50, 50, 50, 50];
const FLAT_SEV = [80, 80, 80, 80, 80, 80, 80, 80];
const STEEP = [20, 20, 30, 55, 70, 80, 85, 90];
const REVERSE = [65, 60, 50, 35, 25, 20, 20, 20];

function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe('soundDifficulty: when it says nothing', () => {
  it('is null without an audiogram, with too few points, or with a cochlear implant', () => {
    expect(soundDifficulty({ audiogram: null })).toBeNull();
    expect(soundDifficulty({})).toBeNull();
    expect(soundDifficulty({ audiogram: [{ hz: 500, left: 40 }, { hz: 4000, left: 60 }] })).toBeNull(); // 2 points
    expect(soundDifficulty({ audiogram: ag(STEEP).filter((p) => p.hz >= 2000) })).toBeNull(); // nothing ≤ 1 kHz
    expect(soundDifficulty({ audiogram: ag(STEEP).map((p) => ({ hz: p.hz })) })).toBeNull(); // no values
    for (const device of ['ci-one', 'ci-both', 'bimodal'] as const) expect(soundDifficulty({ audiogram: ag(STEEP), device })).toBeNull();
  });
  it('works from one ear and flags hearing aids', () => {
    const one = soundDifficulty({ audiogram: GRID.map((hz, i) => ({ hz, right: STEEP[i] })), device: 'ha-one' })!;
    expect(one.aided).toBe(true);
    expect(one.phonemes['o:ㅅ']).toBeCloseTo(model(STEEP).phonemes['o:ㅅ']!, 10);
  });
  it('scores every phoneme and every ladder set in [0, 1]', () => {
    const m = model(STEEP);
    expect(Object.keys(m.phonemes)).toEqual(PHONEME_KEYS);
    for (const v of [...Object.values(m.phonemes), ...Object.values(m.contrasts), m.sii]) {
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(1);
    }
    expect(Object.keys(m.contrasts)).toHaveLength(new Set(SETS.map((s) => s.join('/'))).size);
  });
});

describe('agrees with the Python reference (ml/audibility/export_web.py)', () => {
  for (const c of fixtures.cases) {
    it(c.name, () => {
      const m = soundDifficulty({ audiogram: c.audiogram as Pts }, fixtures.sets)!;
      expect(m.sii).toBeCloseTo(c.sii, 5);
      for (const [k, v] of Object.entries(c.phonemes)) expect(m.phonemes[k], k).toBeCloseTo(v, 5);
      for (const [k, v] of Object.entries(c.contrasts)) expect(m.contrasts[k], k).toBeCloseTo(v, 5);
      for (const it of c.items) expect(contrastDifficulty(m, it.options, it.answer)).toBeCloseTo(it.d, 5);
    });
  }
});

describe('monotonicity: a worse threshold never makes a sound easier', () => {
  it('holds for every phoneme and ladder set over 300 random audiograms and single-frequency changes', () => {
    const r = rng(20261209);
    for (let n = 0; n < 300; n++) {
      const base = GRID.map(() => Math.round(r() * 22) * 5 - 10); // −10…100
      const i = Math.floor(r() * GRID.length);
      const worse = base.map((v, j) => (j === i ? Math.min(120, v + 5 + Math.round(r() * 3) * 5) : v));
      const a = model(base);
      const b = model(worse);
      for (const k of PHONEME_KEYS) expect(b.phonemes[k]!, `${k} @${GRID[i]}`).toBeGreaterThanOrEqual(a.phonemes[k]! - 1e-12);
      for (const k of Object.keys(a.contrasts)) expect(b.contrasts[k]!, k).toBeGreaterThanOrEqual(a.contrasts[k]! - 1e-12);
      expect(b.sii).toBeLessThanOrEqual(a.sii + 1e-12);
    }
  });
});

describe('archetypes (literature sanity)', () => {
  const mean = (m: ReturnType<typeof model>, keys: string[]) => keys.reduce((s, k) => s + m.phonemes[k]!, 0) / keys.length;
  const INITIALS = PHONEME_KEYS.filter((k) => k.startsWith('o:'));
  it('orders flat losses by degree for every sound', () => {
    const [n, a, b, c] = [NORMAL, FLAT_MILD, FLAT_MOD, FLAT_SEV].map((x) => model(x));
    for (const k of PHONEME_KEYS) {
      expect(a!.phonemes[k]!).toBeGreaterThan(n!.phonemes[k]!);
      expect(b!.phonemes[k]!).toBeGreaterThan(a!.phonemes[k]!);
      expect(c!.phonemes[k]!).toBeGreaterThanOrEqual(b!.phonemes[k]!);
    }
    expect(n!.sii).toBeGreaterThan(0.99);
    expect(c!.sii).toBeLessThan(0.01);
  });
  it('sloping high-frequency loss: ㅅ ㅆ ㅊ ㅎ ㅍ ㅌ are the hard initials, ㅅ the hardest, back vowels stay easy', () => {
    const m = model(STEEP);
    const hard = ['o:ㅅ', 'o:ㅆ', 'o:ㅊ', 'o:ㅎ', 'o:ㅍ', 'o:ㅌ'];
    expect(mean(m, hard)).toBeGreaterThan(mean(m, INITIALS.filter((k) => !hard.includes(k))) + 0.05);
    expect(INITIALS.sort((x, y) => m.phonemes[y]! - m.phonemes[x]!)[0]).toBe('o:ㅅ');
    expect(m.phonemes['n:ㅗ']!).toBeLessThan(m.phonemes['o:ㅅ']! - 0.4);
    expect(m.phonemes['n:ㅣ']!).toBeGreaterThan(m.phonemes['n:ㅗ']!); // ㅣ's F2 sits high
  });
  it('low-frequency (reverse) loss: vowel height and nasal cues get hard, ㅅ stays easier', () => {
    const m = model(REVERSE);
    expect(m.phonemes['n:ㅗ']!).toBeGreaterThan(m.phonemes['o:ㅅ']!);
    expect(m.phonemes['n:ㅜ']!).toBeGreaterThan(m.phonemes['n:ㅏ']!);
    expect(m.phonemes['o:ㅁ']!).toBeGreaterThan(m.phonemes['o:ㅅ']! + 0.2);
    expect(m.contrasts['오/우']!).toBeGreaterThan(m.contrasts['사/자/차']!);
  });
  it('steep loss flips which ladder sets are hard compared with a reverse loss', () => {
    const hi = model(STEEP);
    const lo = model(REVERSE);
    expect(hi.contrasts['사/자']!).toBeGreaterThan(hi.contrasts['오/우']!);
    expect(lo.contrasts['오/우']!).toBeGreaterThan(lo.contrasts['사/자']!);
  });
});

describe('what the app does with it', () => {
  const step = (id: string) => LADDER.find((s) => s.id === id)!.sets;
  it('emphasises a set only when the step’s sets differ for this listener', () => {
    expect(emphasisFor(model(FLAT_MILD), step('aspirated'))).toBeNull();
    expect(emphasisFor(model(NORMAL), step('s-j-ch'))).toBeNull();
    const e = emphasisFor(model(STEEP), step('tense'));
    expect(e).not.toBeNull();
    expect(e!.set).toEqual(['사', '싸', '짜']);
  });
  it('never emphasises a set it thinks is (almost) inaudible', () => {
    for (const db of [FLAT_SEV, [70, 75, 85, 95, 100, 105, 110, 110]]) {
      const e = emphasisFor(model(db), step('s-j-ch'));
      if (e) expect(contrastDifficulty(model(db), e.set)!).toBeLessThanOrEqual(0.85);
    }
  });
  it('gives a prior between chance and 1 − lapse', () => {
    const m = model(STEEP);
    const p = itemPrior(m, '사', ['사', '자', '차'])!;
    expect(p).toBeGreaterThan(1 / 3);
    expect(p).toBeLessThan(0.95);
    expect(itemPrior(m, '사', ['사', '자'])!).toBeLessThan(itemPrior(m, '오', ['오', '우'])!);
    expect(itemPrior(null, '사', ['사', '자'])).toBeNull();
  });
  it('fits the learner model’s prior slot: a centred, capped logit offset, harder items negative', () => {
    const sets = step('s-j-ch');
    const steep = hearingPrior(model(STEEP), sets);
    const offs = sets.flatMap((s) => s.map((a) => steep(a, s)));
    expect(Math.abs(offs.reduce((a, b) => a + b, 0) / offs.length)).toBeLessThan(0.5); // about centred
    expect(offs.every((o) => o >= -1 && o <= 1)).toBe(true);
    const flat = hearingPrior(model(FLAT_MILD), sets);
    expect(Math.max(...sets.flatMap((s) => s.map((a) => Math.abs(flat(a, s)))))).toBeLessThan(Math.max(...offs.map(Math.abs)));
    expect(hearingPrior(null, sets)('사', ['사', '자'])).toBe(0);
    expect(steep('사', ['사'])).toBe(0);
  });
  it('words the note as a guess, never as a diagnosis', () => {
    const notes = [model(STEEP), model(REVERSE), { ...model(STEEP), aided: true }].flatMap((m) => [
      hearingNote(m, 'emphasis', ['o:ㅅ', 'o:ㅈ']),
      hearingNote(m, 'none'),
    ]);
    for (const n of notes) {
      expect(n).toContain('청력검사가 아니에요');
      expect(n).toContain('예상');
      expect(n).not.toMatch(/진단|치료|청력 개선|정상|정확도/);
    }
    expect(hearingNote(model(STEEP), 'emphasis', ['o:ㅅ', 'o:ㅈ'])).toContain('ㅅ·ㅈ처럼 높은 소리');
    expect(standOut(model(FLAT_MILD))).toEqual([]);
    expect(hearingNote(model(FLAT_MILD), 'none')).toBeNull();
  });
});
