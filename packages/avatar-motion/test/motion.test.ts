/** The spec (07-ml-avatar 4.2–4.6) as assertions. */
import { describe, expect, it } from 'vitest';
import { CHANNEL_INFO, CLOSURE, MOUTH_CHANNELS, VISEMES, buildTrack, lipGap, type PresetName } from '../src/index.ts';
import { SAMPLE_TEXTS, at, maxOver, minOver, scan, seg } from './helpers.ts';

const PRESETS: PresetName[] = ['clear', 'normal', 'fast'];
const SPEEDS = [1, 0.75, 0.5];

describe('bilabial closure constraint', () => {
  it('closure ≥ 0.95 throughout every ㅁㅂㅍㅃ closure window (all presets, all speeds)', () => {
    let windows = 0;
    for (const text of SAMPLE_TEXTS) {
      for (const preset of PRESETS) {
        for (const speed of SPEEDS) {
          const tr = buildTrack(text, { preset, speed, seed: 3 });
          const bilabials = tr.segments.filter((s) => s.cls === 'bilabial');
          for (const b of bilabials) expect(tr.closures.some(([s, e]) => s <= b.start && e >= b.end), `${text} ${b.sym} covered`).toBe(true);
          for (const [ws, we] of tr.closures) {
            windows++;
            scan(tr, ws, we, 0.001, (p, t) => {
              if (p.closure < CLOSURE.min) throw new Error(`${text} ${preset} ${speed}× closure ${p.closure.toFixed(3)} at ${t.toFixed(3)} in [${ws}, ${we}]`);
            });
          }
        }
      }
    }
    expect(windows).toBeGreaterThan(100);
  });

  it('the lips are sealed, not just near: the visible gap is ~0 inside windows', () => {
    const tr = buildTrack('아빠 엄마 바보');
    for (const [ws, we] of tr.closures) scan(tr, ws, we, 0.002, (p) => expect(lipGap(p)).toBeLessThan(0.02));
  });

  it('a coda ㅂ/ㅁ stays closed and unreleased (no burst, no aspiration gap) into the following pause', () => {
    for (const text of ['밥', '감', '입 안', '밤 바다']) {
      const tr = buildTrack(text);
      const coda = seg(tr, (s) => s.role === 'coda' && s.cls === 'bilabial');
      const next = tr.segments[tr.segments.indexOf(coda) + 1]!;
      expect(next.role).not.toBe('release');
      scan(tr, coda.start, Math.min(next.end, coda.end + 0.1), 0.002, (p) => expect(p.closure).toBeGreaterThanOrEqual(CLOSURE.min));
    }
  });

  it('ㅃ presses harder than ㅂ, ㅂ harder than ㅍ, ㅁ is loosest', () => {
    const peak = (t: string) => {
      const tr = buildTrack(t);
      const b = seg(tr, (s) => s.cls === 'bilabial');
      return maxOver(tr, b.start, b.end, 'press');
    };
    const [pp, b, p, m] = [peak('아빠'), peak('아바'), peak('아파'), peak('아마')];
    expect(pp).toBeGreaterThan(b);
    expect(b).toBeGreaterThan(p);
    expect(p).toBeGreaterThan(m);
  });
});

describe('ㅍ: light contact, then release with lips slightly apart before the vowel', () => {
  it.each(['파', '파도', '아파요', '포'])('%s', (text) => {
    for (const speed of [1, 0.5]) {
      const tr = buildTrack(text, { speed });
      const asp = seg(tr, (s) => s.sym === 'ㅍʰ');
      const dur = asp.end - asp.start;
      expect(dur * speed).toBeGreaterThanOrEqual(0.06 - 1e-6);
      expect(dur * speed).toBeLessThanOrEqual(0.09 + 1e-6);
      const vowel = tr.segments[tr.segments.indexOf(asp) + 1]!;
      expect(vowel.role).toBe('nucleus');
      const mid = (asp.start + asp.end) / 2;
      const p = at(tr, mid);
      const vowelPeakJaw = maxOver(tr, vowel.start, vowel.end, 'jaw');
      expect(p.closure).toBeLessThan(0.2); // released
      expect(lipGap(p)).toBeGreaterThan(0.08); // lips apart…
      expect(p.jaw).toBeLessThan(0.65 * vowelPeakJaw); // …but the vowel has not arrived yet
      // apart for the whole second half of the aspiration
      scan(tr, mid, asp.end, 0.002, (q) => expect(q.closure).toBeLessThan(0.5));
    }
  });
});

