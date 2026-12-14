// 사진 한 부분을 잘라 키운다: node _crop.mjs 원본 출력 x y w h 배율
import { chromium } from 'playwright'; import fs from 'node:fs';
const [,, src, out, x, y, w, h, z = '2'] = process.argv; const Z = Number(z);
const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: Math.round(w * Z), height: Math.round(h * Z) } });
fs.writeFileSync(out + '.html', `<body style="margin:0;overflow:hidden"><img src="file:///${src}" style="position:absolute;left:${-x * Z}px;top:${-y * Z}px;transform-origin:0 0;transform:scale(${Z})"></body>`);
await p.goto('file:///' + out + '.html'); await p.waitForTimeout(300); await p.screenshot({ path: out }); await b.close(); fs.unlinkSync(out + '.html');
