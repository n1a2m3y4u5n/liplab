// 랭킹전 서버 순위 흐름 검사(로컬 또는 운영). 시험 계정 두 개가 실제로 독화 랭킹전을 한 판씩 하고, 서로의 순위에 보이는지 본다.
// 사용: node web/_qa/rank-flow.mjs <주소> <사진 폴더> [--shots] [--keep]
//   --shots: 순위판·순위표를 390·834·1440·글자 200%로 찍는다. --keep: 끝에 탈퇴하지 않는다(기본은 둘 다 탈퇴하고 순위표에서 빠지는지 본다).
// 비밀번호·이메일은 출력하지 않는다. 가입은 IP 한도(5번 뒤 12분에 1번)가 있어 두 계정만 쓴다.
import { chromium } from 'playwright';
import crypto from 'node:crypto';
import fs from 'node:fs';

const [,, base = 'http://127.0.0.1:5394', out = '.', ...rest] = process.argv;
const SHOTS = rest.includes('--shots');
const KEEP = rest.includes('--keep');
fs.mkdirSync(out, { recursive: true });
const STUB = () => { const S = window.SpeechRecognition || window.webkitSpeechRecognition; if (S) S.available = async () => 'unavailable'; };
const sizeInit = (scale) => { try { const c = JSON.parse(localStorage.getItem('liplab.dc1.v1') || '{}'); c.prefs = { ...(c.prefs || {}), size: scale }; localStorage.setItem('liplab.dc1.v1', JSON.stringify(c)); } catch { /* */ } };
const b = await chromium.launch({ args: ['--mute-audio'] });
const results = [];
const check = (name, ok, extra = '') => { results.push({ name, ok }); console.log(`${ok ? '통과' : '실패'}  ${name}${extra ? `  (${extra})` : ''}`); };
const rnd = () => crypto.randomBytes(5).toString('hex');
const errors = [];

async function ctxAt(width, scale = '100', state) {
  const ctx = await b.newContext({ viewport: { width, height: width < 600 ? 844 : width < 1024 ? 1112 : 900 }, locale: 'ko-KR', storageState: state });
  await ctx.addInitScript(STUB); await ctx.addInitScript(sizeInit, scale);
  return ctx;
}
const api = (page, path, method = 'GET', body) => page.evaluate(async ([p, m, bd]) => {
  if (!window.__csrf) { const s = await fetch('/api/v1/auth/session', { credentials: 'same-origin' }); try { window.__csrf = (await s.json()).csrfToken || ''; } catch { /* */ } }
  const r = await fetch(`/api/v1${p}`, { method: m, headers: { 'Content-Type': 'application/json', ...(window.__csrf ? { 'X-CSRF-Token': window.__csrf } : {}) }, body: bd ? JSON.stringify(bd) : undefined, credentials: 'same-origin' });
  let j = null; try { j = await r.json(); } catch { /* */ }
  if (j?.csrfToken) window.__csrf = j.csrfToken;
  return { status: r.status, code: j?.code, body: j };
}, [path, method, body]);

async function account(label) {
  const ctx = await ctxAt(390); const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(`${label}: ${e.message}`));
  await page.goto(`${base}/#/auth`, { waitUntil: 'load' }); await page.waitForTimeout(1200);
  const email = `qa-rank-${rnd()}@example.com`; const password = `Qr-${crypto.randomBytes(9).toString('base64url')}7`;
  const su = await api(page, '/auth/signup', 'POST', { email, password, acceptTerms: true, client: 'web', displayName: `검수${label}이름` });
  check(`시험 계정 ${label} 가입`, su.status === 201, `HTTP ${su.status} ${su.code || ''}`);
  if (su.status !== 201) { await b.close(); process.exit(1); }
  await page.goto(`${base}/#/today`, { waitUntil: 'load' }); await page.waitForTimeout(1500);
  return { ctx, page, email, password, label };
}

