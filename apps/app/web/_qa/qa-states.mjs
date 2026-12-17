// QA: 길을 열기만 해서는 안 보이는 '상태' 화면(시작 뒤·정답/오답·모달 등)을 눌러서 찍고 같은 자동 검사를 돌린다.
// 사용: node web/_qa/qa-states.mjs [--vp phone|pc|tab|land] [--scale 100|200] [--out 폴더] [--only 이름,..]
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
// Playwright 헤드리스 Chromium(159.0.8154.6)은 SpeechRecognition.available({processLocally}) 를 부르면 탭이 죽는다(실제 Chrome 158·Edge 159 는 정상). 도구에서만 막는다.
const STUB_SR = () => { const S = window.SpeechRecognition || window.webkitSpeechRecognition; if (S) S.available = async () => 'unavailable'; };

const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const BASE = arg('base', 'http://127.0.0.1:4173');
const VP = arg('vp', 'phone'); const SCALE = arg('scale', '100');
const OUT = arg('out', 'D:/work/liplab-qa/_qa-out'); const ONLY = arg('only', '');
const VPS = { phone: { width: 390, height: 844, touch: true }, land: { width: 844, height: 390, touch: true }, tab: { width: 834, height: 1194, touch: true }, pc: { width: 1440, height: 900, touch: false } };
const vp = VPS[VP];
const dir = path.join(OUT, 'shots', `state-${VP}-${SCALE}`); fs.mkdirSync(dir, { recursive: true });

const MAIN = '.n-btn.is-main:not(:disabled)';
// 장면: [이름, 길, 행동들]. 행동: ['click', 선택자], ['wait', ms], ['shot', 이름], ['type', 선택자, 글]
const SCENES = [
  ['listen-start', '/practice/listen', [['wait', 2500], ['shot', 'q']]],
  ['listen-pick1', '/practice/listen', [['wait', 2500], ['click', '.n-answer:nth-of-type(1)'], ['wait', 1200], ['shot', 'a']]],
  ['listen-pick2', '/practice/listen', [['wait', 2500], ['click', '.n-answer:nth-of-type(2)'], ['wait', 1200], ['shot', 'a']]],
  ['listen-pick-all', '/practice/listen', [['wait', 2500], ['click', '.n-answer:nth-of-type(1)'], ['wait', 900], ['click', '.n-answer:nth-of-type(2)'], ['wait', 900], ['shot', 'a']]],
  ['lipread-pick1', '/practice/lipread', [['wait', 4000], ['shot', 'q'], ['click', '.n-answer:nth-of-type(1)'], ['wait', 1500], ['shot', 'a']]],
  ['lipread-pick2', '/practice/lipread', [['wait', 4000], ['click', '.n-answer:nth-of-type(2)'], ['wait', 1500], ['shot', 'a']]],
  ['speak', '/practice/speak', [['wait', 2000], ['shot', 'q'], ['click', '.n-round'], ['wait', 1500], ['shot', 'rec']]],
  ['review', '/practice/review', [['wait', 2000], ['shot', 'q']]],
  ['quiz-start', '/play/quiz', [['click', MAIN], ['wait', 3500], ['shot', 'run'], ['click', '.n-answer:nth-of-type(1)'], ['wait', 1000], ['shot', 'a1'], ['click', '.n-answer:nth-of-type(2)'], ['wait', 1000], ['shot', 'a2']]],
  ['ball-start', '/play/ball', [['click', MAIN], ['wait', 2500], ['shot', 'run']]],
  ['situation-start', '/play/situation', [['click', MAIN], ['wait', 3000], ['shot', 'run']]],
  ['route-start', '/play/route', [['click', MAIN], ['wait', 3000], ['shot', 'run']]],
  ['twenty-start', '/play/twenty', [['click', MAIN], ['wait', 3000], ['shot', 'run']]],
  ['hidden-start', '/play/hidden', [['click', MAIN], ['wait', 3000], ['shot', 'run']]],
  ['riddle-start', '/play/riddle', [['click', MAIN], ['wait', 3000], ['shot', 'run'], ['click', '.n-answer:nth-of-type(1)'], ['wait', 1000], ['shot', 'a1']]],
  ['rank-start', '/rank', [['click', MAIN], ['wait', 4000], ['shot', 'run'], ['click', '.n-answer:nth-of-type(1)'], ['wait', 900], ['shot', 'a1']]],
  ['today-empty', '/today?state=empty', [['wait', 1500], ['shot', 's']]],
  ['today-done', '/today?state=done', [['wait', 1500], ['shot', 's']]],
  ['records-empty', '/records?state=empty', [['wait', 1500], ['shot', 's']]],
  ['sound-check-start', '/onboarding/sound-check', [['click', '#o4-start'], ['wait', 1500], ['shot', 's1']]],
  ['level-q1', '/onboarding/level', [['wait', 1200], ['shot', 'q1'], ['click', '.n-pick__opt, .n-answer, .nf-cell'], ['wait', 900], ['shot', 'q2']]],
  ['my-situation-made', '/practice/my-situation', [['wait', 1200], ['shot', 'setup'], ['click', MAIN], ['wait', 2500], ['shot', 'after1']]],
  ['complete', '/practice/complete', [['wait', 1500], ['shot', 's']]],
  ['account-signed-in', '/settings/account', [['wait', 1500], ['shot', 's']]],
  ['auth-email-error', '/auth/email', [['wait', 1200], ['click', 'form [type=submit], form .n-btn.is-main, button.n-btn.is-main'], ['wait', 900], ['shot', 'err']]],
  ['cards-show', '/cards/show', [['wait', 1500], ['shot', 's']]],
  ['cards-across', '/cards/across', [['wait', 1500], ['shot', 's']]],
  ['contact-send-empty', '/help/contact', [['wait', 1200], ['click', 'button.n-btn.is-main'], ['wait', 900], ['shot', 'err']]],
  ['error-offline', '/error?type=offline', [['wait', 1200], ['shot', 's']]],
  ['not-found', '/zzz-no-such', [['wait', 1500], ['shot', 's']]],
];
let scenes = SCENES;
if (ONLY) { const s = new Set(ONLY.split(',')); scenes = SCENES.filter((x) => s.has(x[0])); }

