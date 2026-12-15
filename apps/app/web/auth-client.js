// 공용 인증 클라이언트 (window.liplabAuth)
// - fetch 감싸기: same-origin 쿠키, X-CSRF-Token 자동 첨부, 401 시 세션 캐시 초기화, 서버 꺼짐 감지
// - 세션 조회 캐시(TTL + 중복 요청 합치기), 구독자 알림, requireLogin(next)

const API_BASE = '/api/v1';
const SERVER_DOWN_MSG = '지금은 로그인할 수 없어요, 연습은 그대로 돼요';

const ERROR_TEXT = {
  INVALID_CREDENTIALS: '이메일이나 비밀번호가 맞지 않아요.',
  EMAIL_UNAVAILABLE: '이미 사용 중인 이메일이에요. 로그인해 주세요.',
  WEAK_PASSWORD: '비밀번호는 8자 이상으로, 흔하지 않게 지어 주세요.',
  ACCOUNT_LOCKED: '시도가 많았어요. 15분 뒤에 다시 해 주세요.',
  ACCOUNT_PENDING_DELETION: '삭제 예정 계정이에요. 계정 복구에서 되살릴 수 있어요.',
  REAUTH_FAILED: '입력한 정보가 맞지 않아요. 다시 확인해 주세요.',
  SAME_PASSWORD: '지금 비밀번호와 다르게 적어 주세요.',
  RESET_LINK_INVALID: '링크가 맞지 않거나 시간이 지났어요. 문의하기로 새 링크를 받아 주세요.',
  CSRF_FAILED: '보안 확인에 실패했어요. 새로고침 뒤 다시 해 주세요.',
  RATE_LIMITED: '요청이 많아요. 잠시 뒤에 다시 해 주세요.',
  OAUTH_PROVIDER_UNAVAILABLE: '지금은 이 로그인 방식을 쓸 수 없어요.',
  OAUTH_EMAIL_EXISTS: '이 이메일로 이미 가입된 계정이 있어요. 로그인한 뒤 연결해 주세요.',
  IDENTITY_IN_USE: '이미 다른 계정에 연결된 소셜 계정이에요.',
  PROVIDER_ALREADY_LINKED: '이미 연결된 로그인 수단이에요.',
  SOCIAL_ALREADY_LINKED: '외부 로그인은 한 계정에 하나만 연결할 수 있어요.',
  LAST_LOGIN_METHOD: '마지막 로그인 수단은 해제할 수 없어요. 다른 방법을 먼저 연결해 주세요.',
  VALIDATION_FAILED: '입력한 값을 다시 확인해 주세요.',
  CONFLICT: '처리할 수 없는 상태예요. 새로고침 뒤 다시 확인해 주세요.',
  SERVER_UNAVAILABLE: SERVER_DOWN_MSG,
};

let state = {
  user: null,
  session: null,
  csrfToken: null,
  loaded: false,
  serverDown: false,
  checkedAt: 0,
};

let inflightSession = null;
let providersCache = null;
const listeners = new Set();

function notify() {
  const snap = getCachedSession();
  listeners.forEach((fn) => {
    try { fn(snap); } catch { /* ignore */ }
  });
}

function setSignedIn(data) {
  state = {
    user: data.user || null,
    session: data.session || null,
    csrfToken: data.csrfToken || state.csrfToken || null,
    loaded: true,
    serverDown: false,
    checkedAt: Date.now(),
  };
  // 이메일·비밀번호 계정이면 이 기기에 기억해 둔다: 로그인 화면에 이메일 단추가 없어서, 로그아웃 뒤 다시 들어올 작은 링크를 보여 준다(au-start)
  if (state.user?.hasPassword && state.user.email) { try { localStorage.setItem('liplab.auth.email.v1', '1'); } catch { /* 저장소 없음 */ } }
  notify();
}