describe('ㅠ starts spread (ㅣ-like) for 40–80 ms, then rounds', () => {
  it.each(['유', '유유', '우유'])('%s', (text) => {
    const tr = buildTrack(text);
    const glides = tr.segments.filter((s) => s.sym === 'j');
    expect(glides.length).toBeGreaterThan(0);
    for (const g of glides) {
      expect(g.end - g.start).toBeGreaterThanOrEqual(0.04);
      expect(g.end - g.start).toBeLessThanOrEqual(0.08);
      const u = tr.segments[tr.segments.indexOf(g) + 1]!;
      expect(u.sym).toBe('ㅜ');
      const roundPeak = maxOver(tr, u.start, u.end, 'round');
      expect(roundPeak).toBeGreaterThan(0.8 * VISEMES['ㅜ']!.target.round![0]);
      const m = at(tr, (g.start + g.end) / 2);
      expect(m.round).toBeLessThan(0.45 * roundPeak);
      expect(m.width).toBeGreaterThan(0.15);
    }
  });

  it('우유 and 유유 differ at the start: 우 is round, 유 is spread', () => {
    const uu = buildTrack('우유');
    const yu = buildTrack('유유');
    const t = (tr: typeof uu) => tr.syllables[0]!.nucleus[0] + 0.03;
    expect(at(uu, t(uu)).round - at(yu, t(yu)).round).toBeGreaterThan(0.3);
    expect(at(yu, t(yu)).width - at(uu, t(uu)).width).toBeGreaterThan(0.1);
  });
});

describe('rounding anticipation across a preceding consonant (~150 ms)', () => {
  it.each([
    ['아구', '아기'],
    ['아두', '아디'],
    ['아구', '아가'],
  ])('%s vs %s', (round, flat) => {
    const a = buildTrack(round);
    const b = buildTrack(flat);
    const ua = seg(a, (s) => s.role === 'nucleus', 1);
    const ub = seg(b, (s) => s.role === 'nucleus', 1);
    // 100 ms before the rounded vowel, inside the consonant or the preceding ㅏ, rounding is already visible
    expect(at(a, ua.start - 0.1).round - at(b, ub.start - 0.1).round).toBeGreaterThan(0.08);
    // and starts 100–250 ms ahead
    const peak = maxOver(a, ua.start, ua.end, 'round');
    let onset = ua.start;
    scan(a, ua.start - 0.4, ua.start, 0.002, (p, t) => {
      if (p.round > 0.1 * peak && onset === ua.start) onset = t;
    });
    expect(ua.start - onset).toBeGreaterThanOrEqual(0.1);
    expect(ua.start - onset).toBeLessThanOrEqual(0.25);
  });

  it('ㅗ protrudes more than ㅜ; ㅜ rounds more than ㅗ (side-view contrast)', () => {
    const o = buildTrack('오');
    const u = buildTrack('우');
    const no = seg(o, (s) => s.role === 'nucleus');
    const nu = seg(u, (s) => s.role === 'nucleus');
    expect(maxOver(o, no.start, no.end, 'protrude')).toBeGreaterThan(maxOver(u, nu.start, nu.end, 'protrude') + 0.1);
    expect(maxOver(u, nu.start, nu.end, 'round')).toBeGreaterThan(maxOver(o, no.start, no.end, 'round') + 0.15);
    expect(maxOver(u, nu.start, nu.end, 'philtrum')).toBeGreaterThan(maxOver(o, no.start, no.end, 'philtrum') + 0.15);
  });

  it('a bilabial before ㅜ closes with rounded lips (부)', () => {
    const tr = buildTrack('아부');
    const b = seg(tr, (s) => s.cls === 'bilabial');
    expect(at(tr, (b.start + b.end) / 2).round).toBeGreaterThan(0.2);
  });
});

