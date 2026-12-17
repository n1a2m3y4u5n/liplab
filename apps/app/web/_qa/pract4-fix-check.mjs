// PRACT4 추가 수정 점검: 과·판 칩 글자 크기·높이, 통과 줄과 시작 단추 사이 빈자리, '하는 중' 칩. node web/_qa/pract4-fix-check.mjs
import { chromium } from 'playwright';
const BASE = 'http://127.0.0.1:5197';
const b = await chromium.launch();
for (const [w, h] of [[390, 844], [1024, 768], [1440, 900]]) {
  const ctx = await b.newContext({ viewport: { width: w, height: h }, locale: 'ko-KR' });
  await ctx.route('**/api/**', (r) => (/auth\/(session|demo)/.test(r.request().url()) ? r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ user: { id: 'qa', displayName: '윤수' }, session: { id: 's' }, csrfToken: 'x' }) }) : r.fulfill({ status: 404, body: '{}' })));
  const p = await ctx.newPage();
  for (const [k, q, st] of [['c1', 'c=1'], ['c4-s4', 'c=4', 4]]) {
    await p.goto(`${BASE}/?nol=1&${q}#/practice/stages?${q}`); await p.waitForTimeout(1200);
    if (st) { await p.click(`.nst-stairs [data-stage="${st}"]`); await p.waitForTimeout(400); }
    const r = await p.evaluate(() => {
      const c = document.querySelector('.nst-lessons .nst-lesson'); const cs = c && getComputedStyle(c);
      const rules = document.querySelector('.npl-go .n-rules, .npl-go p, .npl-go ul'); const acts = document.querySelector('.npl-acts');
      const gap = rules && acts ? Math.round(acts.getBoundingClientRect().top - rules.getBoundingClientRect().bottom) : null;
      const pos = [...document.querySelectorAll('.nst-pos')].find((e) => e.offsetParent);
      return { font: cs?.fontSize, weight: cs?.fontWeight, h: c ? Math.round(c.getBoundingClientRect().height) : 0, gap, pos: pos ? `${pos.textContent} 칩` : '없음', grey: !!document.querySelector('.npl-days') };
    });
    console.log(w, k, JSON.stringify(r));
  }
  await ctx.close();
}
await b.close();
