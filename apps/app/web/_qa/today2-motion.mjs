// TODAY2 모션 확인: 오늘 탭을 처음 열 때 프레임 몇 장 + 움직이는 애니메이션 수(움직임 줄이기 켜면 0이어야 함).
// 사용: node web/_qa/today2-motion.mjs --base http://127.0.0.1:5197 [--out 폴더]
import fs from 'node:fs';
import { chromium } from 'playwright';
const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const BASE = arg('base', 'http://127.0.0.1:5197');
const OUT = arg('out', 'D:/work/liplab-app-builds/polish-shots/today2/motion');
fs.mkdirSync(OUT, { recursive: true });
const SESSION = { user: { id: 'qa', displayName: '윤수' }, session: { id: 's' }, csrfToken: 'x' };
function seed() {
  const DAY = 86400000; const now = Date.now();
  const cells = {}; for (const id of ['s1.distinguish', 's1.listen-only', 's1.speak', 's2.distinguish', 's2.lips', 's2.listen-only', 's2.speak', 's3.distinguish', 's3.lips']) cells[id] = { t: now - 3 * DAY, by: 'rule' };
  localStorage.setItem('liplab.curr.v1', JSON.stringify({ m6: 1, cells, rounds: [] }));
  const ev = [{ t: now - DAY, kind: 'listen', pid: 'L3-4', item: '소리', ok: false, pair: ['ㅅ', 'ㅈ'], chosen: '조리', n: 2 }, { t: now - 60000, kind: 'listen', pid: 'L3-4', item: '사과', ok: true, n: 2 }];
  localStorage.setItem('liplab.r5.learn.v1', JSON.stringify({ v: 1, events: ev, sessions: [], attempts: [] }));
}
const browser = await chromium.launch({ args: ['--mute-audio'] });
for (const reduce of [false, true]) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'ko-KR', reducedMotion: reduce ? 'reduce' : 'no-preference' });
  await ctx.addInitScript(seed);
  await ctx.route('**/api/**', (r) => (/\/auth\/(session|demo)/.test(r.request().url()) ? r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(SESSION) }) : r.fulfill({ status: 404, contentType: 'application/json', body: '{}' })));
  const page = await ctx.newPage();
  await page.goto(`${BASE}/?nol=1#/today`);
  await page.waitForSelector('.nt2-row');
  const counts = [];
  for (const ms of [0, 150, 350, 700]) {
    if (ms) await page.waitForTimeout(ms - (counts.at(-1)?.ms || 0));
    const n = await page.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running' && a.effect?.target?.closest?.('.nt2')).length);
    counts.push({ ms, n });
    if (!reduce) await page.screenshot({ path: `${OUT}/today-${ms}ms.png`, clip: { x: 0, y: 0, width: 390, height: 760 } });
  }
  console.log(reduce ? '움직임 줄이기' : '보통', counts.map((c) => `${c.ms}ms:${c.n}`).join(' '));
  await ctx.close();
}
await browser.close();
