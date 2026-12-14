// 작업 REAL — 새 사용자(빈 저장소)로 모든 경로를 열어 시안 값 문자열이 나오는지 검사한다.
// 사용: node web/_qa/real-scan.mjs [주소=http://127.0.0.1:4173]  (npx vite build → npx vite preview --port 4173. 개발 서버는 JSON 가져오기가 안 돼서 쓰지 않는다) [출력폴더]   (개발 서버가 떠 있어야 함. 전시 모드 아님)
// 하는 일: 경로마다 빈 저장소로 열기 → 화면 글자에서 시안 값 찾기 → 가로 넘침 · 콘솔 오류 세기 → 390·1440 사진.
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
const require = createRequire('D:/work/liplab-next/package.json');
const { chromium } = require('playwright');

const BASE = process.argv[2] || 'http://127.0.0.1:4173';
const OUT = process.argv[3] || 'D:/work/liplab-app/apps/app/web/_qa/real-out';
fs.mkdirSync(OUT, { recursive: true });

// routes.js 의 경로(:id 는 1로) + 질문 값이 다른 화면 몇 개
const src = fs.readFileSync('D:/work/liplab-app/apps/app/web/routes.js', 'utf8');
const base = [...src.matchAll(/path: '([^']+)'/g)].map((m) => m[1].replace(':id', '1'));
const EXTRA = ['/today?state=empty', '/today?state=done', '/onboarding/sound-check?full=1', '/records/trends?state=empty', '/practice/listen?unit=L2'];
const ROUTES = [...new Set([...base, ...EXTRA])];

// 시안 값 — 하나라도 나오면 걸린다
const SEED = [
  ['예시 이름', /김영숙|영숙|남윤수|yeongsuk@example/],
  ['랭킹 이웃', /맑은파도|봄날산책|조용한아침|따뜻한차/],
  ['시안 시즌·리그', /12월 둘째 주 시즌|은 리그|구리 리그|생활 낱말과 인사/],
  ['시안 지난 날짜', /12월 (4|6|8|9)일(?!, 기록 없음)/],
  ['시안 주제', /겨울 병원·약국 표현|감기 접수부터/],
  ['시안 저장 카드', /삼천오백 원|2번 진료실로 들어오세요|예약자 이름은|다음 주 치과 스케일링|체크카드 재발급|카페에서 주문하고 기다리기/],
  ['시안 어려운 말', /소 \/ 조|공 \/ 콩|오이 \/ 우유|불 \/ 풀|밤 \/ 맘|사천이백 원/],
  ['시안 점수', /실전 입문|실전 1단계|58\s*%|62\s*%|35\s*%|96분|최고 14문제|최고 180m|최고 12손님/],
  ['시안 오늘', /3단계 · ㅅ과 ㅈ|복습 예약 · 공|ㅅ·ㅈ 듣기 5분/],
];

const out = [];
const hits = [];
async function scan(width) {
  const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const ctx = await browser.newContext({ viewport: { width, height: width < 600 ? 844 : 900 }, locale: 'ko-KR', hasTouch: width < 600, permissions: [] });
  await ctx.addInitScript(() => { try { localStorage.clear(); sessionStorage.clear(); } catch { /* */ } });
  // 서버 없이: 로그인한 새 사용자(이름 '나' = 소셜 가입 직후 기본값)만 흉내 내고 나머지 /api 는 빈 답
  await ctx.route('**/api/**', (route) => {
    const u = route.request().url();
    if (/\/auth\/session/.test(u)) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ user: { id: 'scan', displayName: '나', email: 'scan@example.test', emailVerified: true }, session: { id: 's' }, csrfToken: 'x' }) });
    return route.fulfill({ status: 404, contentType: 'application/json', body: '{"detail":"none"}' });
  });
  const page = await ctx.newPage();
  let log = [];
  page.on('console', (m) => { if (m.type() === 'error') log.push(m.text().slice(0, 160)); });
  page.on('pageerror', (e) => log.push(`pageerror ${String(e).slice(0, 200)}`));
  for (let i = 0; i < ROUTES.length; i++) {
    const r = ROUTES[i];
    log = [];
    const [p, q = ''] = r.split('?');
    await page.goto(`${BASE}/?nol=1&k=${i}-${width}${q ? `&${q}` : ''}#${p}`, { waitUntil: 'load' }).catch(() => {});
    await page.waitForTimeout(1500);
    const info = await page.evaluate(() => ({
      text: document.body.innerText,
      attrs: [...document.querySelectorAll('[aria-label],[title],[alt]')].map((e) => e.getAttribute('aria-label') || e.title || e.getAttribute('alt') || '').join('\n'),
      over: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      hash: location.hash,
    }));
    const hay = `${info.text}\n${info.attrs}`;
    const found = SEED.filter(([, re]) => re.test(hay)).map(([name, re]) => `${name}:${(hay.match(re) || [''])[0]}`);
    const realErr = log.filter((l) => !/navigator.vibrate|Failed to load resource|net::ERR|\/api\/|status of 5|status of 4|WebGL|dev-model|dev-tts|dev-sound|dev-lips|favicon/.test(l));
    const row = { width, route: r, landed: info.hash, over: info.over, errors: realErr.length, seed: found };
    out.push(row);
    if (found.length || info.over > 0 || realErr.length) hits.push({ ...row, errs: realErr.slice(0, 2) });
    const name = `${String(i).padStart(2, '0')}-${r.replace(/[\/?=&]/g, '_')}-${width}`;
    if (process.env.SHOTS !== '0') await page.screenshot({ path: path.join(OUT, `${name}.png`) }).catch(() => {});
    fs.writeFileSync(path.join(OUT, `${name}.txt`), info.text);
  }
  await browser.close();
}
for (const w of [390, 1440]) await scan(w);
fs.writeFileSync(path.join(OUT, 'summary.json'), JSON.stringify({ total: out.length, routes: ROUTES.length, hits }, null, 1));
console.log(`경로 ${ROUTES.length}개 × 390·1440 = ${out.length}번 검사`);
console.log(`시안 값 나옴: ${hits.filter((h) => h.seed.length).length} · 가로 넘침: ${hits.filter((h) => h.over > 0).length} · JS 오류: ${hits.filter((h) => h.errors).length}`);
for (const h of hits) console.log(`${h.width} ${h.route} → ${h.landed}${h.over > 0 ? ` 넘침${h.over}` : ''}${h.errors ? ` 오류:${h.errs.join('|')}` : ''}${h.seed.length ? ` 시안:${h.seed.join(', ')}` : ''}`);
process.exit(hits.length ? 1 : 0);
