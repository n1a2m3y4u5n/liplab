// COACH: AI 코치 화면(#/coach)을 여러 폭·상태로 찍는다. 서버(/coach/chat)는 가짜 응답으로 막는다(실제 API 호출 없음).
// 사용: node web/_qa/coach-shots.mjs [--base http://127.0.0.1:5199] [--out 폴더] [--w 390,834,1440] [--scale 100]
// 상태: gate(처음 쓸 때 동의 카드 → [동의하고 시작]) · first(첫 말) · plan(계획 카드) · applied(적용 뒤) · rule(서버 실패 → 규칙 추천) · limit(하루 한도) · motion(등장 프레임)
import fs from 'node:fs';
import { chromium } from 'playwright';

const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const BASE = arg('base', 'http://127.0.0.1:5199');
const OUT = arg('out', 'D:/work/liplab-app-builds/polish-shots/coach');
const WS = arg('w', '390,834,1440').split(',').map(Number);
const SCALE = arg('scale', '100');
fs.mkdirSync(OUT, { recursive: true });
const H = { 390: 844, 375: 667, 360: 780, 834: 1194, 1024: 768, 1280: 800, 1440: 900 };
const SESSION = { user: { id: 'qa', displayName: '윤수', email: 'qa@example.test', emailVerified: true, providers: ['naver'] }, session: { id: 's' }, csrfToken: 'x' };

function seed({ scale, agreed }) {
  try {
    if (agreed) localStorage.setItem('liplab.coach.consent.v1', JSON.stringify({ uid: 'qa', granted: true, v: '2026-12-17', t: Date.now() }));
    const p = JSON.parse(localStorage.getItem('liplab.dc1.v1') || '{}'); p.prefs = { ...(p.prefs || {}), size: scale }; p.startPoint = 1;
    localStorage.setItem('liplab.dc1.v1', JSON.stringify(p));
    if (localStorage.getItem('coach.seeded')) return;
    const DAY = 86400000; const now = Date.now();
    const cells = {}; for (const id of ['s1.distinguish', 's1.listen-only', 's1.speak', 's2.distinguish', 's2.lips', 's2.listen-only', 's2.speak']) cells[id] = { t: now - 3 * DAY, by: 'rule' };
    localStorage.setItem('liplab.curr.v1', JSON.stringify({ m6: 1, cells, rounds: [] }));
    const events = [];
    for (let i = 0; i < 6; i++) events.push({ t: now - DAY + i * 1000, kind: 'listen', pid: 'L3-4', item: '사과', ok: true, n: 2 });
    for (let i = 0; i < 3; i++) events.push({ t: now - DAY + 9000 + i * 1000, kind: 'listen', pid: 'L3-4', item: '소리', ok: false, pair: ['ㅅ', 'ㅈ'], chosen: '조리', n: 2 });
    events.push({ t: now - 2 * DAY, kind: 'listen', pid: 'L3-4', item: '자리', ok: false, pair: ['ㅈ', 'ㅅ'], chosen: '사리', n: 2 });
    localStorage.setItem('liplab.r5.learn.v1', JSON.stringify({ events, attempts: [] }));
    localStorage.setItem('coach.seeded', '1');
  } catch { /* 계속 */ }
}

const PLAN = {
  reply: '좋아요. 듣기는 줄이고 말하기를 늘렸어요.', source: 'ai', model: 'claude-haiku-5-5',
  plan: { minutes: 10, changed: 2, items: [
    { cellId: 's3.distinguish', title: '', kind: 'answers', count: 4, prev: 8, reason: 'ㅅ·ㅈ 짝' },
    { cellId: 's3.lips', title: '', kind: 'rounds', count: 2, prev: 2, reason: '입 모양' },
    { cellId: 's1.speak', title: '', kind: 'rounds', count: 6, prev: 3, reason: '말하기' },
  ] },
};

