// 비밀번호 변경·비밀번호 찾기 흐름 검사(로컬 또는 운영). 시험 계정을 만들어 바꾸고, 다른 세션이 끊기는지 보고, 마지막에 탈퇴한다.
// 사용: node web/_qa/pw-flow.mjs <주소> <사진 폴더> [--shots]
//   --shots: 390·1440·글자 200% 사진을 남긴다. 옛 '비밀번호 찾기' 주소가 로그인 시작으로 가는지, 설정에 '출시 소식' 스위치가 없는지도 본다.
// 비밀번호는 출력하지 않는다.
import { chromium } from 'playwright';
import crypto from 'node:crypto';
import fs from 'node:fs';

const [,, base = 'http://127.0.0.1:5293', out = '.', ...rest] = process.argv;
const SHOTS = rest.includes('--shots');
fs.mkdirSync(out, { recursive: true });
const STUB = () => { const S = window.SpeechRecognition || window.webkitSpeechRecognition; if (S) S.available = async () => 'unavailable'; };
const sizeInit = (scale) => { try { const c = JSON.parse(localStorage.getItem('liplab.dc1.v1') || '{}'); c.prefs = { ...(c.prefs || {}), size: scale }; localStorage.setItem('liplab.dc1.v1', JSON.stringify(c)); } catch { /* */ } };
const b = await chromium.launch({ args: ['--mute-audio'] });
const rnd = crypto.randomBytes(5).toString('hex');
const email = `qa-pw-${rnd}@example.com`;
const pw1 = `Qa-${crypto.randomBytes(9).toString('base64url')}7`;
const pw2 = `Qb-${crypto.randomBytes(9).toString('base64url')}8`;
const results = [];
const check = (name, ok, extra = '') => { results.push({ name, ok }); console.log(`${ok ? '통과' : '실패'}  ${name}${extra ? `  (${extra})` : ''}`); };

