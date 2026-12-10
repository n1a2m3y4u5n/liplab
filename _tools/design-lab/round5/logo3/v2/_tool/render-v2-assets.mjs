import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const PLAYWRIGHT_PATHS = [
  'D:/work/liplab-next/node_modules/playwright',
  'D:/work/liplab-next/apps/web/node_modules/playwright',
];
let playwright;
for (const p of PLAYWRIGHT_PATHS) {
  if (fs.existsSync(p)) {
    playwright = require(p);
    break;
  }
}
if (!playwright) throw new Error('Playwright not found');

const OUT_ROOT = 'D:/work/liplab-next/_tools/design-lab/round5/logo3/v2';
const PARENT_ASSETS = 'D:/work/liplab-next/_tools/design-lab/round5/logo3/assets';

async function main() {
  // Ensure v2/assets has web-sidebar-bg.png and PretendardVariable.woff2 (UI labels only, zero logo fonts)
  const v2Assets = path.join(OUT_ROOT, 'assets');
  fs.mkdirSync(v2Assets, { recursive: true });
  for (const f of ['web-sidebar-bg.png', 'PretendardVariable.woff2']) {
    fs.copyFileSync(path.join(PARENT_ASSETS, f), path.join(v2Assets, f));
  }

  const browser = await playwright.chromium.launch();
  try {
    for (const id of ['1', '2', '3']) {
      const iconSvg = fs.readFileSync(path.join(OUT_ROOT, id, 'app-icon.svg'), 'utf8');
      for (const size of [16, 32]) {
        const page = await browser.newPage({
          viewport: { width: size, height: size },
          deviceScaleFactor: 1,
        });
        await page.setContent(`<!doctype html>
          <html><head><style>
            * { margin: 0; padding: 0; box-sizing: border-box; }
            html, body { width: ${size}px; height: ${size}px; background: transparent; overflow: hidden; }
            svg { display: block; width: ${size}px; height: ${size}px; }
          </style></head><body>${iconSvg}</body></html>`);
        const outFile = path.join(OUT_ROOT, id, `favicon-${size}.png`);
        await page.screenshot({ path: outFile, omitBackground: true });
        await page.close();
        console.log(`Rendered ${outFile}`);
      }
    }
  } finally {
    await browser.close();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