function setSignedOut({ serverDown = false } = {}) {
  state = {
    user: null,
    session: null,
    csrfToken: null,
    loaded: true,
    serverDown,
    checkedAt: Date.now(),
  };
  notify();
}

export function getCachedSession() {
  return {
    user: state.user,
    session: state.session,
    csrfToken: state.csrfToken,
    loaded: state.loaded,
    serverDown: state.serverDown,
    authenticated: Boolean(state.user),
  };
}

export function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function errorMessage(err, fallback = '처리에 실패했어요. 다시 해 주세요.') {
  if (!err) return fallback;
  if (err.serverDown || err.code === 'SERVER_UNAVAILABLE') return SERVER_DOWN_MSG;
  if (err.code && ERROR_TEXT[err.code]) return ERROR_TEXT[err.code];
  if (err.detail) return err.detail;
  return fallback;
}

export function sanitizeNext(raw) {
  if (!raw || typeof raw !== 'string') return '/today';
  const v = raw.trim().replace(/^#/, '');
  if (!v.startsWith('/') || v.startsWith('//') || v.includes('://') || v.includes('\\')) return '/today';
  return v;
}

export function maskEmail(email) {
  if (!email || !email.includes('@')) return email || '';
  const [local, domain] = email.split('@');
  if (local.length <= 2) return `${local[0] || ''}*@${domain}`;
  return `${local.slice(0, 2)}***@${domain}`;
}

export function formatAccountLabel(user) {
  if (!user) return '로그인 안 함';
  const name = (user.displayName || '').trim();
  if (name && name !== '나') return name;
  return maskEmail(user.email || '') || '내 계정'; // 이메일 없는 소셜 가입(서버가 빈 값으로 보냄)은 이름이 없을 때 '내 계정'
}

export class AuthApiError extends Error {
  constructor({ status = 0, code = 'BAD_REQUEST', detail = '', serverDown = false, extra = {} } = {}) {
    super(detail || ERROR_TEXT[code] || code);
    this.name = 'AuthApiError';
    this.status = status;
    this.code = code;
    this.detail = detail || ERROR_TEXT[code] || '';
    this.serverDown = serverDown;
    this.extra = extra;
  }
}

// 브라우저는 User-Agent 에 윈도 10/11 을 구분해 적지 않는다. 가능하면 운영체제 버전만 서버에 알려 '로그인한 기기' 이름에 쓰게 한다.
let platformVersion = '';
try { navigator.userAgentData?.getHighEntropyValues?.(['platformVersion']).then((v) => { platformVersion = String(v?.platformVersion || '').slice(0, 16); }, () => {}); } catch { /* 지원 안 함 */ }

async function rawFetch(path, { method = 'GET', body, csrf = true, rawResponse = false } = {}) {
  const headers = { Accept: 'application/json' };
  if (platformVersion) headers['X-Liplab-Platform-Version'] = platformVersion;
  const isWrite = !['GET', 'HEAD', 'OPTIONS'].includes(method.toUpperCase());

  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (isWrite && csrf) {
    if (!state.csrfToken && state.user) {
      await getSession({ force: true });
    }
    if (state.csrfToken) {
      headers['X-CSRF-Token'] = state.csrfToken;
    }
  }

  let res;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      credentials: 'same-origin',
      cache: 'no-store',
    });
  } catch {
    state.serverDown = true;
    notify();
    throw new AuthApiError({ status: 0, code: 'SERVER_UNAVAILABLE', detail: SERVER_DOWN_MSG, serverDown: true });
  }

  const ctype = (res.headers.get('content-type') || '').toLowerCase();
  const isJson = ctype.includes('application/json') || ctype.includes('application/problem+json');

  // Vite proxy returns 500/502/503/504 text/html or empty body when the API process is down.
  if (res.status >= 502 || (res.status === 500 && !isJson)) {
    state.serverDown = true;
    notify();
    throw new AuthApiError({ status: res.status, code: 'SERVER_UNAVAILABLE', detail: SERVER_DOWN_MSG, serverDown: true });
  }

  if (res.status === 401) {
    if (state.user) setSignedOut({ serverDown: false });
    else {
      state.serverDown = false;
      state.loaded = true;
      state.checkedAt = Date.now();
    }
  } else {
    state.serverDown = false;
  }

  if (rawResponse && res.ok) return res;

  let data = null;
  if (isJson) {
    try { data = await res.json(); } catch { data = null; }
  }

  if (!res.ok) {
    throw new AuthApiError({
      status: res.status,
      code: data?.code || (res.status === 401 ? 'UNAUTHENTICATED' : 'BAD_REQUEST'),
      detail: data?.detail || '',
      serverDown: false,
      extra: data || {},
    });
  }
  return data;
}

