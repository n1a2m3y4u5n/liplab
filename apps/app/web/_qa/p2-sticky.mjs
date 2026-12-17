// POLISH2: 두 열 화면에서 오른쪽 목록을 끝까지 내렸을 때 왼쪽 판이 그대로인지(움직인 px) + 사진
import fs from 'node:fs';
import { launch, open, go } from './polish2-lib.mjs';
const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const TAG = arg('tag', 'after'); const OUT = `D:/work/liplab-app-builds/polish-shots/POLISH2/${TAG}/sticky`; fs.mkdirSync(OUT, { recursive: true });
const ROUTES = arg('r', '/practice/review,/records/hard-words,/records/sound-map,/records/trends,/cards,/settings,/help/inquiries,/play,/rank/board').split(',');
function many() {
  try {
    const now = Date.now(); const r = JSON.parse(localStorage.getItem('liplab.review.v1') || '{"v":1,"items":{}}');
    const W = ['사과','자리','소리','수박','시계','주스','사진','바다','나무','하늘','구름','시장','수건','비누','기린','우유','오이','가방','신발','모자','안경','우산','의자','책상','연필','지우개','공책','편지','우표','시간'];
    W.forEach((w, i) => { r.items[`listen:${w}`] = { type: i % 3 ? 'listen' : 'lips', item: w, where: '소리 구별', options: [w, '자'], first: now - i * 1000, last: now - i * 1000, wrong: 1 + (i % 3), right: 0, status: 'open', statusAt: now }; });
    r.migrated = true; localStorage.setItem('liplab.review.v1', JSON.stringify(r));
  } catch {}
}
const b = await launch();
for (const w of arg('w', '1024,1288,1440').split(',').map(Number)) {
  const { ctx, page } = await open(b, { w }); await ctx.addInitScript(many);
  for (const r of ROUTES) {
    await go(page, 'http://127.0.0.1:5342', r); await page.reload(); await page.waitForTimeout(1300);
    const grab = () => page.evaluate(() => [...document.querySelectorAll('h1,h2,button,a,[role=switch]')].filter((e) => e.offsetParent && !e.closest('.n-side, nav, .n-sidebar')).map((e) => { const q = e.getBoundingClientRect(); return { l: q.left, t: q.top, k: (e.textContent || '').trim().slice(0, 12) }; }));
    const a = await grab();
    const sc = await page.evaluate(() => { let n = 0; window.scrollTo(0, 1e6); for (const e of document.querySelectorAll('*')) { const cs = getComputedStyle(e); if (e.getBoundingClientRect().left > innerWidth * 0.42 && /auto|scroll/.test(cs.overflowY) && e.scrollHeight > e.clientHeight + 2) { e.scrollTop = e.scrollHeight; n++; } } return { n, wy: scrollY }; });
    await page.waitForTimeout(300);
    const z = await grab();
    const mid = 248 + 0.3 * (w - 248);
    let moved = 0; let what = '';
    a.forEach((x, i) => { if (x.l < mid && z[i] && Math.abs(z[i].t - x.t) > moved) { moved = Math.abs(z[i].t - x.t); what = x.k; } });
    const name = r.replace(/\//g, '_').replace(/^_/, '');
    await page.screenshot({ path: `${OUT}/${name}-${w}-bottom.png` });
    console.log(w, r, `왼쪽 최대 이동 ${Math.round(moved)}px(${what})`, `스크롤 칸 ${sc.n}, 창 ${sc.wy}`, page.logs.splice(0).join(' '));
  }
}
await b.close();
