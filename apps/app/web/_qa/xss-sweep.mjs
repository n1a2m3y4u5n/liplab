// 보안 SEC — 화면 XSS 전수 시험. 사용자 글이 들어가는 모든 칸에 공격 문자열을 넣고, 모든 경로를 열어
// 그 글이 HTML로 해석돼 요소가 생기는지(= 실행될 수 있는지) 본다. CSP 없이(로컬 서버) 돌려서 CSP 덕을 빼고 잰다.
//
// 사용: 로컬 서버(deploy/serve.py, SQLite, 버리는 키, dist 빌드)를 띄운 뒤
//   node apps/app/web/_qa/xss-sweep.mjs http://127.0.0.1:8793 [출력.json]
// 넣는 곳: 내 이름(가입·설정), 학습자 이름, 듣기 프로필 이름표, 문항 기록(보인 글·답·고른 것·들은 것·대화), 듣기 기록(제목·초점·답),
//   문의(제목·본문·추가 글), 가족 연결(보호자 이름·보이는 이름), 숙제(대상·초점·메모 — 다른 계정이 씀), 순위 별명(기기·서버, 남의 별명 포함),
//   랭킹전 기록, 다시 보기 서버 상태(문항·위치·보기), 의견 보내기,
//   기기에 저장된 모든 한글 문자열(learn-store 등, 앱이 쓴 뒤 바꿔치기), 각 화면의 입력칸(채우기만, 보내지 않음).
// 걸리는 조건: data-xss 속성 요소가 DOM에 한 번이라도 생김(MutationObserver), javascript: 링크, 대화상자(alert).
import { createRequire } from 'node:module';
import fs from 'node:fs';

const require = createRequire('D:/work/liplab-next/package.json');
const { chromium } = require('playwright');

const BASE = (process.argv[2] || 'http://127.0.0.1:8793').replace(/\/$/, '');
const OUT = process.argv[3] || '';
const P = `"'><i data-xss=1>x</i>`;
const ONE = process.env.XSS_ONLY_SEED === '1';                       // 짧은 칸(이름 등)
const PL = `${P}<img data-xss=2 src=x onerror=alert(1)><svg data-xss=3 onload=alert(1)></svg>{{7*7}}\${7*7}`; // 긴 칸
const NICK = `"><i data-xss>`; // 순위 별명(14자 제한). 서버가 <> 등을 거부(422 RANK_NICK_INVALID)하는 것이 정상 — 기기 쪽(liplab.rank.nick)은 2바퀴째에 오염시킴
const pick = (max) => (max >= PL.length ? PL : P);

const routesSrc = fs.readFileSync(new URL('../routes.js', import.meta.url), 'utf8');
const ROUTES = [...routesSrc.matchAll(/path: '([^']+)'/g)].map((m) => m[1]).filter((p) => !p.includes(':'));

const log = [];
const note = (k, s) => { log.push(`${k}: ${s}`); };

async function account(browser, tag, displayName) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: 'ko-KR', baseURL: BASE });
  const email = `xss-${tag}-${Date.now()}@load.invalid`;
  const pw = 'quiet-river-42-lamp';
  const r = await ctx.request.post('/api/v1/auth/signup', { data: { email, password: pw, displayName, acceptTerms: true, client: 'web' }, headers: { Origin: BASE } });
  note(`signup ${tag}`, r.status());
  const s = await (await ctx.request.get('/api/v1/auth/session')).json();
  const H = { 'X-CSRF-Token': s.csrfToken || '', Origin: BASE, 'Content-Type': 'application/json' };
  const call = async (method, path, data) => {
    const res = await ctx.request.fetch(`/api/v1${path}`, { method, headers: H, data: data === undefined ? undefined : JSON.stringify(data) });
    let body = null; try { body = await res.json(); } catch { /* */ }
    return { status: res.status(), body };
  };
  return { ctx, call, email };
}

