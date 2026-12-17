// TODAY3: 오늘 탭 아래 시트(리그 한 줄·의견 보내기·공지 반 칸) 동작 확인.
// 열림(아래에서 올라옴 250ms) · 포커스 가두기(Tab 이 시트 밖으로 안 나감) · Esc · 바깥 누르기 · 뒤로 가기로 닫힘 · 닫으면 누른 단추로 포커스 복귀 ·
// 의견 칸이 시트로 옮겨졌다가 제자리로 돌아옴(적던 글 그대로) · 움직임 줄이기면 애니메이션 없음 · 내 계정 파란 점(문의 답).
// 사용: node web/_qa/today3-sheet.mjs [--base http://127.0.0.1:5297] [--out 폴더]
import fs from 'node:fs';
import { chromium } from 'playwright';

const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const BASE = arg('base', 'http://127.0.0.1:5297');
const OUT = arg('out', 'D:/work/liplab-app-builds/polish-shots/TODAY3/sheet');
fs.mkdirSync(OUT, { recursive: true });
const SESSION = { user: { id: 'qa', displayName: '윤수', email: 'qa@example.test', emailVerified: true, providers: ['naver'] }, session: { id: 's' }, csrfToken: 'x' };
const NOTICES = { items: [{ id: 'n1', number: 2, title: '새 단계 지도가 생겼어요', body: '내 길 지도에서 단계를 볼 수 있어요.', publishedAt: new Date(Date.now() - 3600e3).toISOString() }, { id: 'n2', number: 1, title: '립랩 베타를 시작해요', body: '고마워요.', publishedAt: new Date(Date.now() - 3 * 864e5).toISOString() }] };
const TICKETS = [{ id: 't1', status: 'answered', updatedAt: new Date().toISOString(), answeredAt: new Date().toISOString(), readAt: null }];

let fail = 0; const ok = (c, m) => { console.log(`${c ? '통과' : '실패'} ${m}`); if (!c) fail++; };
const browser = await chromium.launch({ args: ['--mute-audio'] });
async function open({ w, h, reduced = false }) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, locale: 'ko-KR', hasTouch: w < 1024, reducedMotion: reduced ? 'reduce' : 'no-preference' });
  await ctx.route('**/api/**', (route) => {
    const u = route.request().url(); const j = (o, s = 200) => route.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(o) });
    if (/\/auth\/(session|demo)/.test(u)) return j(SESSION);
    if (/\/notices/.test(u)) return j(NOTICES);
    if (/\/support\/tickets|\/tickets/.test(u) && route.request().method() === 'GET') return j(TICKETS);
    return route.request().method() === 'GET' ? j({ detail: 'none' }, 404) : j({ ok: true, id: 'f1' });
  });
  const page = await ctx.newPage();
  const errs = []; page.on('pageerror', (e) => errs.push(String(e).slice(0, 200)));
  await page.goto(`${BASE}/?nol=1#/today`, { waitUntil: 'load' });
  await page.waitForTimeout(1500);
  return { ctx, page, errs };
}
const overN = (page) => page.evaluate(() => document.querySelectorAll('#overlay-root .n-over').length);