const SESSION = { user: { id: 'qa', displayName: '윤수', email: 'qa@example.test', emailVerified: true, providers: ['naver'] }, session: { id: 's' }, csrfToken: 'x' };
const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--mute-audio', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, locale: 'ko-KR', hasTouch: vp.touch, permissions: ['microphone'] });
await ctx.addInitScript(STUB_SR);
await ctx.addInitScript(({ scale }) => { try { const cur = JSON.parse(localStorage.getItem('liplab.dc1.v1') || '{}'); cur.prefs = { ...(cur.prefs || {}), size: scale }; localStorage.setItem('liplab.dc1.v1', JSON.stringify(cur)); } catch { /* */ } }, { scale: SCALE });
await ctx.route('**/api/**', (route) => {
  const u = route.request().url(); const j = (o, s = 200) => route.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(o) });
  if (/\/auth\/(session|demo)/.test(u)) return j(SESSION);
  return route.request().method() === 'GET' ? j({ detail: 'none' }, 404) : j({ ok: true });
});
const page = await ctx.newPage();
let logs = [];
page.on('pageerror', (e) => logs.push(`pageerror ${String(e).slice(0, 200)}`));
page.on('console', (m) => { if (m.type() === 'error' && !/vibrate|Failed to load resource/.test(m.text())) logs.push(m.text().slice(0, 160)); });
const notes = [];
for (const [name, route, acts] of scenes) {
  logs = [];
  const [p, q = ''] = route.split('?');
  await page.goto(`${BASE}/?nol=1&clean=1&k=${Math.random().toString(36).slice(2, 7)}${q ? `&${q}` : ''}#${p}`, { waitUntil: 'load' }).catch(() => {});
  const miss = [];
  for (const a of acts) {
    try {
      if (a[0] === 'wait') await page.waitForTimeout(a[1]);
      else if (a[0] === 'click') await page.locator(a[1]).first().click({ timeout: 2500 });
      else if (a[0] === 'type') await page.locator(a[1]).first().fill(a[2]);
      else if (a[0] === 'shot') await page.screenshot({ path: path.join(dir, `${name}-${a[1]}.png`) });
    } catch (e) { miss.push(`${a[0]} ${a[1]}`); await page.screenshot({ path: path.join(dir, `${name}-miss.png`) }).catch(() => {}); }
  }
  const info = await page.evaluate(() => ({ hash: location.hash, over: document.documentElement.scrollWidth - document.documentElement.clientWidth, text: document.body.innerText.slice(0, 160).replace(/\s+/g, ' ') })).catch(() => ({}));
  notes.push({ name, route, ...info, miss, logs: logs.slice(0, 3) });
  console.log(name, info.hash, miss.length ? `못 누름: ${miss.join(' | ')}` : '', logs.length ? `로그 ${logs.length}` : '');
}
await browser.close();
fs.mkdirSync(path.join(OUT, 'json'), { recursive: true });
fs.writeFileSync(path.join(OUT, 'json', `state-${VP}-${SCALE}.json`), JSON.stringify(notes, null, 1));
