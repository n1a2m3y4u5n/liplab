// 옆얼굴·계단 막대·판이 함께 나오는 화면을 여러 폭으로 찍는다. 사용: node _qa/figfit-shots.mjs <주소> <폴더> [경로들 쉼표]
import { chromium } from 'playwright';
import fs from 'node:fs';
const [,, base = 'http://127.0.0.1:5195/app/index.html', out = '.', only = ''] = process.argv;
fs.mkdirSync(out, { recursive: true });
const ROUTES = [
  ['rank', '#/rank'], ['board', '#/rank/board'], ['quiz', '#/play/quiz'], ['play', '#/play'], ['practice', '#/practice'], ['today', '#/today'],
  ['st-talk', '#/practice/stages?t=talk'], ['st-talk-h', '#/practice/stages?t=talk&n=2&pl=hospital'], ['st-listen', '#/practice/stages?t=listen'], ['st-lips', '#/practice/stages?t=lips'], ['st-speak', '#/practice/stages?t=speak'],
  ['g-quiz', '#/play/stages?g=quiz'], ['g-route', '#/play/stages?g=route'], ['g-twenty', '#/play/stages?g=twenty'], ['g-hidden', '#/play/stages?g=hidden'],
  ['g-order', '#/play/stages?g=order'], ['g-ball', '#/play/stages?g=ball'], ['g-riddle', '#/play/stages?g=riddle'],
].filter(([k]) => !only || only.split(',').includes(k));
const W = [[1440, 900], [1280, 800], [1024, 768], [820, 1180], [390, 844], [375, 667]];
const STUB = () => { const S = window.SpeechRecognition || window.webkitSpeechRecognition; if (S) S.available = async () => 'unavailable'; };
const b = await chromium.launch({ args: ['--mute-audio'] });
for (const [w, h] of W) {
  const ctx = await b.newContext({ viewport: { width: w, height: h }, locale: 'ko-KR', deviceScaleFactor: 1 });
  await ctx.addInitScript(STUB);
  // 브라우저 직접 실행에선 JSON import 에 with 가 필요 — 찍을 때만 고쳐 준다
  await ctx.route('**/situation-data.js', async (r) => { const res = await r.fetch(); const t = (await res.text()).replace("from '../data/situations.json';", "from '../data/situations.json' with { type: 'json' };"); await r.fulfill({ response: res, body: t }); });
  await ctx.route('**/api/**', (r) => r.fulfill({ status: 503, body: '{}' }));
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log('오류', w, e.message));
  for (const [k, r] of ROUTES) {
    await page.goto(`${base}${r}`, { waitUntil: 'load' }); await page.waitForTimeout(900);
    // 얼굴·막대 폭 측정
    const m = await page.evaluate(() => [...document.querySelectorAll('.npl-stair.is-me')].map((s) => { const me = s.querySelector('.npl-stair__me'); const a = s.getBoundingClientRect(); const f = me?.getBoundingClientRect(); return f ? `막대${Math.round(a.width)} 얼굴${Math.round(f.width)}x${Math.round(f.height)} 얼굴위${Math.round(f.top)}` : ''; }).join(' | '));
    if (m) console.log(w, k, m);
    await page.screenshot({ path: `${out}/${k}-${w}.png` });
  }
  await ctx.close();
}
await b.close();