describe('amplitudes stay inside the table ranges', () => {
  it.each(['아', '어', '오', '우', '으', '이', '에'])('isolated %s peaks inside [lo, hi]', (text) => {
    const tr = buildTrack(text);
    const n = seg(tr, (s) => s.role === 'nucleus');
    const row = VISEMES[n.sym]!;
    for (const [c, t3] of Object.entries(row.target)) {
      const [v, lo, hi] = t3;
      const key = c as (typeof MOUTH_CHANNELS)[number];
      const rest = CHANNEL_INFO[key].rest;
      // the vowel's own hold (its first third still carries the inhale's opening: coarticulation, not amplitude)
      const h0 = n.start + 0.35 * (n.end - n.start);
      const h1 = n.start + 0.75 * (n.end - n.start);
      const extreme = v >= rest ? maxOver(tr, h0, h1, key) : minOver(tr, h0, h1, key);
      expect(extreme, `${text} ${c}`).toBeGreaterThanOrEqual(lo - 0.005);
      expect(extreme, `${text} ${c}`).toBeLessThanOrEqual(hi + 0.005);
    }
  });

  it('every mouth channel stays within its bounds everywhere', () => {
    for (const text of SAMPLE_TEXTS) {
      for (const preset of PRESETS) {
        const tr = buildTrack(text, { preset });
        // track the extremes while scanning and assert once per track: same 4 ms coverage, no per-sample expect()
        const lo: Record<string, number> = {};
        const hi: Record<string, number> = {};
        scan(tr, 0, tr.duration, 0.004, (p) => {
          for (const c of MOUTH_CHANNELS) {
            if (!(p[c] >= (lo[c] ?? Infinity))) lo[c] = p[c];
            if (!(p[c] <= (hi[c] ?? -Infinity))) hi[c] = p[c];
          }
        });
        for (const c of MOUTH_CHANNELS) {
          expect(lo[c], `${text}/${preset}/${c} min`).toBeGreaterThanOrEqual(CHANNEL_INFO[c].min - 1e-3);
          expect(hi[c], `${text}/${preset}/${c} max`).toBeLessThanOrEqual(CHANNEL_INFO[c].max + 1e-3);
        }
      }
    }
  });

  it('JALI presets: 또박또박 > 보통 > 빠른 일상 for jaw and lips, and faster speech is shorter', () => {
    const peak = (preset: PresetName, text: string, key: 'jaw' | 'width') => {
      const tr = buildTrack(text, { preset });
      const n = seg(tr, (s) => s.role === 'nucleus');
      return maxOver(tr, n.start, n.end, key);
    };
    expect(peak('clear', '아', 'jaw')).toBeGreaterThan(peak('normal', '아', 'jaw'));
    expect(peak('normal', '아', 'jaw')).toBeGreaterThan(peak('fast', '아', 'jaw'));
    expect(peak('clear', '이', 'width')).toBeGreaterThan(peak('fast', '이', 'width'));
    const len = (preset: PresetName) => {
      const tr = buildTrack('감사합니다', { preset });
      return tr.speech[1] - tr.speech[0];
    };
    expect(len('clear')).toBeGreaterThan(len('normal'));
    expect(len('normal')).toBeGreaterThan(len('fast'));
  });

  it('explicit JALI axes scale jaw and lips independently', () => {
    const a = buildTrack('아', { jali: { jaw: 0.5, lip: 1 } });
    const b = buildTrack('아', { jali: { jaw: 1, lip: 1 } });
    const n = seg(a, (s) => s.role === 'nucleus');
    expect(maxOver(a, n.start, n.end, 'jaw')).toBeLessThan(0.7 * maxOver(b, n.start, n.end, 'jaw'));
    const c = buildTrack('이', { jali: { jaw: 1, lip: 0.5 } });
    const d = buildTrack('이');
    const m = seg(c, (s) => s.role === 'nucleus');
    expect(maxOver(c, m.start, m.end, 'width')).toBeLessThan(0.7 * maxOver(d, m.start, m.end, 'width'));
  });
});

