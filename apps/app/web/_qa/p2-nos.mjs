// POLISH2: 화면 글자에 과 번호(3-5 꼴)가 남은 곳 찾기
import { launch, open, go } from './polish2-lib.mjs';
const R = ['/today', '/records', '/practice', '/practice/map', '/practice/map?r=3', '/practice/stages?c=1', '/practice/stages?c=4', '/practice/listen?wrong=3', '/practice/listen?unit=L3&pair=L3-4', '/practice/review', '/practice/speak?w=3&pair=L3-4', '/records/sound-map', '/records/trends', '/practice/complete?from=listen'];
const b = await launch();
for (const w of [390, 1440]) { const { page } = await open(b, { w });
  for (const r of R) { await go(page, 'http://127.0.0.1:5342', r); await page.reload(); await page.waitForTimeout(1500);
    const hits = await page.evaluate(() => { const t = document.body.innerText; const m = t.match(/(^|[^0-9:.\/-])[1-6]-\d{1,2}(?![0-9])/g); const a = [...document.querySelectorAll('[aria-label]')].map(e => e.getAttribute('aria-label')).join(' | ').match(/(^|[^0-9:.\/-])[1-6]-\d{1,2}(?![0-9])/g); return [m, a]; });
    console.log(w, r, JSON.stringify(hits)); } }
await b.close();