export async function getSession({ force = false } = {}) {
  const fresh = state.loaded && (Date.now() - state.checkedAt < 15000);
  if (!force && fresh) return getCachedSession();
  if (inflightSession) return inflightSession;

  inflightSession = (async () => {
    try {
      const data = await rawFetch('/auth/session', { method: 'GET', csrf: false });
      setSignedIn(data);
    } catch (err) {
      if (err instanceof AuthApiError && err.serverDown) {
        setSignedOut({ serverDown: true });
      } else {
        setSignedOut({ serverDown: false });
      }
    } finally {
      inflightSession = null;
    }
    return getCachedSession();
  })();
  return inflightSession;
}

export async function getProviders({ force = false } = {}) {
  if (!force && providersCache) return providersCache;
  if (!force && state.serverDown && (Date.now() - state.checkedAt < 15000)) {
    return { devProviderEnabled: false, providers: [], serverDown: true };
  }
  try {
    const data = await rawFetch('/auth/providers', { method: 'GET', csrf: false });
    providersCache = data;
    return data;
  } catch (err) {
    if (err instanceof AuthApiError && err.serverDown) {
      return { devProviderEnabled: false, providers: [], serverDown: true };
    }
    return { devProviderEnabled: false, providers: [], serverDown: false };
  }
}

export async function signup({ email, password, displayName }) {
  const body = { email: email.trim(), password, acceptTerms: true, client: 'web' };
  if (displayName && displayName.trim()) body.displayName = displayName.trim().slice(0, 40);
  const data = await rawFetch('/auth/signup', { method: 'POST', body, csrf: false });
  setSignedIn(data);
  return data;
}

export async function login({ email, password }) {
  const data = await rawFetch('/auth/login', {
    method: 'POST',
    body: { email: email.trim(), password, client: 'web' },
    csrf: false,
  });
  setSignedIn(data);
  return data;
}

/** 전시 모드: 데모 계정으로 바로 로그인(서버가 LIPLAB_EXHIBIT_DEMO=true 일 때만 열림). */
export async function demoLogin() {
  const data = await rawFetch('/auth/demo', { method: 'POST', csrf: false });
  setSignedIn(data);
  return data;
}

export async function logout() {
  try {
    await rawFetch('/auth/logout', { method: 'POST' });
  } finally {
    try { sessionStorage.removeItem('liplab.lastTicket'); } catch { /* ignore */ }
    setSignedOut({ serverDown: false });
  }
}

export async function logoutAll() {
  try {
    await rawFetch('/auth/logout-all', { method: 'POST' });
  } finally {
    try { sessionStorage.removeItem('liplab.lastTicket'); } catch { /* ignore */ }
    setSignedOut({ serverDown: false });
  }
}

export async function listSessions() {
  return rawFetch('/auth/sessions', { method: 'GET' });
}

export async function revokeSession(sessionId) {
  return rawFetch(`/auth/sessions/${encodeURIComponent(sessionId)}`, { method: 'DELETE' });
}

