// 오늘 탭 겹침 자동 검사: 로그인한 실제 계정 모양(세션·공지 1건·틀린 문제 기록)으로 크기마다 큰 상자끼리 사각형이 겹치는지 본다.
// 사용: node web/_qa/today-overlap.mjs [주소=http://127.0.0.1:5173]   (개발 서버 또는 빌드본 미리보기)
// 겹침이 하나라도 있으면 종료 코드 1.
import { createRequire } from 'node:module';
const require = createRequire(process.env.PW_FROM || 'D:/work/liplab-next/package.json');
const { chromium } = require('playwright');
const BASE = process.argv[2] || 'http://127.0.0.1:5173';
const SIZES = [[360, 640], [390, 844], [412, 915], [600, 960], [640, 360], [844, 390], [915, 412], [768, 1024], [820, 1180], [1024, 768], [1024, 1366], [1280, 720], [1366, 657], [1366, 768], [1440, 900], [1920, 1080]];
const SCALES = ['100', '150', '200'];
const BOXES = ['.nt-top', '.nt-today', '.nt-side .nt-notices', '.nt-side .nt-fb', '.nt-side .nt-weak', '.nt-week', '.nt-clear'];
const json = (o) => ({ status: 200, contentType: 'application/json', body: JSON.stringify(o) });

const browser = await chromium.launch();
let bad = 0; let n = 0;
for (const state of ['공지+틀린 문제', '공지 없음, 기록 없음']) {
  for (const sc of SCALES) {
    for (const [w, h] of SIZES) {
      const ctx = await browser.newContext({ viewport: { width: w, height: h }, locale: 'ko-KR' });
      await ctx.route('**/api/**', (r) => {
        const u = r.request().url();
        if (/\/auth\/session/.test(u)) return r.fulfill(json({ user: { id: 'f', displayName: '나', email: 'f@example.test', emailVerified: true }, session: { id: 's' }, csrfToken: 'x' }));
        if (/\/notices/.test(u)) return r.fulfill(json({ items: state.startsWith('공지+') ? [{ id: 'n1', title: '12월 점검 안내', body: '14일 밤에 잠깐 쉬어요.', important: false, publishedAt: new Date().toISOString() }] : [] }));
        return r.fulfill({ status: 404, contentType: 'application/json', body: '{}' });
      });
      const p = await ctx.newPage();
      await p.addInitScript(([withData, scale]) => {
        if (withData) {
          const now = Date.now(); const A = []; const ev = [];
          for (let i = 0; i < 6; i += 1) { const t = now - i * 60000; A.push({ v: 1, id: `q${i}`, t, kind: 'listen', where: '소리 구별', itemId: '손', shown: '손', answer: '손', picked: '선', ok: false }); ev.push({ t, kind: 'listen', item: '손', ok: false, jamo: ['ㅅ'] }); }
          localStorage.setItem('liplab.r5.learn.v1', JSON.stringify({ v: 1, events: ev, sessions: [{ t: now, kind: 'listen', count: 6, wrong: 6, minutes: 2, id: 'r5-x' }], efforts: [], attempts: A }));
        }
        localStorage.setItem('liplab.dc1.v1', JSON.stringify({ prefs: { size: scale } }));
      }, [state.startsWith('공지+'), sc]);
      await p.goto(`${BASE}/?nol=1&k=${Math.random()}#/today`);
      await p.waitForTimeout(2200);
      const hits = await p.evaluate((sel) => {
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
      if (hits.out.length) { bad += 1; console.log(`겹침  ${state} · 글자 ${sc}% · ${w}x${h}: ${hits.out.join(', ')}`); }
      await ctx.close();
    }
  }
}
console.log(`\n${n}가지 확인, 겹침 ${bad}곳`);
await browser.close();
process.exit(bad ? 1 : 0);
