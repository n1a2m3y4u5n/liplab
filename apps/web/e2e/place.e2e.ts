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

  // a seat can carry its name, so the answer says where. 첫 자리('창가')가 미리 골라져 있고, 단추는 고른 자리 이름(2026-12-09)
  await expect(page.getByRole('button', { name: '창가 자리 재기' })).toBeVisible();
  await page.getByText('안쪽', { exact: true }).click();
  await page.getByRole('button', { name: '안쪽 자리 재기' }).click();
  await expect(page.getByText('안쪽 자리를 쟀어요')).toBeVisible({ timeout: 10_000 });
  await page.getByRole('button', { name: '창가 자리 재기' }).click();
  await expect(page.getByRole('button', { name: '문 옆 자리 재기' })).toBeVisible({ timeout: 10_000 });
  await expect(page.getByText('자리끼리 소음이 거의 같아요.')).toBeVisible();

  // relative numbers wait behind '숫자로 보기' (in words, no dB: 2026-12-09); an absolute level never appears
  const relative = page.getByText(/귀에는 .+ 크기로 들려요/).first();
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
  // 셋째 단계 '여러 사람과 전화'에 회의·전화가 열려, 곧 열려요 단계가 없다
  await expect(path.getByRole('button').filter({ hasText: '곧 열려요' })).toHaveCount(0);
  await expect(page.getByText('준비 중', { exact: true })).toHaveCount(0);
  await path.getByRole('link', { name: /^병원/ }).click();
  await expect(page).toHaveURL(/\/practice\/situations\/hospital$/);
  await expect(page.locator('h1')).toHaveText('병원');
  await expect(page.getByRole('link', { name: '상황 대화', exact: true })).toHaveAttribute('href', '/practice?track=talk');
  // 고치기 3차: 머리의 단계 줄 '① 들을 말 → ② 되묻기 → ③ 카드 담기'에서 지금 단계 하나만 펼친다
  const steps = page.getByRole('navigation', { name: '수업 단계' });
  await expect(steps.getByRole('button')).toHaveCount(3);
  await expect(steps.getByRole('button', { name: /들을 말/ })).toHaveAttribute('aria-current', 'step');
  const first = await page.getByRole('heading', { level: 2 }).first().textContent();
  expect(first).toBe('접수부터 수납까지 14문장');
  await expect(page.getByRole('group', { name: '빈칸을 어떻게 되물을까요?' })).toHaveCount(0);
  // 입 보고 고른 뒤 글자 확인(언어재활사 검토): 고르기 전에는 얼굴이 소리 없이 말하고 글자는 가린다
  const face = page.getByRole('region', { name: '말하는 얼굴' });
  await page.getByRole('button', { name: '들을 말 14개 시작' }).click();
  await expect(face.getByRole('button', { name: '소리 없이 말하는 얼굴' })).toBeVisible();
  await expect(page.getByText('성함이 어떻게 되세요?')).toHaveCount(0);
  const choices = page.getByRole('group', { name: '어느 말이 들어 있었나요?' });
  await expect(choices.getByRole('button')).toHaveCount(3);
  await choices.getByRole('button', { name: '생년월일', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: '성함이 어떻게 되세요?' })).toBeVisible();
  await expect(face.getByRole('button', { name: '‘성함이 어떻게 되세요?’를 말하는 얼굴' })).toBeVisible();
  await page.getByRole('button', { name: '다음 말' }).click();
  await expect(face.getByRole('button', { name: '소리 없이 말하는 얼굴' })).toBeVisible();
  // 되묻기는 한 번에 한 장면, 빈칸은 화면 읽기에 '못 들음'으로 읽힌다
  await steps.getByRole('button', { name: /되묻기/ }).click();
  await expect(page).toHaveURL(/step=repair/);
  await expect(page.getByRole('group', { name: '빈칸을 어떻게 되물을까요?' })).toHaveCount(1);
  await expect(page.getByText(/들린 말: \(못 들음\) 반에 다시 오세요/)).toHaveCount(1);
  // 카드는 아이콘 대신 글자 단추: 내 카드면 '크게 보기', 아니면 '담기'(누르면 바로 내 카드)
  await steps.getByRole('button', { name: /카드 담기/ }).click();
  const cards = page.getByRole('list', { name: '같이 쓰면 좋은 카드' });
  await expect(cards.getByText(/^(크게 보기|담기)$/)).toHaveCount(6);
  const before = await cards.getByText('크게 보기', { exact: true }).count();
  await cards.getByRole('button', { name: /담기$/ }).first().click();
  await expect(cards.getByText('크게 보기', { exact: true })).toHaveCount(before + 1);
});

// 고치기 3차: 둘째 장면 은행(장소 준비의 은행 들을 말에서 가져옴). 같은 세 단계로 연다
test('상황 연습: 은행 수업도 들을 말 → 되묻기 → 카드 담기', async ({ page }) => {
  await page.addInitScript(onboarded);
  await page.goto('/practice/situations/bank');
  await expect(page.locator('h1')).toHaveText('은행');
  await expect(page.getByRole('navigation', { name: '수업 단계' }).getByRole('button')).toHaveCount(3);
  await expect(page.getByRole('list', { name: '꼭 잡을 말' })).toContainText('번호표');
  await page.goto('/practice/situations/bank?step=repair');
  await expect(page.getByText(/들린 말: 237번 고객님, \(못 들음\) 창구로 오세요/)).toHaveCount(1);
});

// 셋째 단계: 회의(되묻기에 '둘 중 하나로 묻기')와 전화(입이 안 보여 단계 둘: 되묻기 → 카드 담기)
test('상황 연습: 회의 되묻기와 전화 두 단계', async ({ page }) => {
  await page.addInitScript(onboarded);
  await page.goto('/practice/situations/phone');
  await expect(page.locator('h1')).toHaveText('전화');
  await expect(page.getByRole('navigation', { name: '수업 단계' }).getByRole('button')).toHaveCount(2);
  await page.goto('/practice/situations/meeting?step=repair');
  await expect(page.locator('h1')).toHaveText('회의');
  await page.getByRole('button', { name: /^금요일이요, 목요일이요\?/ }).click();
  await expect(page.getByText('둘 중 하나로 묻기', { exact: true })).toBeVisible();
});
