/**
 * Speech-shaped noise (SSN), generated instead of shipped (07-ml-avatar §3.4).
 *
 * White noise through a fixed long-term-average-speech-spectrum shape: a 2nd-order high-pass at 100 Hz (speech
 * has little energy below), flat to the low-mid peak, then a 1st-order low-pass at 500 Hz, i.e. about −6 dB/oct
 * above — the classic ANSI S3.5 / Byrne et al. (1994) contour, close enough for practice masking. It is
 * stationary on purpose: every SNR step means the same thing at every moment of the item.
 *
 * Seeded, so the same seed gives the same noise (tests, reproducible sessions). Pure on samples; the
 * AudioBuffer wrapper caches one buffer per sample rate.
 */
const TAU = Math.PI * 2;

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** RBJ biquad high-pass coefficients (Q = 1/√2, Butterworth). */
function highpass(fc: number, sr: number) {
  const w = (TAU * fc) / sr;
  const cos = Math.cos(w);
  const alpha = Math.sin(w) / Math.SQRT2;
  const a0 = 1 + alpha;
  return { b0: (1 + cos) / 2 / a0, b1: -(1 + cos) / a0, b2: (1 + cos) / 2 / a0, a1: (-2 * cos) / a0, a2: (1 - alpha) / a0 };
}

export const SSN_HP_HZ = 100;
export const SSN_LP_HZ = 500;

/** `seconds` of speech-shaped noise at `sr`, scaled to RMS 0.1 (−20 dBFS). No end fades: the mixers ramp the
 *  noise themselves and wrap it with a modulo, so the buffer has to loop without a dip. */
export function speechShapedNoise(sr: number, seconds = 4, seed = 1): Float32Array {
  const n = Math.max(1, Math.round(sr * seconds));
  const warm = Math.round(sr * 0.05); // let the filters settle before keeping samples
  const out = new Float32Array(n);
  const r = mulberry32(seed);
  const hp = highpass(SSN_HP_HZ, sr);
  const k = Math.exp((-TAU * SSN_LP_HZ) / sr); // one-pole low-pass
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0, lp = 0;
  for (let i = -warm; i < n; i++) {
    // sum of 4 uniforms ≈ Gaussian, zero mean
    const x = (r() + r() + r() + r() - 2) * 1.7320508;
    const y = hp.b0 * x + hp.b1 * x1 + hp.b2 * x2 - hp.a1 * y1 - hp.a2 * y2;
    x2 = x1; x1 = x;
    y2 = y1; y1 = y;
    lp = (1 - k) * y + k * lp;
    if (i >= 0) out[i] = lp;
  }
  let s = 0;
  for (let i = 0; i < n; i++) s += out[i]! * out[i]!;
  const g = 0.1 / Math.sqrt(s / n || 1);
  for (let i = 0; i < n; i++) out[i]! *= g;
  return out;
}

const cache = new Map<number, AudioBuffer>();

/** One cached SSN buffer per context sample rate (mixing assumes noise and speech share the rate). */
export function ssnBuffer(ctx: BaseAudioContext, seconds = 4): AudioBuffer {
  const hit = cache.get(ctx.sampleRate);
  if (hit && hit.duration >= seconds - 1e-3) return hit;
  const data = speechShapedNoise(ctx.sampleRate, seconds);
  const buf = ctx.createBuffer(1, data.length, ctx.sampleRate);
  buf.getChannelData(0).set(data);
  cache.set(ctx.sampleRate, buf);
  return buf;
}
