import { describe, expect, it } from 'vitest';
import { encodeWav, resampleLinear, resampleTo16k, SCORE_RATE } from './wav';

const tone = (hz: number, rate: number, seconds: number, amp = 0.5) =>
  Float32Array.from({ length: Math.round(rate * seconds) }, (_, i) => amp * Math.sin((2 * Math.PI * hz * i) / rate));
const rms = (x: Float32Array) => Math.sqrt(x.reduce((a, v) => a + v * v, 0) / x.length);

describe('encodeWav', () => {
  it('writes the exact 16 kHz mono 16-bit PCM header the API checks', () => {
    const buf = encodeWav(new Float32Array(1600));
    const v = new DataView(buf);
    const ascii = (at: number, n: number) => String.fromCharCode(...new Uint8Array(buf, at, n));
    expect(buf.byteLength).toBe(44 + 3200);
    expect([ascii(0, 4), ascii(8, 4), ascii(12, 4), ascii(36, 4)]).toEqual(['RIFF', 'WAVE', 'fmt ', 'data']);
    expect(v.getUint32(4, true)).toBe(36 + 3200);
    expect([v.getUint16(20, true), v.getUint16(22, true), v.getUint32(24, true), v.getUint16(34, true)]).toEqual([1, 1, SCORE_RATE, 16]);
    expect([v.getUint32(28, true), v.getUint16(32, true), v.getUint32(40, true)]).toEqual([32000, 2, 3200]);
  });

  it('clips and scales samples to int16', () => {
    const v = new DataView(encodeWav(Float32Array.from([0, 1, -1, 2, -2, 0.5, Number.NaN])));
    expect(Array.from({ length: 7 }, (_, i) => v.getInt16(44 + i * 2, true))).toEqual([0, 32767, -32768, 32767, -32768, 16384, 0]);
  });
});

describe('resample', () => {
  it('48 kHz to 16 kHz keeps length and a speech-band tone', () => {
    const out = resampleLinear(tone(220, 48000, 1), 48000);
    expect(out.length).toBe(16000);
    expect(rms(out)).toBeGreaterThan(0.33); // 0.5/sqrt(2) = 0.354, barely touched by the low-pass
  });

  it('44.1 kHz (non-integer ratio) works and an aliasing tone is damped', () => {
    expect(resampleLinear(tone(220, 44100, 2), 44100).length).toBe(32000);
    expect(rms(resampleLinear(tone(15000, 48000, 1), 48000))).toBeLessThan(0.2);
  });

  it('falls back to JS where OfflineAudioContext is missing (node), and copies at 16 kHz', async () => {
    const x = tone(300, 16000, 0.1);
    const same = await resampleTo16k(x, 16000);
    expect(same).not.toBe(x);
    expect(Array.from(same)).toEqual(Array.from(x));
    expect((await resampleTo16k(tone(300, 48000, 0.5), 48000)).length).toBe(8000);
  });
});
