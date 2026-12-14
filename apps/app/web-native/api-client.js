// 앱·웹 공통 API 호출. 웹=쿠키(+CSRF), 앱=Bearer 토큰 + 새로고침 자동.
// 결과는 던지지 않고 { ok, status, data, code, down } 로 돌려준다(기존 api-client.js 와 같은 모양).
import { isNativeApp, secureToken } from './native.js';

let config = { base: '/api/v1', origin: '', onLoginRequired: () => {}, native: undefined, getCsrf: async () => ({}) };
export function configure(c) { config = { ...config, ...c }; }
const useBearer = () => (config.native !== undefined ? config.native : isNativeApp());
const url = (p) => `${config.origin}${config.base}${p}`;

let refreshing = null;
/** 새로고침 토큰으로 새 access 를 받는다. 동시에 여러 요청이 401이어도 한 번만 호출. */
export function refreshTokens() {
  if (refreshing) return refreshing;
  refreshing = (async () => {
    const refresh = await secureToken.get('refresh');
    if (!refresh) return false;
    try {
      const res = await fetch(url('/auth/token/refresh'), {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ refreshToken: refresh }),
      });
      if (!res.ok) return false;
      const t = await res.json();
      await secureToken.set('access', t.accessToken);
      if (t.refreshToken) await secureToken.set('refresh', t.refreshToken);
      return true;
    } catch { return false; }
  })().finally(() => { refreshing = null; });
  return refreshing;
}

export async function logout() {
  if (!useBearer()) return;
  const refresh = await secureToken.get('refresh');
  if (refresh) {
    try { await fetch(url('/auth/token/revoke'), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ refreshToken: refresh }) }); } catch { /* 무시 */ }
  }
  await secureToken.clear();
}

export async function api(path, { method = 'GET', body, rawBody, contentType, signal } = {}) {
  const bearer = useBearer();
  const write = !['GET', 'HEAD', 'OPTIONS'].includes(method);
  const send = async () => {
    const headers = { Accept: 'application/json' };
    if (bearer) { const a = await secureToken.get('access'); if (a) headers.Authorization = `Bearer ${a}`; }
    else if (write) Object.assign(headers, await config.getCsrf());
    let payload;
    if (rawBody !== undefined) { payload = rawBody; if (contentType) headers['Content-Type'] = contentType; }
    else if (body !== undefined) { payload = JSON.stringify(body); headers['Content-Type'] = 'application/json'; }
    return fetch(url(path), { method, headers, body: payload, credentials: bearer ? 'omit' : 'same-origin', cache: 'no-store', signal });
  };
  const down = (e) => ({ ok: false, status: 0, data: null, code: e?.name === 'AbortError' ? 'ABORTED' : 'SERVER_UNAVAILABLE', down: true });
  let res;
  try { res = await send(); } catch (e) { return down(e); }
  if (res.status === 401 && bearer) {
    if (await refreshTokens()) {
      try { res = await send(); } catch (e) { return down(e); }
    }
    if (res.status === 401) { await secureToken.clear(); config.onLoginRequired(); }
  }
  const isJson = (res.headers.get('content-type') || '').toLowerCase().includes('json');
  const data = isJson ? await res.json().catch(() => null) : null;
  if (res.status >= 502 || (res.status === 500 && !isJson)) return { ok: false, status: res.status, data: null, code: 'SERVER_UNAVAILABLE', down: true };
  return { ok: res.ok, status: res.status, data, code: data?.code || (res.ok ? '' : 'BAD_REQUEST'), down: false };
}
export default { api, configure, refreshTokens, logout };