// 로그인한 채로 비밀번호 바꾸기. 서버가 다른 기기를 모두 로그아웃시키고, 웹은 이 브라우저에 새 쿠키를 준다(CSRF 토큰도 새로).
export async function changePassword({ currentPassword, newPassword }) {
  const data = await rawFetch('/auth/password', { method: 'POST', body: { currentPassword, newPassword } });
  if (data?.csrfToken) state.csrfToken = data.csrfToken;
  return data;
}

export async function listIdentities() {
  return rawFetch('/auth/identities', { method: 'GET' });
}

export async function unlinkIdentity(provider) {
  return rawFetch(`/auth/identities/${encodeURIComponent(provider)}`, { method: 'DELETE' });
}

export async function startOAuth(provider, { mode = 'login', next = '/today' } = {}) {
  const appPath = location.pathname || '/design-lab/round5/web/';
  const data = await rawFetch(`/auth/oauth/${encodeURIComponent(provider)}/start`, {
    method: 'POST',
    body: { mode, next: sanitizeNext(next), appPath },
    csrf: mode === 'link',
  });
  if (data?.authorizeUrl && (/^\/(?!\/)/.test(data.authorizeUrl) || /^https:\/\//i.test(data.authorizeUrl))) {
    location.assign(data.authorizeUrl);
  }
  return data;
}

export async function requestPasswordReset(email) {
  return rawFetch('/auth/password-reset/request', {
    method: 'POST',
    body: { email: email.trim() },
    csrf: false,
  });
}

// 운영자가 보낸 한 번 쓰는 링크(#/auth/reset?token=…)로 새 비밀번호 정하기. 성공하면 모든 기기가 로그아웃된다.
export async function checkResetLink(token) {
  return rawFetch('/auth/password-reset/check', { method: 'POST', body: { token }, csrf: false });
}

export async function resetPassword({ token, newPassword }) {
  const data = await rawFetch('/auth/password-reset/confirm', { method: 'POST', body: { token, newPassword }, csrf: false });
  setSignedOut({ serverDown: false });
  return data;
}

export async function restoreAccount({ email, password }) {
  return rawFetch('/auth/restore', {
    method: 'POST',
    body: { email: email.trim(), password, client: 'web' },
    csrf: false,
  });
}

export async function exportData() {
  const res = await rawFetch('/me/export', { method: 'POST', rawResponse: true });
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'liplab-export.json';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function deleteAccount({ password, confirmEmail }) {
  const body = {};
  if (password) body.password = password;
  if (confirmEmail) body.confirmEmail = confirmEmail;
  const data = await rawFetch('/me', { method: 'DELETE', body });
  try { sessionStorage.removeItem('liplab.lastTicket'); } catch { /* ignore */ }
  setSignedOut({ serverDown: false });
  return data;
}

export async function requireLogin(next = location.hash || '#/today') {
  const snap = await getSession();
  if (snap.authenticated) return true;
  const safe = sanitizeNext(next);
  location.hash = `#/auth?next=${encodeURIComponent(safe)}`;
  return false;
}

/** 로그인한 사용자의 JSON POST(대화 만들기 등). 실패하면 AuthApiError. */
export async function apiPost(path, body) {
  await getSession();
  return rawFetch(path, { method: 'POST', body });
}

export const authClient = {
  SERVER_DOWN_MSG,
  apiPost,
  getSession,
  getCachedSession,
  getProviders,
  subscribe,
  signup,
  login,
  demoLogin,
  logout,
  logoutAll,
  listSessions,
  revokeSession,
  changePassword,
  checkResetLink,
  resetPassword,
  listIdentities,
  unlinkIdentity,
  startOAuth,
  requestPasswordReset,
  restoreAccount,
  exportData,
  deleteAccount,
  requireLogin,
  errorMessage,
  formatAccountLabel,
  maskEmail,
  sanitizeNext,
};

if (typeof window !== 'undefined') {
  window.liplabAuth = authClient;
}

export default authClient;
