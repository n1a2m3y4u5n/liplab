// PRACT3: 단계 화면 계단을 누를 때 모션(선택 테두리 옮김·아래 내용 교차 전환 200ms)을 프레임으로 찍고, 움직임 줄이기에서는 애니메이션 0개인지 센다.
// 사용: node web/_qa/pract3-motion.mjs --base http://127.0.0.1:5198
import fs from 'node:fs';
import { chromium } from 'playwright';
const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const BASE = arg('base', 'http://127.0.0.1:5198'); const OUT = arg('out', 'D:/work/liplab-app-builds/polish-shots/PRACT3/motion');
fs.mkdirSync(OUT, { recursive: true });
const SESSION = { user: { id: 'qa', displayName: 'qa', emailVerified: true, providers: ['naver'] }, session: { id: 's' }, csrfToken: 'x' };
const b = await chromium.launch();
for (const reduce of [false, true]) {
  for (const w of [390, 1440]) {
    const ctx = await b.newContext({ viewport: { width: w, height: w < 1024 ? 844 : 900 }, reducedMotion: reduce ? 'reduce' : 'no-preference', locale: 'ko-KR' });
    await ctx.route('**/api/**', (r) => (/auth\/(session|demo)/.test(r.request().url()) ? r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(SESSION) }) : r.fulfill({ status: 404, contentType: 'application/json', body: '{}' })));
    const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(String(e).slice(0, 200)));
    await p.goto(`${BASE}/?nol=1#/practice/stages?c=4`); await p.waitForTimeout(1500);
    await p.click('.nst-stairs [data-stage="5"]');
    const counts = [];
    for (const t of [0, 100, 250]) {
      if (t) await p.waitForTimeout(t === 100 ? 100 : 150);
      counts.push(await p.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running').length));
      if (!reduce) await p.screenshot({ path: `${OUT}/c4-${w}-${t}ms.png` });
    }
    const left = await p.evaluate(() => document.querySelectorAll('.nst-ring').length + document.querySelectorAll('[aria-hidden="true"].npl-start__side').length);
    console.log(`${reduce ? '움직임 줄이기' : '보통'} ${w}: 도는 애니메이션 0·100·250ms = ${counts.join('·')}, 남은 덮개 ${left}, 오류 ${errs.length ? errs.join(' / ') : 0}`);
    await ctx.close();
  }
}
await b.close();
