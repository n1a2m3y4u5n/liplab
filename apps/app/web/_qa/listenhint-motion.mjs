// QA(LISTENHINT 모션): 듣기 힌트 흐름의 움직임이 실제로 걸리는지(getAnimations)와 짧은 프레임 캡처, 움직임 줄이기면 꺼지는지.
// 사용: node web/_qa/listenhint-motion.mjs [--base http://127.0.0.1:5197] [--out 폴더]
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const BASE = arg('base', 'http://127.0.0.1:5197'); const OUT = arg('out', 'listenhint-motion');
fs.mkdirSync(OUT, { recursive: true });
const STAGES = JSON.parse(fs.readFileSync(new URL('../data/listen-stages.json', import.meta.url), 'utf8'));
const ANSWER = STAGES.pairs.find((p) => p.id === 'L3-1').items[0].answer;
const SESSION = { user: { id: 'q', displayName: '나' }, session: { id: 's' }, csrfToken: 'x' };
const browser = await chromium.launch({ args: ['--mute-audio', '--autoplay-policy=no-user-gesture-required'] });
// 그 영역(가상 요소 ::before 포함)에 걸린 움직임 이름
const names = (page, sel) => page.evaluate((s) => document.getAnimations().filter((a) => { const t = a.effect?.target; return t && [...document.querySelectorAll(s)].some((el) => el === t || el.contains(t)); }).map((a) => a.animationName || '').filter((n) => n.startsWith('lq-') || n.startsWith('mo-grow')), sel);
const out = {};
for (const reduce of [false, true]) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'ko-KR', reducedMotion: reduce ? 'reduce' : 'no-preference', deviceScaleFactor: 2 });
  await ctx.route('**/api/**', (r) => (/\/auth\/(session|demo)/.test(r.request().url()) ? r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(SESSION) }) : r.fulfill({ status: 404, body: '{}' })));
  await ctx.route('**/dev-model/**', (r) => r.fulfill({ status: 404, body: '' }));
  const page = await ctx.newPage();
  await page.goto(`${BASE}/?nol=1&clean=1#/practice/listen?pair=L3-1`, { waitUntil: 'load' }); await page.waitForTimeout(1500);
  const tag = reduce ? 'rm' : 'on';
  const r = {};
  await page.locator(`#lq-answers .n-answer:not([data-answer="${ANSWER}"])`).click();
  await page.waitForTimeout(60); r.wrong = await names(page, '#lq-answers'); await page.screenshot({ path: path.join(OUT, `${tag}-wrong-60ms.png`) });
  await page.locator('[data-lq-hint]').click();
  await page.waitForTimeout(80); r.hint = [...await names(page, '#lq-answers'), ...await names(page, '.lq-steps'), ...await names(page, '#lq-face')];
  await page.screenshot({ path: path.join(OUT, `${tag}-hint-80ms.png`) });
  await page.waitForTimeout(500); await page.screenshot({ path: path.join(OUT, `${tag}-hint-580ms.png`) });
  r.dimOpacity = await page.evaluate(() => getComputedStyle(document.querySelector('.n-answer.is-dim')).opacity);
  await page.locator(`#lq-answers .n-answer[data-answer="${ANSWER}"]`).click();
  await page.waitForTimeout(40); r.right = await names(page, '#lq-answers');
  await page.locator('[data-lq-retest]').click();
  await page.waitForTimeout(60); r.retest = [...await names(page, '#lq-player'), ...await names(page, '.lq-steps')];
  await page.waitForTimeout(280); // ③은 250ms 뒤 저절로 들려준다(재생 중 물결 출렁)
  r.playBtn = await page.evaluate(() => document.querySelector('#lq-player .n-round')?.className);
  r.playing = await names(page, '#lq-player');
  await page.screenshot({ path: path.join(OUT, `${tag}-retest-playing.png`) });
  out[tag] = r;
  await ctx.close();
}
await browser.close();
console.log(JSON.stringify(out, null, 1));
const want = ['lq-wrong', 'lq-dim', 'mo-grow-x', 'lq-draw', 'lq-in', 'lq-pop', 'lq-swell'];
const seen = new Set(Object.values(out.on).flat());
const miss = want.filter((n) => !seen.has(n));
const leak = Object.entries(out.rm).filter(([k]) => k !== 'dimOpacity' && k !== 'playBtn').flatMap(([, v]) => v).filter((n) => typeof n === 'string' && n);
console.log('빠진 움직임:', miss.length ? miss.join(',') : '없음', '| 움직임 줄이기에서 남은 것:', leak.length ? leak.join(',') : '없음');
if (miss.length || leak.length) process.exitCode = 1;
