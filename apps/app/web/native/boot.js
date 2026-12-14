// 앱(Capacitor) 안에서만 하는 연결. 웹에서는 아무것도 하지 않는다(맨 위에서 바로 끝남).
// 화면 코드(auth-client.js·api-client.js)는 그대로 두고, 앱에서는 fetch 를 한 겹 감싸서
//   · '/api/...' 요청 앞에 서버 주소를 붙이고 Bearer 토큰을 달고(쿠키·CSRF 대신)
//   · 로그인·가입·로그아웃은 토큰 경로(/auth/token/*)로 바꿔 보내고 토큰을 보안 저장소에 넣고
//   · 소셜 로그인은 외부 브라우저+딥링크 교환으로 하고
//   · 401 이면 새로고침 토큰으로 한 번 갱신한 뒤 다시 보낸다.
import { isNativeApp, platform, secureToken, setupChrome, onNetwork, haptic, keepAwake, scheduleReminder, cancelReminder, openLogin } from './native.js';
import { API_ORIGIN } from './config.js';

export const native = { isNativeApp, haptic, keepAwake, scheduleReminder, cancelReminder, openLogin };

if (typeof window !== 'undefined') window.LiplabNative = native;

if (isNativeApp()) installNative();

function installNative() {
  const realFetch = window.fetch.bind(window);
  const origin = window.LIPLAB_API_ORIGIN || API_ORIGIN || '';
  const client = platform() === 'ios' ? 'ios' : 'android';
  let refreshing = null;

  const json = (obj, status = 200) => new Response(JSON.stringify(obj), { status, headers: { 'content-type': 'application/json' } });
  const store = async (t) => { await secureToken.set('access', t.accessToken); await secureToken.set('refresh', t.refreshToken); };
  const bodyOf = (init) => { try { return JSON.parse(init.body); } catch { return {}; } };

  async function refresh() {
    if (refreshing) return refreshing;
    refreshing = (async () => {
      const rt = await secureToken.get('refresh');
      if (!rt) return false;
      try {
        const r = await realFetch(`${origin}/api/v1/auth/token/refresh`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ refreshToken: rt }) });
        if (!r.ok) return false;
        await store(await r.json());
        return true;
      } catch { return false; }
    })().finally(() => { refreshing = null; });
    return refreshing;
  }

  async function send(url, init, authed) {
    const headers = new Headers(init.headers || {});
    headers.delete('X-CSRF-Token');
    if (authed) { const a = await secureToken.get('access'); if (a) headers.set('Authorization', `Bearer ${a}`); }
    return realFetch(origin + url, { ...init, headers, credentials: 'omit' });
  }

  async function tokenCall(path, payload, init) {
    const r = await send(`/api/v1/auth/token/${path}`, { ...init, method: 'POST', body: JSON.stringify({ ...payload, client }) }, false);
    if (!r.ok) return r;
    const t = await r.clone().json();
    await store(t);
    return json({ user: t.user, session: t.session }); // 화면이 아는 모양(AuthOut)으로 돌려준다
  }

  // 소셜 로그인: 시작 응답은 비워 돌려주고(화면이 페이지를 옮기지 않게) 외부 브라우저 흐름은 따로 진행
  async function oauth(provider, init) {
    const b = bodyOf(init);
    if (b.mode === 'link') return null; // 연결은 로그인 상태에서 일반 경로로
    openLogin(provider, { origin }).then((res) => {
      if (res.ok) {
        const next = typeof b.next === 'string' && b.next.startsWith('/') ? b.next : '/today';
        location.hash = `#${next}`;
        location.reload();
      } else {
        window.dispatchEvent(new CustomEvent('liplab:login-failed', { detail: res }));
      }
    });
    return json({ provider, mode: 'login', authorizeUrl: '' });
  }

  window.fetch = async (input, init = {}) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.pathname + input.search : null;
    if (!url || !url.startsWith('/api/')) return realFetch(input, init);
    const method = (init.method || 'GET').toUpperCase();
    const path = url.split('?')[0];
    if (method === 'POST') {
      if (path === '/api/v1/auth/login') return tokenCall('login', bodyOf(init), init);
      if (path === '/api/v1/auth/signup') return tokenCall('signup', bodyOf(init), init);
      if (path === '/api/v1/auth/demo') return realFetch(origin + url, { ...init, credentials: 'omit' }).then(async (r) => { // 전시용 데모 로그인은 쿠키 대신 token 필드
        if (r.ok) { const d = await r.clone().json(); if (d.token) await secureToken.set('access', d.token); }
        return r;
      });
      if (path === '/api/v1/auth/logout') {
        const rt = await secureToken.get('refresh');
        const r = rt ? await send('/api/v1/auth/token/revoke', { ...init, method: 'POST', body: JSON.stringify({ refreshToken: rt }) }, false).catch(() => null) : null;
        await secureToken.clear();
        return r || json({ ok: true });
      }
      const m = /^\/api\/v1\/auth\/oauth\/([a-z]+)\/start$/.exec(path);
      if (m) { const r = await oauth(m[1], init); if (r) return r; }
    }
    let res = await send(url, init, true);
    if (res.status === 401 && !path.includes('/auth/token/')) {
      if (await refresh()) res = await send(url, init, true);
      if (res.status === 401 && path !== '/api/v1/auth/session') await secureToken.clear();
    }
    if (path === '/api/v1/me' && method === 'DELETE' && res.ok) await secureToken.clear(); // 계정 삭제 성공 → 토큰 지움
    return res;
  };

  setupChrome();
  onNetwork((online) => window.dispatchEvent(new CustomEvent('liplab:network', { detail: { online } })));
}
