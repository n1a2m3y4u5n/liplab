import { test, expect } from './fixtures.ts';

test('simple view setting reaches the whole app', async ({ page }) => {
  await page.goto('/me/settings');
  const toggle = page.getByRole('switch', { name: /필요한 것만 보기/ });
  await toggle.click();
  await expect(page.locator('html')).toHaveAttribute('data-simple', 'on');
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('data-simple', 'on'); // persisted
});

test('real-life check: pick a situation, rate, save, see the timeline', async ({ page }) => {
  await page.goto('/reallife');
  // radios are visually hidden inside styled labels: click what a person clicks
  await page.getByText('회의·수업', { exact: true }).click();
  await expect(page.getByRole('radio', { name: /회의·수업/ })).toBeChecked();
  await page.getByRole('button', { name: '‘회의·수업’으로 적기' }).click();
  await page.getByText('대부분 알아들었어요', { exact: true }).click();
  await page.getByRole('button', { name: '이 느낌으로 적기' }).click();
  await page.getByRole('textbox').fill('가까운 사람 말은 따라갔어요.');
  await page.getByRole('button', { name: '기록하기' }).click();
  await expect(page.locator('h1')).toHaveText(/적어 두었어요/);
  await expect(page.getByText('가까운 사람 말은 따라갔어요.')).toBeVisible();
});

test('offline: after one visit every screen opens without network', async ({ page, context }) => {
  await page.goto('/');
  await page.evaluate(async () => {
    const reg = await navigator.serviceWorker.ready;
    // wait for the precache install to finish (active + controlling)
    if (!navigator.serviceWorker.controller) await new Promise((r) => navigator.serviceWorker.addEventListener('controllerchange', r, { once: true }));
    return reg.active?.state;
  });
  // the worker tops up every font subset in the background once it controls the page; wait for all of them
  const fontGap = () =>
    page.evaluate(async () => {
      const { fonts } = (await (await fetch('/sw-precache.json')).json()) as { fonts: string[] };
      return fonts.length - (await (await caches.open('liplab-fonts-v1')).keys()).length;
    });
  await expect.poll(fontGap, { timeout: 20_000, intervals: [250] }).toBeLessThanOrEqual(0);
  await context.setOffline(true);
  await page.goto('/reallife');
  await expect(page.locator('h1')).toHaveText(/어떤 상황을/);
  await page.goto('/cards');
  await expect(page.locator('h1').first()).toHaveText(/카드/);
});
