// 플레이 스토어 7인치·10인치 태블릿 스크린샷(playwright 로 크기 흉내). 전시 데모 계정 데이터.
//   node apps/app/dev/emu-proxy.mjs apps/app/web 8798   (다른 창에서, DEV_MODEL_DIR 지정)
//   node apps/app/dev/tablet-shots.mjs [http://127.0.0.1:8798]
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const here = dirname(fileURLToPath(import.meta.url));
const { chromium } = createRequire(process.env.PW_FROM || 'D:/work/liplab-next/apps/web/package.json')('playwright');
const base = process.argv[2] || 'http://127.0.0.1:8798';
const SIZES = { tab7: { w: 600, h: 960, dsf: 2 }, tab10: { w: 800, h: 1280, dsf: 2 } }; // 1200x1920, 1600x2560
const SHOTS = [['01-today', 'today', 0], ['02-listen', 'practice/listen', 0], ['03-lipread', 'practice/lipread', 1], ['04-records', 'records', 0]];
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
for (const [kind, { w, h, dsf }] of Object.entries(SIZES)) {
  const out = join(here, '../store/screenshots', kind); mkdirSync(out, { recursive: true });
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: dsf, hasTouch: true, isMobile: true, locale: 'ko-KR' });
  const page = await ctx.newPage();
  await page.goto(`${base}/?exhibit=1&clean=1#/today`);
  await page.waitForTimeout(6000);
  for (const [name, route, slow] of SHOTS) {
    await page.evaluate((r) => { location.hash = `#/${r}`; }, route);
    await page.waitForTimeout(slow ? 22000 : 3500);
    await page.screenshot({ path: join(out, `${name}.png`) });
    console.log(kind, name);
  }
  await ctx.close();
}
await browser.close();
