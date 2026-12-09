import { test, expect } from './fixtures.ts';
import type { Page } from '@playwright/test';

/**
 * 아무 말 입모양의 '맞혀 보기'와 복습 '입으로 볼 것'(F3, 학습과학 3차 채점 6번): 글자를 가린 채 얼굴만 보고 고르고,
 * 놓친 말은 1·3·7일 간격 복습으로 가며, 복습에서 맞히면 다음 간격으로 넘어간다.
 */
async function seed(page: Page, review: unknown[] = []) {
  await page.addInitScript((items) => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    const profile = {
      onboarded: true, label: null, comm: 'speech', device: 'ha-both', ciActivated: null, onset: 'postlingual', memory: 'yes', selfRating: 3,
      audiogram: null, healthConsent: false, reading: 'fluent', isChild: false, goals: ['family'], minutes: 10,
      check: { doneAt: null, route: 'speaker', detected: 6, discrimination: 0.8, words: null, dinSrt: null }, band: 2,
    };
    localStorage.setItem('liplab.profile.v1', JSON.stringify(profile));
    localStorage.setItem('liplab.practice.v1', JSON.stringify({ sessions: [] }));
    localStorage.setItem('liplab.lipsReview.v1', JSON.stringify({ items }));
  }, review);
}

const reviewItems = (page: Page) =>
  page.evaluate(() => (JSON.parse(localStorage.getItem('liplab.lipsReview.v1') ?? '{"items":[]}') as { items: { say: string; vs?: string; step: number; due: number }[] }).items);

test('맞혀 보기: 글자 없이 셋 중 하나를 고르면 정답이 열리고, 놓친 말은 복습으로 간다', async ({ page }) => {
  await seed(page);
  await page.goto('/practice/lips/say');
  await page.getByRole('button', { name: /글자 없이 맞혀 보기/ }).click();
  await expect(page.getByRole('heading', { name: '맞혀 보기: 어느 말이었나요?' })).toBeVisible();
  const opts = page.getByRole('group', { name: '맞혀 보기: 어느 말이었나요?' }).getByRole('button');
  await expect(opts).toHaveCount(3);
  await opts.first().click();
  // 고르면 결과 한 줄과 정답 표시가 열린다
  const said = page.getByRole('status').filter({ hasText: /맞아요\. 입으로 잡았어요\.|내일 복습에 다시 나와요\./ });
  await expect(said).toBeVisible();
  await expect(page.getByLabel('정답')).toHaveCount(1);
  const ok = (await said.textContent())?.includes('맞아요');
  const items = await reviewItems(page);
  if (ok) expect(items).toHaveLength(0);
  else {
    expect(items).toHaveLength(1);
    expect(items[0]!.step).toBe(0);
    expect(items[0]!.due).toBeGreaterThan(Date.now());
    await expect(page.getByRole('button', { name: '두 입 견주기' })).toBeVisible();
  }
  await page.getByRole('button', { name: '그만하기' }).click();
  await expect(page.getByRole('heading', { name: '맞혀 보기: 어느 말이었나요?' })).toHaveCount(0);
});

test('입으로 볼 것: 날이 온 짝은 복습 문제로 나오고, 맞히면 다음 간격(3일)으로 넘어간다', async ({ page }) => {
  const now = Date.now();
  const day = 86_400_000;
  await seed(page, [{ id: 'pair:오|우', say: '오', vs: '우', from: 'lips', step: 0, due: now - day, added: now - 2 * day, lastMiss: now - 2 * day, misses: 1 }]);
  await page.goto('/practice/lips/say');
  await page.getByRole('button', { name: /입으로 볼 것 1개 맞혀 보기/ }).click();
  await expect(page.getByRole('heading', { name: '입으로 볼 것: 어느 말이었나요?' })).toBeVisible();
  const group = page.getByRole('group', { name: '입으로 볼 것: 어느 말이었나요?' });
  // 복습 문제는 놓친 짝 두 말을 함께 보기로 낸다
  await expect(group.getByRole('button', { name: '오', exact: true })).toBeVisible();
  await expect(group.getByRole('button', { name: '우', exact: true })).toBeVisible();
  await group.getByRole('button', { name: '오', exact: true }).click();
  await expect(page.getByText('맞아요. 입으로 잡았어요.')).toBeVisible();
  const items = await reviewItems(page);
  expect(items).toHaveLength(1);
  expect(items[0]!.step).toBe(1);
  expect(items[0]!.due).toBeGreaterThan(now + day);
});
