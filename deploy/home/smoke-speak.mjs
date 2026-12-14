// 말하기 채점 연기 시험: 로그인 → 말하기 연습 → 녹음 → 채점 요청 → 결과 표시를 공개 서버에서 끝까지 한 번 돌린다.
//   node deploy/home/smoke-speak.mjs --wav <16kHz 모노 WAV, 15초 이하> [--mic-wav <브라우저 마이크용>] --text "천천히 말씀해 주세요" [--base https://liplab.app] [--browser]
// 계정: 환경변수 SMOKE_EMAIL / SMOKE_PASSWORD (시험용 계정. 값은 출력하지 않는다). 없으면 --signup 으로 새로 만들고
//       끝에 DELETE /me 로 잠근다(실제 삭제는 유예 기간 뒤). 시험용 계정은 쓴 뒤 꼭 지울 것.
// WAV 는 저장소에 넣지 않는다(음성 자료 규칙). 합성 음성이면 충분하다:
//   Windows: Add-Type -AssemblyName System.Speech; $s = New-Object System.Speech.Synthesis.SpeechSynthesizer;
//            $s.SetOutputToWaveFile('x.wav', (New-Object System.Speech.AudioFormat.SpeechAudioFormatInfo(16000,16,1))); $s.Speak('천천히 말씀해 주세요')
//   (앞 0.5초 무음·뒤 무음을 붙이고 소리는 −20 dBFS 안팎이 좋다. 꽉 찬 소리는 채점기가 '다르게 들렸어요'로 보류할 수 있다.)
// --browser: 실제 화면에서 가짜 마이크로 녹음해 점수 자리에 글이 남는지까지 본다. Playwright 가 필요하다(PLAYWRIGHT_DIR 또는 설치된 playwright).
// 종료 코드: 0 통과 · 1 실패(어느 단계인지 출력). 점수 값·음성·계정 값은 출력하지 않는다.
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const args = process.argv.slice(2);
const opt = (k, d = '') => { const i = args.indexOf(`--${k}`); return i >= 0 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : d; };
const flag = (k) => args.includes(`--${k}`);
const base = opt('base', 'https://liplab.app').replace(/\/$/, '');
const wavPath = opt('wav');
const micWavPath = opt('mic-wav', wavPath); // 브라우저 가짜 마이크용(없으면 --wav). 마이크는 파일을 되풀이해 재생하므로 앞뒤 무음이 있는 쪽이 낫다
const text = opt('text', '천천히 말씀해 주세요');
if (!wavPath) { console.error('--wav <파일> 이 필요해요'); process.exit(2); }
const wav = readFileSync(wavPath);
const UA = 'liplab-smoke/1';
let failed = 0;
const step = (name, ok, extra = '') => { if (!ok) failed += 1; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${extra ? ` — ${extra}` : ''}`); return ok; };

// ── 쿠키 보관(웹 로그인과 같은 방식: __Host- 쿠키 + X-CSRF-Token) ──
let cookie = ''; let csrf = '';
async function call(method, route, { body, headers = {}, raw } = {}) {
  const r = await fetch(`${base}/api/v1${route}`, {
    method, headers: { 'User-Agent': UA, Origin: base, ...(cookie ? { Cookie: cookie } : {}), ...(csrf && method !== 'GET' ? { 'X-CSRF-Token': csrf } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}), ...headers },
    body: raw ?? (body ? JSON.stringify(body) : undefined), signal: AbortSignal.timeout(60000),
  });
  const set = r.headers.getSetCookie?.() ?? [];
  for (const c of set) { const [kv] = c.split(';'); const [k] = kv.split('='); if (/Max-Age=0|expires=Thu, 01 Jan 1970/i.test(c)) cookie = cookie.split('; ').filter((x) => !x.startsWith(`${k}=`)).join('; '); else cookie = [...cookie.split('; ').filter((x) => x && !x.startsWith(`${k}=`)), kv].join('; '); }
  const data = await r.json().catch(() => ({}));
  if (data?.csrfToken) csrf = data.csrfToken;
  return { status: r.status, data };
}

let email = process.env.SMOKE_EMAIL || ''; let password = process.env.SMOKE_PASSWORD || '';
let created = false;
try {
  const h = await call('GET', '/health');
  if (!step('서버 응답(health)', h.status === 200, String(h.status))) process.exit(1);

  if (!email) {
    if (!flag('signup')) { console.error('SMOKE_EMAIL/SMOKE_PASSWORD 가 없으면 --signup 을 붙여요'); process.exit(2); }
    email = `smoke-${Date.now().toString(36)}@example.com`; password = `Smoke-${Math.random().toString(36).slice(2, 10)}-9`;
    const s = await call('POST', '/auth/signup', { body: { email, password, displayName: '시험', client: 'web', consents: { terms: true, privacy: true } } });
    if (!step('가입(시험 계정)', s.status === 200 || s.status === 201, String(s.status))) process.exit(1);
    created = true;
  } else {
    const l = await call('POST', '/auth/login', { body: { email, password, client: 'web' } });
    if (!step('로그인', l.status === 200, String(l.status))) process.exit(1);
  }
  const ses = await call('GET', '/auth/session');
  step('세션 인식', ses.status === 200 && !!ses.data?.user, String(ses.status));
  const who = await call('GET', '/learners');
  const lid = Array.isArray(who.data) ? who.data[0]?.id : who.data?.items?.[0]?.id;
  if (!step('학습자 확인', !!lid, String(who.status))) process.exit(1);

  const t0 = Date.now();
  const c = await call('POST', `/learners/${lid}/speaking/check?text=${encodeURIComponent(text)}`, { raw: wav, headers: { 'Content-Type': 'audio/wav' } });
  const ms = Date.now() - t0;
  step('채점 요청 응답', c.status === 200, `${c.status}${c.data?.code ? ` ${c.data.code}` : ''}, ${ms} ms`);
  step('응답 모양(scorer.status)', ['scored', 'abstain'].includes(c.data?.scorer?.status), c.data?.scorer?.status ?? '없음');
  // 점수가 나오든 보류든 '이유'가 있어야 화면이 글을 남길 수 있다
  const sc = c.data?.scorer || {};
  step('점수 또는 보류 이유', (sc.status === 'scored' && ['low', 'mid', 'high'].includes(sc.band)) || (sc.status === 'abstain' && !!sc.abstain), sc.status === 'scored' ? `band ${sc.band}` : `abstain ${sc.abstain}`);
  step('채점 시간(15초 안)', ms < 15000, `${ms} ms`);
  const noAuth = await fetch(`${base}/api/v1/learners/${lid}/speaking/check?text=a`, { method: 'POST', headers: { 'Content-Type': 'audio/wav', 'User-Agent': UA, Origin: base }, body: wav.subarray(0, 100) });
  step('로그인 없이는 거절(401)', noAuth.status === 401, String(noAuth.status));

  if (flag('browser')) {
    const dir = process.env.PLAYWRIGHT_DIR;
    let chromium;
    try { ({ chromium } = await import(dir ? pathToFileURL(path.join(dir, 'playwright/index.mjs')).href : 'playwright')); } catch { step('브라우저 시험 준비(Playwright)', false, 'PLAYWRIGHT_DIR 에 node_modules 경로를 알려 주세요'); }
    if (chromium) {
      const browser = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', `--use-file-for-fake-audio-capture=${path.resolve(micWavPath)}`] });
      const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: 'ko-KR', permissions: ['microphone'], reducedMotion: 'reduce' });
      const page = await ctx.newPage();
      let checkStatus = 0;
      page.on('response', (r) => { if (/speaking\/check/.test(r.url())) checkStatus = r.status(); });
      await page.goto(`${base}/#/auth/email?next=%2Fpractice%2Fspeak`, { waitUntil: 'domcontentloaded', timeout: 30000 });
      await page.waitForSelector('#au-email', { timeout: 15000 });
      await page.fill('#au-email', email); await page.fill('#au-pw', password);
      await page.click('#au-form button[type="submit"]');
      const onSpeak = await page.waitForSelector('#nspk-start', { timeout: 20000 }).then(() => true, () => false);
      step('화면: 로그인 뒤 말하기 연습이 열림', onSpeak);
      if (onSpeak) {
        await page.click('#nspk-start'); await page.waitForTimeout(4500); await page.click('#nspk-stop');
        // 점수 또는 보류 이유가 점수 자리에 '남아' 있어야 한다(알림이 사라진 뒤에도)
        let shown = '';
        for (let i = 0; i < 40; i += 1) { await page.waitForTimeout(1000); shown = (await page.locator('#nspk-score').innerText().catch(() => '')).replace(/\s+/g, ' ').trim(); if (shown && !shown.includes('살펴') && shown !== '참고 점수') break; }
        await page.waitForTimeout(7000);
        const later = (await page.locator('#nspk-score').innerText().catch(() => '')).replace(/\s+/g, ' ').trim();
        step('화면: 채점 요청이 200', checkStatus === 200, String(checkStatus));
        step('화면: 점수 자리에 결과 글이 남아 있음', later.length > 8 && !later.includes('살펴보는 중'), later.slice(0, 60));
      }
      await browser.close();
    }
  }
} catch (e) {
  step('예외 없이 끝남', false, String(e?.message || e).slice(0, 120));
} finally {
  if (created) {
    const d = await call('DELETE', '/me', { body: { password } }).catch(() => ({ status: 0 }));
    console.log(`시험 계정 잠금(DELETE /me): ${d.status} — 실제 삭제는 유예 기간 뒤, 바로 지우려면 desk DB 에서 정리해요`);
  }
}
console.log(failed ? `${failed}개 실패` : '모두 통과');
process.exit(failed ? 1 : 0);
