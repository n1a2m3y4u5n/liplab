import { describe, expect, it } from 'vitest';
import { bandDb, isJumpy, louder, rank, summarize, verdict, type Spot } from './levels';

/** A flat spectrum of `db` per bin, as AnalyserNode reports it (fftSize 2048 → 1024 bins). */
const flat = (db: number, bins = 1024) => new Float32Array(bins).fill(db);

describe('bandDb', () => {
  it('sums only the speech band', () => {
    const s = flat(-120);
    const sr = 48_000, binHz = sr / 2048;
    s[Math.round(1000 / binHz)] = -30; // a tone inside the band
    s[Math.round(8000 / binHz)] = -10; // a louder tone outside it
    expect(bandDb(s, sr)).toBeCloseTo(-30, 0);
  });
  it('grows by 10 dB when every bin does', () => {
    expect(bandDb(flat(-50), 48_000) - bandDb(flat(-60), 48_000)).toBeCloseTo(10, 6);
  });
  it('ignores -Infinity bins (digital silence)', () => {
    const s = flat(-Infinity);
    s[50] = -40;
    expect(Number.isFinite(bandDb(s, 48_000))).toBe(true);
  });
});

describe('summarize', () => {
  it('takes the energy mean, not the plain mean', () => {
    const t = summarize([...Array(10).fill(-60), ...Array(10).fill(-40)])!;
    expect(t.leq).toBeCloseTo(-40 + 10 * Math.log10(0.5 + 0.005), 1); // the loud half dominates
    expect(t.l10).toBe(-40);
    expect(t.l90).toBe(-60);
    expect(isJumpy(t)).toBe(true);
  });
  it('needs at least ten frames', () => {
    expect(summarize([-50, -50])).toBeNull();
  });
  it('calls steady noise steady', () => {
    expect(isJumpy(summarize(Array.from({ length: 50 }, (_, i) => -50 + (i % 3)))!)).toBe(false);
  });
});

describe('louder / rank / verdict', () => {
  const spot = (id: number, leq: number): Spot => ({ id, name: `자리 ${id}`, take: { leq, l10: leq + 2, l90: leq - 2, n: 50 } });
  it('puts differences into words and loudness', () => {
    expect(louder(1).words).toBe('거의 같아요');
    expect(louder(4).words).toBe('조금 더 시끄러워요');
    expect(louder(10).sounds).toBeCloseTo(2, 6);
    expect(louder(-3).db).toBe(0);
  });
  it('ranks from the quietest', () => {
    expect(rank([spot(1, -40), spot(2, -47), spot(3, -43)]).map((s) => [s.id, Math.round(s.diff)])).toEqual([[2, 0], [3, 4], [1, 7]]);
  });
  it('names the quiet seat and how much quieter it sounds', () => {
    expect(verdict([spot(1, -40), spot(2, -50)])).toEqual({ head: '자리 2가 가장 조용해요.', sub: '자리 1보다 약 10dB 낮아요. 귀에는 50% 정도 크기로 들려요.' });
    expect(verdict([spot(1, -40), spot(2, -41)])!.head).toBe('자리끼리 소음이 거의 같아요.');
    expect(verdict([spot(1, -50), spot(2, -40)])!.head).toBe('자리 1이 가장 조용해요.');
    expect(verdict([spot(1, -40)])).toBeNull();
  });
});
