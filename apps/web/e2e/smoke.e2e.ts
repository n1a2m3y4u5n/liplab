import { test, expect } from './fixtures.ts';

// Every finished screen renders a heading without errors. Areas still being built are added as they land.
const ROUTES: [path: string, heading: RegExp][] = [
  ['/', /소리가 보이는/], // a new visitor is sent to the welcome screen
  ['/session/today', /소리가 보이는/], // not set up yet: welcome first (an onboarded learner: learner.e2e)
  ['/reallife', /어떤 상황을/],
  ['/cards', /대화/], // v4: the 대화 tab
  ['/cards/all', /모든 카드/],
  ['/cards/new', /카드/],
  ['/cards/together', /대화/],
  ['/t/demo', /./],
  ['/me', /./],
  ['/me/settings', /보기 설정/],
  ['/me/plan', /./],
  ['/me/privacy', /./],
  ['/me/account', /계정과 백업/],
  ['/me/profile', /./],
  ['/me/audiogram', /내 청력도/],
  ['/me/family', /./],
  ['/me/links', /./],
  ['/practice', /./],
  ['/practice/listen/L1', /말소리의 모양/],
  ['/practice/lips/1', /./],
  ['/practice/lips/closed/practice', /입모양을 보고 골라 주세요/], // the practice starts at once (no intro)
  ['/practice/listen/L0/practice?step=detect', /소리가 있었나요/], // made on the device: runs in the release build
  ['/practice/speak/S1', /./],
  ['/practice/speak/S3', /길이와 박자/],
  ['/practice/speak/S4', /모음 만들기/],
  ['/cards/place', /병원/], // 장소 준비: the title is the place (no ?at= → 병원)
  ['/cards/place?at=bank', /은행/],
  ['/cards/seat', /자리 고르기/],
  ['/practice/situations', /훈련/], // 결정 0018·0024: 훈련 탭의 상황 대화(?track=talk)로 넘어간다
  ['/practice/speak', /말하기/],
  ['/practice/situations/hospital', /병원/],
  ['/practice/review', /./],
  ['/records', /./],
  ['/records/map', /내 소리 지도/],
  ['/records/trends', /흐름 자세히/],
  ['/records/notes', /./],
  ['/records/report', /./],
  ['/welcome', /소리가 보이는/],
  ['/onboarding/1', /./],
  ['/check/0', /./],
  ['/start', /./],
  ['/lab/listen-test', /없는 화면/], // research kits exist in development builds only (security review L7c)
  ['/this-does-not-exist', /없는 화면/],
];

for (const [path, heading] of ROUTES) {
  test(`renders ${path}`, async ({ page }) => {
    await page.goto(path);
    await expect(page.locator('h1').first()).toHaveText(heading);
    // no horizontal page scroll at any width (after entrance animations settle)
    await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished.catch(() => undefined))));
    const report = await page.evaluate(() => {
      const W = document.documentElement.clientWidth;
      const culprits: string[] = [];
      for (const el of document.querySelectorAll('body *')) {
        const r = el.getBoundingClientRect();
        if (r.width === 0 || r.right <= W + 0.5) continue;
        let a = el.parentElement;
        let clipped = false;
        while (a) {
          if (/(auto|scroll|hidden|clip)/.test(getComputedStyle(a).overflowX)) { clipped = true; break; }
          a = a.parentElement;
        }
        if (!clipped) culprits.push(`${el.tagName.toLowerCase()}.${String(el.getAttribute('class') ?? '').slice(0, 48)} right=${Math.round(r.right)} w=${Math.round(r.width)} "${(el.textContent ?? '').trim().slice(0, 24)}"`);
      }
      return { overflow: document.documentElement.scrollWidth - W, culprits: culprits.slice(0, 8) };
    });
    expect(report.overflow, `horizontal overflow px; culprits: ${report.culprits.join(' | ')}`).toBeLessThanOrEqual(0);
  });
}
