/**
 * Machine metrics for the lip-motion engine (07-ml-avatar §4.8, '기계 지표(보조)'), computed from the engine alone.
 *
 * They guard what the engine promises and what a lipreader needs, and they run on every change:
 * - bilabial closure: every ㅁㅂㅍㅃ onset seals the lips (closure ≥ 0.95) for a visible moment;
 * - unreleased codas: final ㅂ/ㅁ stay closed to the end of the syllable (받침 무개방);
 * - vowel contrast: the P0 pairs (ㅗ/ㅜ, ㅜ/ㅠ onset, ㅡ/ㅓ, ㅓ/ㅏ, ㅡ/ㅣ) stay apart in mouth-shape space;
 * - target attainment: how much of each vowel's own target the mouth reaches, per speaking style;
 * - smoothness: no channel jumps faster than a face can move;
 * - rest and determinism: speech starts and ends at rest; the same input and seed give the same track.
 *
 * What these cannot say: whether people read the lips (that is the preregistered experiment, §4.8), and RSA /
 * amplitude-against-humans, which need measured LIPLAB-AV faces. Those rows stay "pending" until the data exists.
 */
import { buildTrack, evaluate, segmentTargets, MOUTH_CHANNELS, type Params, type PresetName, type Track } from '../src/index.ts';

export const WORDS = ['파', '바', '마', '빠', '밥', '압', '감', '오', '우', '유', '으', '어', '아', '이', '사', '라', '보', '부', '뷰', '모', '무', '뮤'];
export const SENTENCES = [
  '감사합니다', '안녕하세요', '물 좀 주세요', '오늘 몇 시에 만나요', '우유 주세요', '바빠요', '밥 먹었어요', '파란 우산',
  '버스를 놓쳐서 조금 늦을 것 같아요', '병원에서 받은 약을 하루 세 번 먹어',
];
export const STYLES: PresetName[] = ['clear', 'normal', 'fast'];
const VOWEL_JAMO = new Set('ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ');
/** shape channels that a viewer sees (tongue channels are mostly hidden behind the lips) */
export const SHAPE: (keyof Params)[] = ['jaw', 'lipPart', 'width', 'round', 'protrude', 'philtrum', 'upperLip'];

export type Built = { text: string; style: PresetName; track: Track };

export function buildAll(seed = 7): Built[] {
  const out: Built[] = [];
  for (const style of STYLES) for (const text of [...WORDS, ...SENTENCES]) out.push({ text, style, track: buildTrack(text, { preset: style, seed }) });
  return out;
}

function minOver(track: Track, t0: number, t1: number, key: keyof Params, step = 0.002): number {
  let m = Infinity;
  const p = {} as Params;
  for (let t = t0; t <= t1 + 1e-9; t += step) m = Math.min(m, evaluate(track, t, p)[key]);
  return m;
}

/** Longest run (ms) inside [t0, t1] where closure ≥ 0.95. */
function sealedMs(track: Track, t0: number, t1: number, step = 0.001): number {
  let best = 0, run = 0;
  const p = {} as Params;
  for (let t = t0; t <= t1 + 1e-9; t += step) {
    if (evaluate(track, t, p).closure >= 0.95) { run += step * 1000; best = Math.max(best, run); } else run = 0;
  }
  return best;
}

export type Count = { n: number; ok: number; misses: string[] };
const rate = (c: Count) => (c.n ? c.ok / c.n : 1);

/** Every bilabial onset seals for at least `minMs` (one 60 fps frame ≈ 17 ms is the least a viewer can see). */
export function bilabialOnsets(all: Built[], minMs = 17): Count {
  const c: Count = { n: 0, ok: 0, misses: [] };
  for (const { text, style, track } of all) {
    for (const s of track.segments) {
      if (s.cls !== 'bilabial' || s.role !== 'onset') continue;
      c.n++;
      const ms = sealedMs(track, s.start - 0.03, s.end + 0.01);
      if (ms >= minMs) c.ok++; else c.misses.push(`${text}/${style}: ${s.sym} ${Math.round(ms)}ms`);
    }
  }
  return c;
}

/** Final ㅂ/ㅁ (받침) stay sealed from their start to the end of the segment: no release burst. */
export function unreleasedCodas(all: Built[]): Count {
  const c: Count = { n: 0, ok: 0, misses: [] };
  for (const { text, style, track } of all) {
    for (const s of track.segments) {
      if (s.cls !== 'bilabial' || s.role !== 'coda') continue;
      c.n++;
      const lo = minOver(track, s.start + Math.min(0.03, (s.end - s.start) / 3), s.end - 0.005, 'closure');
      if (lo >= 0.9) c.ok++; else c.misses.push(`${text}/${style}: ${s.sym} min ${lo.toFixed(2)}`);
    }
  }
  return c;
}

const vec = (p: Params) => SHAPE.map((k) => p[k]);

type MouthKey = (typeof MOUTH_CHANNELS)[number];
/** The channel that carries a vowel (largest target among the visible shape channels). */
function dominant(tg: Record<MouthKey, number>): MouthKey {
  let key: MouthKey = 'jaw';
  for (const k of SHAPE as MouthKey[]) if (Math.abs(tg[k]) > Math.abs(tg[key])) key = k;
  return key;
}