async function seed(browser) {
  const A = await account(browser, 'a', P);
  const B = await account(browser, 'b', P);
  const ls = await A.call('GET', '/learners');
  const lid = ls.body?.[0]?.id;
  const step = async (name, p) => { const r = await p; note(name, r.status >= 400 ? `${r.status} ${JSON.stringify(r.body?.errors || r.body).slice(0, 300)}` : r.status); return r; };
  await step('consent health', A.call('POST', '/consents', { kind: 'health_data', version: '2026-12', granted: true, learnerId: lid }));
  await step('learner name', A.call('PATCH', `/learners/${lid}`, { displayName: P }));
  await step('hearing label', A.call('PUT', `/learners/${lid}/hearing-profile`, { label: P.slice(0, 20) }));
  const now = Date.now();
  await step('attempts', A.call('POST', `/learners/${lid}/attempts`, { attempts: ['listen', 'speak', 'talk', 'lips', 'review'].map((kind, i) => ({
    v: 1, id: `xss${i}${now}`, t: now - i * 60000, kind, where: P, step: P, itemId: P, shown: PL, answer: PL, picked: PL, ok: i % 2 === 0,
    options: [P, P], heard: PL, turns: [{ who: 'them', text: PL }, { who: 'me', text: PL }],
  })) }));
  await step('practice-log', A.call('POST', `/learners/${lid}/practice-log`, { sessions: [{ id: `x${now}`, unit: 's-j-ch', title: PL, focus: P, startedAt: now - 60000, endedAt: now, effort: 3,
    trials: [{ at: now - 30000, contrast: P, options: ['사', '자', '차'], answer: '사', picked: '자', correct: false, retest: false, hinted: false, ms: 900, voice: 'f1' }] }] }));
  const t = await step('ticket', A.call('POST', '/support/tickets', { email: A.email, category: 'usage', title: pick(120), body: PL, includeAppInfo: false }));
  const tid = t.body?.id || t.body?.ticket?.id;
  if (tid) await step('ticket message', A.call('POST', `/support/tickets/${tid}/messages`, { body: PL }));
  const code = await step('link code', A.call('POST', `/learners/${lid}/link-codes`, {}));
  const c = code.body?.code;
  if (c) {
    await step('redeem (B name)', B.call('POST', '/shared/redeem', { code: c, name: P }));
    const links = await A.call('GET', `/learners/${lid}/sharing`);
    const link = (links.body?.links || [])[0];
    note('link found', Boolean(link?.id));
    if (link?.id) await step('approve shownName', A.call('POST', `/learners/${lid}/links/${link.id}/approve`, { shownName: P, scopes: ['summary', 'sounds', 'sessions', 'effort'] }));
    const day = new Date().toISOString().slice(0, 10);
    await step('homework (B)', B.call('POST', `/shared/${lid}/homework`, { target: 'L1', focus: P.slice(0, 20), perWeek: 3, startOn: day, dueOn: day, note: PL }));
  }
  // 순위 별명(서버, 금칙어 검사 거침) — B의 별명이 A의 순위표에 남의 글로 보인다. A도 자기 별명.
  for (const [who, X] of [['B', B], ['A', A]]) {
    await step(`rank nick ${who}`, X.call('PUT', '/rank/me', { nick: NICK, show: { lipread: true, twenty: true, riddle: true, route: true } }));
    await step(`rank round ${who}`, X.call('POST', '/rank/rounds', { game: 'lipread', roundId: `xss${who}${now}`, score: 30, timeSec: 60, items: Array.from({ length: 30 }, (_, i) => `x${i}`), playedAt: Date.now() }));
  }
  // 다시 보기(오답 노트) 서버 상태 — 문항 글·위치·보기
  await step('review-state', A.call('PUT', `/learners/${lid}/review-state`, { items: ['listen', 'lips', 'speak', 'talk', 'play'].map((type, i) => ({
    key: `xss-${type}-${i}`, type, item: P.slice(0, 60), where: P.slice(0, 40), options: [P, P], first: now - 9e5, last: now, wrong: 2, right: 0, status: 'open', statusAt: now })) }));
  await step('feedback', A.call('POST', '/feedback', { kind: 'general', mood: 2, body: PL, screen: '/today' }));
  await B.ctx.close();
  return { A, lid, tid };
}

