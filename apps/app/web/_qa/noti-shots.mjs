// 작업 NOTI — 설정(연습 알림 스위치)·문의 및 리뷰·연습 완료 아래 카드 사진(390·1440). 사용: node web/_qa/noti-shots.mjs [주소=http://127.0.0.1:4173] [나갈 폴더]
import { createRequire } from 'node:module';
import fs from 'node:fs';
const require = createRequire('D:/work/liplab-next/package.json');
const { chromium } = require('playwright');
const BASE = process.argv[2] || 'http://127.0.0.1:4173';
const OUT = process.argv[3] || 'D:/work/liplab-app/apps/app/web/_qa/noti-out';
fs.mkdirSync(OUT, { recursive: true });
const b = await chromium.launch();
const log = [];
for (const w of [390, 1440]) {
  const c = await b.newContext({ viewport: { width: w, height: w === 390 ? 844 : 900 }, locale: 'ko-KR' });
  await c.route('**/api/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ user: { id: 'q', displayName: '나', email: 'q@e.test', emailVerified: true }, session: { id: 's' }, csrfToken: 'x' }) }));
  await c.addInitScript(() => { try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }); } catch { /* 이미 있음 */ } }); // 헤드리스 크롬은 알림이 '거절됨'이라 '아직 안 물어봄'으로 바꿔 본다
  const p = await c.newPage(); p.on('pageerror', (e) => log.push(`${w} PAGEERR ${e.message}`));
  const go = async (hash, name, after) => { await p.goto(`${BASE}/?nol=1${hash}`); await p.waitForTimeout(1800); if (after) await after(); await p.waitForTimeout(500); await p.screenshot({ path: `${OUT}/${name}-${w}.png` }); };
  await go('#/settings', 'settings');
  await go('#/settings', 'settings-dev', async () => { await p.goto(`${BASE}/?nol=1&dev=1#/settings`); await p.waitForTimeout(1500); });
  await go('#/settings/help', 'help');
  // 연습 완료 아래 카드: 카드 부품만 직접 붙여 본다(결과 화면 흐름을 거치지 않음)
  await go('#/settings', 'ask-card', async () => {
    await p.evaluate(async () => {
      const root = document.createElement('div'); root.className = 'n-page'; root.innerHTML = '<div id="nfin-extra"></div>'; document.body.appendChild(root);
      const m = await import('./screens/p8-extras.js'); m.mountExtras(root, { oks: [true, true, false, true, true] });
      root.style.position = 'fixed'; root.style.inset = '0'; root.style.background = 'var(--n-screen, #fff)'; root.style.zIndex = '9999'; root.style.padding = '40px 16px';
    });
    await p.waitForTimeout(800);
  });
  await c.close();
}
await b.close();
console.log(log.length ? log.join('\n') : '오류 없음');