// 1) 폰 390: 리그 한 줄 → 시트
{
  const { ctx, page, errs } = await open({ w: 390, h: 844 });
  const line = page.locator('.nt3-league');
  ok(await line.isVisible(), '폰: 리그 한 줄이 보인다');
  ok(!(await page.locator('.nt2-league').isVisible()), '폰: 큰 순위판은 숨김');
  ok(await page.locator('.nt2-tile').count() === 0, '문의하기 타일 없음');
  await line.click();
  await page.waitForTimeout(80);
  const mid = await page.evaluate(() => { const w = document.querySelector('.nt3-sheet'); return w ? new DOMMatrix(getComputedStyle(w).transform).m42 : null; });
  ok(mid !== null && mid > 0, `시트가 아래에서 올라오는 중(80ms에 translateY ${Math.round(mid)}px)`);
  await page.waitForTimeout(300);
  const end = await page.evaluate(() => { const w = document.querySelector('.nt3-sheet'); return { y: new DOMMatrix(getComputedStyle(w).transform).m42, rows: w.querySelectorAll('.nt-board__row').length, anim: getComputedStyle(w).animationDuration }; });
  ok(end.y === 0 && end.rows === 6, `시트 다 올라옴(translateY ${end.y}), 순위 ${end.rows}줄, 시간 ${end.anim}`);
  await page.screenshot({ path: `${OUT}/league-sheet-390.png` });
  // 포커스 가두기: Tab 여러 번 눌러도 시트 안
  let inside = true;
  for (let i = 0; i < 6; i++) { await page.keyboard.press('Tab'); inside = inside && await page.evaluate(() => !!document.activeElement.closest('.nt3-sheet')); }
  ok(inside, 'Tab 6번: 포커스가 시트 안에 머문다');
  await page.keyboard.press('Escape'); await page.waitForTimeout(250);
  ok(await overN(page) === 0, 'Esc 로 닫힘');
  ok(await page.evaluate(() => document.activeElement?.classList.contains('nt3-league')), '닫으면 리그 한 줄로 포커스가 돌아온다');
  // 바깥 누르기
  await line.click(); await page.waitForTimeout(320);
  await page.mouse.click(195, 10); await page.waitForTimeout(250);
  ok(await overN(page) === 0, '바깥(위쪽 어두운 곳) 눌러 닫힘');
  // 뒤로 가기(안드로이드 뒤로 키와 같은 길: back-key.js 가 위에 뜬 창을 먼저 닫는다)
  await page.evaluate(() => { location.hash = '#/practice'; }); await page.waitForTimeout(800);
  await page.evaluate(() => { location.hash = '#/today'; }); await page.waitForTimeout(1200);
  await page.locator('.nt3-league').click(); await page.waitForTimeout(320);
  const hash0 = await page.evaluate(() => location.hash);
  await page.goBack().catch(() => {}); await page.waitForTimeout(500);
  const after = await page.evaluate(() => ({ n: document.querySelectorAll('#overlay-root .n-over').length, hash: location.hash }));
  ok(after.n === 0 && after.hash.includes('today'), `브라우저 뒤로: 시트만 닫히고 오늘 탭에 머묾(주소 ${hash0} → ${after.hash})`);

  // 의견 보내기 반 칸 → 시트(의견 칸이 옮겨 옴) → 글 적고 닫기 → 제자리, 글 그대로
  if (!(await page.evaluate(() => location.hash)).includes('today')) { await page.goto(`${BASE}/?nol=1#/today`); await page.waitForTimeout(1200); }
  await page.locator('[data-sheet="feedback"]').click(); await page.waitForTimeout(320);
  const fb = await page.evaluate(() => ({ inSheet: !!document.querySelector('.nt3-sheet #fb-today'), focus: document.activeElement?.id, btn: !!document.querySelector('.nt3-sheet #fb-today-send') }));
  ok(fb.inSheet && fb.btn && fb.focus === 'fb-today', `의견 시트: 의견 칸·보내기 단추, 글 칸에 커서(${fb.focus})`);
  await page.keyboard.type('글자 시험');
  await page.screenshot({ path: `${OUT}/feedback-sheet-390.png` });
  await page.keyboard.press('Escape'); await page.waitForTimeout(250);
  const back = await page.evaluate(() => ({ home: !!document.querySelector('.nt2 #fb-today'), v: document.querySelector('#fb-today')?.value, n: document.querySelectorAll('#fb-today').length }));
  ok(back.home && back.v === '글자 시험' && back.n === 1, `닫으면 의견 칸이 제자리로(글 '${back.v}', 칸 ${back.n}개)`);
  // 보내기: 시트 안에서 눌러도 보내진다
  await page.locator('[data-sheet="feedback"]').click(); await page.waitForTimeout(320);
  await page.locator('.nt3-sheet #fb-today-send').click(); await page.waitForTimeout(400);
  ok(await page.evaluate(() => /고마워요/.test(document.querySelector('.nt3-sheet')?.textContent || '')), '시트 안에서 의견 보내기 → 고마워요');
  await page.keyboard.press('Escape'); await page.waitForTimeout(250);

  // 공지 반 칸 → 공지 목록 창(2개)
  await page.locator('[data-quick-notice]').click(); await page.waitForTimeout(320);
  ok(await page.evaluate(() => !!document.querySelector('.nt-read.is-list')), '공지 반 칸: 공지 2개 목록 창');
  await page.keyboard.press('Escape'); await page.waitForTimeout(250);

  // 내 계정 점(문의 답)
  const dot = await page.evaluate(() => !!document.querySelector('.n-head__me .nt3-acct-dot'));
  ok(dot, '문의 답이 있으면 제목 줄 내 계정 단추에 파란 점');
  await page.screenshot({ path: `${OUT}/acct-dot-390.png`, clip: { x: 0, y: 0, width: 390, height: 120 } });
  ok(errs.length === 0, `페이지 오류 ${errs.length}개 ${errs.join(' | ')}`);
  await ctx.close();
}
// 2) 움직임 줄이기: 시트가 제자리에 바로
{
  const { ctx, page } = await open({ w: 390, h: 844, reduced: true });
  await page.locator('.nt3-league').click(); await page.waitForTimeout(30);
  const r = await page.evaluate(() => { const w = document.querySelector('.nt3-sheet'); return { y: new DOMMatrix(getComputedStyle(w).transform).m42, name: getComputedStyle(w).animationName }; });
  ok(r.y === 0 && r.name === 'none', `움직임 줄이기: 30ms에 이미 제자리(translateY ${r.y}, 애니메이션 ${r.name})`);
  await ctx.close();
}
// 3) PC 1440: 한 줄·반 칸은 숨김, 큰 순위판·공지·의견 칸, 옆 메뉴 내 계정 점, 두 열 아래 끝
{
  const { ctx, page, errs } = await open({ w: 1440, h: 900 });
  const m = await page.evaluate(() => {
    const vis = (s) => { const e = document.querySelector(s); return !!e && e.offsetParent !== null; };
    const a = document.querySelector('.nt2-col--a'); const b = document.querySelector('.nt2-col--b');
    const last = (c) => Math.round([...c.children].filter((x) => x.offsetParent).at(-1).getBoundingClientRect().bottom);
    return { line: vis('.nt3-league'), pair: vis('.nt3-pair'), board: vis('.nt2-league'), notices: vis('.nt-notices'), fb: vis('.nt2-col--a .nt-fb'), side: !!document.querySelector('.n-side__me .nt3-acct-dot'), ba: last(a), bb: last(b) };
  });
  ok(!m.line && !m.pair && m.board && m.notices && m.fb, 'PC: 한 줄 단추 숨김, 순위판·공지·왼쪽 의견 칸 보임');
  ok(Math.abs(m.ba - m.bb) <= 1, `PC: 두 열 아래 끝 같은 선(왼쪽 ${m.ba}, 오른쪽 ${m.bb})`);
  ok(m.side, 'PC: 옆 메뉴 내 계정에 파란 점');
  await page.screenshot({ path: `${OUT}/acct-dot-1440.png`, clip: { x: 0, y: 780, width: 260, height: 120 } });
  ok(errs.length === 0, `PC 페이지 오류 ${errs.length}개`);
  await ctx.close();
}
await browser.close();
console.log(fail ? `실패 ${fail}개` : '모두 통과');
process.exitCode = fail ? 1 : 0;
