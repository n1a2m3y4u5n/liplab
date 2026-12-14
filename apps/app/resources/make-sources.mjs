// 로고 SVG(icon-source.svg)에서 @capacitor/assets 가 읽는 원본 PNG를 만든다.
//   node apps/app/resources/make-sources.mjs   →  icon-only.png(1024) · icon-foreground.png · icon-background.png · splash.png(2732, 흰 바탕)
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const { chromium } = createRequire(process.env.PW_FROM || join(here, '../../web/package.json'))('playwright');

const svg = readFileSync(join(here, 'icon-source.svg'), 'utf8');
const inner = svg.replace(/^[\s\S]*?<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '').replace(/<rect width="512" height="512"[^>]*\/>/, '');

const wrap = (size, scale, bg = '#ffffff') => {
  const off = (size - 512 * scale) / 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">${bg ? `<rect width="${size}" height="${size}" fill="${bg}"/>` : ''}<g transform="translate(${off} ${off}) scale(${scale})">${inner}</g></svg>`;
};

const jobs = [
  ['icon-only.png', wrap(1024, 2)],
  ['icon-foreground.png', wrap(1024, 1.3, null)], // 적응형 아이콘 앞면: 안전 영역(가운데 66%) 안에 들어가게 작게
  ['icon-background.png', `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024"><rect width="1024" height="1024" fill="#ffffff"/></svg>`],
  ['splash.png', wrap(2732, 1.1)],
];

const browser = await chromium.launch();
for (const [name, markup] of jobs) {
  const size = Number(/width="(\d+)"/.exec(markup)[1]);
  const page = await browser.newPage({ viewport: { width: size, height: size } });
  await page.setContent(`<body style="margin:0;background:transparent">${markup}</body>`);
  writeFileSync(join(here, name), await page.screenshot({ omitBackground: true, type: 'png' }));
  await page.close();
  console.log('wrote', name);
}
await browser.close();