async function ctxAt(width, scale = '100') {
  const ctx = await b.newContext({ viewport: { width, height: width < 600 ? 844 : 900 }, locale: 'ko-KR' });
  await ctx.addInitScript(STUB); await ctx.addInitScript(sizeInit, scale);
  return ctx;
}
const api = (page, path, body) => page.evaluate(async ([p, bd]) => {
  const csrf = window.__csrf || '';
  const r = await fetch(`/api/v1${p}`, { method: bd ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json', ...(csrf ? { 'X-CSRF-Token': csrf } : {}) }, body: bd ? JSON.stringify(bd) : undefined, credentials: 'same-origin' });
  let j = null; try { j = await r.json(); } catch { /* */ }
  if (j?.csrfToken) window.__csrf = j.csrfToken;
  return { status: r.status, code: j?.code, body: j };
}, [path, body]);

// 1) 가입(이 기기 A) + 다른 기기 B 로그인
const A = await ctxAt(390); const pa = await A.newPage();
await pa.goto(`${base}/#/auth`, { waitUntil: 'load' }); await pa.waitForTimeout(1500);
const su = await api(pa, '/auth/signup', { email, password: pw1, acceptTerms: true, client: 'web', displayName: '검수' });
check('시험 계정 가입', su.status === 201, `HTTP ${su.status}`);
const B = await ctxAt(1440); const pb = await B.newPage();
await pb.goto(`${base}/#/auth`, { waitUntil: 'load' }); await pb.waitForTimeout(1000);
const lb = await api(pb, '/auth/login', { email, password: pw1, client: 'web' });
check('다른 기기 로그인', lb.status === 200, `HTTP ${lb.status}`);

// 2) 나 > 계정 > 비밀번호 변경 창
const openWin = async (p) => {
  await p.goto(`${base}/#/settings/account`, { waitUntil: 'load' }); await p.waitForTimeout(2500);
  await p.locator('[data-do=password]').click(); await p.waitForTimeout(500);
};
const fillWin = async (p, cur, nw) => { await p.fill('#s6-pw', cur); await p.fill('#s6-new', nw); await p.locator('.n-win button:has-text("저장하기")').last().click(); await p.waitForTimeout(1500); };
const winText = (p) => p.locator('.n-win').last().innerText().catch(() => '');
await openWin(pa);
if (SHOTS) await pa.screenshot({ path: `${out}/pw-390-open.png` });
await fillWin(pa, 'wrong-password-zz', pw2);
check('지금 비밀번호 틀림 → 그 칸에 안내', (await winText(pa)).includes('지금 비밀번호가 맞지 않아요'));
if (SHOTS) await pa.screenshot({ path: `${out}/pw-390-wrong.png` });
await fillWin(pa, pw1, 'password123');
check('흔한 새 비밀번호 → 그 칸에 안내', (await winText(pa)).includes('너무 흔한 비밀번호'));
if (SHOTS) await pa.screenshot({ path: `${out}/pw-390-weak.png` });
await fillWin(pa, pw1, pw2);
await pa.waitForTimeout(300);
const toast = await pa.locator('body').innerText();
check('성공 안내(다른 기기 로그아웃)', toast.includes('다른 기기에서는 로그아웃됐어요'));
if (SHOTS) await pa.screenshot({ path: `${out}/pw-390-done.png` });
check('이 기기는 그대로 로그인', (await api(pa, '/auth/session')).status === 200);
check('다른 기기는 끊김', (await api(pb, '/auth/session')).status === 401);
const C = await ctxAt(390); const pc = await C.newPage(); await pc.goto(`${base}/#/auth`, { waitUntil: 'load' }); await pc.waitForTimeout(800);
check('옛 비밀번호 거부', (await api(pc, '/auth/login', { email, password: pw1, client: 'web' })).status === 401);
check('새 비밀번호 로그인', (await api(pc, '/auth/login', { email, password: pw2, client: 'web' })).status === 200);

// 3) 사진: 1440 / 글자 200% 의 창, 비밀번호 찾기 화면
if (SHOTS) {
  const D = await ctxAt(1440); const pd = await D.newPage(); await pd.goto(`${base}/#/auth`, { waitUntil: 'load' }); await pd.waitForTimeout(800);
  await api(pd, '/auth/login', { email, password: pw2, client: 'web' });
  await openWin(pd); await pd.screenshot({ path: `${out}/pw-1440-open.png` });
  await fillWin(pd, 'wrong-password-zz', 'another-calm-field-9'); await pd.screenshot({ path: `${out}/pw-1440-wrong.png` });
  const E = await ctxAt(390, '200'); const pe = await E.newPage(); await pe.goto(`${base}/#/auth`, { waitUntil: 'load' }); await pe.waitForTimeout(800);
  await api(pe, '/auth/login', { email, password: pw2, client: 'web' });
  await openWin(pe); await pe.screenshot({ path: `${out}/pw-390-200-open.png` });
  await fillWin(pe, 'wrong-password-zz', 'another-calm-field-9'); await pe.screenshot({ path: `${out}/pw-390-200-wrong.png`, fullPage: false });
}

// 4) 없앤 것: 옛 비밀번호 찾기 주소, 출시 소식 스위치
const G = await ctxAt(390); const pg = await G.newPage(); // 로그인 안 한 기기
await pg.goto(`${base}/#/auth/reset?next=%2Ftoday`, { waitUntil: 'load' }); await pg.waitForTimeout(1500);
check('옛 #/auth/reset → 로그인 시작', (await pg.evaluate(() => location.hash)) === '#/auth');
await pg.goto(`${base}/#/auth/reset?mode=restore`, { waitUntil: 'load' }); await pg.waitForTimeout(1500);
check('지운 계정 되살리기는 그대로', (await pg.locator('h1').first().innerText()).includes('되살리기'));
await pc.goto(`${base}/#/settings`, { waitUntil: 'load' }); await pc.waitForTimeout(2000);
check('설정에 출시 소식 스위치 없음', !(await pc.locator('body').innerText()).includes('출시 소식'));
await pg.goto(`${base}/#/auth/email?mode=login`, { waitUntil: 'load' }); await pg.waitForTimeout(1500);
check('이메일 로그인에 비밀번호 찾기 링크 없음', (await pg.locator('#au-form').count()) === 1 && !(await pg.locator('body').innerText()).includes('비밀번호를 잊'));

// 5) 정리: 탈퇴
const del = await pc.evaluate(async (pw) => {
  const s = await (await fetch('/api/v1/auth/session', { credentials: 'same-origin' })).json();
  const r = await fetch('/api/v1/me', { method: 'DELETE', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': s.csrfToken || '' }, body: JSON.stringify({ password: pw }), credentials: 'same-origin' });
  return r.status;
}, pw2);
check('시험 계정 탈퇴', del === 202, `HTTP ${del}`);
await b.close();
const bad = results.filter((r) => !r.ok).length;
console.log(bad ? `실패 ${bad}개` : `모두 통과 ${results.length}개`);
process.exit(bad ? 1 : 0);
