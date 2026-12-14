// 공용 API 호출 도우미 (작업 WIRE)
// - auth-client와 같은 규칙: 같은 사이트 쿠키, 쓰기 요청에는 X-CSRF-Token
// - ensureLearner(): 로그인한 계정의 '나' 프로필 id를 돌려준다(없으면 만든다). 로그인 안 했으면 이유를 돌려준다.
import authClient from './auth-client.js';

const BASE = '/api/v1';
let learnerCache = null; // { id, userId }

async function csrfHeader() {
  let snap = authClient.getCachedSession();
  if (snap.authenticated && !snap.csrfToken) snap = await authClient.getSession({ force: true });
  return snap.csrfToken ? { 'X-CSRF-Token': snap.csrfToken } : {};
}

/** 결과는 { ok, status, data, code, down } 로 돌려주고 던지지 않는다. */
let observer = null;
/** 서버 호출이 실패했을 때 알려 달라고 등록한다(사용 기록 usage-log.js 가 쓴다). 주소·상태·코드만 넘기고 본문은 넘기지 않는다 */
export function setApiObserver(fn) { observer = typeof fn === 'function' ? fn : null; }
function watch(path, method, started, r) {
  if (observer && !r.ok && r.code !== 'ABORTED') { try { observer({ path, method, status: r.status, code: r.code, ms: Date.now() - started }); } catch { /* 기록이 안 돼도 호출은 그대로 */ } }
  return r;
}

export async function api(path, opts = {}) {
  const started = Date.now();
  return watch(path, opts.method || 'GET', started, await rawApi(path, opts));
}

async function rawApi(path, { method = 'GET', body, rawBody, contentType, signal, keepalive } = {}) {
  const headers = { Accept: 'application/json' };
  const write = !['GET', 'HEAD', 'OPTIONS'].includes(method);
  if (write) Object.assign(headers, await csrfHeader());
  let payload;
  if (rawBody !== undefined) { payload = rawBody; if (contentType) headers['Content-Type'] = contentType; }
  else if (body !== undefined) { payload = JSON.stringify(body); headers['Content-Type'] = 'application/json'; }
  let res;
  try {
    res = await fetch(`${BASE}${path}`, { method, headers, body: payload, credentials: 'same-origin', cache: 'no-store', signal, keepalive: keepalive || undefined });
  } catch (e) {
    return { ok: false, status: 0, data: null, code: e?.name === 'AbortError' ? 'ABORTED' : 'SERVER_UNAVAILABLE', down: true };
  }
  // 서버가 바쁠 때(503 + Retry-After: SERVER_BUSY·SCORER_BUSY): 그 시간 뒤 최대 2번 다시. 그동안 화면은 기존 로딩 표시 그대로. 그래도 안 되면 아래 기존 오류 처리.
  for (let n = 0; n < 2 && res.status === 503; n++) {
    const wait = Number(res.headers.get('retry-after'));
    if (!(wait > 0)) break;
    await new Promise((r) => setTimeout(r, Math.min(wait, 10) * 1000));
    try { res = await fetch(`${BASE}${path}`, { method, headers, body: payload, credentials: 'same-origin', cache: 'no-store', signal }); } catch (e) { return { ok: false, status: 0, data: null, code: e?.name === 'AbortError' ? 'ABORTED' : 'SERVER_UNAVAILABLE', down: true }; }
  }
  const ctype = (res.headers.get('content-type') || '').toLowerCase();
  const isJson = ctype.includes('json');
  const data = isJson ? await res.json().catch(() => null) : null;
  if (res.status >= 502 || (res.status === 500 && !isJson)) return { ok: false, status: res.status, data: null, code: 'SERVER_UNAVAILABLE', down: true };
  return { ok: res.ok, status: res.status, data, code: data?.code || (res.ok ? '' : 'BAD_REQUEST'), down: false };
}

/** { id } | { reason: 'login' | 'down' | 'error' } */
export async function ensureLearner() {
  let snap = authClient.getCachedSession();
  if (!snap.loaded || !snap.authenticated) snap = await authClient.getSession();
  if (snap.serverDown) return { reason: 'down' };
  if (!snap.authenticated) {
    // 전시용 서버는 자동 데모 로그인이 열려 있다(꺼져 있으면 404라 그냥 로그인 필요로 안내).
    try { await authClient.demoLogin(); snap = authClient.getCachedSession(); } catch { /* 일반 서버: 로그인 필요 */ }
    if (!snap.authenticated) return { reason: 'login' };
  }
  const uid = snap.user?.id || snap.user?.email || '';
  if (learnerCache && learnerCache.userId === uid) return { id: learnerCache.id };
  const list = await api('/learners');
  if (list.down) return { reason: 'down' };
  if (!list.ok) return { reason: 'error' };
  let me = (list.data || []).find((l) => l.kind === 'self') || (list.data || [])[0];
  if (!me) {
    const made = await api('/learners', { method: 'POST', body: { kind: 'self', displayName: (snap.user?.displayName || '나').slice(0, 40) } });
    if (!made.ok) return { reason: made.down ? 'down' : 'error' };
    me = made.data;
  }
  learnerCache = { id: me.id, userId: uid };
  return { id: me.id };
}

export function forgetLearner() { learnerCache = null; }
authClient.subscribe?.((s) => { if (!s?.authenticated) learnerCache = null; });
