// QA: 말하기 3·4단계를 '가짜 마이크에 소리 파일을 넣어' 끝까지 해 본다(판정 → 결과 → 기록 → 단계 상태)
// 사용: node web/_qa/speak-drill-e2e.mjs --rhythm 박자.wav --vowel 모음.wav [--base http://127.0.0.1:5191] [--out 폴더]
// 박자.wav: 1초 쉼 + 0.4초 '아' + 0.45초 쉼 + 0.4초 '아' + 쉼(첫 패턴 '짧게·짧게'가 맞음이어야 함). 모음.wav: 6초 이어지는 '아'
import path from 'node:path';
import fs from 'node:fs';
import { chromium } from 'playwright';

const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const BASE = arg('base', 'http://127.0.0.1:5191'); const OUT = arg('out', 'D:/work/liplab-data/shots/builda');
fs.mkdirSync(OUT, { recursive: true });
const SESSION = { user: { id: 'qa', displayName: '윤수', email: 'qa@example.test', emailVerified: true, providers: ['naver'] }, session: { id: 's' }, csrfToken: 'x' };
const fails = []; const ok = (c, m) => { console.log(`${c ? 'ok  ' : 'FAIL'} ${m}`); if (!c) fails.push(m); };

async function open(wav) {
  const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--mute-audio', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-audio-capture=${wav}%noloop`] });
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'ko-KR', hasTouch: true, permissions: ['microphone'] });
  await ctx.addInitScript(() => { const S = window.SpeechRecognition || window.webkitSpeechRecognition; if (S) S.available = async () => 'unavailable'; });
  await ctx.route('**/api/**', (r) => {
    const j = (o, st = 200) => r.fulfill({ status: st, contentType: 'application/json', body: JSON.stringify(o) });
    if (/\/auth\/(session|demo)/.test(r.request().url())) return j(SESSION);
    return r.request().method() === 'GET' ? j({ detail: 'none' }, 404) : j({ ok: true });
  });
  const page = await ctx.newPage(); const logs = [];
  page.on('pageerror', (e) => logs.push(String(e).slice(0, 200)));
  page.on('console', (m) => { if (m.type() === 'error' && !/vibrate|Failed to load resource/.test(m.text())) logs.push(m.text().slice(0, 160)); });
  return { browser, page, logs };
}
const store = (page) => page.evaluate(() => ({
  learn: JSON.parse(localStorage.getItem('liplab.r5.learn.v1') || '{}'),
  curr: JSON.parse(localStorage.getItem('liplab.curr.v1') || '{}'),
  k: JSON.parse(localStorage.getItem('liplab.vowel.k') || 'null'),
}));

