// 사용: node render.mjs <html> <png> [width=1860]
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
const require = createRequire('D:/work/liplab-next/package.json');
const { chromium } = require('playwright');
const [html, png, w = '1860'] = process.argv.slice(2);
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: +w, height: 900 }, deviceScaleFactor: 1 });
await p.goto(pathToFileURL(path.resolve(html)).href);
await p.waitForTimeout(400);
await p.screenshot({ path: png, fullPage: true });
await b.close();
console.log('ok', png);
