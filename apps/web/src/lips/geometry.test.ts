import { describe, expect, it } from 'vitest';
import { buildTrack, emptyParams, evaluate, lipGap, type Params, type Track } from '@liplab/avatar-motion';
import { CY, front, posture, side, SIDE_REST_X } from './geometry';

const at = (tr: Track, t: number) => evaluate(tr, t);
const seg = (tr: Track, sym: string, nth = 0) => {
  const s = tr.segments.filter((x) => x.sym === sym)[nth];
  if (!s) throw new Error(`${sym} not in ${tr.text}`);
  return s;
};
/** a vowel at its plateau (60 % into the nucleus) */
const vowel = (text: string, sym: string, nth = 0) => {
  const tr = buildTrack(text, { seed: 1 });
  const s = seg(tr, sym, nth);
  return at(tr, s.start + 0.6 * (s.end - s.start));
};
/** the frame inside a segment where `metric` is largest (an isolated syllable starts closing early) */
const peak = (text: string, sym: string, metric: (p: Params) => number) => {
  const tr = buildTrack(text, { seed: 1 });
  const s = seg(tr, sym);
  let best = at(tr, s.start);
  for (let t = s.start; t <= s.end; t += 0.004) {
    const p = at(tr, t);
    if (metric(p) > metric(best)) best = p;
  }
  return best;
};
const openest = (text: string, sym: string) => peak(text, sym, (p) => front(p).gap);
const mid = (text: string, sym: string, nth = 0) => {
  const tr = buildTrack(text, { seed: 1 });
  const s = seg(tr, sym, nth);
  return at(tr, (s.start + s.end) / 2);
};

const WORDS = ['바다', '파도', '엄마', '아빠', '밥', '감사합니다', '우유', '사랑해요', '입', '팔 발 빨', '안녕하세요'];

