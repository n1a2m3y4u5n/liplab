// 앱(Capacitor) 안에서만 하는 연결. 웹에서는 아무것도 하지 않는다(맨 위에서 바로 끝남).
// 화면 코드(auth-client.js·api-client.js)는 그대로 두고, 앱에서는 fetch 를 한 겹 감싸서
//   · '/api/...' 요청 앞에 서버 주소를 붙이고 Bearer 토큰을 달고(쿠키·CSRF 대신)
//   · 로그인·가입·로그아웃은 토큰 경로(/auth/token/*)로 바꿔 보내고 토큰을 보안 저장소에 넣고
//   · 소셜 로그인은 외부 브라우저+딥링크 교환으로 하고
//   · 401 이면 새로고침 토큰으로 한 번 갱신한 뒤 다시 보낸다.
import { isNativeApp, platform, secureToken, setupChrome, hideSplash, installBackButton, onNetwork, haptic, keepAwake, scheduleReminder, cancelReminder, openLogin, installAuthCallback, notifications, review } from './native.js';
import { API_ORIGIN, EXHIBIT_BUILD } from './config.js';
import * as assets from './assets.js';
import { installAssetUi, assetUi } from './asset-ui.js';
import { runVersionCheck } from './version-check.js';

export const native = { hideSplash, isNativeApp, haptic, keepAwake, scheduleReminder, cancelReminder, openLogin, assets, notifications, review };

if (typeof window !== 'undefined') window.LiplabNative = native;
if (typeof window !== 'undefined' && EXHIBIT_BUILD && isNativeApp()) window.LIPLAB_EXHIBIT = true;

if (isNativeApp()) installNative();

function installNative() {
  installBackButton(); // 화면이 뜨기 전에 window.LIPLAB_NATIVE 를 둔다(back-key.js 가 붙음)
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
    const headers = new Headers(init.headers || {});
    headers.set('content-type', 'application/json'); // 화면이 본문 없이 부른 경우(전시 데모)도 JSON 으로 보낸다
    const r = await send(`/api/v1/auth/token/${path}`, { ...init, headers, method: 'POST', body: JSON.stringify({ ...payload, client }) }, false);
    if (!r.ok) return r;
    const t = await r.clone().json();
    await store(t);
    return json({ user: t.user, session: t.session }); // 화면이 아는 모양(AuthOut)으로 돌려준다
  }

  // 소셜 로그인: 시작 응답은 비워 돌려주고(화면이 페이지를 옮기지 않게) 외부 브라우저 흐름은 따로 진행
  const goNext = (n) => { location.hash = `#${typeof n === 'string' && n.startsWith('/') && !n.startsWith('//') ? n : '/today'}`; location.reload(); };
  const failed = (detail) => window.dispatchEvent(new CustomEvent('liplab:login-failed', { detail }));
  // 로그인 중 앱이 내려갔다가 딥링크로 새로 켜진 경우: 기다리던 화면이 없으니 여기서 마무리한다
  installAuthCallback({ origin, onResult: (res) => {
    if (res.ok) goNext(res.next);
    else location.hash = `#/auth?oauth_error=${res.reason === 'cancelled' ? 'cancelled' : 'failed'}`;
  } });
  async function oauth(provider, init) {
    const b = bodyOf(init);
    if (b.mode === 'link') return null; // 연결은 로그인 상태에서 일반 경로로
    openLogin(provider, { origin, next: b.next, onClosed: () => failed({ ok: false, reason: 'closed' }) }).then((res) => {
      if (res.ok) goNext(res.next || b.next);
      else failed(res);
    });
    return json({ provider, mode: 'login', authorizeUrl: '' });
  }

  assets.init({ origin, realFetch, ui: assetUi });
  // index.html 의 미리 불러오기(link preload)는 앱 안에서는 저장본 경로를 못 거치니 지운다(fetch 로 한 번만 받음)
  document.querySelectorAll('link[rel="preload"][href^="/dev-"]').forEach((l) => l.remove());

  window.fetch = async (input, init = {}) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.pathname + input.search : null;
    // 3D 얼굴·합성 음성: 저장본이 있으면 그것을, 없으면 받아서(처음 쓸 때) 내준다. 목록에 없으면 서버로 그대로.
    if (url && (url.startsWith('/dev-model/') || url.startsWith('/dev-tts/')) && !init.headers?.Range) {
      const local = await assets.resolve(url.split('?')[0]).catch(() => null);
      if (local) return local;
      return realFetch(origin + url, init);
    }
    if (!url || !url.startsWith('/api/')) return realFetch(input, init);
    const method = (init.method || 'GET').toUpperCase();
    const path = url.split('?')[0];
    if (method === 'POST') {
      if (path === '/api/v1/auth/login') return tokenCall('login', bodyOf(init), init);
      if (path === '/api/v1/auth/signup') return tokenCall('signup', bodyOf(init), init);
      if (path === '/api/v1/auth/demo') return tokenCall('demo', {}, init); // 전시용 데모 로그인도 토큰 한 쌍(쿠키 없음)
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

  // 화면 열기 딥링크: kr.liplab.app://open/<경로> → 앱 안 해시 경로로 이동(영문·숫자·-·/ 만 허용)
  const goto = (u) => { const m = /^kr\.liplab\.app:\/\/open(\/[a-z0-9\-/]*)$/.exec(u || ''); if (m) location.hash = `#${m[1]}`; };
  try { window.Capacitor.Plugins.App.addListener('appUrlOpen', ({ url }) => goto(url)); window.Capacitor.Plugins.App.getLaunchUrl?.().then((r) => goto(r?.url)).catch(() => {}); } catch { /* 앱 플러그인 없음 */ }
  // 약관·개인정보 처리방침·로그인 전 문의(legal-links.js 의 a[data-external]): 앱 안 브라우저로 연다(웹뷰가 앱 밖 페이지로 넘어가지 않게)
  document.addEventListener('click', (e) => {
    const a = e.target?.closest?.('a[data-external]');
    const B = window.Capacitor?.Plugins?.Browser;
    if (!a || !B || !/^https:\/\//.test(a.href)) return;
    e.preventDefault();
    B.open({ url: a.href }).catch(() => { location.href = a.href; });
  });
  setupChrome();
  setTimeout(hideSplash, 12000); // 첫 화면이 안 그려져도(오류) 로고가 영원히 남지 않게. 보통은 app.js 가 첫 화면 뒤에 바로 숨긴다
  installAssetUi();
  setTimeout(() => runVersionCheck({ origin, realFetch }).catch(() => {}), 2500); // 시작 때 한 번 앱 버전 확인(오프라인이면 건너뜀)
  // 와이파이면 이 기기에 맞는 3D 얼굴과 기본 음성을 조용히 미리 받는다(없으면 처음 쓸 때 받음)
  setTimeout(async () => { const t = assets.pickTier(); await assets.prefetch({ kind: 'model', tier: t }); await assets.prefetch({ kind: 'tts', group: 'core' }); }, 4000);
  onNetwork((online) => window.dispatchEvent(new CustomEvent('liplab:network', { detail: { online } })));
}
