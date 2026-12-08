import type { Page } from '@playwright/test';

/**
 * A stand-in for every practice clip in the dev-mode unit tests: a 16 kHz mono WAV of syllable-like tone bursts
 * (so the waveform has a shape and keyword timings land inside it). The real library is never fetched by a test.
 */
export function toneWav(seconds = 2.6, rate = 16_000): Buffer {
  const n = Math.round(seconds * rate);
  const data = Buffer.alloc(n * 2);
  for (let i = 0; i < n; i++) {
    const t = i / rate;
    const syl = (t * 5) % 1; // five bursts a second
    const env = t < 0.15 || t > seconds - 0.15 ? 0 : Math.sin(Math.PI * Math.min(1, syl / 0.8)) ** 2;
    const v = env * 0.45 * Math.sin(2 * Math.PI * (180 + 40 * Math.sin(t * 3)) * t);
    data.writeInt16LE(Math.round(v * 32767), i * 2);
  }
  const head = Buffer.alloc(44);
  head.write('RIFF', 0);
  head.writeUInt32LE(36 + data.length, 4);
  head.write('WAVE', 8);
  head.write('fmt ', 12);
  head.writeUInt32LE(16, 16);
  head.writeUInt16LE(1, 20); // PCM
  head.writeUInt16LE(1, 22); // mono
  head.writeUInt32LE(rate, 24);
  head.writeUInt32LE(rate * 2, 28);
  head.writeUInt16LE(2, 32);
  head.writeUInt16LE(16, 34);
  head.write('data', 36);
  head.writeUInt32LE(data.length, 40);
  return Buffer.concat([head, data]);
}

/** Answer every /dev-sound clip request with the tone; returns the list of clip ids the page asked for. */
export async function stubClips(page: Page): Promise<string[]> {
  const asked: string[] = [];
  const wav = toneWav();
  await page.route('**/dev-sound/**', (route) => {
    asked.push(route.request().url().split('/').pop() ?? '');
    return route.fulfill({ status: 200, contentType: 'audio/wav', body: wav });
  });
  return asked;
}
