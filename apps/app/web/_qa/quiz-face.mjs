// 작업 QUIZ — 입모양 퀴즈의 3D 얼굴이 문제마다 낱말 길이만큼 입을 움직이는지 본다.
// 사용: node web/_qa/quiz-face.mjs [주소=http://127.0.0.1:8811/index.html] [경로=#/play/quiz]
import { createRequire } from 'node:module';
import crypto from 'node:crypto';
const require = createRequire('D:/work/liplab-next/package.json');
const { chromium } = require('playwright');
const BASE = process.argv[2] || 'http://127.0.0.1:8811/index.html';
const HASH = process.argv[3] || '#/play/quiz';
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, locale: 'ko-KR', reducedMotion: process.argv.includes('--reduce') ? 'reduce' : 'no-preference' });
await ctx.route('**/api/**', (r) => (/\/auth\/session/.test(r.request().url())
  ? r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ user: { id: 'q', displayName: '나', email: 'q@example.test', emailVerified: true }, session: { id: 's' }, csrfToken: 'x' }) })
  : r.fulfill({ status: 404, contentType: 'application/json', body: '{}' })));
const p = await ctx.newPage();
const logs = []; p.on('console', (m) => { if (['error', 'warning'].includes(m.type())) logs.push(`[${m.type()}] ${m.text().slice(0, 150)}`); });
p.on('response', (r) => { if (r.status() >= 400) logs.push(`[http ${r.status()}] ${r.url().slice(0, 120)}`); });
await p.goto(`${BASE}?nol=1&k=${Math.random()}${HASH}`, { waitUntil: 'load' });
await p.waitForTimeout(2500);
console.log('단추', (await p.locator('button').allInnerTexts()).slice(0, 8).join(' | '));
const start = p.locator('#gq-start'); if (await start.count()) await start.click();
await p.waitForTimeout(4000);
const REDUCE = process.argv.includes('--reduce');
const sample = async (n = 24, ms = 100) => {
  const a = []; for (let i = 0; i < n; i++) { a.push(await p.evaluate(() => { const q = window.__ll3d?.pose; return q ? { jaw: q.jaw, mouth: q.mouth, t: q.t, dur: q.dur, playing: q.playing, n: q.n } : null; })); await p.waitForTimeout(ms); }
  const v = a.filter(Boolean);
  if (!v.length) return { none: true };
  const jaws = v.map((x) => x.jaw);
  return { dur: +v[0].dur.toFixed(2), jawMin: +Math.min(...jaws).toFixed(2), jawMax: +Math.max(...jaws).toFixed(2), mouthMax: +Math.max(...v.map((x) => x.mouth)).toFixed(2), playingSeen: v.some((x) => x.playing), frames: v[v.length - 1].n - v[0].n };
};
const results = [];
for (let q = 0; q < 4; q++) {
  const time = await p.evaluate(() => document.querySelector('.n-time')?.textContent?.replace(/\s+/g, ' '));
  const r = await sample();
  results.push(r);
  console.log(`문제${q + 1} 시간표시 ${time} →`, JSON.stringify(r));
  await p.locator('#npl-opts .n-answer').first().click().catch(() => {});
  await p.waitForTimeout(2800);
}
const moved = results.filter((r) => !r.none && r.jawMax - r.jawMin > 0.05).length;
console.log(`입이 움직인 문제 ${moved}/${results.length}${REDUCE ? ' (움직임 줄이기 켬)' : ''}`);
console.log('로그', [...new Set(logs)].slice(0, 10).join('\n  '));
await p.screenshot({ path: 'D:/work/liplab-app/apps/app/web/_qa/quiz-face.png' });
await b.close();