/** Turning point of a vowel: the time of largest displacement of its dominant channel inside [t0, t1]. Undershoot
 *  is measured here (Lindblom 1963), not at a fixed fraction: the first gate run used 70% of the vowel, but the
 *  turning point sits at a median 36% and by 70% the mouth is already moving to the next consonant. */
function turningPoint(track: Track, t0: number, t1: number, key: MouthKey, sign: number): number {
  let best = -Infinity, at = t0;
  const p = {} as Params;
  for (let f = 0; f <= 1.0001; f += 0.02) {
    const t = t0 + f * (t1 - t0);
    const v = sign * evaluate(track, t, p)[key];
    if (v > best) { best = v; at = t; }
  }
  return at;
}
const dist = (a: number[], b: number[]) => Math.hypot(...a.map((v, i) => v - b[i]!));

/** Mean mouth shape per vowel at its turning point (its target) and at the nucleus start (for glides), clear style. */
export function vowelShapes(all: Built[], style: PresetName = 'clear'): Record<string, { target: number[]; onset: number[]; n: number }> {
  const acc: Record<string, { target: number[]; onset: number[]; n: number }> = {};
  for (const b of all) {
    if (b.style !== style) continue;
    const targets = segmentTargets(b.track);
    for (const syl of b.track.syllables) {
      const v = syl.jamo.find((j) => VOWEL_JAMO.has(j));
      if (!v) continue;
      const [g0, e] = syl.nucleus;
      const i = b.track.segments.findIndex((s) => s.cls === 'vowel' && s.role === 'nucleus' && s.start >= g0 - 1e-6 && s.end <= e + 1e-6);
      const tg = targets[i]?.target;
      const key = tg ? dominant(tg) : 'jaw';
      const vs = b.track.segments[i];
      const tp = vs && tg ? turningPoint(b.track, vs.start, vs.end, key, Math.sign(tg[key]) || 1) : g0 + 0.4 * (e - g0);
      const tgt = vec(evaluate(b.track, tp));
      const on = vec(evaluate(b.track, g0 + 0.01));
      const a = (acc[v] ??= { target: SHAPE.map(() => 0), onset: SHAPE.map(() => 0), n: 0 });
      a.target = a.target.map((x, i) => x + tgt[i]!);
      a.onset = a.onset.map((x, i) => x + on[i]!);
      a.n++;
    }
  }
  for (const a of Object.values(acc)) { a.target = a.target.map((x) => x / a.n); a.onset = a.onset.map((x) => x / a.n); }
  return acc;
}

/** P0 vowel pairs (언어재활사 검수표 P0: ㅗ/ㅜ/ㅠ) and the near neighbours a lipreader confuses most. */
export const PAIRS: { a: string; b: string; at: 'target' | 'onset'; why: string }[] = [
  { a: 'ㅗ', b: 'ㅜ', at: 'target', why: 'ㅗ 돌출 vs ㅜ 둥글림·인중' },
  { a: 'ㅜ', b: 'ㅠ', at: 'onset', why: 'ㅠ는 옆으로 벌린 입에서 시작' },
  { a: 'ㅡ', b: 'ㅓ', at: 'target', why: '턱 벌림' },
  { a: 'ㅓ', b: 'ㅏ', at: 'target', why: '턱 벌림·입술 폭' },
  { a: 'ㅡ', b: 'ㅣ', at: 'target', why: '윗입술·입꼬리' },
  { a: 'ㅗ', b: 'ㅓ', at: 'target', why: '둥글림 유무' },
];

export function pairDistances(shapes: ReturnType<typeof vowelShapes>) {
  return PAIRS.map((p) => {
    const A = shapes[p.a], B = shapes[p.b];
    return { ...p, d: A && B ? dist(A[p.at], B[p.at]) : NaN };
  });
}

/** Share of each vowel's own target (dominant shape channel) reached at its turning point. */
export function attainment(all: Built[], style: PresetName): { median: number; p10: number; n: number } {
  const ratios: number[] = [];
  for (const b of all) {
    if (b.style !== style) continue;
    const targets = segmentTargets(b.track);
    b.track.segments.forEach((s, i) => {
      if (s.cls !== 'vowel' || s.role !== 'nucleus') return;
      const tg = targets[i]?.target;
      if (!tg) return;
      const key = dominant(tg);
      if (Math.abs(tg[key]) < 0.15) return; // nearly neutral vowel (ㅡ): nothing to reach
      const got = evaluate(b.track, turningPoint(b.track, s.start, s.end, key, Math.sign(tg[key])))[key];
      ratios.push(Math.min(1.5, got / tg[key]));
    });
  }
  ratios.sort((a, b) => a - b);
  const q = (p: number) => ratios[Math.min(ratios.length - 1, Math.floor(p * (ratios.length - 1)))] ?? NaN;
  return { median: q(0.5), p10: q(0.1), n: ratios.length };
}