describe('front view follows the engine', () => {
  it('lips are sealed (no opening, inner edges meet) inside every bilabial closure window, at 1× and 0.5×', () => {
    let checked = 0;
    for (const text of WORDS) {
      for (const speed of [1, 0.5]) {
        const tr = buildTrack(text, { speed, seed: 2 });
        const out = emptyParams();
        for (const [a, b] of tr.closures) {
          for (let t = a; t <= b; t += 0.004) {
            const g = front(evaluate(tr, t, out));
            expect(g.gap, `${text} ${speed}× t=${t.toFixed(3)}`).toBeLessThan(0.5);
            expect(Math.abs(g.yL - g.yU)).toBeLessThan(0.5);
            expect(g.seal).toBeGreaterThan(0.9);
            expect(side(out).gap).toBeLessThan(0.5);
            checked++;
          }
        }
      }
    }
    expect(checked).toBeGreaterThan(200);
  });

  it('opens on ㅏ: a wide vertical gap, more than ㅓ, ㅣ and ㅜ, and the chin drops', () => {
    const a = front(openest('아', 'ㅏ'));
    const eo = front(openest('어', 'ㅓ'));
    const i = front(openest('이', 'ㅣ'));
    const u = front(openest('우', 'ㅜ'));
    const rest = front(at(buildTrack('아', { seed: 1 }), 0.2));
    expect(a.gap).toBeGreaterThan(20);
    expect(a.gap).toBeGreaterThan(eo.gap);
    expect(eo.gap).toBeGreaterThan(i.gap);
    expect(a.gap).toBeGreaterThan(u.gap);
    expect(rest.gap).toBeLessThan(0.01);
    expect(a.chinY - rest.chinY).toBeGreaterThan(15);
  });

  it('ㅏ in 바다 opens right after the sealed ㅂ (the release is visible)', () => {
    const tr = buildTrack('바다', { seed: 1 });
    const b = seg(tr, 'ㅂ');
    const aSeg = seg(tr, 'ㅏ');
    expect(front(at(tr, (b.start + b.end) / 2)).gap).toBeLessThan(0.5);
    expect(front(at(tr, aSeg.start + 0.6 * (aSeg.end - aSeg.start))).gap).toBeGreaterThan(18);
  });

  it('rounding narrows the mouth: ㅣ widest, then ㅏ, ㅗ, ㅜ narrowest; ㅜ has the smallest opening', () => {
    const W = (t: string, s: string) => front(vowel(t, s)).W;
    expect(W('이', 'ㅣ')).toBeGreaterThan(W('아', 'ㅏ'));
    expect(W('아', 'ㅏ')).toBeGreaterThan(W('오', 'ㅗ'));
    expect(W('오', 'ㅗ')).toBeGreaterThan(W('우', 'ㅜ'));
    const u = front(vowel('우', 'ㅜ'));
    const o = front(vowel('오', 'ㅗ'));
    expect(u.iw).toBeLessThan(o.iw);
    expect(u.iw * 2).toBeLessThan(u.W); // a small round hole inside thick lips, not a slit to the corners
  });

  it('ㅠ starts spread (ㅣ-like) and ends round: wider at the glide than at the ㅜ that follows', () => {
    const tr = buildTrack('유', { seed: 1 });
    const j = seg(tr, 'j');
    const u = seg(tr, 'ㅜ');
    const gj = front(at(tr, (j.start + j.end) / 2));
    const gu = front(at(tr, u.start + 0.6 * (u.end - u.start)));
    expect(gj.W).toBeGreaterThan(gu.W + 6);
  });

  it('the tongue tip shows between the lips on ㄷ ㄴ ㄹ, up against the upper teeth, and not on ㄱ or ㅂ', () => {
    for (const [text, sym] of [['바다', 'ㄷ'], ['아나', 'ㄴ'], ['아라', 'ㄹ']] as const) {
      const g = front(mid(text, sym));
      expect(g.tipShows, `${text} ${sym}`).toBe(true);
      expect(g.tipY - g.upperTeeth).toBeLessThan(4);
    }
    expect(front(mid('아가', 'ㄱ')).tipShows).toBe(false);
    expect(front(mid('아바', 'ㅂ')).tipShows).toBe(false);
  });

  it('ㅅ shows the teeth: the opening reaches above the upper teeth edge and the teeth gap stays small', () => {
    const g = front(mid('사', 'ㅅ'));
    expect(g.yU).toBeLessThan(g.upperTeeth);
    expect(g.lowerTeeth - g.upperTeeth).toBeLessThan(9);
  });

  it('every path is finite for every frame of every sample word (no NaN in the drawing)', () => {
    const out = emptyParams();
    for (const text of WORDS) {
      const tr = buildTrack(text, { seed: 5, speed: 0.5 });
      for (let t = 0; t <= tr.duration; t += 0.02) {
        evaluate(tr, t, out);
        const g = front(out);
        const s = side(out);
        for (const d of [...Object.values(g.paths), ...Object.values(s.paths), g.head, s.head]) expect(d).not.toMatch(/NaN|Infinity/);
      }
    }
  });

  it('extreme parameters stay inside the frame', () => {
    const p: Params = { ...emptyParams(), jaw: 0.6, lipPart: 0.4, upperLip: 0.35, width: 0.45 };
    const g = front(p);
    expect(g.top).toBeGreaterThan(70);
    expect(g.chinY).toBeLessThan(40 + 168 + 12);
    expect(g.W).toBeLessThan(80);
  });
});

describe('side view', () => {
  it('ㅗ pushes the lips further forward than ㅜ, both forward of ㅏ and of rest', () => {
    const fwd = (t: string, s: string) => side(peak(t, s, (p) => side(p).lipFront)).lipFront;
    const o = fwd('오', 'ㅗ');
    const u = fwd('우', 'ㅜ');
    const a = fwd('아', 'ㅏ');
    expect(o).toBeGreaterThan(u + 1.5);
    expect(u).toBeGreaterThan(a);
    expect(a).toBeLessThan(SIDE_REST_X + 3);
  });

  it('opens with the jaw on ㅏ and the lip line sits at the shared CY at rest', () => {
    const tr = buildTrack('아', { seed: 1 });
    const rest = side(at(tr, 0.2));
    expect(Math.abs(rest.stomU[1] - CY)).toBeLessThan(2);
    expect(side(openest('아', 'ㅏ')).gap).toBeGreaterThan(12);
  });
});

describe('posture meters', () => {
  it('read 0..1 and order the vowels as the lesson cards say', () => {
    const a = posture(vowel('아', 'ㅏ'));
    const u = posture(vowel('우', 'ㅜ'));
    const i = posture(vowel('이', 'ㅣ'));
    for (const v of [...Object.values(a), ...Object.values(u), ...Object.values(i)]) expect(v).toBeGreaterThanOrEqual(0);
    expect(a.open).toBeGreaterThan(u.open);
    expect(u.round).toBeGreaterThan(a.round);
    expect(i.spread).toBeGreaterThan(a.spread);
    expect(posture({ ...emptyParams(), closure: 1, jaw: 0.2 }).open).toBe(0);
    expect(lipGap({ jaw: 0.2, lipPart: 0, upperLip: 0, closure: 1 })).toBe(0);
  });
});
