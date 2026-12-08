/**
 * Speech-in-noise mixing for practice items (02-learning-design §3, band 4).
 * SNR is set from the *active* speech RMS (frames within 30 dB of the loudest), the usual way for short
 * syllables whose silent lead-in would otherwise drag the RMS down. Pure functions on samples so they're
 * testable without Web Audio; `mixInNoise` wraps them for AudioBuffers.
 */
const FRAME_S = 0.02;

export function activeRms(x: Float32Array, sr: number): number {
  const f = Math.max(1, Math.round(FRAME_S * sr));
  const frames: number[] = [];
  for (let i = 0; i < x.length; i += f) {
    let s = 0;
    const end = Math.min(x.length, i + f);
    for (let j = i; j < end; j++) s += x[j]! * x[j]!;
    frames.push(s / (end - i));
  }
  const peak = Math.max(...frames, 0);
  if (peak === 0) return 0;
  const floor = peak * 1e-3; // −30 dB in power
  const active = frames.filter((p) => p >= floor);
  return Math.sqrt(active.reduce((a, b) => a + b, 0) / active.length);
}

const rms = (x: Float32Array) => {
  let s = 0;
  for (let i = 0; i < x.length; i++) s += x[i]! * x[i]!;
  return Math.sqrt(s / Math.max(1, x.length));
};

export type MixOptions = { lead?: number; tail?: number; offset?: number };

/**
 * Speech placed after `lead` seconds of noise, followed by `tail` seconds; noise ramps in and out over 80 ms.
 * At SNR ≥ 0 the speech keeps its level and the noise is set below it; below 0 the speech is lowered instead,
 * so the overall loudness the learner chose stays about the same. The result is scaled down if it would clip.
 */
export function mixSamples(speech: Float32Array, noise: Float32Array, sr: number, snr: number, opts: MixOptions = {}): Float32Array {
  const lead = Math.floor((opts.lead ?? 0.45) * sr);
  const tail = Math.floor((opts.tail ?? 0.3) * sr);
  const n = lead + speech.length + tail;
  const out = new Float32Array(n);
  const ref = activeRms(speech, sr) || rms(speech) || 1e-4;
  const nr = rms(noise) || 1;
  const speechGain = snr < 0 ? Math.pow(10, snr / 20) : 1;
  const noiseGain = (snr < 0 ? ref : ref / Math.pow(10, snr / 20)) / nr;
  const off = Math.max(0, Math.min(opts.offset ?? 0, Math.max(0, noise.length - 1)));
  const ramp = Math.max(1, Math.floor(0.08 * sr));
  for (let i = 0; i < n; i++) {
    const env = Math.min(1, i / ramp, (n - 1 - i) / ramp);
    out[i] = noise[(off + i) % noise.length]! * noiseGain * env;
  }
  for (let i = 0; i < speech.length; i++) out[lead + i]! += speech[i]! * speechGain;
  let peak = 0;
  for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(out[i]!));
  if (peak > 0.98) for (let i = 0; i < n; i++) out[i]! *= 0.98 / peak;
  return out;
}

/** AudioBuffer wrapper: mono mix at the speech buffer's sample rate (noise is assumed to share it). */
export function mixInNoise(ctx: BaseAudioContext, speech: AudioBuffer, noise: AudioBuffer, snr: number): AudioBuffer {
  const sr = speech.sampleRate;
  const nd = noise.getChannelData(0);
  const offset = Math.floor(Math.random() * Math.max(1, nd.length - sr * 2));
  const y = mixSamples(speech.getChannelData(0), nd, sr, snr, { offset });
  const out = ctx.createBuffer(1, y.length, sr);
  out.getChannelData(0).set(y);
  return out;
}
