/**
 * Recording → what the scorer reads: 16 kHz, mono, 16-bit PCM WAV (apps/api speaking/check refuses anything else).
 * Everything stays in memory; the bytes are sent once and dropped.
 */
export const SCORE_RATE = 16_000;

/** RIFF/WAVE, PCM 16-bit little-endian, mono. Samples are clipped to [-1, 1]. */
export function encodeWav(samples: Float32Array, rate = SCORE_RATE): ArrayBuffer {
  const bytes = samples.length * 2;
  const buf = new ArrayBuffer(44 + bytes);
  const v = new DataView(buf);
  const ascii = (at: number, s: string) => { for (let i = 0; i < s.length; i++) v.setUint8(at + i, s.charCodeAt(i)); };
  ascii(0, 'RIFF');
  v.setUint32(4, 36 + bytes, true);
  ascii(8, 'WAVE');
  ascii(12, 'fmt ');
  v.setUint32(16, 16, true); // fmt chunk size
  v.setUint16(20, 1, true); // PCM
  v.setUint16(22, 1, true); // mono
  v.setUint32(24, rate, true);
  v.setUint32(28, rate * 2, true); // byte rate
  v.setUint16(32, 2, true); // block align
  v.setUint16(34, 16, true); // bits per sample
  ascii(36, 'data');
  v.setUint32(40, bytes, true);
  for (let i = 0, at = 44; i < samples.length; i++, at += 2) {
    const s = Math.max(-1, Math.min(1, samples[i] || 0));
    v.setInt16(at, s < 0 ? Math.round(s * 0x8000) : Math.round(s * 0x7fff), true);
  }
  return buf;
}

/**
 * Plain-JS resampler (used where OfflineAudioContext is missing, and in tests): a moving-average low-pass sized to the
 * ratio, then linear interpolation. Good enough for speech at 16 kHz; the browser path uses its own resampler.
 */
export function resampleLinear(input: Float32Array, from: number, to = SCORE_RATE): Float32Array {
  if (from === to) return input.slice();
  const ratio = from / to;
  let src = input;
  if (ratio > 1) {
    const k = Math.max(1, Math.round(ratio));
    src = new Float32Array(input.length);
    let acc = 0;
    for (let i = 0; i < input.length; i++) {
      acc += input[i];
      if (i >= k) acc -= input[i - k];
      src[i] = acc / Math.min(i + 1, k);
    }
  }
  const n = Math.floor(input.length / ratio);
  const out = new Float32Array(n);
  const shift = ratio > 1 ? (Math.max(1, Math.round(ratio)) - 1) / 2 : 0; // undo the moving average's delay
  for (let i = 0; i < n; i++) {
    const x = Math.min(input.length - 1, i * ratio + shift);
    const a = Math.floor(x);
    const b = Math.min(input.length - 1, a + 1);
    out[i] = src[a] + (src[b] - src[a]) * (x - a);
  }
  return out;
}

/** Browser resampler via OfflineAudioContext (anti-aliased); falls back to `resampleLinear`. */
export async function resampleTo16k(input: Float32Array, from: number): Promise<Float32Array> {
  if (from === SCORE_RATE) return input.slice();
  const Offline = (globalThis as { OfflineAudioContext?: typeof OfflineAudioContext }).OfflineAudioContext;
  if (!Offline || input.length === 0) return resampleLinear(input, from);
  try {
    const frames = Math.max(1, Math.ceil((input.length * SCORE_RATE) / from));
    const ctx = new Offline(1, frames, SCORE_RATE);
    const buffer = ctx.createBuffer(1, input.length, from);
    buffer.copyToChannel(input as Float32Array<ArrayBuffer>, 0);
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.connect(ctx.destination);
    src.start();
    const rendered = await ctx.startRendering();
    return rendered.getChannelData(0).slice();
  } catch {
    return resampleLinear(input, from);
  }
}
