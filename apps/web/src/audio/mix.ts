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
  return mixTracks(speech, noise, sr, snr, opts).mix;
}

/** The mix and, at the same gains and clip guard, the noise alone (for drawing the noise floor). */
export function mixTracks(speech: Float32Array, noise: Float32Array, sr: number, snr: number, opts: MixOptions = {}): { mix: Float32Array; noise: Float32Array } {
  const lead = Math.floor((opts.lead ?? 0.45) * sr);
  const tail = Math.floor((opts.tail ?? 0.3) * sr);
  const n = lead + speech.length + tail;
  const out = new Float32Array(n);
  const bed = new Float32Array(n);
  const ref = activeRms(speech, sr) || rms(speech) || 1e-4;
  const nr = rms(noise) || 1;
  const speechGain = snr < 0 ? Math.pow(10, snr / 20) : 1;
  const noiseGain = (snr < 0 ? ref : ref / Math.pow(10, snr / 20)) / nr;
  const off = Math.max(0, Math.min(opts.offset ?? 0, Math.max(0, noise.length - 1)));
  const ramp = Math.max(1, Math.floor(0.08 * sr));
  for (let i = 0; i < n; i++) {
    const env = Math.min(1, i / ramp, (n - 1 - i) / ramp);
    out[i] = noise[(off + i) % noise.length]! * noiseGain * env;
    bed[i] = out[i]!;
  }
  for (let i = 0; i < speech.length; i++) out[lead + i]! += speech[i]! * speechGain;
  let peak = 0;
  for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(out[i]!));
  if (peak > 0.98) for (let i = 0; i < n; i++) { out[i]! *= 0.98 / peak; bed[i]! *= 0.98 / peak; }
  return { mix: out, noise: bed };
}

/**
 * Bar heights for the mix and for its noise floor on one scale: 10 ms RMS frames, the mix's loudest frame = 1,
 * `bins` bars over the whole clip (the noise lead-in is part of what is heard, so nothing is trimmed).
 * Mix bars take the frame maximum, floor bars the mean; both get the same 0.7 power as `envelope`.
 */
export function mixEnvelopes(mix: Float32Array, noise: Float32Array, sr: number, bins = 36): { env: number[]; floor: number[] } {
  const win = Math.max(1, Math.floor(sr * 0.01));
  const frames = (x: Float32Array) => {
    const out: number[] = [];
    for (let i = 0; i + win <= x.length; i += win) {
      let s = 0;
      for (let j = i; j < i + win; j++) s += x[j]! * x[j]!;
      out.push(Math.sqrt(s / win));
    }
    return out;
  };
  const m = frames(mix);
  const f = frames(noise);
  const peak = Math.max(...m, 1e-6);
  const env: number[] = [];
  const floor: number[] = [];
  for (let k = 0; k < bins; k++) {
    const s0 = Math.floor((k / bins) * m.length);
    const s1 = Math.max(s0 + 1, Math.floor(((k + 1) / bins) * m.length));
    const seg = f.slice(s0, s1);
    env.push(Math.pow(Math.max(...m.slice(s0, s1)) / peak, 0.7));
    floor.push(Math.pow(seg.reduce((a, v) => a + v, 0) / Math.max(1, seg.length) / peak, 0.7));
  }
  return { env, floor };
}

/** AudioBuffer wrapper: mono mix at the speech buffer's sample rate (noise is assumed to share it), with bar heights. */
export function mixInNoise(ctx: BaseAudioContext, speech: AudioBuffer, noise: AudioBuffer, snr: number, bins = 36): { buf: AudioBuffer; env: number[]; floor: number[] } {
  const sr = speech.sampleRate;
  const nd = noise.getChannelData(0);
  const offset = Math.floor(Math.random() * Math.max(1, nd.length - sr * 2));
  const t = mixTracks(speech.getChannelData(0), nd, sr, snr, { offset });
  const buf = ctx.createBuffer(1, t.mix.length, sr);
  buf.getChannelData(0).set(t.mix);
  return { buf, ...mixEnvelopes(t.mix, t.noise, sr, bins) };
}
