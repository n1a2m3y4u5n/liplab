// 플레이 스토어 그림: 앱 아이콘 512×512, 대표 그림 1024×500. 새 디자인(흰 바탕·파랑·검정, 물결 로고, Pretendard)만 쓴다.
//   PW_FROM=D:/work/liplab-next/apps/web/package.json node apps/app/store/make-store-art.mjs
// 대표 그림의 폰 조각은 store/screenshots/phone/01-listen.png(shoot-play.mjs 가 찍음)를 쓴다. 스크린샷을 다시 찍은 뒤에 돌린다.
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const here = dirname(fileURLToPath(import.meta.url));
const web = join(here, '../web');
const { chromium } = createRequire(process.env.PW_FROM || join(here, '../../web/package.json'))('playwright');

const lockup = readFileSync(join(web, 'brand/lockup-ko.svg'), 'utf8');
const mark = readFileSync(join(here, '../resources/icon-source.svg'), 'utf8').replace(/<rect[^>]*\/>/, '');
const font = pathToFileURL(join(web, 'brand/assets/PretendardVariable.woff2')).href;
const shot = (f) => `data:image/png;base64,${readFileSync(join(here, 'screenshots/phone', f)).toString('base64')}`;

const browser = await chromium.launch();
async function render(html, w, h, out) {
  const page = await browser.newPage({ viewport: { width: w, height: h } });
  await page.setContent(html);
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(300);
  writeFileSync(join(here, out), await page.screenshot({ type: 'png' }));
  await page.close();
  console.log('wrote', out);
}

// 앱 아이콘 512 (플레이가 모양을 깎으므로 모서리는 그대로 두고, 로고는 가운데 안전 영역에)
await render(`<body style="margin:0">${mark.replace('<svg ', '<svg style="display:block" ')}</body>`, 512, 512, 'icon-512.png');

// 대표 그림 1024×500: 왼쪽 로고+한 줄, 오른쪽 실제 화면 조각(듣기 화면 위쪽)
await render(`<style>
@font-face{font-family:P;src:url("${font}");font-weight:100 900}
*{box-sizing:border-box}
body{margin:0;width:1024px;height:500px;background:#fff;font-family:P,sans-serif;color:#101828;position:relative;overflow:hidden}
.bar{position:absolute;left:0;top:0;bottom:0;width:12px;background:#155DFC}
.logo{position:absolute;left:72px;top:72px;width:300px}
h1{position:absolute;left:72px;top:218px;margin:0;font-size:46px;line-height:60px;font-weight:700;letter-spacing:-.02em}
h1 b{color:#155DFC;font-weight:700}
p{position:absolute;left:72px;top:360px;margin:0;font-size:24px;line-height:34px;color:#475467;font-weight:500}
.phone{position:absolute;left:600px;top:44px;width:330px;height:520px;border-radius:36px;border:2px solid #CBD5E1;overflow:hidden;background:#EEF4FF;box-shadow:0 8px 28px rgba(16,24,40,.12)}
.phone img{position:absolute;left:0;top:-34px;width:330px}
</style>
<body><div class="bar"></div>
<div class="logo">${lockup.replace('<svg ', '<svg style="width:300px;height:auto;display:block" ')}</div>
<h1>소리를 <b>눈으로 보며</b><br>연습해요</h1>
<p>듣기 · 입 모양 · 말하기, 하루 5분</p>
<div class="phone"><img src="${shot('01-listen.png')}"></div></body>`, 1024, 500, 'feature-graphic-1024x500.png');
await browser.close();
