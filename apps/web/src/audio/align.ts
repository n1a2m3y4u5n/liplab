/**
 * Two syllables on one time axis, lined up where the vowel starts (critique r2 P1-6, brand 4.3 "비교 듣기").
 * Pure functions on samples so they're testable without Web Audio.
 *
 * Vowel onset: a vowel carries most of its energy below ~1 kHz, a fricative or burst (ㅅ, ㅈ, ㅊ, ㅍ…) mostly above.
 * So the onset is the first 10 ms frame whose low-band (one-pole low-pass at 1 kHz) RMS reaches 35 % of its maximum.
 */
const FRAME_S = 0.01;
const LP_HZ = 1000;
const START_REL = 0.06; // the sound 'starts' at 6 % of its loudest frame (same as `envelope`)
const ONSET_REL = 0.35;

export type Shape = { start: number; onset: number; end: number }; // seconds into the clip

function frameRms(x: Float32Array, sr: number, lowpass: boolean): number[] {
  const f = Math.max(1, Math.round(FRAME_S * sr));
  const a = 1 - Math.exp((-2 * Math.PI * LP_HZ) / sr);
  let y = 0;
  const out: number[] = [];
  for (let i = 0; i + f <= x.length; i += f) {
    let s = 0;
    for (let j = i; j < i + f; j++) {
      let v = x[j]!;
      if (lowpass) { y += a * (v - y); v = y; }
      s += v * v;
    }
    out.push(Math.sqrt(s / f));
  }
  return out;
}

export function syllableShape(x: Float32Array, sr: number): Shape {
  const all = frameRms(x, sr, false);
  const low = frameRms(x, sr, true);
  if (!all.length) return { start: 0, onset: 0, end: x.length / sr };
  const peak = Math.max(...all, 1e-9);
  const lowPeak = Math.max(...low, 1e-9);
  let s = all.findIndex((v) => v >= peak * START_REL);
  let e = all.length - 1 - [...all].reverse().findIndex((v) => v >= peak * START_REL);
  if (s < 0) { s = 0; e = all.length - 1; }
  let o = low.findIndex((v, i) => i >= s && v >= lowPeak * ONSET_REL);
  if (o < 0) o = s;
  return { start: s * FRAME_S, onset: Math.min(o, e) * FRAME_S, end: (e + 1) * FRAME_S };
}

export type Aligned = {
  env: number[]; // bar heights on the shared axis, both clips on one amplitude scale
  span: { start: number; len: number; total: number }; // the window in this clip's own seconds (start may be < 0)
};
export type DiffPos = '첫소리' | '모음' | '받침' | '음절 수';

/**
 * Both clips cut to one window around the aligned onset, `bins` bars each, plus the stretch where the contrast lives
 * as fractions of the width: 첫소리 = from the earliest sound start to the vowel onset, 모음 = the first 60 % of the
 * shorter vowel, 받침 = from there to the longer end. '음절 수' gets no mark (the whole shape differs).
 */
export function alignPair(
  a: Float32Array, srA: number, b: Float32Array, srB: number, pos: DiffPos | null, bins = 40,
): { a: Aligned; b: Aligned; mark: { from: number; to: number } | null } {
  const sa = syllableShape(a, srA);
  const sb = syllableShape(b, srB);
  const pad = 0.02;
  const pre = Math.max(sa.onset - sa.start, sb.onset - sb.start) + pad;
  const post = Math.max(sa.end - sa.onset, sb.end - sb.onset) + pad;
  const len = pre + post;
  const fa = frameRms(a, srA, false);
  const fb = frameRms(b, srB, false);
  const peak = Math.max(...fa, ...fb, 1e-9);
  const bars = (frames: number[], onset: number) => {
    const out: number[] = [];
    for (let k = 0; k < bins; k++) {
      const t0 = onset - pre + (k / bins) * len;
      const t1 = onset - pre + ((k + 1) / bins) * len;
      const i0 = Math.floor(t0 / FRAME_S);
      const i1 = Math.max(i0 + 1, Math.floor(t1 / FRAME_S));
      let m = 0;
      for (let i = Math.max(0, i0); i < Math.min(frames.length, i1); i++) m = Math.max(m, frames[i]!);
      out.push(Math.pow(m / peak, 0.7));
    }
    return out;
  };
  const x = (t: number) => Math.min(1, Math.max(0, t / len));
  const vowelShort = Math.min(sa.end - sa.onset, sb.end - sb.onset);
  const vowelLong = Math.max(sa.end - sa.onset, sb.end - sb.onset);
  let mark: { from: number; to: number } | null = null;
  if (pos === '첫소리') mark = { from: x(pre - Math.max(sa.onset - sa.start, sb.onset - sb.start)), to: x(pre) };
  else if (pos === '모음') mark = { from: x(pre), to: x(pre + vowelShort * 0.6) };
  else if (pos === '받침') mark = { from: x(pre + vowelShort * 0.6), to: x(pre + vowelLong) };
  if (mark && mark.to - mark.from < 0.04) mark = { from: Math.max(0, mark.to - 0.04), to: mark.to }; // never a hairline
  return {
    a: { env: bars(fa, sa.onset), span: { start: sa.onset - pre, len, total: a.length / srA } },
    b: { env: bars(fb, sb.onset), span: { start: sb.onset - pre, len, total: b.length / srB } },
    mark,
  };
}
