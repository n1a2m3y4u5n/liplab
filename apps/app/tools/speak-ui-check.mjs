// 말하기 화면 시험(가짜 서버·가짜 마이크): 채점기가 점수를 못 낼 때 화면이 이유를 '남기는지', 잠시 바쁜 상태는 다시 묻는지.
//   앱 폴더를 정적 서버로 띄운 뒤(예: python -m http.server 5391 --directory apps/app/web)
//   PLAYWRIGHT_DIR=<playwright 가 든 node_modules> node apps/app/tools/speak-ui-check.mjs http://127.0.0.1:5391 <마이크용 wav> <스크린샷 폴더>
//   (5173·5175 같은 포트에는 다른 개발 서버가 떠 있을 수 있다. 화면에 [vite] 로그가 보이면 다른 서버를 보고 있는 것)
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const { chromium } = await import(process.env.PLAYWRIGHT_DIR ? pathToFileURL(path.join(process.env.PLAYWRIGHT_DIR, 'playwright/index.mjs')).href : 'playwright');

const [, , base, wav, outDir] = process.argv;
const json = (o, status = 200) => ({ status, contentType: 'application/json', body: JSON.stringify(o) });
const SCORED = { durationMs: 3000, peakDbfs: -6, activeLevelDbfs: -20, activeRatio: 0.4, clipped: false, scorer: { status: 'scored', band: 'high', abstain: null, quality: {}, recheck: [] }, referenceOnly: true };
const ABSTAIN = (why) => ({ durationMs: 3000, peakDbfs: -6, activeLevelDbfs: -20, activeRatio: 0.4, clipped: false, scorer: { status: 'abstain', band: null, abstain: why, quality: {}, recheck: [] }, referenceOnly: true });

const browser = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', `--use-file-for-fake-audio-capture=${wav}`] });
let failed = 0;
const check = (name, ok, extra = '') => { if (!ok) failed += 1; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name} ${extra}`); };

async function run(name, replies, { w = 390, h = 844, wait = 3000, shot = '' } = {}) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, locale: 'ko-KR', permissions: ['microphone'], reducedMotion: 'reduce' });
  const page = await ctx.newPage();
  let calls = 0;
  await page.route('**/api/v1/auth/session', (r) => r.fulfill(json({ user: { id: 'u1', kind: 'self', email: 'a@example.com', status: 'active', displayName: '나', hasPassword: true, emailVerified: true, providers: [] }, session: { id: 's1', client: 'web' }, csrfToken: 'x' })));
  await page.route('**/api/v1/auth/providers', (r) => r.fulfill(json({ providers: [] })));
  await page.route('**/api/v1/learners', (r) => r.fulfill(json([{ id: '11111111-1111-1111-1111-111111111111', kind: 'self', displayName: '나' }])));
  await page.route('**/api/v1/notices*', (r) => r.fulfill(json({ items: [] })));
  await page.route('**/speaking/check*', (r) => { const rep = replies[Math.min(calls, replies.length - 1)]; calls += 1; r.fulfill(rep.body ? json(rep.body, rep.status || 200) : { status: rep.status, contentType: 'application/json', body: '{}' }); });
  await page.goto(`${base}/index.html#/practice/speak`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#nspk-start', { timeout: 15000 });
  await page.click('#nspk-start');
  await page.waitForTimeout(3500);
  await page.click('#nspk-stop');
  await page.waitForTimeout(wait);
  const text = (await page.locator('#nspk-score').innerText().catch(() => '')).replace(/\s+/g, ' ');
  if (shot) await page.screenshot({ path: `${outDir}/${shot}.png` });
  await page.waitForTimeout(6500); // the toast is long gone by now
  const later = (await page.locator('#nspk-score').innerText().catch(() => '')).replace(/\s+/g, ' ');
  const out = { text, later, calls };
  await ctx.close();
  return out;
}

let r = await run('mismatch', [{ body: ABSTAIN('mismatch') }], { shot: 'speak-abstain-390' });
check('mismatch: reason stays in the score area', r.later.includes('참고 점수를 못 냈어요') && r.later.includes('다시 말해 볼까요'), JSON.stringify(r.later));
check('mismatch: asked the scorer once', r.calls === 1, String(r.calls));
r = await run('mismatch wide', [{ body: ABSTAIN('low_snr') }], { w: 1440, h: 900, shot: 'speak-abstain-1440' });
check('low_snr: persistent at 1440', r.later.includes('주변 소리가 커서'), JSON.stringify(r.later));
r = await run('warming up then scored', [{ body: ABSTAIN('unavailable') }, { body: SCORED }], { wait: 8000 });
check('unavailable then scored: retried and shows the band', r.later.includes('아주 가까워요') && r.calls === 2, JSON.stringify(r) );
r = await run('server 503 forever', [{ status: 503 }], { wait: 14000 });
check('503: retried twice, then a persistent note', r.calls === 3 && r.later.includes('참고 점수를 못 냈어요'), JSON.stringify(r));
await browser.close();
console.log(failed ? `${failed} failed` : 'all passed');
process.exit(failed ? 1 : 0);
