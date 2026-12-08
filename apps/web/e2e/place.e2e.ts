import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';

// 자리 고르기 with a fake microphone playing steady band noise: two seats measure the same, so the screen must say
// so (and never show an absolute dB); then a ten-second note lands in 내 귀 노트.
function noiseWav(): string {
  const sr = 16_000, n = sr * 8;
  let seed = 7;
  const rnd = () => ((seed = (seed * 1_103_515_245 + 12_345) % 2 ** 31) / 2 ** 31) * 2 - 1;
  const pcm = new Int16Array(n);
  let lp = 0, prev = 0;
  for (let i = 0; i < n; i++) {
    const w = rnd();
    lp = lp + 0.35 * (w - lp); // gentle low-pass
    const hp = lp - prev; prev = lp; // and high-pass: energy mostly in the speech band
    pcm[i] = Math.round(hp * 9000);
  }
  const head = Buffer.alloc(44);
  head.write('RIFF', 0); head.writeUInt32LE(36 + pcm.byteLength, 4); head.write('WAVE', 8); head.write('fmt ', 12);
  head.writeUInt32LE(16, 16); head.writeUInt16LE(1, 20); head.writeUInt16LE(1, 22); head.writeUInt32LE(sr, 24);
  head.writeUInt32LE(sr * 2, 28); head.writeUInt16LE(2, 32); head.writeUInt16LE(16, 34); head.write('data', 36); head.writeUInt32LE(pcm.byteLength, 40);
  const file = join(mkdtempSync(join(tmpdir(), 'liplab-place-')), 'noise.wav');
  writeFileSync(file, Buffer.concat([head, Buffer.from(pcm.buffer)]));
  return file;
}

const wav = noiseWav();
test.use({
  permissions: ['microphone'],
  launchOptions: { args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-audio-capture=${wav}`] },
});

test('자리 고르기: tips per place, two seats compared relatively, a note saved', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('liplab.profile.v1', JSON.stringify({ onboarded: true, minutes: 10, band: 3, goals: [], audiogram: null })));
  await page.goto('/cards');
  await page.getByRole('link', { name: /자리 고르기/ }).first().click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('자리 고르기');
  await page.getByRole('radio', { name: '회의·수업' }).click();
  await expect(page.getByText('안건이나 자료를 미리 받아요')).toBeVisible();
  await expect(page).toHaveURL(/at=meeting/);

  await page.getByRole('button', { name: '자리 1 재기' }).click();
  await expect(page.getByRole('button', { name: '자리 2 재기' })).toBeVisible({ timeout: 10_000 });
  await page.getByRole('button', { name: '자리 2 재기' }).click();
  await expect(page.getByRole('button', { name: '자리 3 재기' })).toBeVisible({ timeout: 10_000 });
  await expect(page.getByText('자리끼리 소음이 거의 같아요.')).toBeVisible();
  await expect(page.getByText(/-?\d+(\.\d+)? ?dB(?!.*낮아요)/).filter({ hasNotText: '+' })).toHaveCount(0); // no absolute level anywhere

  await page.getByRole('radio', { name: /^2/ }).click();
  await page.getByRole('button', { name: '노트에 남기기' }).click();
  await expect(page.getByText('내 귀 노트에 남겼어요.')).toBeVisible();
  await page.getByRole('link', { name: '노트 보기' }).click();
  await expect(page.getByText('회의·수업').first()).toBeVisible();
});
