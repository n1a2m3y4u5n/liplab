/**
 * S4 모음 만들기: the first two formants (F1, F2) of a held vowel, from the microphone, on the device.
 *
 * Classic LPC: decimate to ~11–12 kHz, pre-emphasis, Hamming window, autocorrelation + Levinson–Durbin, polynomial
 * roots (Durand–Kerner), resonances with a narrow bandwidth. F1 says how open the mouth is (higher = more open);
 * F2 says how far forward the tongue is (higher = front, lower = back / rounded lips).
 *
 * The reference regions are rounded averages for adult speakers of standard Korean from published vowel studies,
 * drawn as broad areas, not targets to hit exactly: voices differ, and children sit higher than both sets.
 * Everything here is a reference display (참고), never a judgement of the learner's speech.
 */

export type Vowel = 'ㅣ' | 'ㅡ' | 'ㅜ' | 'ㅗ' | 'ㅓ' | 'ㅏ';
export type VoiceSet = 'm' | 'f';
export type F12 = { f1: number; f2: number };

export const VOWELS: Vowel[] = ['ㅣ', 'ㅡ', 'ㅜ', 'ㅗ', 'ㅓ', 'ㅏ'];

/** Rounded adult averages (Hz). Seoul speakers' ㅗ sits close to ㅜ; the regions overlap on purpose. */
export const REF: Record<VoiceSet, Record<Vowel, F12>> = {
  m: { ㅣ: { f1: 300, f2: 2200 }, ㅡ: { f1: 370, f2: 1450 }, ㅜ: { f1: 350, f2: 1050 }, ㅗ: { f1: 400, f2: 800 }, ㅓ: { f1: 580, f2: 1000 }, ㅏ: { f1: 760, f2: 1300 } },
  f: { ㅣ: { f1: 350, f2: 2750 }, ㅡ: { f1: 420, f2: 1650 }, ㅜ: { f1: 400, f2: 1150 }, ㅗ: { f1: 450, f2: 900 }, ㅓ: { f1: 680, f2: 1150 }, ㅏ: { f1: 950, f2: 1550 } },
};

/** Bark scale (Traunmüller): distances in it follow what ears and vowel charts treat as equal steps. */
export const bark = (hz: number) => (26.81 * hz) / (1960 + hz) - 0.53;

/** Average-and-drop decimation to about `target` Hz (a box filter is enough below the first formants' range). */
export function decimate(x: Float32Array, sr: number, target = 11_025): { y: Float32Array; sr: number } {
  const k = Math.max(1, Math.round(sr / target));
  const y = new Float32Array(Math.floor(x.length / k));
  for (let i = 0; i < y.length; i++) {
    let s = 0;
    for (let j = 0; j < k; j++) s += x[i * k + j]!;
    y[i] = s / k;
  }
  return { y, sr: sr / k };
}

/** LPC coefficients a[0..p] (a[0] = 1) by autocorrelation and Levinson–Durbin. */
export function lpc(x: Float32Array, p: number, lagHz = 0, sr = 1): number[] {
  const r = new Array<number>(p + 1).fill(0);
  for (let k = 0; k <= p; k++) for (let i = k; i < x.length; i++) r[k]! += x[i]! * x[i - k]!;
  // Gaussian lag window: widens each resonance a little so the fit follows the envelope, not single harmonics of a
  // low voice (40 Hz: wider merges close pairs such as ㅓ's F1/F2; synthetic vowels of both reference sets stay within 13%).
  if (lagHz > 0) for (let k = 1; k <= p; k++) r[k]! *= Math.exp(-0.5 * ((2 * Math.PI * lagHz * k) / sr) ** 2);
  if (r[0]! <= 1e-12) return [1, ...new Array<number>(p).fill(0)];
  r[0]! *= 1 + 1e-9; // tiny white-noise floor keeps the recursion stable
  let a = [1, ...new Array<number>(p).fill(0)];
  let e = r[0]!;
  for (let i = 1; i <= p; i++) {
    let acc = r[i]!;
    for (let j = 1; j < i; j++) acc += a[j]! * r[i - j]!;
    const k = -acc / e;
    const next = a.slice();
    for (let j = 1; j < i; j++) next[j] = a[j]! + k * a[i - j]!;
    next[i] = k;
    a = next;
    e *= 1 - k * k;
    if (e <= 0) break;
  }
  return a;
}

type C = [number, number];
const mul = (a: C, b: C): C => [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]];
const sub = (a: C, b: C): C => [a[0] - b[0], a[1] - b[1]];
const div = (a: C, b: C): C => { const d = b[0] * b[0] + b[1] * b[1] || 1e-30; return [(a[0] * b[0] + a[1] * b[1]) / d, (a[1] * b[0] - a[0] * b[1]) / d]; };

