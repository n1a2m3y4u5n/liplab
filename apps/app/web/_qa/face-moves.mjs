// 작업 QUIZ — 3D 얼굴이 나오는 화면(놀이 + 독화 연습)에서 입 모프가 실제로 움직이는지 자동으로 잰다.
// 사용: node web/_qa/face-moves.mjs [주소] [--reduce]   (기본 http://127.0.0.1:8811/index.html, 개발 서버: dev/emu-proxy.mjs web 8811 + DEV_MODEL_DIR)
// 종료코드: 입이 안 움직인 화면이 있으면 1.
import { createRequire } from 'node:module';
const require = createRequire('D:/work/liplab-next/package.json');
const { chromium } = require('playwright');
const BASE = process.argv.find((a) => a.startsWith('http')) || 'http://127.0.0.1:8811/index.html';
const REDUCE = process.argv.includes('--reduce');
const ROUTES = ['play/quiz', 'play/hidden?lips', 'play/riddle', 'play/route', 'play/situation', 'play/twenty', 'practice/lipread', 'practice/speak'];
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
let bad = 0;
for (const r of ROUTES) {
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, locale: 'ko-KR', reducedMotion: REDUCE ? 'reduce' : 'no-preference' });
  await ctx.route('**/api/**', (q) => (/\/auth\/session/.test(q.request().url())
    ? q.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ user: { id: 'q', displayName: '나', email: 'q@example.test', emailVerified: true }, session: { id: 's' }, csrfToken: 'x' }) })
    : q.fulfill({ status: 404, contentType: 'application/json', body: '{}' })));
  const p = await ctx.newPage();
  await p.goto(`${BASE}?nol=1&k=${Math.random()}#/${r.replace('?lips', '')}`, { waitUntil: 'load' });
  await p.waitForTimeout(2500);
  if (r.endsWith('?lips')) await p.locator('button, [role=radio]', { hasText: '입모양' }).first().click({ timeout: 2500 }).catch(() => {}); // 시작 화면에서 '찾는 방법: 입모양'
  // 얼굴이 나올 때까지 '시작' 쪽 단추를 눌러 들어간다(최대 5번)
  for (let i = 0; i < 5 && !(await p.locator('canvas').count()); i++) {
    const go = p.locator('button.n-btn.is-main:visible, a.n-btn.is-main:visible, #npl-opts .n-answer:visible, .n-answer:visible').first();
    if (!(await go.count())) break;
    await go.click({ timeout: 3000 }).catch(() => {}); await p.waitForTimeout(1200);
  }
  if (r.endsWith('?lips')) { await p.locator('button, [role=radio], [role=tab]', { hasText: '입모양' }).first().click({ timeout: 2500 }).catch(() => {}); await p.waitForTimeout(1500); }
  const watch = async (n = 30) => { const a = []; for (let i = 0; i < n; i++) { a.push(await p.evaluate(() => { const q = window.__ll3d?.pose; return q ? { jaw: q.jaw, mouth: q.mouth, dur: q.dur } : null; })); await p.waitForTimeout(90); } return a.filter(Boolean); };
  // 자동으로 재생되는 곳은 그대로 재고, 입이 안 움직이면(손으로 재생하는 화면) 재생 단추를 눌러 다시 잰다
  let v = await watch(); const range = (x) => (x.length ? Math.max(...x.map((y) => y.jaw)) - Math.min(...x.map((y) => y.jaw)) : -1);
  if (range(v) <= 0.05) { await p.locator('[data-n-play]').first().click({ timeout: 2000 }).catch(() => {}); v = await watch(); }
  const span = range(v);
  const ok = span > 0.05;
  if (!ok) bad += 1;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${r.padEnd(18)} 얼굴=${v.length ? '있음' : '없음'} 입 변화폭=${span.toFixed(2)} 길이=${v.length ? v[0].dur.toFixed(2) : '-'}초${REDUCE ? ' (움직임 줄이기)' : ''}`);
  await ctx.close();
}
await b.close();
process.exit(bad ? 1 : 0);