/** 독화 랭킹전 한 판(60초). 답을 아무거나 눌러 끝까지 간다 */
async function playLip(p) {
  await p.page.goto(`${base}/#/rank/play?no3d=1`, { waitUntil: 'load' });
  const until = Date.now() + 150000;
  while (Date.now() < until) {
    if ((await p.page.evaluate(() => location.hash)).startsWith('#/rank/result')) break;
    const btn = p.page.locator('.n-answer:not([disabled])');
    const n = await btn.count();
    if (n) await btn.nth(Math.floor(Math.random() * n)).click({ timeout: 1500 }).catch(() => {});
    await p.page.waitForTimeout(350);
  }
  await p.page.waitForTimeout(2500);
  return p.page.evaluate(() => location.hash);
}

const A = await account('A');
const B = await account('B');

// A 는 순위표에 별명 보이기를 켠다(랭킹전 입구 스위치), B 는 켜지 않는다
await A.page.goto(`${base}/#/rank`, { waitUntil: 'load' }); await A.page.waitForTimeout(1500);
const nickA = await A.page.locator('.npl-nick .n-c-sub').first().textContent();
await A.page.locator('#rk-nick').click(); await A.page.waitForTimeout(1500);
const profA = await api(A.page, '/rank/me');
check('A 별명 보이기가 서버에 저장됨', profA.body?.show?.lipread === true && profA.body?.nick === nickA?.trim(), `${profA.body?.nick}`);

const [ha, hb] = await Promise.all([playLip(A), playLip(B)]);
check('두 계정 모두 랭킹전 한 판을 끝냄', ha.startsWith('#/rank/result') && hb.startsWith('#/rank/result'), `${ha} ${hb}`);
const pend = async (p) => p.page.evaluate(() => { try { return (JSON.parse(localStorage.getItem('liplab.rank.queue') || '[]')).length; } catch { return -1; } });
await A.page.waitForTimeout(2000);
check('결과가 서버로 올라가 보낼 줄이 비었음', (await pend(A)) === 0 && (await pend(B)) === 0);
const bA = (await api(A.page, '/rank/board')).body; const bB = (await api(B.page, '/rank/board')).body;
check('두 사람이 같은 리그에서 서로 보임', bA?.size === 2 && bB?.size === 2 && bA.league === bB.league, `${bA?.size} ${bA?.league}`);
const otherOfB = bB?.top?.find((r) => !r.me); const otherOfA = bA?.top?.find((r) => !r.me);
check('B 화면: A 는 별명으로 보임', otherOfB?.name === nickA?.trim(), otherOfB?.name);
check('A 화면: B 는 익명으로 보임', /^익명 /.test(otherOfA?.name || ''), otherOfA?.name);
check('내 줄 이름: A 는 별명, B 는 나', bA?.me?.name === nickA?.trim() && bB?.me?.name === '나');
const dump = JSON.stringify([bA, bB, (await api(A.page, '/rank/hall-of-fame')).body]);
check('순위 응답에 이름·이메일 없음', ![A.email, B.email, '검수A이름', '검수B이름'].some((s) => dump.includes(s)));

// 서버 검사: 같은 판 두 번·나올 수 없는 기록·남의 판 고치기(없음: 내 계정 기록만 올라감)
const body = { game: 'riddle', roundId: `qa${rnd()}${rnd()}`, score: 3, timeSec: 40.5, items: Array.from({ length: 20 }, (_, i) => `game-rp-${String(i + 1).padStart(3, '0')}`), playedAt: Date.now() - 1000 };
const r1 = await api(A.page, '/rank/rounds', 'POST', body); const r2 = await api(A.page, '/rank/rounds', 'POST', body);
check('같은 판 두 번 올리면 두 번째는 거부(409)', r1.status === 201 && r2.status === 409 && r2.code === 'RANK_DUPLICATE', `${r1.status} ${r2.status}`);
const bad = await api(A.page, '/rank/rounds', 'POST', { ...body, roundId: `qa${rnd()}${rnd()}`, score: 20, timeSec: 4 });
check('20문제를 4초에: 거부(422)', bad.status === 422 && bad.code === 'RANK_REJECTED', `${bad.status} ${bad.code}`);
const anon = await (await b.newContext()).newPage(); await anon.goto(`${base}/#/today`, { waitUntil: 'load' });
const noLogin = await api(anon, '/rank/board');
check('로그인 안 하면 순위 API 401', noLogin.status === 401, `${noLogin.status}`);

