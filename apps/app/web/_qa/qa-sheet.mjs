// 사진 여러 장을 가로로 붙여 한 장으로 만든다(눈 검수용). 사용: node web/_qa/qa-sheet.mjs 출력.png [--h 700] 사진1.png 사진2.png ...
import { chromium } from 'playwright';
import fs from 'node:fs';
const args = process.argv.slice(2);
const out = args.shift();
let H = 700; const hi = args.indexOf('--h'); if (hi >= 0) { H = Number(args[hi + 1]); args.splice(hi, 2); }
let COLS = 0; const ci = args.indexOf('--cols'); if (ci >= 0) { COLS = Number(args[ci + 1]); args.splice(ci, 2); }
const url = (f) => `file:///${f.split('\\').join('/')}`;
const html = `<body style="margin:0;background:#777;${COLS ? `display:grid;grid-template-columns:repeat(${COLS},max-content);gap:8px;` : 'display:flex;gap:8px;'}align-items:flex-start;padding:8px;width:max-content">${args.map((f) => `<figure style="margin:0"><img src="${url(f)}" style="height:${H}px;display:block"><figcaption style="color:#fff;font:12px sans-serif;padding-top:2px">${f.split('/').pop()}</figcaption></figure>`).join('')}</body>`;
const html1 = out.replace(/\.png$/, '.html');
fs.writeFileSync(html1, html);
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 1200, height: 300 } });
await p.goto(url(html1));
await p.waitForLoadState('load'); await p.waitForTimeout(400);
const w = await p.evaluate(() => document.body.scrollWidth); const h = await p.evaluate(() => document.body.scrollHeight);
await p.setViewportSize({ width: w + 16, height: h + 16 });
await p.screenshot({ path: out });
await b.close();
fs.unlinkSync(html1);
