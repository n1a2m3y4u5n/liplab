// 오늘 탭 겹침 훑기: 폭×높이를 촘촘히 바꿔 가며(창 크기만 바꿔 다시 잼) 큰 상자끼리 겹치는 크기를 모두 찾는다.
// 사용: node web/_qa/today-overlap-sweep.mjs [주소=http://127.0.0.1:5173] [글자%=100] [wrong|empty]
import { createRequire } from 'node:module';
const require = createRequire(process.env.PW_FROM || 'D:/work/liplab-next/package.json');
const { chromium } = require('playwright');
const BASE = process.argv[2] || 'http://127.0.0.1:5173'; const SCALE = process.argv[3] || '100'; const MODE = process.argv[4] || 'wrong'; // wrong: 틀린 문제가 있음 · empty: 기록 없음('바로 복습' 기본 줄)
const BOXES = ['.nt-top', '.nt-today', '.nt-side .nt-notices', '.nt-side .nt-fb', '.nt-side .nt-weak', '.nt-week', '.nt-clear'];
const json = (o) => ({ status: 200, contentType: 'application/json', body: JSON.stringify(o) });
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1024, height: 768 }, locale: 'ko-KR' });
await ctx.route('**/api/**', (r) => {
  const u = r.request().url();
  if (/\/auth\/session/.test(u)) return r.fulfill(json({ user: { id: 'f', displayName: '나', email: 'f@example.test', emailVerified: true }, session: { id: 's' }, csrfToken: 'x' }));
  if (/\/notices/.test(u)) return r.fulfill(json({ items: [{ id: 'n1', title: '12월 점검 안내', body: '14일 밤에 잠깐 쉬어요.', important: false, publishedAt: new Date().toISOString() }] }));
  return r.fulfill({ status: 404, contentType: 'application/json', body: '{}' });
});
const p = await ctx.newPage();
await p.addInitScript(([scale, mode]) => {
  if (mode === 'empty') { localStorage.setItem('liplab.dc1.v1', JSON.stringify({ prefs: { size: scale } })); return; }
  const now = Date.now(); const A = []; const ev = [];
  for (let i = 0; i < 6; i += 1) { const t = now - i * 60000; A.push({ v: 1, id: `q${i}`, t, kind: 'listen', where: '소리 구별', itemId: '손', shown: '손', answer: '손', picked: '선', ok: false }); ev.push({ t, kind: 'listen', item: '손', ok: false, jamo: ['ㅅ'] }); }
  localStorage.setItem('liplab.r5.learn.v1', JSON.stringify({ v: 1, events: ev, sessions: [{ t: now, kind: 'listen', count: 6, wrong: 6, minutes: 2, id: 'r5-x' }], efforts: [], attempts: A }));
  localStorage.setItem('liplab.dc1.v1', JSON.stringify({ prefs: { size: scale } }));
}, [SCALE, MODE]);
await p.goto(`${BASE}/?nol=1#/today`); await p.waitForTimeout(2500);
const found = []; let n = 0;
for (let w = 320; w <= 2000; w += 40) for (const h of [360, 480, 600, 700, 800, 900, 1000, 1100, 1250, 1400]) {
  await p.setViewportSize({ width: w, height: h }); await p.waitForTimeout(120);
  const o = await p.evaluate((sel) => {
    const els = sel.map((s) => [s, document.querySelector(s)]).filter(([, e]) => e && e.getClientRects().length && !e.hidden);
    const out = [];
    for (let i = 0; i < els.length; i += 1) for (let j = i + 1; j < els.length; j += 1) {
      const a = els[i][1].getBoundingClientRect(); const b = els[j][1].getBoundingClientRect();
      const w2 = Math.min(a.right, b.right) - Math.max(a.left, b.left); const h2 = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
      if (w2 > 1 && h2 > 1) out.push(`${els[i][0]} × ${els[j][0]} (${Math.round(w2)}x${Math.round(h2)})`);
    }
    return { out, n: els.length };
  }, BOXES);
  n += 1;
  if (o.out.length) found.push(`${w}x${h}: ${o.out.join(', ')}`);
}
console.log(found.join('\n')); console.log(`\n${n}가지 확인(글자 ${SCALE}%), 겹침 ${found.length}곳`);
await browser.close(); process.exit(found.length ? 1 : 0);
