// QA(작업 FIXB 12-17): 고치기 전·후 사진을 나란히 붙인 비교판을 만든다.
// 사용: node web/_qa/fixb-board.mjs --dir D:/work/liplab-app-builds/polish-shots/FIXB --boards 'listen-360:listen-a0-360,listen-b-right-360;...'
// 판 이름:사진1,사진2 … — 사진마다 전(before/)·후(after/) 두 장을 위아래 제목과 함께 놓는다.
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';

const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const DIR = arg('dir', 'D:/work/liplab-app-builds/polish-shots/FIXB');
const BOARDS = arg('boards', '').split(';').filter(Boolean).map((b) => { const [name, list] = b.split(':'); return { name, shots: list.split(',') }; });
const NOTE = JSON.parse(arg('notes', '{}'));
const OUT = path.join(DIR, 'boards'); fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch();
const page = await browser.newPage({ deviceScaleFactor: 1 });
const src = (p) => `data:image/png;base64,${fs.readFileSync(p).toString('base64')}`;
for (const b of BOARDS) {
  const cols = b.shots.map((s) => {
    const pb = path.join(DIR, 'before', `${s}.png`); const pa = path.join(DIR, 'after', `${s}.png`);
    const img = (p, t) => `<figure><figcaption>${t}</figcaption>${fs.existsSync(p) ? `<img src="${src(p)}">` : '<div class="none">사진 없음</div>'}</figure>`;
    return `<section><h2>${s}</h2><div class="pair">${img(pb, '전')}${img(pa, '후')}</div></section>`;
  }).join('');
  await page.setContent(`<!doctype html><meta charset="utf-8"><style>
    body{margin:0;padding:24px;background:#fff;font:600 18px/1.4 'Malgun Gothic',sans-serif;color:#101828;display:inline-block}
    h1{margin:0 0 4px;font-size:26px} p.note{margin:0 0 16px;color:#42527A;font-weight:500;max-width:1600px}
    .row{display:flex;gap:32px;align-items:flex-start} section h2{margin:0 0 8px;font-size:16px;color:#42527A}
    .pair{display:flex;gap:12px;align-items:flex-start} figure{margin:0} figcaption{font-size:16px;margin-bottom:4px}
    img{display:block;max-height:900px;max-width:760px;border:1px solid #D9E7FF} .none{width:200px;height:120px;display:grid;place-items:center;border:1px dashed #7484AD}
  </style><h1>${b.name}</h1>${NOTE[b.name] ? `<p class="note">${NOTE[b.name]}</p>` : ''}<div class="row">${cols}</div>`);
  await page.waitForTimeout(200);
  const el = await page.$('body');
  await el.screenshot({ path: path.join(OUT, `${b.name}.png`) });
  console.log('판', b.name);
}
await browser.close();