/** Roots of a[0] z^p + a[1] z^(p-1) + … + a[p] (Durand–Kerner). */
export function roots(a: number[], iters = 120): C[] {
  const p = a.length - 1;
  const c = a.map((v) => v / a[0]!);
  let z: C[] = Array.from({ length: p }, (_, i) => {
    const ang = (2 * Math.PI * i) / p + 0.4;
    return [0.9 * Math.cos(ang), 0.9 * Math.sin(ang)];
  });
  const f = (x: C): C => { let y: C = [1, 0]; for (let i = 1; i <= p; i++) y = [mul(y, x)[0] + c[i]!, mul(y, x)[1]]; return y; };
  for (let it = 0; it < iters; it++) {
    let moved = 0;
    z = z.map((zi, i) => {
      let den: C = [1, 0];
      z.forEach((zj, j) => { if (j !== i) den = mul(den, sub(zi, zj)); });
      const step = div(f(zi), den);
      moved = Math.max(moved, Math.abs(step[0]) + Math.abs(step[1]));
      return sub(zi, step);
    });
    if (moved < 1e-10) break;
  }
  return z;
}

/** F1 and F2 of one frame, or null when no clear pair of resonances is there. */
export function formants(frame: Float32Array, sampleRate: number, lagHz = 40): F12 | null {
  const { y, sr } = decimate(frame, sampleRate);
  const n = y.length;
  if (n < 128) return null;
  const x = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const pre = y[i]! - 0.97 * (i ? y[i - 1]! : 0);
    x[i] = pre * (0.54 - 0.46 * Math.cos((2 * Math.PI * i) / (n - 1)));
  }
  const order = Math.round(2 + sr / 1000);
  const rs = roots(lpc(x, order, lagHz, sr));
  const res = rs
    .filter((r) => r[1] > 0)
    .map((r) => ({ hz: (Math.atan2(r[1], r[0]) * sr) / (2 * Math.PI), bw: (-Math.log(Math.hypot(r[0], r[1])) * sr) / Math.PI }))
    .filter((r) => r.hz > 180 && r.hz < sr / 2 - 200 && r.bw > 0 && r.bw < 450)
    .sort((a, b) => a.hz - b.hz);
  const f1 = res.find((r) => r.hz >= 200 && r.hz <= 1200);
  if (!f1) return null;
  const f2 = res.find((r) => r.hz >= f1.hz + 250 && r.hz <= 3300);
  return f2 ? { f1: Math.round(f1.hz), f2: Math.round(f2.hz) } : null;
}

const median = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)]! : NaN; };

/** One value for a held vowel: the median of the frames, after dropping frames far from it (onsets, glides). */
export function summarize(frames: F12[]): (F12 & { n: number }) | null {
  if (frames.length < 4) return null;
  const m1 = median(frames.map((f) => f.f1)), m2 = median(frames.map((f) => f.f2));
  const keep = frames.filter((f) => Math.abs(bark(f.f1) - bark(m1)) < 1 && Math.abs(bark(f.f2) - bark(m2)) < 1.2);
  if (keep.length < 3) return null;
  return { f1: Math.round(median(keep.map((f) => f.f1))), f2: Math.round(median(keep.map((f) => f.f2))), n: keep.length };
}

/** Reference set from the voice's pitch: below about 165 Hz the adult male averages fit better. */
export const setForPitch = (hz: number | null): VoiceSet => (hz !== null && hz >= 165 ? 'f' : 'm');

export function distance(a: F12, b: F12): number {
  return Math.hypot(bark(a.f1) - bark(b.f1), (bark(a.f2) - bark(b.f2)) * 0.7);
}

export function nearest(v: F12, set: VoiceSet): Vowel {
  return VOWELS.reduce((best, k) => (distance(v, REF[set][k]) < distance(v, REF[set][best]) ? k : best), VOWELS[0]!);
}

export type Feedback = { near: Vowel; inside: boolean; tips: string[] };

/** What to try next, in terms of the mouth: F1 ↔ how open, F2 ↔ tongue forward/back and lip rounding. */
export function feedback(v: F12, target: Vowel, set: VoiceSet): Feedback {
  const ref = REF[set][target];
  const near = nearest(v, set);
  const d1 = bark(v.f1) - bark(ref.f1), d2 = bark(v.f2) - bark(ref.f2);
  const inside = distance(v, ref) < 0.9;
  const tips: string[] = [];
  if (!inside) {
    if (d1 < -0.6) tips.push('입을 조금 더 벌려 보세요.');
    if (d1 > 0.6) tips.push('턱을 살짝 올려 입을 덜 벌려 보세요.');
    if (d2 > 0.8) tips.push(target === 'ㅜ' || target === 'ㅗ' ? '입술을 동그랗게 모아 보세요.' : '혀를 조금 뒤로 당겨 보세요.');
    if (d2 < -0.8) tips.push(target === 'ㅣ' ? '입꼬리를 옆으로 당기고 혀를 앞으로 내밀어 보세요.' : '혀를 조금 앞으로 내밀어 보세요.');
  }
  return { near, inside, tips: tips.slice(0, 2) };
}
