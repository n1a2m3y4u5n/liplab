// 기기 기능 다리 — 웹·앱 공통. 웹에서는 전부 조용히 "없는 것처럼" 동작한다(오류 0).
// Capacitor 플러그인은 앱에서만 window.Capacitor.Plugins 로 들어온다. 번들러 없이도 불러진다.

const cap = () => (typeof window !== 'undefined' ? window.Capacitor : undefined);
const plug = (name) => cap()?.Plugins?.[name];
const safe = async (fn, fallback) => { try { return await fn(); } catch { return fallback; } };

export const APP_SCHEME = 'kr.liplab.app';
export const AUTH_CALLBACK = `${APP_SCHEME}://auth/callback`;

export function isNativeApp() {
  try { return !!cap()?.isNativePlatform?.(); } catch { return false; }
}
export function platform() {
  try { return cap()?.getPlatform?.() || 'web'; } catch { return 'web'; }
}

// ── 진동 ── kind: 'tap' | 'ok' | 'retry' | 'select'
export async function haptic(kind = 'tap') {
  const H = plug('Haptics');
  if (H) {
    return safe(async () => {
      if (kind === 'ok') return H.notification({ type: 'SUCCESS' });
      if (kind === 'retry') return H.notification({ type: 'WARNING' });
      if (kind === 'select') return H.selectionChanged?.();
      return H.impact({ style: 'LIGHT' });
    });
  }
  if (typeof navigator !== 'undefined' && navigator.vibrate) {
    safe(() => navigator.vibrate(kind === 'ok' ? [20, 40, 20] : kind === 'retry' ? 40 : 12));
  }
}

// ── 화면 켜둠 ──
let wakeLock = null;
export async function keepAwake(on) {
  const K = plug('KeepAwake');
  if (K) return safe(() => (on ? K.keepAwake() : K.allowSleep()));
  if (typeof navigator !== 'undefined' && navigator.wakeLock) {
    return safe(async () => {
      if (on) wakeLock = await navigator.wakeLock.request('screen');
      else { await wakeLock?.release(); wakeLock = null; }
    });
  }
}

// ── 보안 저장소(토큰) ── 앱: 키체인/키스토어. 웹: sessionStorage(탭 닫으면 사라짐), 막히면 메모리.
const mem = new Map();
const TOKEN_PREFIX = 'liplab.token.';
// 보안 저장소는 없는 키를 읽거나 지우면 거절하고(잡아도 콘솔에 오류로 남는다), 그래서 있는 키 목록을 한 번 읽어 두고 그 안에서만 부른다.
let secureKeys = null;
const knownKeys = (S) => {
  if (!secureKeys) secureKeys = safe(async () => new Set((await S.keys()).value || []), null);
  return secureKeys;
};
export const secureToken = {
  async get(key = 'access') {
    const S = plug('SecureStoragePlugin');
    if (S) {
      const keys = await knownKeys(S);
      if (keys && !keys.has(TOKEN_PREFIX + key)) return null;
      return safe(async () => (await S.get({ key: TOKEN_PREFIX + key })).value, null);
    }
    const v = await safe(() => sessionStorage.getItem(TOKEN_PREFIX + key), null);
    return v ?? mem.get(key) ?? null;
  },
  async set(key, value) {
    const S = plug('SecureStoragePlugin');
    if (S) { const keys = await knownKeys(S); keys?.add(TOKEN_PREFIX + key); return safe(() => S.set({ key: TOKEN_PREFIX + key, value: String(value) })); }
    mem.set(key, String(value));
    await safe(() => sessionStorage.setItem(TOKEN_PREFIX + key, String(value)));
  },
  async clear() {
    for (const key of ['access', 'refresh']) {
      const S = plug('SecureStoragePlugin');
      if (S) {
        const keys = await knownKeys(S);
        if (!keys || keys.has(TOKEN_PREFIX + key)) await safe(() => S.remove({ key: TOKEN_PREFIX + key }));
        keys?.delete(TOKEN_PREFIX + key);
      }
      mem.delete(key);
      await safe(() => sessionStorage.removeItem(TOKEN_PREFIX + key));
    }
  },
};

