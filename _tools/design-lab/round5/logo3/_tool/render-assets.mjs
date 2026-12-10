import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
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

const OUT_ROOT = 'D:/work/liplab-next/_tools/design-lab/round5/logo3';
const WEB_DIR = 'D:/work/liplab-next/_tools/design-lab/round5/web';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
  '.json': 'application/json',
};

function startStaticServer(rootDir) {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const reqPath = (req.url || '/').split('?')[0];
      const rel = reqPath === '/' ? 'index.html' : reqPath.replace(/^\/+/, '');
      const full = path.join(rootDir, rel);
      if (!full.startsWith(path.resolve(rootDir)) || !fs.existsSync(full) || fs.statSync(full).isDirectory()) {
        res.writeHead(404);
        res.end('Not found');
        return;
      }
      const ext = path.extname(full).toLowerCase();
      res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
      fs.createReadStream(full).pipe(res);
    });
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolve({ server, baseUrl: `http://127.0.0.1:${port}` });
    });
  });
}

async function main() {
  const browser = await playwright.chromium.launch();
  try {
    // 1. Render exact 16x16 and 32x32 favicon PNGs for concepts 1, 2, 3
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

    // 2. Capture real round5/web Today screen (left sidebar + top area) via ephemeral HTTP server
    const assetsDir = path.join(OUT_ROOT, 'assets');
    fs.mkdirSync(assetsDir, { recursive: true });
    const { server, baseUrl } = await startStaticServer(WEB_DIR);
    try {
      const webPage = await browser.newPage({
        viewport: { width: 1280, height: 760 },
        deviceScaleFactor: 2,
      });
      await webPage.goto(`${baseUrl}/index.html#/today`, { waitUntil: 'networkidle' });
      await webPage.waitForSelector('.sidebar__brand', { timeout: 5000 });
      await webPage.evaluate(async () => {
        if (document.fonts && document.fonts.ready) await document.fonts.ready;
        const brand = document.querySelector('.sidebar__brand');
        if (brand) {
          brand.innerHTML = '';
          brand.style.minHeight = '36px';
        }
      });
      await webPage.waitForTimeout(500);
      const rect = await webPage.evaluate(() => {
        const el = document.querySelector('.sidebar__brand');
        if (!el) return null;
        const r = el.getBoundingClientRect();
        return { x: r.x, y: r.y, width: r.width, height: r.height };
      });
      console.log('Sidebar brand rect on 1280x760:', JSON.stringify(rect));

      await webPage.screenshot({
        path: path.join(assetsDir, 'web-sidebar-bg.png'),
        clip: { x: 0, y: 0, width: 640, height: 420 },
      });
      await webPage.close();
      console.log('Captured real round5/web sidebar background.');
    } finally {
      server.close();
    }
  } finally {
    await browser.close();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
