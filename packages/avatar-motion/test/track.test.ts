import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import * as api from '../src/index.ts';
import { CHANNELS, buildTrack, emptyParams, evaluate, mulberry32, syllableAt } from '../src/index.ts';

const srcDir = new URL('../src/', import.meta.url);
const LONG = '오늘은 날씨가 좋네요, 우리 같이 산책할까요? 네, 좋아요. 천천히 걸어요.';

describe('determinism', () => {
  it('same seed → identical track; different seed → same mouth, different secondary layers', () => {
    const a = buildTrack(LONG, { seed: 7 });
    const b = buildTrack(LONG, { seed: 7 });
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    const c = buildTrack(LONG, { seed: 8 });
    expect(c.ch.jaw).toEqual(a.ch.jaw);
    expect(c.ch.closure).toEqual(a.ch.closure);
    expect(c.ch.gazeX).not.toEqual(a.ch.gazeX);
  });

  it('an injected RNG is used instead of the seed', () => {
    const a = buildTrack('사랑해요', { rng: mulberry32(99) });
    const b = buildTrack('사랑해요', { rng: mulberry32(99) });
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    expect(a.settings.seed).toBeNull();
  });
});

describe('track format', () => {
  it('is compact JSON (≤ 20 KB per typical item) and round-trips exactly', () => {
    for (const text of ['우유', '바다 파도', '감사합니다', '사랑해요', '안녕하세요, 반가워요.']) {
      const tr = buildTrack(text);
      const json = JSON.stringify(tr);
      expect(json.length, text).toBeLessThanOrEqual(20_000);
      const back = JSON.parse(json) as typeof tr;
      for (let t = 0; t < tr.duration; t += 0.037) expect(evaluate(back, t)).toEqual(evaluate(tr, t));
    }
  });

  it('keyframes are integers', () => {
    const tr = buildTrack('감사합니다');
    for (const c of CHANNELS) for (const x of tr.ch[c]) expect(Number.isInteger(x)).toBe(true);
  });

  it('syllableAt finds the sounding syllable and -1 in poses', () => {
    const tr = buildTrack('바다 파도');
    expect(syllableAt(tr, 0.2)).toBe(-1);
    tr.syllables.forEach((s, i) => expect(syllableAt(tr, (s.start + s.end) / 2)).toBe(i));
  });

  it('handles empty and non-Korean input without throwing', () => {
    for (const t of ['', 'hello', '123', '   ']) {
      const tr = buildTrack(t);
      expect(tr.syllables).toHaveLength(0);
      expect(evaluate(tr, 0.25).closure).toBeGreaterThan(0.95);
    }
  });
});

describe('performance budget (07 4.7: animation ≤ 1 ms/frame)', () => {
  it('evaluate() averages well under 1 ms per call (10k calls on a long track)', () => {
    const tr = buildTrack(LONG);
    const out = emptyParams();
    const N = 10_000;
    for (let i = 0; i < 1000; i++) evaluate(tr, (i / 1000) * tr.duration, out); // warm up
    const t0 = performance.now();
    for (let i = 0; i < N; i++) evaluate(tr, (i / N) * tr.duration, out);
    const per = (performance.now() - t0) / N;
    console.log(`evaluate(): ${(per * 1000).toFixed(2)} µs/call over ${N} calls, ${CHANNELS.length} channels, track ${tr.duration.toFixed(2)} s`);
    expect(per).toBeLessThan(1);
  });

  it('buildTrack() is fast enough to rebuild on every control change', () => {
    const t0 = performance.now();
    for (let i = 0; i < 10; i++) buildTrack('감사합니다', { seed: i });
    const per = (performance.now() - t0) / 10;
    console.log(`buildTrack('감사합니다'): ${per.toFixed(2)} ms`);
    expect(per).toBeLessThan(50);
  });
});

describe('purity', () => {
  it('src has no Node / DOM / clock / random usage', () => {
    for (const f of readdirSync(srcDir).filter((n) => n.endsWith('.ts'))) {
      const text = readFileSync(new URL(f, srcDir), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
      expect(text, f).not.toMatch(/from\s+['"]node:|require\(|\bprocess\b|(?<![.\w])window\.|(?<![.\w])document\.|globalThis|localStorage|Math\.random|Date\.now|new Date\(|performance\./);
    }
  });

  it('exports the public API', () => {
    for (const name of ['buildTrack', 'evaluate', 'toArkit', 'lipGap', 'g2p', 'syllableAt', 'segmentTargets', 'mulberry32']) {
      expect(typeof (api as Record<string, unknown>)[name], name).toBe('function');
    }
    expect(api.CC_DEV_RIG.jaw.bone).toBe('CC_Base_JawRoot');
  });
});
