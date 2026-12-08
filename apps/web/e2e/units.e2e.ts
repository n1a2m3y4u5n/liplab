import { test, expect } from './fixtures.ts';
import type { Page } from '@playwright/test';

/**
 * The production build has no clips for L4 낱말, L5 구·문장, L7 숫자: every place that leads to them must say plainly
 * that they open once recordings are ready, and never offer a start button that leads nowhere.
 */
const UNITS: [id: string, title: RegExp][] = [['L4', /낱말/], ['L5', /구·문장/], ['L7', /숫자/]];

async function noOverflow(page: Page) {
  await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished.catch(() => undefined))));
  const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(over, 'horizontal overflow px').toBeLessThanOrEqual(0);
}

test('the roadmap lists the three units as waiting for recordings', async ({ page }) => {
  await page.goto('/practice');
  const list = page.getByRole('list', { name: '앞으로 열릴 단원' });
  for (const name of ['낱말', '구·문장', '숫자 듣기']) {
    const row = list.getByRole('link', { name: new RegExp(`^${name} .*녹음이 준비되면 열려요`) });
    await expect(row).toBeVisible();
    await expect(row).not.toContainText('지금 연습할 수 있어요');
  }
});

for (const [id, title] of UNITS) {
  test(`${id}: the unit page and the practice screen say it opens with recordings`, async ({ page }) => {
    await page.goto(`/practice/listen/${id}`);
    await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
    await expect(page.getByRole('heading', { level: 2, name: '녹음이 준비되면 열려요' })).toBeVisible();
    await expect(page.getByRole('link', { name: /연습 시작/ })).toHaveCount(0);
    await expect(page.getByText('녹음 대기').first()).toBeVisible();
    await noOverflow(page);

    // a direct link to the practice screen: the same honest state, no 시작하기
    await page.goto(`/practice/listen/${id}/practice`);
    await expect(page.getByText('녹음이 준비되면 열려요.')).toBeVisible();
    await expect(page.getByRole('button', { name: '시작하기' })).toHaveCount(0);
    await page.getByRole('link', { name: '단원으로 돌아가기' }).last().click();
    await expect(page).toHaveURL(new RegExp(`/practice/listen/${id}$`));
  });
}

test('the other units keep their contrast page', async ({ page }) => {
  await page.goto('/practice/listen/L1');
  await expect(page.locator('h1').first()).toHaveText(/말소리의 모양/);
});
