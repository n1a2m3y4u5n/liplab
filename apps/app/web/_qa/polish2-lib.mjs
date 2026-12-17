// POLISH2 QA 공용: 가짜 세션·demo 기록 심기·페이지 열기
import { chromium } from 'playwright';
export const SESSION = { user: { id: 'qa', displayName: '윤수', email: 'qa@example.test', emailVerified: true, providers: ['naver'] }, session: { id: 's' }, csrfToken: 'x' };
export const H = { 390: 844, 375: 667, 360: 640, 834: 1112, 1024: 768, 1288: 720, 1440: 900 };
const STUB_SR = () => { const S = window.SpeechRecognition || window.webkitSpeechRecognition; if (S) S.available = async () => 'unavailable'; };
function seed({ kind }) {
  try {
    const p = JSON.parse(localStorage.getItem('liplab.dc1.v1') || '{}'); p.prefs = { ...(p.prefs || {}), size: '100' };
    if (kind === 'demo') p.startPoint = 1;
    localStorage.setItem('liplab.dc1.v1', JSON.stringify(p));
    if (kind !== 'demo' || localStorage.getItem('curr6.seeded')) return;
    const DAY = 86400000; const now = Date.now();
    const cells = {}; for (const id of ['s1.distinguish', 's1.listen-only', 's1.speak', 's2.distinguish', 's2.lips', 's2.listen-only', 's2.speak', 's3.distinguish', 's3.lips']) cells[id] = { t: now - 3 * DAY, by: 'rule' };
    localStorage.setItem('liplab.curr.v1', JSON.stringify({ m6: 1, cells, rounds: [] }));
    const events = [];
    for (let i = 0; i < 9; i++) events.push({ t: now - 3600000 + i * 1000, kind: 'listen', pid: 'L3-4', item: i % 2 ? '자과' : '사과', ok: i < 7 || i === 8, n: 2, mix: 1 });
    events[7] = { ...events[7], ok: false, pair: ['ㅅ', 'ㅈ'], chosen: '자과' };
    events.push({ t: now - 2 * DAY, kind: 'listen', pid: 'L3-4', item: '소리', ok: false, pair: ['ㅅ', 'ㅈ'], chosen: '조리', n: 2 });
    events.push({ t: now - 2 * DAY + 1000, kind: 'listen', pid: 'L3-4', item: '수박', ok: false, pair: ['ㅅ', 'ㅈ'], chosen: '주박', n: 2 });
    events.push({ t: now - 2 * DAY + 2000, kind: 'listen', pid: 'L3-4', item: '자리', ok: false, pair: ['ㅈ', 'ㅅ'], chosen: '사리', n: 2 });
    events.push({ t: now - 60000, kind: 'listen', pid: 'L3-4', item: '사과', ok: true, n: 2 });
    events.push({ t: now - DAY, kind: 'listen', pid: 'L3-4', item: '사과', ok: true, n: 2 });
    events.push({ t: now - 30000, kind: 'speak', pid: 'S5-1', item: '손을 번쩍 들었어요', heard: '손을 선으로 들었어요', ok: false, n: 1 });
    const attempts = [];
    const W = [['손', '선'], ['사과', '자과'], ['수박', '주박'], ['소리', '조리'], ['시계', '지계'], ['자리', '사리']];
    for (let s = 0; s < 5; s++) for (let i = 0; i < 8; i++) { const [a, b] = W[(s + i) % W.length]; const ok = i % 3 !== 0; attempts.push({ t: now - (6 - s) * 2400000 + i * 1000, kind: s === 3 ? 'lips' : 'listen', session: `qa${s}`, where: '소리 구별', step: '3단계', answer: a, picked: ok ? a : b, shown: a, ok }); }
    localStorage.setItem('liplab.r5.learn.v1', JSON.stringify({ v: 1, events, sessions: [], attempts }));
    const items = {}; ['사과', '자리', '소리', '수박', '시계', '주스', '사진'].forEach((w, i) => { items[`listen:${w}`] = { type: 'listen', item: w, where: '소리 구별', options: [w, '자'], first: now - i * 1000, last: now - i * 1000, wrong: 1, right: 0, status: 'open', statusAt: now }; });
    localStorage.setItem('liplab.review.v1', JSON.stringify({ v: 1, items, auto: true, migrated: true }));
    localStorage.setItem('curr6.seeded', '1');
  } catch { /* 계속 */ }
}
export async function launch() { return chromium.launch({ args: ['--mute-audio'] }); }
export async function open(browser, { w, h, seedKind = 'demo', offline = false } = {}) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h || H[w] || 900 }, locale: 'ko-KR', deviceScaleFactor: 1, hasTouch: w < 1024 });
  await ctx.addInitScript(STUB_SR);
  await ctx.addInitScript(seed, { kind: seedKind });
  await ctx.route('**/api/**', (route) => {
    const u = route.request().url(); const j = (o, s = 200) => route.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(o) });
    if (/\/auth\/(session|demo)/.test(u)) return j(SESSION);
    return route.request().method() === 'GET' ? j({ detail: 'none' }, 404) : j({ ok: true });
  });
  const page = await ctx.newPage();
  page.logs = [];
  page.on('pageerror', (e) => page.logs.push(`오류 ${String(e).slice(0, 200)}`));
  return { ctx, page };
}
export async function go(page, base, hash, q = '') {
  await page.goto(`${base}/?nol=1${q ? `&${q}` : ''}#${hash}`, { waitUntil: 'load' }).catch(() => {});
  await page.waitForTimeout(1300);
}