/* ───── 길이와 박자 ───── */
{
  const { browser, page, logs } = await open(arg('rhythm'));
  await page.goto(`${BASE}/?nol=1&clean=1#/practice/speak/rhythm`, { waitUntil: 'load' });
  await page.waitForTimeout(800);
  ok(await page.locator('#nrhy-bars').getAttribute('aria-label') === '짧게·짧게', '첫 패턴은 짧게·짧게');
  await page.click('#nrhy-start');
  await page.waitForSelector('.nrhy-res', { timeout: 9000 }).catch(() => {});
  await page.screenshot({ path: path.join(OUT, 'e2e-rhythm-mic.png') });
  const word = await page.locator('.nrhy-res strong').textContent().catch(() => '');
  ok(word === '맞음', `마이크 소리 0.4초·0.4초 → '${word}'(맞음이어야)`);
  ok(await page.locator('.nrhy-bar.is-ok .nrhy-bar__tag', { hasText: '맞음' }).count() === 2, '두 막대 위에 맞음 표시');
  // 2번째: 단추로 짧게·길게(또는 길게·짧게)
  await page.click('#nrhy-next'); await page.waitForTimeout(300);
  const name2 = await page.locator('#nrhy-bars').getAttribute('aria-label');
  await page.click('#nrhy-hand'); await page.waitForTimeout(200);
  const box = await page.locator('#nrhy-hold').boundingBox();
  for (const ms of name2.split('·').map((w) => (w === '길게' ? 1200 : 400))) {
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2); await page.mouse.down(); await page.waitForTimeout(ms); await page.mouse.up(); await page.waitForTimeout(400);
  }
  await page.waitForSelector('.nrhy-res', { timeout: 4000 }).catch(() => {});
  const word2 = await page.locator('.nrhy-res strong').textContent().catch(() => '');
  ok(word2 === '맞음', `단추로 ${name2} → '${word2}'`);
  // 나머지 셋: 단추 모드가 이어지므로 '다 했어요'(아무것도 안 누름 → 소리 수가 달랐어요) 뒤 다음
  for (let i = 0; i < 3; i += 1) { await page.click('#nrhy-next'); await page.waitForTimeout(250); await page.click('#nrhy-stop'); await page.waitForTimeout(250); }
  await page.click('#nrhy-next'); await page.waitForTimeout(300);
  await page.waitForSelector('.nrhy-done', { timeout: 3000 }).catch(() => {});
  await page.screenshot({ path: path.join(OUT, 'e2e-rhythm-done.png') });
  ok(await page.locator('.nrhy-done').count() === 1, '다섯 패턴 뒤 결과 화면');
  const s = await store(page);
  const at = (s.learn.attempts || []).filter((a) => a.step === '길이와 박자');
  ok(at.length === 5 && at.every((a) => a.kind === 'speak'), `문항 기록 5개(말하기 · 길이와 박자): ${at.length}`);
  ok(at.filter((a) => a.ok).length === 2 && at[4].heard === '소리 수가 달랐어요', '맞음 2 · 안 낸 패턴은 소리 수가 달랐어요');
  ok((s.learn.sessions || []).some((x) => x.kind === 'speak' && x.count === 5), '회차 기록(sessions) 1개');
  ok((s.curr.rounds || []).some((r) => r.k === 'speak' && r.s === 3 && r.n === 5 && r.ok === 2), '커리큘럼 판 기록(말하기 3단계)');
  await page.goto(`${BASE}/?nol=1&clean=1#/records`, { waitUntil: 'load' }); await page.waitForTimeout(1500);
  const rec = await page.locator('body').innerText();
  ok(/박자 5개를 해 봤어요/.test(rec), '기록 탭에 회차(박자 5개를 해 봤어요)');
  await page.screenshot({ path: path.join(OUT, 'e2e-records.png'), fullPage: false });
  // 둘째 판(한 번 더 하기): 단추 모드로 다섯 패턴을 '다 했어요' → 끝 → 단계가 익숙해요(2판)
  await page.goto(`${BASE}/?nol=1&clean=1#/practice/speak/rhythm`, { waitUntil: 'load' }); await page.waitForTimeout(700);
  ok(await page.locator('#nrhy-bars').getAttribute('aria-label') !== '짧게·짧게', '둘째 판은 패턴이 바뀐다');
  await page.click('#nrhy-hand'); await page.waitForTimeout(200);
  for (let i = 0; i < 5; i += 1) { await page.click('#nrhy-stop'); await page.waitForTimeout(250); await page.click('#nrhy-next'); await page.waitForTimeout(250); }
  await page.waitForSelector('.nrhy-done', { timeout: 3000 }).catch(() => {});
  await page.goto(`${BASE}/?nol=1&clean=1#/practice?t=speak`, { waitUntil: 'load' }); await page.waitForTimeout(1500);
  const pr = await page.locator('body').innerText();
  ok(!/곧 열려요/.test(pr), '말하기 사다리에 곧 열려요 없음');
  ok(await page.locator('.ncu-row.is-passed', { hasText: '길이와 박자' }).count() === 1, '길이와 박자 단계: 익숙해요(2판)');
  await page.locator('.ncu-row__btn', { hasText: '모음 만들기' }).click(); await page.waitForTimeout(400);
  const go = page.locator('.ncu-detail a, .ncu-detail .n-btn').first();
  ok((await go.getAttribute('href') || '').includes('/practice/speak/vowel'), `모음 만들기 단계 카드 → 바로 과제(${await go.getAttribute('href')} · ${(await go.textContent()).trim()})`);
  await page.screenshot({ path: path.join(OUT, 'e2e-practice-speak.png'), fullPage: true });
  ok(!logs.length, `콘솔 오류 0 (${logs.join(' | ')})`);
  await browser.close();
}

/* ───── 모음 만들기 ───── */
{
  const { browser, page, logs } = await open(arg('vowel'));
  await page.goto(`${BASE}/?nol=1&clean=1#/practice/speak/vowel`, { waitUntil: 'load' });
  await page.waitForTimeout(1500);
  ok(await page.locator('#nvow-cal').count() === 1, '처음엔 목소리 맞추기');
  await page.click('#nvow-cal');
  await page.waitForSelector('#nvow-start', { timeout: 8000 }).catch(() => {});
  const s0 = await store(page);
  ok(!!s0.k, `'아'로 맞춘 배율 저장: ${JSON.stringify(s0.k)}`);
  await page.click('#nvow-start').catch(() => {});
  await page.waitForSelector('.nrhy-res', { timeout: 6000 }).catch(() => {});
  await page.screenshot({ path: path.join(OUT, 'e2e-vowel-mic.png') });
  const w = await page.locator('.nrhy-res strong').textContent().catch(() => '');
  ok(w === '머물렀어요', `'아' 소리로 ㅏ 칸 → '${w}'`);
  // 나머지 다섯: 시작 → 그만하기(다시 해 봐요) → 다음
  await page.click('#nvow-next'); await page.waitForTimeout(300);
  for (let i = 0; i < 5; i += 1) { await page.click('#nvow-start'); await page.waitForTimeout(400); await page.click('#nvow-stop'); await page.waitForTimeout(250); await page.click('#nvow-next'); await page.waitForTimeout(300); }
  await page.waitForSelector('.nrhy-done', { timeout: 3000 }).catch(() => {});
  const s = await store(page);
  ok((s.learn.attempts || []).filter((a) => a.step === '모음 만들기').length === 6, '문항 기록 6개(말하기 · 모음 만들기)');
  await page.screenshot({ path: path.join(OUT, 'e2e-vowel-done.png') });
  ok((s.curr.rounds || []).some((r) => r.k === 'speak' && r.s === 4), '커리큘럼 판 기록(말하기 4단계)');
  ok(!logs.length, `콘솔 오류 0 (${logs.join(' | ')})`);
  await browser.close();
}
console.log(fails.length ? `\n실패 ${fails.length}` : '\n모두 통과');
process.exit(fails.length ? 1 : 0);
