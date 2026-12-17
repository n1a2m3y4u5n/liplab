// POLISH2: 고친 화면 전후 사진 + 숫자(빈 띠·넘침). 사용: node web/_qa/p2-shots.mjs --tag before|after [--w 390,1024,1288,1440] [--only records,practice,...]
import fs from 'node:fs';
import { launch, open, go } from './polish2-lib.mjs';
const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const BASE = arg('base', 'http://127.0.0.1:5342');
const TAG = arg('tag', 'after');
const OUT = `D:/work/liplab-app-builds/polish-shots/POLISH2/${TAG}`;
const WS = arg('w', '390,1024,1288,1440').split(',').map(Number);
const ONLY = arg('only', '').split(',').filter(Boolean);
fs.mkdirSync(OUT, { recursive: true });
const V = {
  records: { hash: '/records', after: async (p) => { await p.evaluate(() => { const d = document.querySelector('#nr-day'); if (d) d.scrollTop = 120; const l = document.querySelector('.nr-day__list'); if (l) l.scrollTop = 120; }); } },
  practice: { hash: '/practice' },
  'stage-c1': { hash: '/practice/stages?c=1' },
  'stage-c1-s1': { hash: '/practice/stages?c=1&n=1' },
  'stage-c1-s2': { hash: '/practice/stages?c=1&n=2' },
  'stage-c1-s5': { hash: '/practice/stages?c=1&n=5' },
  'stage-c2': { hash: '/practice/stages?c=2' },
  'stage-c3': { hash: '/practice/stages?c=3' },
  'stage-c4': { hash: '/practice/stages?c=4' },
  'stage-c4-s1': { hash: '/practice/stages?c=4&n=1' },
  today: { hash: '/today' },
  'today-offline': { hash: '/today?state=offline', q: 'state=offline' },
  rank: { hash: '/rank' },
  'rank-board': { hash: '/rank/board' },
  'today-league': { hash: '/today', after: async (p) => { await p.locator('button:has-text("새싹 리그")').first().click().catch(() => {}); await p.waitForTimeout(700); } },
  'today-fb': { hash: '/today', after: async (p) => { await p.locator('button:has-text("의견 보내기")').first().click().catch(() => {}); await p.waitForTimeout(700); } },
};
const rows = [];
const b = await launch();
for (const w of WS) {
  const { page } = await open(b, { w });
  for (const [k, v] of Object.entries(V)) {
    if (ONLY.length && !ONLY.includes(k)) continue;
    await go(page, BASE, v.hash, v.q || ''); await page.reload(); await page.waitForTimeout(1300);
    if (v.after) await v.after(page);
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${OUT}/${k}-${w}.png` });
    const m = await page.evaluate(() => {
      const over = document.documentElement.scrollWidth - innerWidth;
      const docH = document.documentElement.scrollHeight;
      const side = document.querySelector('.nst-rk .npl-start__side');
      let gap = null;
      if (side) {
        const acts = side.querySelector('.npl-acts'); const sr = side.getBoundingClientRect();
        const ps = parseFloat(getComputedStyle(side).paddingBottom) || 0;
        if (acts) gap = Math.round(sr.bottom - ps - acts.getBoundingClientRect().bottom);
        const chips = [...side.querySelectorAll('.nst-lessons > *')].map((c) => Math.round(c.getBoundingClientRect().height));
        const lr = side.querySelector('.npl-rules')?.getBoundingClientRect(); const ar = acts?.getBoundingClientRect();
        return { over, docH, gapBelowBtn: gap, chipH: chips.length ? `${Math.min(...chips)}~${Math.max(...chips)}` : '', rulesToBtn: lr && ar ? Math.round(ar.top - lr.bottom) : null, winH: innerHeight };
      }
      return { over, docH, winH: innerHeight };
    });
    rows.push({ w, k, ...m, err: page.logs.splice(0).join(' ') });
  }
}
await b.close();
fs.writeFileSync(`${OUT}/metrics.json`, JSON.stringify(rows, null, 1));
for (const r of rows) console.log(JSON.stringify(r));