// ── 토큰 저장 공통: 서버 응답은 camelCase(accessToken/refreshToken) ──
async function storeTokens(t) {
  await secureToken.set('access', t.accessToken);
  await secureToken.set('refresh', t.refreshToken);
}
const clientName = () => (platform() === 'ios' ? 'ios' : 'android');

// PKCE(S256): 앱이 verifier 를 들고 있다가 교환할 때 보낸다.
function b64url(bytes) {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
export async function makePkce() {
  const verifier = b64url(crypto.getRandomValues(new Uint8Array(48))); // 64자
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  return { verifier, challenge: b64url(new Uint8Array(digest)) };
}

// ── 이메일 로그인(앱): POST /auth/token/login ──
export async function tokenLogin(email, password, { apiBase = '/api/v1', origin = '', deviceName } = {}) {
  return safe(async () => {
    const res = await fetch(`${origin}${apiBase}/auth/token/login`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password, client: clientName(), deviceName }),
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) return { ok: false, status: res.status, code: data?.code || 'BAD_REQUEST' };
    await storeTokens(data);
    return { ok: true, user: data.user };
  }, { ok: false, code: 'SERVER_UNAVAILABLE' });
}

// ── 외부 로그인(카카오·네이버·구글) ──
// 앱: POST /auth/oauth/{provider}/start {appChallenge} → authorizeUrl 을 시스템 브라우저로 열기
//     → 서버가 kr.liplab.app://auth/callback?code=…&provider=…&new=0|1 (실패면 ?error=…) 로 돌려보냄
//     → POST /auth/token/exchange {code, codeVerifier, client} 로 토큰 받기.
// 웹: 기존 쿠키 로그인 흐름(화면 쪽 auth-client)이 그대로 하므로 여기서는 아무것도 안 함.
export async function openLogin(provider, { apiBase = '/api/v1', origin = '', deviceName } = {}) {
  if (!isNativeApp()) return { ok: false, web: true, reason: 'web' };
  const Browser = plug('Browser');
  const App = plug('App');
  if (!Browser || !App) return { ok: false, reason: 'plugin' };
  const { verifier, challenge } = await makePkce();
  let start;
  try {
    const r = await fetch(`${origin}${apiBase}/auth/oauth/${encodeURIComponent(provider)}/start`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode: 'login', appChallenge: challenge }),
    });
    if (!r.ok) return { ok: false, reason: 'start' };
    start = await r.json();
  } catch { return { ok: false, reason: 'network' }; }
  return new Promise((resolve) => {
    let done = false;
    let handle;
    const finish = async (r) => {
      if (done) return;
      done = true;
      try { (await handle)?.remove?.(); } catch { /* 무시 */ }
      safe(() => Browser.close());
      resolve(r);
    };
    handle = App.addListener('appUrlOpen', async ({ url: u }) => {
      if (!u || !u.startsWith(AUTH_CALLBACK)) return;
      const q = new URL(u).searchParams;
      if (q.get('error')) return finish({ ok: false, reason: q.get('error') });
      const code = q.get('code');
      if (!code) return finish({ ok: false, reason: 'nocode' });
      try {
        const res = await fetch(`${origin}${apiBase}/auth/token/exchange`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ code, codeVerifier: verifier, client: clientName(), deviceName }),
        });
        if (!res.ok) return finish({ ok: false, reason: 'exchange' });
        await storeTokens(await res.json());
        finish({ ok: true, isNew: q.get('new') === '1' });
      } catch { finish({ ok: false, reason: 'network' }); }
    });
    safe(() => Browser.open({ url: start.authorizeUrl }));
    Browser.addListener?.('browserFinished', () => setTimeout(() => finish({ ok: false, reason: 'closed' }), 600));
  });
}

// (애플 로그인은 웹·앱 모두에서 뺐다. 다시 넣는다면 iOS 때 docs/app/ios-build.md 참고.)

