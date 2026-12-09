import { writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';

// S3 길이와 박자 with a fake microphone: five voiced bursts 400 ms apart (the 천천히 beat), after the 3-tick count-in.
function burstsWav(): string {
  const sr = 16_000, seconds = 8, n = sr * seconds;
  const onsets = [1.3, 1.7, 2.1, 2.5, 2.9];
  const pcm = new Int16Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    let env = 0;
    for (const o of onsets) env = Math.max(env, Math.exp(-(((t - o) / 0.07) ** 2)));
    const v = env * (0.5 * Math.sin(2 * Math.PI * 140 * t) + 0.25 * Math.sin(2 * Math.PI * 280 * t));
    pcm[i] = Math.round(Math.max(-1, Math.min(1, v)) * 26_000);
  }
  const head = Buffer.alloc(44);
  head.write('RIFF', 0); head.writeUInt32LE(36 + pcm.byteLength, 4); head.write('WAVE', 8); head.write('fmt ', 12);
  head.writeUInt32LE(16, 16); head.writeUInt16LE(1, 20); head.writeUInt16LE(1, 22); head.writeUInt32LE(sr, 24);
  head.writeUInt32LE(sr * 2, 28); head.writeUInt16LE(2, 32); head.writeUInt16LE(16, 34); head.write('data', 36); head.writeUInt32LE(pcm.byteLength, 40);
  const file = join(mkdtempSync(join(tmpdir(), 'liplab-s3-')), 'bursts.wav');
  writeFileSync(file, Buffer.concat([head, Buffer.from(pcm.buffer)]));
  return file;
}

const wav = burstsWav();
test.use({
  permissions: ['microphone'],
  launchOptions: { args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-audio-capture=${wav}`] },
});

test('S3: count-in, lit beats, and the syllables found in the take', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('liplab.profile.v1', JSON.stringify({ onboarded: true, minutes: 10, band: 3, goals: [], audiogram: null })));
  await page.goto('/practice/speak/S3');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/길이와 박자/);
  await expect(page.getByRole('radio', { name: /안녕하세요/ })).toHaveAttribute('aria-checked', 'true');
  await page.getByRole('button', { name: '박자 맞춰 말하기 시작' }).click();
  await expect(page.getByText(/준비/)).toBeVisible();
  await expect(page.getByRole('button', { name: '한 번 더' })).toBeVisible({ timeout: 10_000 });
  await expect(page.getByText('본보기 박자와 비슷해요.')).toBeVisible();
  await expect(page.locator('dd').filter({ hasText: '/5' })).toHaveText('5/5');
  // the pace is said in words, never as a rate (결정 0017)
  await expect(page.locator('dd').filter({ hasText: /^(알맞은 빠르기예요|조금 느려요|조금 빨라요)$/ })).toBeVisible();
  await expect(page.getByText(/음절\/초/)).toHaveCount(0);
  await expect(page.getByRole('img', { name: /본보기 5음절, 내 소리에서 5음절/ })).toBeVisible();
});
