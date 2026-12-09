import { describe, expect, it } from 'vitest';
import { buildTrack, evaluate } from '@liplab/avatar-motion';
import { CLASSES, ITEMS, expectShape, planFor, prototypes } from './targets';

describe('expectShape', () => {
  it('reads nothing on the resting face', () => {
    const rest = evaluate(buildTrack('아', { preset: 'clear', seed: 7 }), 0.1);
    const s = expectShape(rest);
    expect(s.open).toBeCloseTo(0, 4);
    expect(Math.abs(s.spread)).toBeLessThan(0.01);
    expect(s.round).toBeLessThan(0.05);
  });
});

describe('prototypes', () => {
  const P = prototypes();
  it('orders the vowels the way the eye sees them', () => {
    expect(P.ㅏ.open).toBeGreaterThan(P.ㅓ.open);
    expect(P.ㅓ.open).toBeGreaterThan(P.ㅗ.open);
    expect(P.ㅗ.open).toBeGreaterThan(P.ㅜ.open);
    expect(P.ㅣ.spread).toBeGreaterThan(P.ㅡ.spread);
    expect(P.ㅡ.spread).toBeGreaterThan(P.ㅓ.spread);
    expect(P.ㅓ.spread).toBeGreaterThan(P.ㅗ.spread);
    expect(P.ㅗ.spread).toBeGreaterThan(P.ㅜ.spread);
    for (const c of ['ㅏ', 'ㅓ', 'ㅡ', 'ㅣ', 'ㅁ'] as const) expect(P.ㅗ.round).toBeGreaterThan(P[c].round + 0.5);
    expect(P.ㅜ.round).toBeGreaterThan(P.ㅗ.round);
  });
  it('closes the lips for ㅁ ㅂ ㅍ', () => {
    expect(P.ㅁ.open).toBe(0);
    expect(CLASSES).toContain('ㅁ');
  });
});

describe('planFor', () => {
  it('finds the closure inside 엄마', () => {
    const p = planFor('엄마');
    expect(p.syllables.map((s) => [s.text, s.cls, s.closeBefore, s.closeAfter])).toEqual([
      ['엄', 'ㅓ', false, true],
      ['마', 'ㅏ', true, false],
    ]);
    expect(p.syllables[0]!.at).toBeLessThan(p.syllables[1]!.at);
  });
  it('treats ㅠ as a glide into ㅜ', () => {
    const [u, yu] = planFor('우유').syllables;
    expect(u!.cls).toBe('ㅜ');
    expect(u!.glide).toBe(false);
    expect(yu!.cls).toBe('ㅜ');
    expect(yu!.glide).toBe(true);
  });
  it('samples the expected shape over the whole utterance', () => {
    const p = planFor('바다');
    expect(p.curve.length).toBeGreaterThan(20);
    const opens = p.curve.map((c) => c.shape.open);
    expect(Math.min(...opens)).toBe(0); // the ㅂ closure
    expect(Math.max(...opens)).toBeGreaterThan(0.12); // the ㅏ
  });
  it('covers every practice item, single vowels in their own class', () => {
    for (const it of ITEMS) {
      const p = planFor(it.text);
      expect(p.syllables.length).toBe([...it.text].length);
      if (it.kind === 'vowel') expect(p.syllables[0]!.cls).toBe(it.text === '아' ? 'ㅏ' : it.text === '어' ? 'ㅓ' : it.text === '오' ? 'ㅗ' : it.text === '우' ? 'ㅜ' : it.text === '으' ? 'ㅡ' : 'ㅣ');
      // 아마 아바 아파: the closure sits between two vowels, where the camera can see it
      if (it.kind === 'lips') expect(p.syllables.map((y) => y.closeBefore)).toEqual([false, true]);
    }
  });
});
