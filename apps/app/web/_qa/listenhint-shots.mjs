// QA(작업 LISTENHINT, 12-17): 듣기 문제 '① 소리만 → ② 입 모양 힌트 → ③ 소리만 다시' 흐름을 폰 390·PC 1440 으로 찍고,
// 기록(learn-store)에 firstTry·hintUsed·retest 가 남는지, 콘솔 오류가 없는지 본다.
// 사용: node web/_qa/listenhint-shots.mjs [--base http://127.0.0.1:5197] [--out 폴더] [--glb D:/work/liplab-dev-assets/mh-glb] [--no3d]
//   --glb: /dev-model/* 을 이 폴더의 파일로 준다(데모 서버 없이 3D 얼굴). --no3d: 얼굴 파일을 막아 '불러오지 못했어요' 화면을 찍는다
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const BASE = arg('base', 'http://127.0.0.1:5197'); const OUT = arg('out', 'listenhint-shots');
const GLB = arg('glb', 'D:/work/liplab-dev-assets/mh-glb'); const NO3D = process.argv.includes('--no3d');
fs.mkdirSync(OUT, { recursive: true });
const SESSION = { user: { id: 'q', displayName: '나', email: 'q@example.test', emailVerified: true, providers: ['naver'] }, session: { id: 's' }, csrfToken: 'x' };
const browser = await chromium.launch({ args: ['--mute-audio', '--autoplay-policy=no-user-gesture-required', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const errors = []; const fails = [];
const must = (ok, msg) => { if (!ok) fails.push(msg); };

async function open(w, h) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, locale: 'ko-KR', deviceScaleFactor: w < 600 ? 2 : 1 });
  await ctx.route('**/api/**', (r) => (/\/auth\/(session|demo)/.test(r.request().url()) ? r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(SESSION) }) : r.fulfill({ status: 404, contentType: 'application/json', body: '{}' })));
  await ctx.route('**/dev-model/**', (r) => {
    if (NO3D) return r.fulfill({ status: 404, body: '' });
    const f = path.join(GLB, path.basename(new URL(r.request().url()).pathname));
    return fs.existsSync(f) ? r.fulfill({ status: 200, contentType: 'model/gltf-binary', body: fs.readFileSync(f) }) : r.fulfill({ status: 404, body: '' });
  });
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error' && !/status of 404|Failed to load resource|dev-tts|dev-sound|WebGL|GPU stall/.test(m.text())) errors.push(`[${w}] ${m.text().slice(0, 200)}`); });
  page.on('pageerror', (e) => errors.push(`[${w}] pageerror ${String(e).slice(0, 200)}`));
  return { ctx, page };
}
const shot = (page, name) => page.screenshot({ path: path.join(OUT, `${name}.png`) });
// 정답은 화면에 없으니 짝 데이터로: i번째 문제 = pair.items[i % 길이]
const STAGES = JSON.parse(fs.readFileSync(new URL('../data/listen-stages.json', import.meta.url), 'utf8'));
const PAIR = STAGES.pairs.find((p) => p.id === 'L3-1');
const answerOf = async (page) => { const n = Number(await page.evaluate(() => document.querySelector('#lq-progress')?.getAttribute('aria-valuenow'))) || 1; return PAIR.items[(n - 1) % PAIR.items.length].answer; };
const tile = (page, val, not = false) => page.locator(`#lq-answers .n-answer${not ? `:not([data-answer="${val}"])` : `[data-answer="${val}"]`}`).first();
const stepNow = (page) => page.evaluate(() => document.querySelector('.lq-steps')?.dataset.step);

for (const [w, h, tag] of [[390, 844, 'phone'], [1440, 900, 'pc']]) {
  const { ctx, page } = await open(w, h);
  await page.goto(`${BASE}/?nol=1&clean=1#/practice/listen?pair=L3-1`, { waitUntil: 'load' });
  await page.waitForTimeout(1500);
  await shot(page, `${tag}-a0-start`);
  // ① 소리만: 일부러 틀린다
  let ans = await answerOf(page);
  await tile(page, ans, true).click();
  await page.waitForTimeout(400);
  await shot(page, `${tag}-a-wrong`);
  must(await page.locator('[data-lq-hint]').count() === 1, `${tag}: 틀린 뒤 '입 모양 힌트 보기' 단추가 없다`);
  // ② 입 모양 힌트
  await page.locator('[data-lq-hint]').click();
  await page.waitForTimeout(NO3D ? 1500 : 6000);
  must(await stepNow(page) === 'hint', `${tag}: ② 단계로 안 갔다`);
  must(await page.locator('#lq-answers .n-answer.is-dim').count() === 1, `${tag}: ②에서 앞서 틀린 보기가 흐리지 않다`);
  await shot(page, `${tag}-b0-hint`);
  await tile(page, ans).click();
  await page.waitForTimeout(400);
  await shot(page, `${tag}-b-right`);
  must(await page.locator('[data-lq-retest]').count() === 1, `${tag}: ②에서 맞힌 뒤 '소리만으로 다시 듣기' 단추가 없다`);
  // ③ 소리만 다시
  await page.locator('[data-lq-retest]').click();
  await page.waitForTimeout(700);
  must(await stepNow(page) === 'retest', `${tag}: ③ 단계로 안 갔다`);
  await shot(page, `${tag}-c0-retest`);
  await tile(page, ans).click();
  await page.waitForTimeout(400);
  await shot(page, `${tag}-c-right`);
  must(/기록에 남겨요/.test(await page.locator('.lq-note').innerText().catch(() => '')), `${tag}: ③ 맞힘 안내가 없다`);
  // 기록 확인
  const rec = await page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('liplab.r5.learn.v1') || '{}');
    const a = (s.attempts || []).slice(-1)[0]; const ev = (s.events || []).slice(-2);
    return { a, ev };
  });
  must(rec.a?.firstTry === false && rec.a?.hintUsed === true && rec.a?.retest === true, `${tag}: 문항 기록 firstTry/hintUsed/retest 가 다르다 ${JSON.stringify(rec.a)}`);
  must(rec.ev[1]?.retest === true && rec.ev[1]?.of === rec.ev[0]?.t, `${tag}: 재시험 이벤트(retest·of)가 없다 ${JSON.stringify(rec.ev)}`);
  // 다음 문제 → ③에서 또 틀리는 길
  await page.locator('.lq-go').click();
  await page.waitForTimeout(1800);
  ans = await answerOf(page);
  await tile(page, ans, true).click(); await page.waitForTimeout(300);
  await page.locator('[data-lq-hint]').click(); await page.waitForTimeout(NO3D ? 800 : 3000);
  await tile(page, ans).click(); await page.waitForTimeout(300);
  await page.locator('[data-lq-retest]').click(); await page.waitForTimeout(500);
  await tile(page, ans, true).click(); await page.waitForTimeout(400);
  await shot(page, `${tag}-c-wrong`);
  must(await page.locator('#lq-answers .n-answer.is-reveal').count() === 1, `${tag}: ③에서 또 틀렸는데 정답 표시가 없다`);
  const rec2 = await page.evaluate(() => { const s = JSON.parse(localStorage.getItem('liplab.r5.learn.v1') || '{}'); return (s.attempts || []).slice(-1)[0]; });
  must(rec2?.retest === false && rec2?.hintUsed === true, `${tag}: ③ 틀림 기록이 retest:false 가 아니다 ${JSON.stringify(rec2)}`);
  await ctx.close();
}
await browser.close();
console.log(JSON.stringify({ out: OUT, no3d: NO3D, errors, fails }, null, 1));
if (errors.length || fails.length) process.exitCode = 1;