async function main() {
  const browser = await chromium.launch();
  const { A, lid, tid } = await seed(browser);
  if (ONE) { console.log(log.join('\n')); await browser.close(); return; }
  const ctx = A.ctx;
  await ctx.addInitScript(() => {
    window.__xss = [];
    const scan = (n) => {
      if (n.nodeType !== 1) return;
      if (n.hasAttribute('data-xss')) window.__xss.push(`${location.hash} <${n.tagName.toLowerCase()} data-xss>`);
      n.querySelectorAll?.('[data-xss]').forEach((e) => window.__xss.push(`${location.hash} <${e.tagName.toLowerCase()} data-xss>`));
    };
    new MutationObserver((ms) => ms.forEach((m) => m.addedNodes.forEach(scan))).observe(document, { childList: true, subtree: true });
    window.alert = (x) => window.__xss.push(`${location.hash} alert(${x})`);
  });
  const page = await ctx.newPage();
  page.on('dialog', (d) => { log.push(`dialog ${d.message()}`); d.dismiss().catch(() => {}); });
  const hits = [];
  const shown = { server: [], local: [] }; // 대조군: 공격 문자열이 글자로(무해하게) 보인 경로
  const extra = tid ? [`/help/inquiries/${tid}`] : [];
  const visit = async (r, pass, fill) => {
    await page.goto(`${BASE}/?k=${pass}#${r}`, { waitUntil: 'load' }).catch(() => {});
    await page.waitForTimeout(1200);
    if (fill) {
      const inputs = await page.$$('input:not([type]), input[type=text], input[type=search], input[type=email], input[type=tel], textarea, [contenteditable=true]');
      for (const el of inputs) {
        if (!(await el.isVisible().catch(() => false))) continue;
        const max = Number(await el.getAttribute('maxlength')) || 999;
        await el.fill(pick(max).slice(0, max)).catch(() => {});
      }
      if (inputs.length) await page.waitForTimeout(500);
    }
    const found = await page.evaluate(() => [
      ...window.__xss.splice(0),
      ...[...document.querySelectorAll('[data-xss]')].map((e) => `${location.hash} still <${e.tagName.toLowerCase()} data-xss>`),
      ...[...document.querySelectorAll('a[href^="javascript:" i], [src^="javascript:" i]')].map((e) => `${location.hash} javascript: url`),
    ]).catch(() => []);
    const asText = await page.evaluate(() => document.body.innerText.includes('data-xss') || [...document.querySelectorAll('[aria-label],[title]')].some((e) => `${e.getAttribute('aria-label')}${e.title}`.includes('data-xss'))).catch(() => false);
    if (asText) shown[pass].push(r);
    if (found.length) hits.push({ pass, route: r, found: [...new Set(found)] });
  };
  // 1) 서버에서 온 공격 문자열 + 입력칸 채우기
  for (const r of [...ROUTES, ...extra]) await visit(r, 'server', true);
  // 2) 기기 저장소의 한글 문자열을 모두 공격 문자열로 바꾸고 다시 전 경로
  await page.evaluate(({ P, PL }) => {
    const poison = (v) => {
      if (typeof v === 'string') return /[가-힣]/.test(v) ? (v.length > 24 ? PL : P) : v;
      if (Array.isArray(v)) return v.map(poison);
      if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, poison(x)]));
      return v;
    };
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (!k.startsWith('liplab')) continue;
      const raw = localStorage.getItem(k);
      try { localStorage.setItem(k, JSON.stringify(poison(JSON.parse(raw)))); } catch { if (/[가-힣]/.test(raw)) localStorage.setItem(k, P); }
    }
    localStorage.setItem('liplab.rank.nick', P);
  }, { P, PL });
  const keys = await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('liplab')));
  for (const r of [...ROUTES, ...extra]) await visit(r, 'local', false);
  await browser.close();
  const result = { base: BASE, routes: ROUTES.length + extra.length, passes: 2, learner: Boolean(lid), seeded: log, localKeys: keys, hits, shownAsText: shown };
  if (OUT) fs.writeFileSync(OUT, JSON.stringify(result, null, 1));
  console.log(log.join('\n'));
  console.log(`local keys poisoned: ${keys.length} (${keys.join(', ')})`);
  console.log(`shown as harmless text — server pass: ${shown.server.length} routes (${shown.server.join(' ')})`);
  console.log(`shown as harmless text — local pass: ${shown.local.length} routes (${shown.local.join(' ')})`);
  console.log(`routes ${result.routes} x 2 passes, hits: ${hits.length}`);
  for (const h of hits) console.log(JSON.stringify(h));
}
main().catch((e) => { console.error(e); process.exit(1); });