const browser = await chromium.launch({ args: ['--mute-audio'] });
const logs = [];
for (const w of WS) {
  for (const mode of ['gate', 'plan', 'rule', 'limit']) {
    const ctx = await browser.newContext({ viewport: { width: w, height: H[w] || 900 }, locale: 'ko-KR', deviceScaleFactor: 1, hasTouch: w < 1024 });
    await ctx.addInitScript(seed, { scale: SCALE, agreed: mode !== 'gate' });
    let consented = mode !== 'gate'; const consentPosts = [];
    const sent = [];
    await ctx.route('**/api/**', (route) => {
      const u = route.request().url(); const j = (o, s = 200) => route.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(o) });
      if (/\/auth\/(session|demo)/.test(u)) return j(SESSION);
      if (/\/consents/.test(u)) {
        if (route.request().method() === 'POST') { const b = route.request().postDataJSON(); consentPosts.push(b); consented = !!b.granted; return j({ kind: b.kind, version: b.version, granted: b.granted, learnerId: null, createdAt: new Date().toISOString() }, 201); }
        return j(consented ? [{ kind: 'coach_transfer', version: '2026-12-17', granted: true, learnerId: null, createdAt: new Date().toISOString() }] : []);
      }
      if (/\/coach\/chat/.test(u)) {
        if (!consented) return j({ code: 'CONSENT_REQUIRED', consent: 'coach_transfer', detail: 'AI 코치를 쓰려면 먼저 동의해 주세요.' }, 403);
        sent.push(route.request().postDataJSON());
        if (mode === 'rule') return j({ reply: '지금은 코치가 답하기 어려워요. 기록으로 정한 오늘 계획을 보여 드릴게요.', source: 'rule', plan: null, model: null });
        if (mode === 'limit') return j({ reply: '오늘은 코치와 이야기를 많이 했어요. 내일 다시 이야기해요. 오늘 계획은 그대로 쓸 수 있어요.', source: 'limit', plan: null, model: null });
        return new Promise((r) => setTimeout(r, 400)).then(() => j(PLAN));
      }
      return route.request().method() === 'GET' ? j({ detail: 'none' }, 404) : j({ ok: true });
    });
    const page = await ctx.newPage();
    page.on('pageerror', (e) => logs.push(`${w} ${mode} 오류 ${String(e).slice(0, 200)}`));
    page.on('console', (m) => { if (m.type() === 'error' && !/vibrate|Failed to load resource/.test(m.text())) logs.push(`${w} ${mode} ${m.text().slice(0, 160)}`); });
    await page.goto(`${BASE}/?nol=1#/coach`, { waitUntil: 'load' }).catch(() => {});
    const sfx = `${w}${SCALE !== '100' ? `-x${SCALE}` : ''}`;
    if (mode === 'gate') { // 동의 카드: 입력창 없음 → [동의하고 시작] → 대화
      await page.waitForSelector('#nco-gate', { timeout: 15000 }); await page.waitForTimeout(700);
      if (await page.$('#nco-text')) logs.push(`${w} gate 동의 전인데 입력창이 보임`);
      const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth); if (over > 0) logs.push(`${w} gate 가로 넘침 ${over}px`);
      await page.screenshot({ path: `${OUT}/gate-${sfx}.png` });
      await page.click('[data-act="agree"]');
      await page.waitForSelector('#nco-text', { timeout: 10000 }).catch(() => logs.push(`${w} gate 동의 뒤 입력창이 안 나옴`));
      if (!consentPosts.length || consentPosts[0].kind !== 'coach_transfer' || consentPosts[0].granted !== true) logs.push(`${w} gate 동의 기록이 안 감 ${JSON.stringify(consentPosts)}`);
      await page.waitForTimeout(500); await page.screenshot({ path: `${OUT}/gate-agreed-${sfx}.png` });
      // 다른 기기에서 끈 경우: 서버 403 → 보낸 말을 입력창에 돌려 두고 카드
      consented = false;
      await page.fill('#nco-text', '오늘 뭐부터 할까요'); await page.click('.nco-send');
      await page.waitForSelector('#nco-gate', { timeout: 10000 }).catch(() => logs.push(`${w} gate 403 뒤 카드가 안 나옴`));
      if (w === 390) { // 설정 > 개인정보 동의
        consented = true;
        await page.goto(`${BASE}/?nol=1#/settings/privacy`); await page.waitForSelector('#s8-box', { timeout: 10000 }); await page.waitForTimeout(800);
        await page.screenshot({ path: `${OUT}/settings-privacy-${sfx}.png` });
      }
      await ctx.close(); continue;
    }
    await page.waitForSelector('#nco-text', { timeout: 15000 });
    await page.waitForTimeout(900);
    if (mode === 'plan') await page.screenshot({ path: `${OUT}/first-${sfx}.png` });
    await page.fill('#nco-text', '오늘은 10분만, 말하기 위주로 할래');
    await page.click('.nco-send');
    if (mode === 'plan' && w === 390 && SCALE === '100') { // 모션 프레임: 보낸 직후·답 도착 직후
      fs.mkdirSync(`${OUT}/motion`, { recursive: true });
      await page.waitForTimeout(60); await page.screenshot({ path: `${OUT}/motion/send-60ms.png` });
      await page.waitForSelector('.nco-card'); await page.waitForTimeout(80); await page.screenshot({ path: `${OUT}/motion/reply-80ms.png` });
      await page.waitForTimeout(260); await page.screenshot({ path: `${OUT}/motion/reply-340ms.png` });
    }
    await page.waitForSelector(mode === 'limit' ? '.nco-msg.is-coach >> nth=1' : '.nco-card', { timeout: 10000 }).catch(() => logs.push(`${w} ${mode} 답이 안 보임`));
    await page.waitForTimeout(900);
    const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    if (over > 0) logs.push(`${w} ${mode} 가로 넘침 ${over}px`);
    await page.screenshot({ path: `${OUT}/${mode}-${sfx}.png` });
    if (mode === 'plan') {
      const body = sent[0] || {};
      const keys = Object.keys(body).sort().join(',');
      if (keys !== 'history,message,plan,summary') logs.push(`보낸 칸이 다름: ${keys}`);
      if (JSON.stringify(body).includes('qa@example.test') || JSON.stringify(body).includes('윤수')) logs.push('이름·이메일이 서버로 감');
      await page.click('[data-act="apply"]');
      await page.waitForTimeout(500);
      await page.screenshot({ path: `${OUT}/applied-${sfx}.png` });
      const saved = await page.evaluate(() => localStorage.getItem('liplab.coach.v1'));
      if (!saved || !saved.includes('s3.distinguish')) logs.push(`${w} 적용 저장 안 됨`);
      if (w === 390) fs.writeFileSync(`${OUT}/sent-body.json`, JSON.stringify(body, null, 1));
    }
    await ctx.close();
  }
}
await browser.close();
console.log(logs.length ? logs.join('\n') : '문제 없음');
console.log('찍음:', OUT);
