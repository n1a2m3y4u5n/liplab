import { audioContext } from '../../audio/engine';

export const decodeBlob = async (blob: Blob) => audioContext().decodeAudioData(await blob.arrayBuffer());

export type Processed = { samples: Float32Array<ArrayBuffer>; sampleRate: number; trimmedMs: number };

/** 모노로 합치고, 앞뒤 무음을 자르고, 최대값을 -1 dBFS로 맞춰요. 소리가 거의 없으면 null. */
export function processRecording(buf: AudioBuffer): Processed | null {
  const n = buf.length;
  const mono = new Float32Array(n);
  for (let c = 0; c < buf.numberOfChannels; c++) {
    const d = buf.getChannelData(c);
    for (let i = 0; i < n; i++) mono[i] += d[i] / buf.numberOfChannels;
  }
  let peak = 0;
  for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(mono[i]));
  if (peak < 0.004) return null;
  const win = Math.max(1, Math.floor(buf.sampleRate * 0.01));
  const rms: number[] = [];
  for (let i = 0; i + win <= n; i += win) {
    let s = 0;
    for (let j = i; j < i + win; j++) s += mono[j] * mono[j];
    rms.push(Math.sqrt(s / win));
  }
  if (!rms.length) return null;
  let top = 1e-6;
  for (const v of rms) top = Math.max(top, v);
  const thr = Math.max(top * 0.08, 0.002);
  const a = rms.findIndex((v) => v > thr);
  const b = rms.length - 1 - [...rms].reverse().findIndex((v) => v > thr);
  if (a < 0) return null;
  const pad = Math.round(buf.sampleRate * 0.06);
  const s0 = Math.max(0, a * win - pad);
  const s1 = Math.min(n, (b + 1) * win + Math.round(buf.sampleRate * 0.1));
  const out = new Float32Array(s1 - s0);
  const gain = 0.891 / peak; // -1 dBFS
  const fade = Math.round(buf.sampleRate * 0.006);
  for (let i = 0; i < out.length; i++) {
    let g = gain;
    if (i < fade) g *= i / fade;
    else if (out.length - i < fade) g *= (out.length - i) / fade;
    out[i] = mono[s0 + i] * g;
  }
  return { samples: out, sampleRate: buf.sampleRate, trimmedMs: Math.round(((n - out.length) / buf.sampleRate) * 1000) };
}

export function toBuffer(p: Processed): AudioBuffer {
  const b = audioContext().createBuffer(1, p.samples.length, p.sampleRate);
  b.copyToChannel(p.samples, 0);
  return b;
}

/** 16비트 PCM WAV. 어떤 브라우저에서도 다시 읽을 수 있어요. */
export function encodeWav(samples: Float32Array, sr: number): Blob {
  const buf = new ArrayBuffer(44 + samples.length * 2);
  const v = new DataView(buf);
  const w = (o: number, s: string) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  w(0, 'RIFF'); v.setUint32(4, 36 + samples.length * 2, true); w(8, 'WAVE'); w(12, 'fmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, sr, true); v.setUint32(28, sr * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  w(36, 'data'); v.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, samples[i])) * 0x7fff, true);
  return new Blob([buf], { type: 'audio/wav' });
}

/** 합성음과 사람 녹음의 소리 크기를 맞추는 보정값(dB). 목표 RMS -24 dBFS, 최대값은 -1 dBFS 아래로. */
export function matchGainDb(buf: AudioBuffer): number {
  const d = buf.getChannelData(0);
  let s = 0, peak = 0;
  for (let i = 0; i < d.length; i++) { s += d[i] * d[i]; peak = Math.max(peak, Math.abs(d[i])); }
  const rms = Math.sqrt(s / Math.max(1, d.length));
  if (rms < 1e-5 || peak < 1e-5) return 0;
  return Math.min(-24 - 20 * Math.log10(rms), -1 - 20 * Math.log10(peak));
}

const bufCache = new WeakMap<Blob, Promise<AudioBuffer>>();
export function loadBlob(b: Blob): Promise<AudioBuffer> {
  let p = bufCache.get(b);
  if (!p) { p = decodeBlob(b); bufCache.set(b, p); }
  return p;
}

/** 파일 하나를 읽어 같은 규칙으로 다듬은 WAV로 바꿔요. */
export async function blobToClean(blob: Blob): Promise<{ wav: Blob; dur: number } | null> {
  const p = processRecording(await decodeBlob(blob));
  if (!p) return null;
  return { wav: encodeWav(p.samples, p.sampleRate), dur: p.samples.length / p.sampleRate };
}
