import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';

// 대화 탭의 장소 준비와 자리 고르기(결정 0017-7: 한 기능은 이름 하나, 길 하나).
// 자리 고르기 with a fake microphone playing steady band noise: two seats measure the same, so the screen must say
// so first in one sentence, keep the numbers behind '숫자로 보기', and never show an absolute dB.
// 장소 준비: every place tile opens its own preparation without leaving the 대화 tab; 병원 leads on to 상황 연습;
// a ten-second note after the visit lands in 내 귀 노트.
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

const onboarded = () => localStorage.setItem('liplab.profile.v1', JSON.stringify({ onboarded: true, minutes: 10, band: 3, goals: [], audiogram: null }));

test('자리 고르기: its own screen from the 대화 tool tile, the answer first, numbers only on request', async ({ page }) => {
  await page.addInitScript(onboarded);
  await page.goto('/cards');
  await page.getByRole('link', { name: /자리 고르기/ }).first().click();
  await expect(page).toHaveURL(/\/cards\/seat$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('자리 고르기');

  // a seat can carry its name, so the answer says where
  await page.getByText('안쪽', { exact: true }).click();
  await page.getByRole('button', { name: '안쪽 자리 재기' }).click();
  await expect(page.getByText('안쪽 자리를 쟀어요')).toBeVisible({ timeout: 10_000 });
  await page.getByRole('button', { name: '자리 2 재기' }).click();
  await expect(page.getByRole('button', { name: '자리 3 재기' })).toBeVisible({ timeout: 10_000 });
  await expect(page.getByText('자리끼리 소음이 거의 같아요.')).toBeVisible();

  // relative numbers wait behind '숫자로 보기'; an absolute level never appears
  const relative = page.getByText(/\+\d+ dB/).first();
  await expect(relative).toBeHidden();
  await page.getByText('숫자로 보기').click();
  await expect(relative).toBeVisible();
  await expect(page.getByText(/-?\d+(\.\d+)? ?dB(?!.*낮아요)/).filter({ hasNotText: '+' })).toHaveCount(0);
});

test('장소 준비: each place tile opens its own preparation in the 대화 tab; 병원 leads to 상황 연습; a note is saved', async ({ page }) => {
  await page.addInitScript(onboarded);
  const activeTab = page.locator('a[aria-current="page"]:visible').first();
  const prep = page.getByRole('region', { name: '가기 전에 준비' });
  // 대화 탭 안에 있다: PC는 옆 메뉴의 '대화'가 현재 쪽, 휴대폰은 세부 화면에서 아래 탭을 숨기므로 위 '대화'로 돌아가는 단추
  const phone = (page.viewportSize()?.width ?? 1000) < 600;
  const inTalk = async () => {
    if (phone) await expect(page.getByRole('link', { name: '대화', exact: true })).toHaveAttribute('href', '/cards');
    else await expect(activeTab).toHaveText(/대화/);
  };

  await page.goto('/cards');
  await prep.getByRole('link', { name: /은행/ }).click();
  await expect(page).toHaveURL(/\/cards\/place\?at=bank/);
  await expect(page.locator('h1')).toHaveText('은행');
  await inTalk();
  await expect(page.getByText('금액과 날짜는 화면이나 종이로 확인해요')).toBeVisible();

  await page.goto('/cards');
  await prep.getByRole('link', { name: /관공서/ }).click();
  await expect(page.locator('h1')).toHaveText('관공서');
  await expect(page.getByText('적어야 할 곳은 손가락으로 짚어 달라고 해요')).toBeVisible();
  await expect(page.getByText('금액과 날짜는 화면이나 종이로 확인해요')).toHaveCount(0); // 은행과 다른 준비

  await page.goto('/cards');
  await prep.getByRole('link', { name: /병원/ }).click();
  await expect(page).toHaveURL(/\/cards\/place\?at=hospital/);
  await expect(page.locator('h1')).toHaveText('병원');
  await inTalk(); // the tab no longer jumps to 연습
  await page.getByRole('link', { name: /병원에서 듣게 될 말 연습/ }).click();
  await expect(page).toHaveURL(/\/practice\/situations\/hospital$/);
  // 결정 0018: 병원의 뒤로 가기는 학습 탭의 '상황 대화'
  await expect(page.getByRole('link', { name: '상황 대화', exact: true })).toHaveAttribute('href', '/practice?track=talk');

  // the places without a tile stay one tap away; a note after the visit lands in 내 귀 노트
  await page.goto('/cards/place?at=hospital');
  await page.getByRole('link', { name: '회의·수업' }).click();
  await expect(page).toHaveURL(/at=meeting/);
  await expect(page.getByText('안건이나 자료를 미리 받아요')).toBeVisible();
  await page.getByRole('radio', { name: /^2/ }).click();
  await page.getByRole('button', { name: '노트에 남기기' }).click();
  await expect(page.getByText('내 귀 노트에 남겼어요.')).toBeVisible();
  await page.getByRole('link', { name: '노트 보기' }).click();
  await expect(page.getByText('회의·수업').first()).toBeVisible();
});

// 결정 0018: 상황 연습 목록은 학습 탭의 '상황 대화'로 넘어간다. 열린 곳(병원)은 실제 한 줄로 미리 보이고, 나머지 단계는 '곧 열려요' 한 줄
test('상황 연습: one name, the open pack previewed with a real line, the rest in one line', async ({ page }) => {
  await page.addInitScript(onboarded);
  await page.goto('/practice/situations');
  await expect(page).toHaveURL(/\/practice\?track=talk$/);
  await expect(page.locator('h1')).toHaveText('학습');
  await expect(page.getByRole('tab', { name: /^상황 대화/ })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByText('성함이 어떻게 되세요?')).toBeVisible();
  const path = page.getByRole('region', { name: '단계', exact: true });
  await expect(path.getByRole('button').filter({ hasText: '곧 열려요' })).toHaveCount(2);
  await expect(page.getByText('준비 중', { exact: true })).toHaveCount(0);
  await path.getByRole('link', { name: /^병원/ }).click();
  await expect(page).toHaveURL(/\/practice\/situations\/hospital$/);
  await expect(page.locator('h1')).toHaveText('병원');
  await expect(page.getByRole('link', { name: '상황 대화', exact: true })).toHaveAttribute('href', '/practice?track=talk');
  // the job starts on the first screen: what you will hear, then how to ask again
  const first = await page.getByRole('heading', { level: 2 }).first().textContent();
  expect(first).toBe('자주 듣는 말');
  // 결정 0020: 맨 위 얼굴이 첫 말을 말하고, 접수·진료·수납 세 칸으로 넘겨 본다. 문장을 누르면 얼굴이 그 문장을 말한다
  const face = page.getByRole('region', { name: '말하는 얼굴' });
  await expect(face.getByRole('img', { name: '‘성함이 어떻게 되세요?’를 말하는 얼굴' })).toBeVisible();
  const parts = page.getByRole('tablist', { name: '병원에서 말이 오가는 순서' });
  await expect(parts.getByRole('tab')).toHaveCount(3);
  await parts.getByRole('tab', { name: /^진료/ }).click();
  const fever = page.getByRole('tabpanel').getByRole('button', { name: /열이 나세요/ });
  await fever.click();
  await expect(fever).toHaveAttribute('aria-pressed', 'true');
  await expect(face.getByRole('img', { name: '‘열이 나세요?’를 말하는 얼굴' })).toBeVisible();
  // 되묻기는 한 번에 한 장면
  await expect(page.getByRole('group', { name: '빈칸을 어떻게 되물을까요?' })).toHaveCount(1);
  // 카드는 칸 전체를 누른다: 내 카드면 크게 보여 주기, 아니면 카드로 남기기
  await expect(page.getByRole('link', { name: /카드로 남기기|크게 보여 주기/ })).toHaveCount(6);
});