describe('playback: poses and speed', () => {
  it('starts closed and neutral for 0.5 s, inhales 0.3 s with a slight opening, ends neutral 0.6 s', () => {
    const tr = buildTrack('바다');
    expect(tr.inhale).toEqual([0.5, 0.8]);
    expect(tr.speech[0]).toBe(0.8);
    expect(tr.duration - tr.speech[1]).toBeCloseTo(0.6, 3);
    scan(tr, 0, 0.3, 0.01, (p) => {
      expect(p.closure).toBeGreaterThanOrEqual(0.95);
      expect(p.jaw).toBeLessThan(0.05);
    });
    expect(lipGap(at(tr, 0.7))).toBeGreaterThan(0.05);
    scan(tr, tr.duration - 0.2, tr.duration, 0.01, (p) => {
      expect(p.closure).toBeGreaterThanOrEqual(0.95);
      expect(p.jaw).toBeLessThan(0.05);
    });
  });

  it('0.5× doubles the speech but keeps the start/end holds', () => {
    const a = buildTrack('감사합니다', { speed: 1 });
    const b = buildTrack('감사합니다', { speed: 0.5 });
    expect(b.speech[1] - b.speech[0]).toBeCloseTo(2 * (a.speech[1] - a.speech[0]), 1);
    expect(b.inhale[0]).toBe(0.5);
    expect(b.duration - b.speech[1]).toBeCloseTo(0.6, 3);
    // same shapes, slower: jaw at the same relative point of syllable 0 matches
    const rel = (tr: typeof a) => tr.syllables[0]!.nucleus[0] + 0.5 * (tr.syllables[0]!.nucleus[1] - tr.syllables[0]!.nucleus[0]);
    expect(at(b, rel(b)).jaw).toBeCloseTo(at(a, rel(a)).jaw, 1);
  });
});

describe('forced alignment input', () => {
  const alignment = [
    { jamo: 'sil', start: 0, end: 0.12 },
    { jamo: 'ㅍ', start: 0.12, end: 0.27 },
    { jamo: 'ㅏ', start: 0.27, end: 0.42 },
    { jamo: 'ㄷ', start: 0.42, end: 0.48 },
    { jamo: 'ㅗ', start: 0.48, end: 0.62 },
    { jamo: 'sp', start: 0.62, end: 0.75 },
    { jamo: 'ㅇ', start: 0.75, end: 0.75 },
    { jamo: 'ㅠ', start: 0.75, end: 0.95 },
  ];
  it('uses the aligned times (leading silence replaced by the inhale), splits ㅍ and ㅠ', () => {
    const tr = buildTrack({ alignment, text: '파도 유' });
    expect(tr.settings.timing).toBe('aligned');
    expect(tr.syllables.map((s) => s.text)).toEqual(['파', '도', '유']);
    expect(tr.speech[0]).toBeCloseTo(0.8, 3);
    const p = seg(tr, (s) => s.sym === 'ㅍ');
    const asp = seg(tr, (s) => s.sym === 'ㅍʰ');
    expect(p.start).toBeCloseTo(0.8, 3);
    expect(asp.end).toBeCloseTo(0.8 + 0.15, 3);
    expect(asp.end - asp.start).toBeGreaterThanOrEqual(0.06 - 1e-6);
    expect(tr.segments.some((s) => s.sym === 'j')).toBe(true);
    expect(seg(tr, (s) => s.sym === 'ㅜ').end).toBeCloseTo(0.8 + 0.83, 3);
    for (const [ws, we] of tr.closures) scan(tr, ws, we, 0.001, (q) => expect(q.closure).toBeGreaterThanOrEqual(0.95));
  });

  it('stretches aligned times at 0.5×', () => {
    const a = buildTrack({ alignment });
    const b = buildTrack({ alignment }, { speed: 0.5 });
    expect(b.speech[1] - b.speech[0]).toBeCloseTo(2 * (a.speech[1] - a.speech[0]), 2);
  });
});
