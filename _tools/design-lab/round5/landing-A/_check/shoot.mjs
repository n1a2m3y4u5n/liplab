// LP-A 확인: 390·1440 에서 스크롤 10단계 찍기, 콘솔 오류, 가로 넘침, 휴대폰 긴 작업, 움직임 줄이기, 무작위 비교
// 실행: node _check/shoot.mjs   (round5 폴더를 127.0.0.1 임시 서버로 띄워 연다. 끝나면 서버를 닫는다)
import { createRequire } from 'node:module';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const { chromium } = require('D:/work/liplab-next/node_modules/playwright');

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');          // landing-A
const serveRoot = path.resolve(root, '..');      // round5
const shots = path.join(root, 'shots');
fs.mkdirSync(shots, { recursive: true });
const only = process.argv[2] || 'all';

const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.mjs': 'text/javascript', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.png': 'image/png', '.jpg': 'image/jpeg', '.json': 'application/json' };
const server = http.createServer((req, res) => {
  const u = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  const f = path.join(serveRoot, u);
  if (!f.startsWith(serveRoot) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const url = `http://127.0.0.1:${server.address().port}/landing-A/index.html`;
const out = { url, sizes: {} };
const browser = await chromium.launch();
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function open(w, h, opts = {}) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, isMobile: w < 500, hasTouch: w < 500, reducedMotion: opts.reduced ? 'reduce' : 'no-preference' });
  const page = await ctx.newPage();
  const errors = [];
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', e => errors.push(String(e)));
  page.on('requestfailed', r => errors.push('요청 실패 ' + r.url()));
  await page.goto(url, { waitUntil: 'load' });
  await page.evaluate(() => document.fonts.ready);
  await sleep(opts.wait ?? 2600);
  return { ctx, page, errors };
}

for (const [w, h, tag] of [[1440, 900, '1440'], [390, 844, '390']]) {
  if (only !== 'all' && only !== tag && only !== 'shots') continue;
  const r = { };
  const { ctx, page, errors } = await open(w, h);
  const max = await page.evaluate(() => document.documentElement.scrollHeight - innerHeight);
  r.scrollHeight = max + h;
  r.overflow = [];
  for (let i = 0; i < 10; i++) {
    const y = Math.round(max * i / 9);
    // 사람처럼 휠로 다가가 마지막 자리에서 멈춘다(스크롤 연동 장면이 그 자리 상태로 그려지게)
    await page.evaluate(y => window.scrollTo(0, y), y);
    await sleep(900);
    const ov = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }));
    if (ov.sw > ov.cw) r.overflow.push({ step: i, ...ov });
    await page.screenshot({ path: path.join(shots, `scroll-${tag}-${String(i).padStart(2, '0')}.png`) });
  }
  // 넓이 밖으로 나간 요소(장식 제외) 찾기
  r.offenders = await page.evaluate(() => {
    const W = document.documentElement.clientWidth, list = [];
    document.querySelectorAll('main *:not(svg *), footer *, header *').forEach(el => {
      if (el.closest('[aria-hidden="true"], .deco, .edge, .band, .rider, canvas')) return;
      const r = el.getBoundingClientRect();
      if (r.width && (r.right > W + 1 || r.left < -1)) list.push(el.tagName + '.' + el.className + ' ' + Math.round(r.left) + '→' + Math.round(r.right));
    });
    return list.slice(0, 12);
  });
  r.errors = errors;
  await ctx.close();
  out.sizes[tag] = r;
}

// 휴대폰 성능: CPU 4배 느리게, 휠로 끝까지 내리며 50ms 넘는 긴 작업 세기
if (only === 'all' || only === 'perf') {
  const { ctx, page, errors } = await open(390, 844);
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  await page.evaluate(() => { window.__lt = []; new PerformanceObserver(l => l.getEntries().forEach(e => window.__lt.push(Math.round(e.duration)))).observe({ type: 'longtask', buffered: false }); });
  const max = await page.evaluate(() => document.documentElement.scrollHeight - innerHeight);
  const t0 = Date.now();
  for (let y = 0; y < max; y += 120) { await page.evaluate(y => window.scrollTo(0, y), y); await sleep(32); }
  out.perf = { cpu: '4x', ms: Date.now() - t0, longtasks: await page.evaluate(() => window.__lt), errors };
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
  await ctx.close();
}

// 움직임 줄이기: 글이 숨지 않고, 기능은 네 화면이 차례로 쌓인다
if (only === 'all' || only === 'reduced') {
  out.reduced = {};
  for (const [w, h, tag] of [[1440, 900, '1440'], [390, 844, '390']]) {
    const { ctx, page, errors } = await open(w, h, { reduced: true, wait: 1200 });
    const res = await page.evaluate(() => {
      const hidden = [];
      document.querySelectorAll('main h1, main h2, main h3, main p, main li, main summary').forEach(el => {
        const cs = getComputedStyle(el); let o = 1, n = el;
        while (n && n !== document.body) { o *= parseFloat(getComputedStyle(n).opacity); n = n.parentElement; }
        if (o < 0.95 || cs.visibility === 'hidden') hidden.push(el.tagName + ' ' + el.textContent.trim().slice(0, 20));
      });
      return { pin: document.documentElement.classList.contains('pin'), hidden: hidden.slice(0, 10), hiddenCount: hidden.length };
    });
    const max = await page.evaluate(() => document.documentElement.scrollHeight - innerHeight);
    for (const [i, f] of [[0, 0], [1, 0.25], [2, 0.5], [3, 0.8]]) { await page.evaluate(y => window.scrollTo(0, y), Math.round(max * f)); await sleep(300); await page.screenshot({ path: path.join(shots, `reduced-${tag}-${i}.png`) }); }
    out.reduced[tag] = { ...res, errors };
    await ctx.close();
  }
}

// 예측 불가: 두 번 열어 스티커·등장 방식·띠 순서가 달라지는지
if (only === 'all' || only === 'random') {
  const snap = async () => {
    const { ctx, page } = await open(1440, 900, { wait: 800 });
    const s = await page.evaluate(() => ({
      stickers: [...document.querySelectorAll('.stk')].slice(0, 6).map(e => e.style.getPropertyValue('--x') + ',' + e.style.getPropertyValue('--y')).join(' '),
      ins: [...document.querySelectorAll('main > section')].map(s => s.dataset.in || '-').join(','),
      band: document.querySelector('[data-band] span')?.textContent,
      riders: [...document.querySelectorAll('.rider')].map(r => r.parentElement.id).join(',')
    }));
    await page.screenshot({ path: path.join(shots, `random-${Date.now() % 100000}.png`) });
    await ctx.close();
    return s;
  };
  const a = await snap(), b = await snap();
  out.random = { a, b, differs: JSON.stringify(a) !== JSON.stringify(b) };
}

await browser.close();
server.close();
fs.writeFileSync(path.join(shots, '_result.json'), JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
