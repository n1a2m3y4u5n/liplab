import { test, expect } from './fixtures.ts';

test('simple view setting reaches the whole app', async ({ page }) => {
  await page.goto('/me/settings');
  const toggle = page.getByRole('switch', { name: /꼭 필요한 것만 남기기/ });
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
  await expect(page.locator('h1').first()).toHaveText(/대화/);
});

test('account: sign-up waits for the disclosure; an unreachable server is said plainly and nothing is lost', async ({ page }) => {
  await page.route('**/api/**', (r) => r.abort('connectionrefused'));
  await page.goto('/me/account');
  await expect(page.locator('h1')).toHaveText('계정과 백업');
  await expect(page.getByText('지금 연습 기록은 이 기기에만 있어요.')).toBeVisible();
  const submit = page.getByRole('button', { name: '계정 만들고 백업 시작' });
  await page.getByLabel('이메일').fill('a@example.com');
  await page.getByLabel('비밀번호', { exact: true }).fill('long-enough-pass');
  await expect(submit).toBeDisabled();
  await page.getByText(/위 내용과 이용 안내를 확인했어요/).click();
  await expect(submit).toBeEnabled();
  await submit.click();
  await expect(page.getByRole('alert')).toHaveText(/서버에 연결하지 못했어요/);
  await expect(page.getByText('지금 연습 기록은 이 기기에만 있어요.')).toBeVisible(); // still signed out, still local
  await page.getByRole('radio', { name: '로그인' }).click();
  await expect(page.getByText('백업하면 서버로 가는 것')).toHaveCount(0);
  await expect(page.getByRole('button', { name: '로그인', exact: true })).toBeEnabled();
});

// critique r2 P0-1: the motion setting must never change layout. The show card's text size is measured on real
// layout; with reduced motion a forced CSS transition made it read stale sizes (text pinned to its min or max).
for (const reducedMotion of ['reduce', 'no-preference'] as const) {
  test(`show card: the text fits the sheet with reducedMotion=${reducedMotion}`, async ({ browser }) => {
    for (const width of [390, 1280]) {
      const ctx = await browser.newContext({ reducedMotion, viewport: { width, height: 844 }, locale: 'ko-KR' });
      const page = await ctx.newPage();
      await page.goto('/cards/show/g-slow');
      const fit = page.locator('[data-ready]');
      await expect(fit).toBeVisible();
      const px = await fit.evaluate((el) => parseFloat((el as HTMLElement).style.getPropertyValue('--fit')));
      expect(px, `--fit at ${width}px`).toBeGreaterThan(40);
      expect(px, `--fit at ${width}px`).toBeLessThan(300);
      const stage = await page.locator('main').boundingBox();
      const text = await fit.boundingBox();
      expect(text!.x).toBeGreaterThanOrEqual(stage!.x);
      expect(text!.x + text!.width).toBeLessThanOrEqual(stage!.x + stage!.width + 1);
      await ctx.close();
    }
  });
}

// 대화 (v4): a line typed in the say-box is shown big without being saved; closing keeps the draft, and the same
// line can become a card. The full list (search, filters, pins, editing) is one step away.
test('대화: a typed line shows big, the draft stays, and it can become a card', async ({ page }) => {
  await page.goto('/cards');
  await expect(page.locator('h1').first()).toHaveText('대화');
  const say = page.getByRole('textbox', { name: '상대에게 보여 줄 말' });
  await say.fill('저는 오른쪽 귀가 더 잘 들려요');
  await page.getByRole('button', { name: '크게 보여 주기' }).click();
  await expect(page).toHaveURL(/\/cards\/show\?text=/);
  await expect(page.locator('[data-ready]')).toContainText('저는 오른쪽 귀가 더 잘 들려요');
  await page.getByRole('button', { name: '닫기' }).click();
  await expect(say).toHaveValue('저는 오른쪽 귀가 더 잘 들려요');
  await page.getByRole('link', { name: '카드로 남기기' }).click();
  await expect(page.getByRole('textbox', { name: /보여 줄 말/ })).toHaveValue('저는 오른쪽 귀가 더 잘 들려요');
  await page.goto('/cards');
  await page.getByRole('link', { name: /전체 \d+개 보고 고치기/ }).click();
  await expect(page.locator('h1')).toHaveText('모든 카드');
  await expect(page.getByRole('searchbox', { name: '카드에서 찾기' })).toBeVisible();
});
