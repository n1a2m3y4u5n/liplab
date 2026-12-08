import { test, expect } from './fixtures.ts';

// Every finished screen renders a heading without errors. Areas still being built are added as they land.
const ROUTES: [path: string, heading: RegExp][] = [
  ['/', /오늘은/],
  ['/session/demo', /소리를 골라/],
  ['/reallife', /어떤 상황을/],
  ['/cards', /카드/],
  ['/cards/new', /카드/],
  ['/cards/together', /대화/],
  ['/t/demo', /./],
  ['/me', /./],
  ['/me/settings', /보기 설정/],
  ['/me/plan', /./],
  ['/me/privacy', /./],
  ['/lab/listen-test', /듣기 확인 키트/],
  ['/this-does-not-exist', /없는 화면/],
];

for (const [path, heading] of ROUTES) {
  test(`renders ${path}`, async ({ page }) => {
    await page.goto(path);
    await expect(page.locator('h1').first()).toHaveText(heading);
    // no horizontal page scroll at any width
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, 'horizontal overflow px').toBeLessThanOrEqual(0);
  });
}