// 화면: B 의 오늘 탭 순위판·순위표, A 의 순위표
const shot = async (p, hash, name, widths = [390, 834, 1440], scales = ['100']) => {
  const state = await p.ctx.storageState();
  for (const w of widths) for (const s of scales) {
    const ctx = await ctxAt(w, s, state); const page = await ctx.newPage();
    page.on('pageerror', (e) => errors.push(`${name}-${w}: ${e.message}`));
    await page.goto(`${base}/${hash}`, { waitUntil: 'load' }); await page.waitForTimeout(3500);
    const over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    if (over > 1) errors.push(`${name}-${w}-${s}: 가로 넘침 ${over}px`);
    if (SHOTS) await page.screenshot({ path: `${out}/${name}-${w}${s === '100' ? '' : `-${s}`}.png` });
    await ctx.close();
  }
};
await B.page.goto(`${base}/#/today`, { waitUntil: 'load' }); await B.page.waitForTimeout(3500);
const todayB = await B.page.locator('.nt-board').first().textContent().catch(() => '');
check('B 오늘 탭 순위판에 A 별명과 나', todayB.includes(nickA.trim()) && todayB.includes('나'), todayB.replace(/\s+/g, ' ').slice(0, 120));
// 다시 열 때 순위판이 흔들리지 않음(받아 둔 값으로 처음부터 그림)
const moved = await B.page.evaluate(async () => {
  location.hash = '#/rank'; await new Promise((r) => setTimeout(r, 800)); location.hash = '#/today';
  await new Promise((r) => setTimeout(r, 150));
  const el = () => document.querySelector('.nt-today__act > .nt-board, .nt-today__act > .nt-rank');
  const h0 = el()?.getBoundingClientRect().height; await new Promise((r) => setTimeout(r, 2500));
  return Math.abs((el()?.getBoundingClientRect().height ?? 0) - (h0 ?? 0));
});
check('오늘 탭을 다시 열 때 순위판 높이 그대로', moved === 0, `${moved}px`);
await B.page.goto(`${base}/#/rank/board`, { waitUntil: 'load' }); await B.page.waitForTimeout(3000);
const boardB = await B.page.locator('#rb-slot').textContent();
check('B 순위표 화면에 A 별명', boardB.includes(nickA.trim()));
await A.page.goto(`${base}/#/rank/board`, { waitUntil: 'load' }); await A.page.waitForTimeout(3000);
const boardA = await A.page.locator('#rb-slot').textContent();
check('A 순위표 화면에 익명 줄', /익명 /.test(boardA));
await shot(B, '#/today', 'today-B'); await shot(B, '#/rank/board', 'board-B'); await shot(A, '#/rank/board', 'board-A', [390]);
await shot(B, '#/today', 'today-B', [390], ['200']); await shot(B, '#/rank/board', 'board-B', [390], ['200']);
await shot(A, '#/rank', 'entry-A', [390, 1440]);

if (!KEEP) {
  const dA = await api(A.page, '/me', 'DELETE', { password: A.password });
  check('A 탈퇴(202)', dA.status === 202, `${dA.status}`);
  const after = (await api(B.page, '/rank/board')).body;
  check('A 가 탈퇴하자 B 순위표에서 바로 빠짐', after?.size === 1 && after.top.every((r) => r.me), `${after?.size}`);
  const dB = await api(B.page, '/me', 'DELETE', { password: B.password });
  check('B 탈퇴(202)', dB.status === 202, `${dB.status}`);
}
check('콘솔 오류·가로 넘침 없음', errors.length === 0, errors.slice(0, 3).join(' / '));
await b.close();
const bad2 = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - bad2}/${results.length} 통과`);
process.exit(bad2 ? 1 : 0);
