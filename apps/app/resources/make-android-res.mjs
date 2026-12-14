// sharp(@capacitor/assets)가 스마트 앱 컨트롤에 막히는 PC용: 안드로이드 아이콘·시작 화면을 playwright 로 직접 만든다.
//   PW_FROM=D:/work/liplab-next/apps/web/package.json node apps/app/resources/make-android-res.mjs
// 맥북·다른 PC에서는 `npm run cap:assets`(@capacitor/assets)가 더 정확하다.
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const res = join(here, '../android/app/src/main/res');
const { chromium } = createRequire(process.env.PW_FROM || join(here, '../../web/package.json'))('playwright');
const b64 = (f) => `data:image/png;base64,${readFileSync(join(here, f)).toString('base64')}`;

const browser = await chromium.launch();
async function render(srcFile, size, out, { round = false } = {}) {
  const page = await browser.newPage({ viewport: { width: size, height: size } });
  await page.setContent(`<body style="margin:0;background:transparent"><img src="${b64(srcFile)}" style="width:${size}px;height:${size}px;display:block;${round ? 'border-radius:50%' : ''}"></body>`);
  writeFileSync(out, await page.screenshot({ omitBackground: true, type: 'png' }));
  await page.close();
}

const dens = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };
for (const [d, k] of Object.entries(dens)) {
  const dir = join(res, `mipmap-${d}`);
  await render('icon-only.png', 48 * k, join(dir, 'ic_launcher.png'));
  await render('icon-only.png', 48 * k, join(dir, 'ic_launcher_round.png'), { round: true });
  await render('icon-foreground.png', 108 * k, join(dir, 'ic_launcher_foreground.png'));
}
// 시작 화면: 흰 바탕 + 로고. 기존 drawable*/splash.png 를 모두 같은 그림으로 바꾼다.
for (const d of readdirSync(res).filter((n) => n.startsWith('drawable'))) {
  const f = join(res, d, 'splash.png');
  if (existsSync(f)) await render('splash.png', 960, f);
}
await browser.close();
console.log('android res written');