// ── 알림(복습·연습 시간) ── 하루 한 번 반복. 웹에서는 아무것도 안 함.
export async function scheduleReminder({ hour = 20, minute = 0, title = '립랩', body = '오늘 연습 5분, 해 볼까요?', id = 1001 } = {}) {
  const L = plug('LocalNotifications');
  if (!L) return { ok: false, reason: 'unsupported' };
  return safe(async () => {
    const perm = await L.requestPermissions();
    if (perm.display !== 'granted') return { ok: false, reason: 'denied' };
    await L.cancel({ notifications: [{ id }] });
    await L.schedule({ notifications: [{ id, title, body, schedule: { on: { hour, minute }, allowWhileIdle: true } }] });
    return { ok: true };
  }, { ok: false, reason: 'error' });
}
export async function cancelReminder(id = 1001) {
  const L = plug('LocalNotifications');
  if (L) await safe(() => L.cancel({ notifications: [{ id }] }));
}

// ── 똑똑한 연습 알림(작업 NOTI) ── 다음 알림 몇 건만 예약한다(notify.js 가 계산). 안드로이드 13+ 는 POST_NOTIFICATIONS 권한을 물어본다.
// 정확한 알람 권한 없이 쓴다(allowWhileIdle 끔 = 시각이 몇 분 어긋날 수 있는 일반 알람).
export const notifications = {
  /** 'granted' | 'denied' | 'prompt' | 'unsupported' (앱이 아니면 unsupported) */
  async permission() {
    const L = plug('LocalNotifications');
    if (!L) return 'unsupported';
    return safe(async () => { const p = (await L.checkPermissions()).display; return p === 'granted' ? 'granted' : p === 'denied' ? 'denied' : 'prompt'; }, 'unsupported');
  },
  async request() {
    const L = plug('LocalNotifications');
    if (!L) return 'unsupported';
    return safe(async () => { const p = (await L.requestPermissions()).display; return p === 'granted' ? 'granted' : p === 'denied' ? 'denied' : 'prompt'; }, 'unsupported');
  },
  /** items: [{id, at(ms), title, body, link, key}] — 같은 번호는 덮어쓴다 */
  async schedule(items) {
    const L = plug('LocalNotifications');
    if (!L) return { ok: false, reason: 'unsupported' };
    return safe(async () => {
      await L.cancel({ notifications: items.map((i) => ({ id: i.id })) });
      if (!items.length) return { ok: true };
      await L.schedule({ notifications: items.map((i) => ({ id: i.id, title: i.title, body: i.body, schedule: { at: new Date(i.at), allowWhileIdle: false }, extra: { link: i.link, key: i.key, at: i.at } })) });
      return { ok: true };
    }, { ok: false, reason: 'error' });
  },
  async cancelAll(ids) {
    const L = plug('LocalNotifications');
    if (L) await safe(() => L.cancel({ notifications: ids.map((id) => ({ id })) }));
  },
  /** 알림을 눌렀을 때 cb({link, key}). 앱이 닫혀 있다가 눌려도 켜진 뒤에 한 번 불린다 */
  onTap(cb) {
    const L = plug('LocalNotifications');
    if (!L) return () => {};
    let h; let off = false;
    safe(async () => { h = await L.addListener('localNotificationActionPerformed', (e) => { try { cb(e?.notification?.extra || {}); } catch { /* 무시 */ } }); if (off) h.remove(); });
    return () => { off = true; safe(() => h?.remove()); };
  },
  /** 이 앱의 알림 설정 화면(OS) 열기. 열었으면 true */
  async openSettings() {
    const S = plug('NativeSettings');
    if (!S) return false;
    return safe(async () => { await S.open({ optionAndroid: 'app_notification', optionIOS: 'app' }); return true; }, false);
  },
};

// ── 구글 플레이 인앱 리뷰 ── 표시 여부는 구글이 정한다(안 뜰 수도 있다). 별점을 유도하거나 미리 물어 거르지 않는다.
export const review = {
  available() { return !!plug('InAppReview'); },
  async request() {
    const R = plug('InAppReview');
    if (!R) return { ok: false, reason: 'unsupported' };
    return safe(async () => { await R.requestReview(); return { ok: true }; }, { ok: false, reason: 'error' });
  },
};

