// 웹 모드 오류 0 + 토큰 새로고침 흐름 시험(가짜 서버). 실행:
//   node apps/app/web-native/native.test.mjs
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const { chromium } = createRequire(process.env.PW_FROM || 'D:/work/liplab-next/apps/web/package.json')('playwright');

// ── 가짜 서버 ──
let access = 'A1', refresh = 'R1', refreshCalls = 0, rejectRefresh = false;
const log = [];
const server = createServer((req, res) => {
  const path = req.url.split('?')[0];
  if (path === '/native.js') { res.setHeader('content-type', 'text/javascript'); return res.end(readFileSync(join(here, 'native.js'))); }
  if (path === '/api-client.js') { res.setHeader('content-type', 'text/javascript'); return res.end(readFileSync(join(here, 'api-client.js'))); }
  if (path === '/') { res.setHeader('content-type', 'text/html'); return res.end('<!doctype html><title>t</title>'); }
  let body = '';
  req.on('data', (c) => (body += c));
  req.on('end', () => {
    const json = (code, obj) => { res.statusCode = code; res.setHeader('content-type', 'application/json'); res.end(JSON.stringify(obj)); };
    log.push(`${req.method} ${path} ${req.headers.authorization || ''}`);
    if (path === '/api/v1/auth/token/refresh') {
      refreshCalls++;
      if (rejectRefresh || JSON.parse(body).refreshToken !== refresh) return json(401, { code: 'BAD_REFRESH' });
      access = 'A2'; refresh = 'R2';
      return json(200, { accessToken: access, refreshToken: refresh });
    }
    if (path === '/api/v1/me') {
      if (req.headers.authorization !== `Bearer ${access}`) return json(401, { code: 'EXPIRED' });
      return json(200, { name: 'ok' });
    }
    json(404, { code: 'NO' });
  });
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const origin = `http://127.0.0.1:${server.address().port}`;

const browser = await chromium.launch();
let failed = 0;
const check = (name, cond, extra = '') => { console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${cond ? '' : '  ' + extra}`); if (!cond) failed++; };

// ── 1) 웹 모드: 전부 조용히, 오류 0 ──
{
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(origin + '/');
  const r = await page.evaluate(async (o) => {
    const n = await import(o + '/native.js');
    const out = {};
    out.native = n.isNativeApp();
    out.platform = n.platform();
    await n.haptic('tap'); await n.haptic('ok'); await n.haptic('retry');
    await n.keepAwake(true); await n.keepAwake(false);
    await n.secureToken.set('access', 'x'); out.tok = await n.secureToken.get('access'); await n.secureToken.clear(); out.tokAfter = await n.secureToken.get('access');
    out.reminder = await n.scheduleReminder();
    out.apple = await n.appleSignIn();
    out.audio = await n.audioSession.playback();
    await n.setupChrome();
    const seen = []; const off = n.onNetwork((v) => seen.push(v)); off();
    out.net = seen;
    return out;
  }, origin);
  check('웹: isNativeApp=false, platform=web', r.native === false && r.platform === 'web', JSON.stringify(r));
  check('웹: 토큰 저장·읽기·지우기', r.tok === 'x' && r.tokAfter === null, JSON.stringify(r));
  check('웹: 알림·애플·오디오 세션은 unsupported 로 조용히', r.reminder.ok === false && r.apple.ok === false && r.audio.ok === false);
  check('웹: onNetwork 가 현재 상태 한 번 알려 줌', r.net[0] === true, JSON.stringify(r.net));
  check('웹: 페이지 오류·콘솔 오류 0', errors.length === 0, errors.join(' | '));
  await page.close();
}

// ── 2) 앱 모드(Bearer) 새로고침 흐름 ──
async function appRun(fn, arg) {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(origin + '/');
  const out = await page.evaluate(fn, arg);
  check('  페이지 오류 0', errors.length === 0, errors.join(' | '));
  await page.close();
  return out;
}

{
  access = 'A1'; refresh = 'R1'; refreshCalls = 0; log.length = 0;
  const r = await appRun(async (o) => {
    const n = await import(o + '/native.js');
    const c = await import(o + '/api-client.js');
    let loginCalls = 0;
    c.configure({ origin: o, native: true, onLoginRequired: () => loginCalls++ });
    await n.secureToken.set('access', 'A0'); // 만료된 토큰
    await n.secureToken.set('refresh', 'R1');
    const a = await c.api('/me');
    const b = await Promise.all([c.api('/me'), c.api('/me'), c.api('/me')]);
    return { a, b: b.map((x) => x.ok), loginCalls, access: await n.secureToken.get('access'), refresh: await n.secureToken.get('refresh') };
  }, origin);
  check('401 → 새로고침 1회 → 재시도 성공', r.a.ok && r.a.data.name === 'ok', JSON.stringify(r.a));
  check('새 토큰 저장(A2/R2)', r.access === 'A2' && r.refresh === 'R2', `${r.access}/${r.refresh}`);
  check('이후 요청은 새로고침 없이 성공, 로그인 화면 호출 0', r.b.every(Boolean) && r.loginCalls === 0 && refreshCalls === 1, `refreshCalls=${refreshCalls}`);
}

{
  access = 'A1'; refresh = 'R1'; refreshCalls = 0; rejectRefresh = false;
  const r = await appRun(async (o) => {
    const n = await import(o + '/native.js');
    const c = await import(o + '/api-client.js');
    c.configure({ origin: o, native: true });
    await n.secureToken.set('access', 'A0'); await n.secureToken.set('refresh', 'R1');
    // 동시 3개가 모두 401 이어도 새로고침은 1번
    const rs = await Promise.all([c.api('/me'), c.api('/me'), c.api('/me')]);
    return rs.map((x) => x.ok);
  }, origin);
  check('동시 401 3건 → 새로고침 1번, 모두 성공', r.every(Boolean) && refreshCalls === 1, `ok=${r} calls=${refreshCalls}`);
}

{
  access = 'A1'; refresh = 'R1'; refreshCalls = 0; rejectRefresh = true;
  const r = await appRun(async (o) => {
    const n = await import(o + '/native.js');
    const c = await import(o + '/api-client.js');
    let loginCalls = 0;
    c.configure({ origin: o, native: true, onLoginRequired: () => loginCalls++ });
    await n.secureToken.set('access', 'A0'); await n.secureToken.set('refresh', 'R1');
    const a = await c.api('/me');
    return { status: a.status, loginCalls, access: await n.secureToken.get('access') };
  }, origin);
  check('새로고침도 거절 → 로그인 화면 1회, 토큰 삭제', r.status === 401 && r.loginCalls === 1 && r.access === null && refreshCalls === 1, JSON.stringify(r));
}

{
  const r = await appRun(async (o) => {
    const c = await import(o + '/api-client.js');
    c.configure({ origin: 'http://127.0.0.1:1', native: false });
    return await c.api('/me');
  }, origin);
  check('서버 꺼짐 → 던지지 않고 down:true', r.down === true && r.code === 'SERVER_UNAVAILABLE', JSON.stringify(r));
}

{
  const r = await appRun(async (o) => {
    const n = await import(o + '/native.js');
    const { verifier, challenge } = await n.makePkce();
    const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
    const again = btoa(String.fromCharCode(...new Uint8Array(d))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    return { len: verifier.length, ok: again === challenge, web: await n.openLogin('kakao') };
  }, origin);
  check('PKCE: verifier 43~128자, challenge=S256(verifier)', r.len >= 43 && r.len <= 128 && r.ok, JSON.stringify(r));
  check('웹에서 openLogin 은 아무 일 없이 web:true', r.web.web === true);
}

await browser.close();
server.close();
console.log(failed ? `\n${failed}건 실패` : '\n전부 통과');
process.exit(failed ? 1 : 0);
