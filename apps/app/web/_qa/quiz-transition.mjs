// QA: 입 모양 퀴즈·랭킹전에서 문제가 바뀔 때 3D 얼굴의 재생이 문제와 맞는지 매 프레임 기록해 검사한다(영상도 남김).
// 전환 화면은 screens/nd-step.js(.nd-step, 12-15). 덮는 중 = .nd-step.is-on 이고 아직 걷히기(is-out) 전
// 규칙: (1) 얼굴이 재생 중일 때 재생하는 말 == 지금 문제의 말  (2) 전환 카드가 덮는 동안은 재생하지 않음  (3) 카드가 덮는 동안 남은 시간이 줄지 않음
//       (4) 카드가 걷힌 뒤 새 재생이 처음(0.3초 안)부터  (5) 문제 번호가 1씩 늘고 카드가 450ms 이상 보임  (6) 재생 시작 전에 이전 문제 말을 재생하지 않음
// 사용: node web/_qa/quiz-transition.mjs [--base 주소] [--route 경로] [--mode fast|normal] [--slow] [--reduce] [--n 12] [--out 폴더]
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const BASE = arg('base', 'http://127.0.0.1:4173'); const ROUTE = arg('route', '/rank/play'); const MODE = arg('mode', 'fast'); const N = Number(arg('n', '12')); const OUT = arg('out', '');
const SLOW = process.argv.includes('--slow'); const REDUCE = process.argv.includes('--reduce');
const SESSION = { user: { id: 'q', displayName: '나', email: 'q@example.test', emailVerified: true, providers: ['naver'] }, session: { id: 's' }, csrfToken: 'x' };
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--mute-audio', '--autoplay-policy=no-user-gesture-required'] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'ko-KR', reducedMotion: REDUCE ? 'reduce' : 'no-preference', ...(OUT ? { recordVideo: { dir: OUT, size: { width: 390, height: 844 } } } : {}) });
await ctx.addInitScript(() => { const S = window.SpeechRecognition || window.webkitSpeechRecognition; if (S) S.available = async () => 'unavailable'; });
await ctx.addInitScript(() => {
  window.__qa = { log: [], cards: [] };
  // 카드가 켜지고 꺼지는 순간을 직접 기록(프레임이 느려도 보인 시간이 정확하다)
  new MutationObserver(() => { { const el = document.querySelector('.nd-step') || document.body; const on = !!document.querySelector('.nd-step.is-on:not(.is-out)'); const L = window.__qa.cards; if (!L.length || L[L.length - 1].on !== on) L.push({ on, ts: Math.round(performance.now()), n: Number(document.querySelector('.npl-play')?.dataset.qaN || 0), word: document.querySelector('.npl-play')?.dataset.qaWord ?? '', sec: document.querySelector('[data-sec]')?.textContent ?? '', label: on ? el.textContent.trim() : '' }); } }).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] });
  const tick = () => {
    const root = document.querySelector('.npl-play'); const pose = window.__ll3d?.pose; const card = document.querySelector('.nd-step.is-on:not(.is-out)');
    window.__qa.log.push({ ts: Math.round(performance.now()), n: root ? Number(root.dataset.qaN) : 0, word: root?.dataset.qaWord ?? '', text: pose?.text ?? null, seq: pose?.seq ?? null, playing: !!pose?.playing, t: pose?.t ?? null,
      card: !!card, sec: document.querySelector('[data-sec]')?.textContent ?? '', cardTxt: card?.textContent?.trim() ?? '' });
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
});
await ctx.route('**/api/**', (r) => (/\/auth\/(session|demo)/.test(r.request().url()) ? r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(SESSION) }) : r.fulfill({ status: 404, contentType: 'application/json', body: '{}' })));
const page = await ctx.newPage();
// 느린 망 흉내: 앱 번들은 그대로 받고 3D 얼굴 모델(/dev-model)만 6초 늦게 준다 → 문제를 풀어 가는 도중에 얼굴이 늦게 뜬다
if (SLOW) await ctx.route('**/dev-model/**', async (r) => { await new Promise((res) => setTimeout(res, 6000)); await r.continue().catch(() => {}); });
await page.goto(`${BASE}/?nol=1&clean=1&qa=1&k=${Math.random().toString(36).slice(2, 6)}#${ROUTE}`, { waitUntil: 'load' });
if (/quiz/.test(ROUTE)) { await page.locator('#gq-start').click({ timeout: 8000 }).catch(() => {}); }
await page.waitForSelector('.npl-play', { timeout: 15000 }).catch(() => {});
// 3D 가 뜰 때까지(느린 망이면 오래 걸림). 안 뜨면 재생 검사는 못 한다
if (!SLOW) await page.waitForFunction(() => window.__ll3d?.pose, null, { timeout: 20000 }).catch(() => {}); // 느린 망 모드는 얼굴이 뜨기 전부터 답을 누른다
const sleep = (ms) => page.waitForTimeout(ms);
const gap = MODE === 'fast' ? 200 : 1500;
for (let i = 0; i < N; i++) {
  const tile = page.locator('#npl-opts .n-answer:not(:disabled)').first();
  if (await tile.count()) await tile.click({ timeout: 1500, force: true }).catch(() => {});
  await sleep(gap);
  await page.keyboard.press('Enter'); // 바로 다음 문제로(정답 확인을 건너뜀)
  await sleep(gap);
  if (MODE === 'fast') { await page.keyboard.press('1'); await sleep(gap); await page.keyboard.press('Enter'); await sleep(gap); } // 카드가 덮는 중에 눌러도 무시돼야 함
}
await sleep(1500);
const log = await page.evaluate(() => window.__qa.log); const cards = await page.evaluate(() => window.__qa.cards); const plays = await page.evaluate(() => window.__ll3d?.plays ?? []);
await ctx.close(); await browser.close();
// ───── 검사
const fails = []; const note = (m) => { if (fails.length < 14) fails.push(m); };
const have3d = log.some((x) => x.text !== null);
if (!have3d && !SLOW) { console.log('3D 얼굴이 뜨지 않아 재생 검사를 못 했어요(pose 없음)'); process.exit(2); }
let bad1 = 0; let bad2 = 0;
for (const x of log) {
  if (x.playing && x.text !== x.word) { bad1++; if (bad1 <= 3) note(`(1) 재생 중인 말 '${x.text}' 이 문제 ${x.n} 의 말 '${x.word}' 과 다름 @${x.ts}ms`); }
  if (x.card && x.playing) { bad2++; if (bad2 <= 2) note(`(2) 전환 카드가 덮는 동안 얼굴이 재생 중 @${x.ts}ms (문제 ${x.n})`); }
}
// 카드 구간: 켜짐→꺼짐 쌍
const spans = [];
for (let i = 0; i < cards.length; i++) if (cards[i].on) { const off = cards[i + 1]; if (off && !off.on) spans.push({ start: cards[i].ts, end: off.ts, n: cards[i].n, secA: cards[i].sec, secB: off.sec, label: cards[i].label }); }
const nums = [];
for (const s of spans) {
  if (s.secA !== s.secB) note(`(3) 카드가 덮는 동안 남은 시간이 줄었어요 ${s.secA}→${s.secB} (문제 ${s.n})`);
  if (s.end - s.start < 450) note(`(5) 전환 카드가 ${s.end - s.start}ms 동안만 보였어요 (문제 ${s.n}) — 500ms 이상이어야 해요`);
  nums.push(s.n);
  // (4) 카드가 걷힌 직후(0.4초 안) 이 문제의 말로 새 재생이 시작됐는지, 카드가 덮는 동안은 재생이 시작되지 않았는지
  const word = cards.find((c) => c.ts === s.start)?.word ?? '';
  const during = plays.filter((x) => x.ts > s.start + 5 && x.ts < s.end - 5);
  if (during.length) note(`(2) 카드가 덮는 동안(문제 ${s.n}) 재생이 시작됨 '${during[0].text}'`);
  const st = plays.find((x) => x.ts >= s.end - 5 && x.ts <= s.end + 400);
  const faceUp = log.some((x) => x.text !== null && x.ts < s.start); // 이 카드 전에 얼굴이 이미 떠 있었을 때만 재생 시작을 요구한다
  if (!st) { if (faceUp) note(`(4) 카드가 걷힌 뒤 문제 ${s.n} 의 재생이 시작되지 않았어요`); }
  else if (st.text !== word) note(`(4) 문제 ${s.n} 재생 말 '${st.text}' 이 문제의 말 '${word}' 과 다름`);
}
for (let i = 1; i < nums.length; i++) if (nums[i] !== nums[i - 1] + 1) note(`(5) 문제 번호가 ${nums[i - 1]} 다음에 ${nums[i]} (1씩 늘어야 함)`);
// (7) 재생이 시작된 순간의 말이 그때 화면에 있던 문제의 말인지(늦게 뜬 얼굴이 이전 문제를 재생하지 않는지)
const bad7 = plays.filter((x) => { const near = log.filter((l) => Math.abs(l.ts - x.ts) <= 400 && l.word); return near.length && !near.some((l) => l.word === x.text); });
if (bad7.length) note(`(7) 재생 시작 ${bad7.length}번이 그때 문제의 말과 다름 (예: '${bad7[0].text}' @${bad7[0].ts}ms)`);
const maxCard = Math.max(0, ...spans.map((s) => s.end - s.start));
const labels = spans.map((s) => s.label).slice(0, 3).join(' / ');
console.log(`모드 ${MODE}${SLOW ? ' · 3G 흉내' : ''}${REDUCE ? ' · 움직임 줄이기' : ''}: 프레임 ${log.length}개, 전환 카드 ${spans.length}번(예: ${labels}), 재생 중 말 어긋남 ${bad1}, 카드 중 재생 ${bad2}, 재생 시작 ${plays.length}번, 카드 가장 길게 ${maxCard}ms`);
for (const f of fails) console.log('  어긋남:', f);
process.exit(fails.length || !spans.length ? 1 : 0);