// ── 네트워크 상태 ── 콜백(online:boolean) 콜백(online:boolean). 해제 함수를 돌려준다.
export function onNetwork(cb) {
  const N = plug('Network');
  if (N) {
    let h;
    safe(async () => { cb((await N.getStatus()).connected); h = await N.addListener('networkStatusChange', (s) => cb(s.connected)); });
    return () => { safe(() => h?.remove()); };
  }
  if (typeof window === 'undefined') return () => {};
  const on = () => cb(true), off = () => cb(false);
  window.addEventListener('online', on); window.addEventListener('offline', off);
  safe(() => cb(navigator.onLine !== false));
  return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off); };
}

// ── 상태 표시줄·시작 화면 ──
export async function setupChrome() {
  if (!isNativeApp()) return;
  const S = plug('StatusBar');
  if (S) await safe(() => S.setStyle({ style: 'LIGHT' })); // 밝은 바탕 → 어두운 글자. Capacitor 에서 LIGHT = '밝은 바탕용(어두운 글자)', DARK = '어두운 바탕용(밝은 글자)'. 2026-12-14 실제 앱에서 DARK 는 흰 바탕의 시계·배터리가 안 보였음
  // 시작 화면(로고)은 첫 화면이 그려질 때까지 둔다(hideSplash). 화면 묶음 업데이트(OTA)에서 새 묶음이 깨져 이전 묶음으로 돌아오는 동안
  // 빈 흰 화면 대신 로고가 보이게 하려는 것. JS 가 못 돌아도 플러그인이 되돌린 뒤 새 화면이 숨긴다.
}
export async function hideSplash() {
  if (!isNativeApp()) return;
  await safe(() => plug('SplashScreen')?.hide({ fadeOutDuration: 200 }));
}

// ── 소리 재생 세션 ──
// iOS 무음 스위치가 켜져 있어도 소리가 나려면 AVAudioSession 카테고리가 .playback(말하기 연습은 .playAndRecord + defaultToSpeaker) 이어야 한다.
// 웹뷰의 <audio>/WebAudio 기본값(.soloAmbient)은 무음에서 조용해진다.
// 해결: ios/App/App/AppDelegate.swift 의 application(_:didFinishLaunchingWithOptions:) 에서 한 번
//   try? AVAudioSession.sharedInstance().setCategory(.playback, mode: .default, options: [])
//   try? AVAudioSession.sharedInstance().setActive(true)
// 마이크 화면에서는 'record'(.playAndRecord, defaultToSpeaker)로 바꾸고 나올 때 'playback'으로 되돌린다.
// 이 전환은 네이티브 플러그인 'LiplabAudio'(맥북에서 작성, docs/app/ios-build.md)가 있을 때만 동작하고, 없으면 조용히 건너뛴다.
// 안드로이드는 별도 설정 없이 미디어 볼륨으로 재생된다.
export const audioSession = {
  async set(mode = 'playback') {
    const P = plug('LiplabAudio');
    if (!P) return { ok: false, reason: 'unsupported' };
    return safe(async () => { await P.setMode({ mode }); return { ok: true }; }, { ok: false, reason: 'error' });
  },
  playback() { return this.set('playback'); },
  record() { return this.set('record'); },
};

export default {
  isNativeApp, platform, haptic, keepAwake, secureToken, openLogin, tokenLogin, makePkce,
  scheduleReminder, cancelReminder, onNetwork, setupChrome, hideSplash, audioSession, notifications, review,
};

// ── 안드로이드 뒤로 단추 ──
// 화면 쪽 규칙(back-key.js: 창 닫기 → 연습 중 '그만할까요?' → 탭 첫 화면 두 번 눌러 종료 → 온 화면으로)에 하드웨어 단추를 잇는다.
// App 의 backButton 듣개를 달면 Capacitor 기본 동작(웹뷰 기록 뒤로, 첫 칸이면 바로 종료)은 꺼진다.
export function installBackButton() {
  if (!isNativeApp() || platform() !== 'android') return;
  const App = plug('App');
  if (!App?.addListener) return;
  window.LIPLAB_NATIVE = {
    ...(window.LIPLAB_NATIVE || {}),
    onBack(fn) { safe(() => App.addListener('backButton', () => { if (fn() === false) safe(() => App.exitApp()); })); },
    exitApp() { safe(() => App.exitApp()); },
  };
  window.dispatchEvent(new Event('liplab:native-ready'));
}
