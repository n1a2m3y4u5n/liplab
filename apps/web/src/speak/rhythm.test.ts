import { describe, expect, it } from 'vitest';
import { beatMs, compare, findNuclei, syllables, targetBeats, verdictText, type Frame } from './rhythm';

/** A synthetic take: a bump of level (+25 dB over a -60 dB room) around each nucleus time. */
function take(nuclei: number[], { ms = 16, end = 3000, width = 70, room = -60 } = {}): Frame[] {
  const out: Frame[] = [];
  for (let t = 0; t <= end; t += ms) {
    const bump = Math.max(0, ...nuclei.map((n) => 25 * Math.exp(-(((t - n) / width) ** 2))));
    out.push({ t, db: room + bump });
  }
  return out;
}

describe('targetBeats', () => {
  it('one beat per syllable and half a beat between words', () => {
    expect(syllables('물 주세요.').map((s) => s.syl).join('')).toBe('물주세요');
    const b = targetBeats('물 주세요', 'normal');
    const step = beatMs('normal');
    expect(b.map((x) => x.syl)).toEqual(['물', '주', '세', '요']);
    expect(b[1]!.t).toBe(Math.round(step * 1.5));
    expect(b[3]!.t - b[2]!.t).toBe(Math.round(step * 3.5) - Math.round(step * 2.5));
    expect(b.every((x) => x.d === Math.round(step))).toBe(true);
  });
  it('자연 리듬: 낱말 끝·문장 끝 음절이 길고, 낱말 사이를 따로 쉬지 않는다', () => {
    const b = targetBeats('물 주세요', 'natural');
    const step = beatMs('natural');
    expect(b.map((x) => x.d)).toEqual([Math.round(step * 1.3), Math.round(step), Math.round(step), Math.round(step * 1.6)]);
    expect(b[1]!.t).toBe(Math.round(step * 1.3));
    expect(b[3]!.t).toBe(Math.round(step * 3.3));
  });
});

describe('findNuclei', () => {
  it('finds each syllable peak and ignores the room', () => {
    const found = findNuclei(take([300, 700, 1100, 1500]));
    expect(found).toHaveLength(4);
    found.forEach((t, i) => expect(Math.abs(t - [300, 700, 1100, 1500][i]!)).toBeLessThanOrEqual(16));
  });
  it('two peaks without a dip between them are one syllable', () => {
    expect(findNuclei(take([500, 560]))).toHaveLength(1);
  });
  it('silence gives nothing', () => {
    expect(findNuclei(take([]))).toEqual([]);
  });
});

describe('compare', () => {
  const target = targetBeats('안녕하세요', 'normal');
  const at = (scale: number, jitter: number[] = []) => target.map((b, i) => 400 + b.t * scale + (jitter[i] ?? 0));

  it('an even take at the same speed reads as even', () => {
    const r = compare(target, at(1), 'normal');
    expect(r.verdict.kind).toBe('even');
    expect(r.offsets.every((o) => Math.abs(o) < 5)).toBe(true);
  });
  it('an even but slow take is "slow", not every syllable late', () => {
    const r = compare(target, at(1.5), 'normal');
    expect(r.verdict).toMatchObject({ kind: 'slow', pace: 1.5 });
  });
  it('one dragged syllable is named', () => {
    const r = compare(target, at(1, [0, 0, 220, 220, 220]).map((t, i) => (i === 2 ? t : t - (i > 2 ? 220 : 0))), 'normal');
    expect(r.verdict).toMatchObject({ kind: 'uneven', at: 2, late: true });
    expect(verdictText(r.verdict, target).head).toBe('‘하’에서 박자가 늦어졌어요.');
  });
  it('a merged syllable is reported as a count, without per-syllable offsets', () => {
    const r = compare(target, at(1).slice(0, 4), 'normal');
    expect(r.verdict).toEqual({ kind: 'count', found: 4, expected: 5 });
    expect(r.offsets).toEqual([]);
  });
  it('never uses judging words', () => {
    const kinds = [{ kind: 'none' }, { kind: 'count', found: 3, expected: 5 }, { kind: 'count', found: 6, expected: 5 }, { kind: 'slow', pace: 1.4 },
      { kind: 'fast', pace: 0.7 }, { kind: 'uneven', at: 1, late: false, pace: 1 }, { kind: 'even', pace: 1 }] as const;
    for (const v of kinds) {
      const { head, sub } = verdictText(v, target);
      expect(`${head} ${sub}`).not.toMatch(/정확도|정상|합격|틀렸|진단|치료/);
    }
    // 성공은 '고르게'가 아니라 본보기와 견준 말(언어재활사 3차 채점)
    expect(verdictText({ kind: 'even', pace: 1 }, target).head).toBe('본보기 박자와 비슷해요.');
  });
});