/** 99th-percentile channel speed (units/s) over all speech, and the largest 5 ms step anywhere. */
export function smoothness(all: Built[], step = 0.005): { p99: number; maxStep: number; worst: string } {
  const speeds: number[] = [];
  let maxStep = 0, worst = '';
  const a = {} as Params, b = {} as Params;
  for (const x of all) {
    for (let t = 0; t + step <= x.track.duration; t += step) {
      evaluate(x.track, t, a);
      evaluate(x.track, t + step, b);
      for (const k of SHAPE) {
        const d = Math.abs(b[k] - a[k]);
        speeds.push(d / step);
        if (d > maxStep) { maxStep = d; worst = `${x.text}/${x.style} ${String(k)} @${t.toFixed(3)}s`; }
      }
    }
  }
  speeds.sort((p, q) => p - q);
  return { p99: speeds[Math.floor(0.99 * (speeds.length - 1))]!, maxStep, worst };
}

/** The mouth is at rest (closed, relaxed) at the very start and end of every track. */
export function restEnds(all: Built[]): Count {
  const c: Count = { n: 0, ok: 0, misses: [] };
  for (const { text, style, track } of all) {
    for (const t of [0, track.duration]) {
      c.n++;
      const p = evaluate(track, t);
      const open = Math.max(p.jaw, p.lipPart, p.round, p.protrude, p.width);
      if (open <= 0.08) c.ok++; else c.misses.push(`${text}/${style} @${t === 0 ? 'start' : 'end'} ${open.toFixed(2)}`);
    }
  }
  return c;
}

export function deterministic(texts = SENTENCES.slice(0, 4)): boolean {
  return texts.every((t) => JSON.stringify(buildTrack(t, { seed: 3 }).ch) === JSON.stringify(buildTrack(t, { seed: 3 }).ch));
}

export type GateRow = { metric: string; value: string; gate: string; pass: boolean | null };

/** Gates: what the engine must hold before any human session (§4.8 machine row + the engine's own promises). */
export function gates(all = buildAll()): { rows: GateRow[]; pairs: ReturnType<typeof pairDistances>; shapes: ReturnType<typeof vowelShapes> } {
  const bil = bilabialOnsets(all), coda = unreleasedCodas(all), rest = restEnds(all);
  const shapes = vowelShapes(all);
  const pairs = pairDistances(shapes);
  const minPair = Math.min(...pairs.map((p) => p.d));
  const att = Object.fromEntries(STYLES.map((s) => [s, attainment(all, s)])) as Record<PresetName, ReturnType<typeof attainment>>;
  const sm = smoothness(all);
  const pct = (x: number) => `${(x * 100).toFixed(1)}%`;
  const rows: GateRow[] = [
    { metric: '양순 닫힘 비율 (ㅁㅂㅍㅃ 첫소리, 17ms 이상 닫힘)', value: `${pct(rate(bil))} (${bil.ok}/${bil.n})`, gate: '≥ 95%', pass: rate(bil) >= 0.95 },
    { metric: '받침 ㅂ·ㅁ 무개방', value: `${pct(rate(coda))} (${coda.ok}/${coda.n})`, gate: '100%', pass: rate(coda) === 1 },
    { metric: 'P0·이웃 모음 쌍 최소 거리 (입 모양 7채널)', value: minPair.toFixed(3), gate: '≥ 0.15', pass: minPair >= 0.15 },
    { metric: '모음 목표 도달 — 또박또박 (중앙값 / 하위 10%)', value: `${att.clear.median.toFixed(2)} / ${att.clear.p10.toFixed(2)}`, gate: '중앙값 ≥ 0.90', pass: att.clear.median >= 0.9 },
    { metric: '모음 목표 도달 — 보통', value: `${att.normal.median.toFixed(2)} / ${att.normal.p10.toFixed(2)}`, gate: '중앙값 ≥ 0.80', pass: att.normal.median >= 0.8 },
    { metric: '모음 목표 도달 — 빠른 일상', value: `${att.fast.median.toFixed(2)} / ${att.fast.p10.toFixed(2)}`, gate: '하위 10% ≥ 0.50', pass: att.fast.p10 >= 0.5 },
    { metric: '움직임 속도 99백분위 (단위/초)', value: sm.p99.toFixed(2), gate: '≤ 12', pass: sm.p99 <= 12 },
    { metric: '5ms 한 걸음 최대 변화', value: sm.maxStep.toFixed(3), gate: '≤ 0.10', pass: sm.maxStep <= 0.1 },
    { metric: '시작·끝 쉬는 입', value: `${pct(rate(rest))} (${rest.ok}/${rest.n})`, gate: '100%', pass: rate(rest) === 1 },
    { metric: '같은 입력·씨앗 → 같은 트랙', value: deterministic() ? '같음' : '다름', gate: '같음', pass: deterministic() },
    { metric: 'RSA (사람 얼굴 측정 대비)', value: '측정 전', gate: '≥ 0.86', pass: null },
    { metric: '진폭이 사람 10~90백분위 안 (13채널)', value: '측정 전', gate: '≥ 11/13', pass: null },
  ];
  return { rows, pairs, shapes };
}
