import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';

// S4 모음 만들기 with a fake microphone that holds a synthetic ㅓ (F1 580, F2 1000 Hz, 120 Hz voice).
function vowelWav(f1: number, f2: number): string {
  const sr = 16_000, n = sr * 6;
  let x = new Float64Array(n);
  for (let i = 0; i < n; i += Math.round(sr / 120)) x[i] = 1;
  for (let pass = 0; pass < 2; pass++) { let prev = 0; for (let i = 0; i < n; i++) { prev = x[i]! + 0.98 * prev; x[i] = prev; } }
  for (const [fc, bw] of [[f1, 70], [f2, 100], [2500, 140]] as const) {
    const r = Math.exp((-Math.PI * bw) / sr), th = (2 * Math.PI * fc) / sr, a1 = 2 * r * Math.cos(th), a2 = -r * r;
    const y = new Float64Array(n);
    for (let i = 0; i < n; i++) y[i] = x[i]! + a1 * (i > 0 ? y[i - 1]! : 0) + a2 * (i > 1 ? y[i - 2]! : 0);
    x = y;
  }
  let peak = 0;
  for (const v of x) peak = Math.max(peak, Math.abs(v));
  const pcm = Int16Array.from(x, (v) => Math.round((v / peak) * 16_000));
  const head = Buffer.alloc(44);
  head.write('RIFF', 0); head.writeUInt32LE(36 + pcm.byteLength, 4); head.write('WAVE', 8); head.write('fmt ', 12);
  head.writeUInt32LE(16, 16); head.writeUInt16LE(1, 20); head.writeUInt16LE(1, 22); head.writeUInt32LE(sr, 24);
  head.writeUInt32LE(sr * 2, 28); head.writeUInt16LE(2, 32); head.writeUInt16LE(16, 34); head.write('data', 36); head.writeUInt32LE(pcm.byteLength, 40);
  const file = join(mkdtempSync(join(tmpdir(), 'liplab-s4-')), 'eo.wav');
  writeFileSync(file, Buffer.concat([head, Buffer.from(pcm.buffer)]));
  return file;
}

const wav = vowelWav(580, 1000);
test.use({
  permissions: ['microphone'],
  launchOptions: { args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-audio-capture=${wav}`] },
});

test('S4: a held ㅓ lands near ㅓ, and aiming for ㅏ says to open the mouth more', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('liplab.profile.v1', JSON.stringify({ onboarded: true, minutes: 10, band: 3, goals: [], audiogram: null })));
  await page.goto('/practice/speak/S4');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/모음 만들기/);
  await expect(page.getByRole('radio', { name: 'ㅏ' })).toHaveAttribute('aria-checked', 'true');
  await page.getByRole('button', { name: '‘ㅏ’ 말하기 시작' }).click();
  await expect(page.getByRole('button', { name: '한 번 더' })).toBeVisible({ timeout: 8_000 });
  await expect(page.getByText('‘ㅓ’에 더 가까웠어요.')).toBeVisible();
  await expect(page.getByText('입을 조금 더 벌려 보세요.')).toBeVisible();
  // the mouth is described in words: no Hz, no F1/F2 on screen (결정 0017)
  await expect(page.getByText(/Hz|F1|F2/)).toHaveCount(0);
  await page.getByRole('radio', { name: 'ㅓ' }).click();
  await page.getByRole('button', { name: '‘ㅓ’ 말하기 시작' }).click();
  await expect(page.getByText('‘ㅓ’ 범위 안이에요.')).toBeVisible({ timeout: 8_000 });
});

// 결정 0018: 말하기 목록의 묶음은 학습 탭 말하기의 단계와 같은 이름(예전 '목소리/입모양' 묶음 대신), 입모양 거울은 2단계 안
test('말하기 list: the same three steps as the 학습 tab, 입모양 거울 in step 2, a unit goes back to 말하기', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('liplab.profile.v1', JSON.stringify({ onboarded: true, minutes: 10, band: 3, goals: [], audiogram: null })));
  await page.goto('/practice/speak');
  const main = page.getByRole('main');
  await expect(main.getByRole('link', { name: '학습', exact: true })).toHaveAttribute('href', '/practice?track=speak');
  for (const step of ['1단계 목소리', '2단계 박자와 모음', '3단계 문장']) {
    await expect(main.getByRole('region', { name: step, exact: true })).toBeVisible();
  }
  await expect(main.getByRole('region', { name: '2단계 박자와 모음', exact: true }).getByRole('link', { name: /^입모양 거울/ })).toHaveAttribute('href', '/practice/speak/mirror');
  // 학습 탭 말하기도 같은 세 단계
  await page.goto('/practice?track=speak');
  const path = page.getByRole('region', { name: '단계', exact: true });
  for (const step of [/^1단계 목소리/, /^2단계 박자와 모음/, /^3단계 문장/]) await expect(path.getByRole('button', { name: step })).toBeVisible();
  await page.goto('/practice/speak/S4');
  await expect(page.getByRole('main').getByRole('link', { name: '말하기', exact: true })).toHaveAttribute('href', '/practice?track=speak');
});
