// 사용 기록 모으기 (작업 LOG) — 어디서 얼마나 머물고, 어디서 그만두고, 어떤 문제를 어떻게 풀었는지를 서버에 쌓는다.
// 문서: docs/ops/usage-log.md (무엇을·왜·얼마나 보관하는지), 서버: POST /api/v1/usage/events (modules/usage)
//
// 약속(개인정보):
//   · 녹음 소리·영상·입력한 글(내 상황 만들기 본문, 카드 문장, 이름·이메일)은 이벤트에 넣지 않는다. 단추는 이름표(id·경로)만, 글자 수 정도만 센다.
//   · 사용자가 '사용 기록'을 고르기 전(pending)에는 아무것도 모으지 않는다. '오류만'이면 오류 이벤트만, '보내지 않기'면 아무것도 안 보내고 기기에 쌓인 것도 지운다.
//   · 이벤트는 기기에 모았다가 30초마다(또는 앱이 뒤로 갈 때) 한 번에 보낸다. 못 보내면 기기에 두고 다음에(최대 500건·150KB).
//
// 시험할 수 있게 createUsageLog(deps) 로 만들고, 앱은 맨 아래의 usage 하나를 쓴다. start() 를 부르기 전에는 타이머·이벤트 연결이 없다.

export const LEVEL_KEY = 'liplab.usage.level'; // 'full' | 'errors' | 'off' (없으면 아직 안 고름 = pending)
const DEVICE_KEY = 'liplab.usage.did';
const DKEY_KEY = 'liplab.usage.dk';  // a random secret that proves this device owns its usage records (only its hash reaches the server)
const QUEUE_KEY = 'liplab.usage.q';
const MAX_QUEUE = 500;
const MAX_QUEUE_BYTES = 150 * 1024;
const BATCH_EVENTS = 100;
const BATCH_BYTES = 48 * 1024; // 서버 한도 64KB 보다 작게(keepalive 요청 한도도 64KB)
const FLUSH_EVERY_MS = 30_000;
const SESSION_GAP_MS = 30 * 60_000;
const ERROR_EVENTS = new Set(['err_js', 'err_api']);

/** 연습으로 치는 화면(경로 → 유형). 들어가면 practice_start, 나가면 practice_end(연습 완료로 가면) 또는 practice_quit */
export const PRACTICE_ROUTES = {
  '/practice/listen': 'listen', '/practice/lipread': 'lips', '/practice/speak': 'speak', '/practice/my-situation/play': 'talk',
  '/practice/review': 'review', '/onboarding/sound-check': 'sound-check', '/rank/play': 'rank',
  '/play/quiz': 'play', '/play/ball': 'play', '/play/situation': 'play', '/play/route': 'play', '/play/twenty': 'play', '/play/hidden': 'play', '/play/riddle': 'play',
};
const DONE_ROUTES = new Set(['/practice/complete']);

/* ───────── 순수 도우미 (시험하기 쉽게) ───────── */
/** '#/practice/listen?pair=L3-4' → '/practice/listen' . 번호·긴 글자 조각은 ':id' 로 */
export function normalizeRoute(hashOrPath = '') {
  let p = String(hashOrPath).replace(/^#/, '').split('?')[0].split('#')[0];
  if (!p.startsWith('/')) p = `/${p}`;
  const parts = p.split('/').map((s) => (s && (/^[0-9a-f-]{8,}$/i.test(s) || /^\d+$/.test(s) || s.length > 24) ? ':id' : s));
  return parts.join('/').slice(0, 64) || '/';
}
export function queryOf(hashOrPath = '') {
  const q = String(hashOrPath).split('?')[1] || '';
  try { return new URLSearchParams(q.split('#')[0]); } catch { return new URLSearchParams(); }
}
/** API 경로의 번호·uuid 를 ':id' 로, 쿼리는 떼고 */
export function apiPathOf(path = '') {
  return String(path).split('?')[0].split('/').map((s) => (/^[0-9a-f]{8}-[0-9a-f-]{20,}$/i.test(s) || /^\d{3,}$/.test(s) || /^[0-9a-f]{24,}$/i.test(s) ? ':id' : s)).join('/').slice(0, 64);
}
const SAFE_TOKEN = /[^0-9A-Za-z가-힣ㄱ-ㅎㅏ-ㅣ_.:#/\-·]/g;
const token = (s, n) => String(s ?? '').replace(SAFE_TOKEN, '-').slice(0, n);
/** 눌린 것의 이름표. 글자(textContent·aria-label)는 쓰지 않는다 — 사용자가 쓴 문장이 단추 이름일 수 있어서. 없으면 null */
export function tapName(el) {
  if (!el || typeof el.closest !== 'function') return null;
  const hit = el.closest('[data-track], button, a, [role="button"], [role="switch"], [role="tab"], summary, input, .n-answer');
  if (!hit) return null;
  const get = (k) => (typeof hit.getAttribute === 'function' ? hit.getAttribute(k) : null);
  const named = get('data-track');
  if (named) return token(named, 48);
  if (hit.id) return token(`#${hit.id}`, 48);
  const href = get('href');
  if (href && href.startsWith('#/')) return token(`go:${normalizeRoute(href)}`, 48);
  const cls = String(get('class') || '').split(/\s+/).filter((c) => /^(n|ns|nk|btn)[-_]/.test(c) && !/--/.test(c)).slice(0, 2);
  if (cls.length) return token(cls.join('.'), 48);
  const role = get('role');
  return role ? token(`role:${role}`, 48) : null;
}
/** 오류 문장에서 따옴표 안 글·이메일·긴 숫자를 뺀다(서버도 한 번 더 한다) */
export function scrubMessage(msg = '', n = 120) {
  return String(msg ?? '').replace(/\S+@\S+/g, '#').replace(/(["'`])(?:(?!\1).)+?\1/g, '#').replace(/\d{6,}/g, '#').replace(/\s+/g, ' ').trim().slice(0, n);
}
const fileOf = (u = '') => { try { return String(u).split('?')[0].split('/').pop().slice(0, 48); } catch { return ''; } };
const clampInt = (v, lo, hi) => Math.min(hi, Math.max(lo, Math.round(Number(v) || 0)));

/* ───────── 본체 ───────── */
/**
 * deps: { storage, send(body, { keepalive }) → Promise<{ ok, status, down }>, now(), rand(n), online(), env() → 기기 정보, isOff() → 전시처럼 끄는 곳 }
 * 시험에서는 전부 바꿔 끼운다.
 */
export function createUsageLog(deps) {
  const { storage, send, now, rand, online, env = () => ({}), isOff = () => false } = deps;
  const read = (k) => { try { return storage.getItem(k); } catch { return null; } };
  const write = (k, v) => { try { storage.setItem(k, v); } catch { /* 저장 못 해도 계속 */ } };
  const drop = (k) => { try { storage.removeItem(k); } catch { /* 계속 */ }; };

  let queue = [];
  try { const q = JSON.parse(read(QUEUE_KEY) || '[]'); if (Array.isArray(q)) queue = q.slice(-MAX_QUEUE); } catch { queue = []; }
  const hadDevice = !!read(DEVICE_KEY);
  let deviceId = null;
  /** 기기 무작위 id: 처음 필요할 때(보낼 때) 만든다. 이름·전화 같은 것과 이어지지 않는 임의 글자 */
  const did = () => {
    if (deviceId) return deviceId;
    const v = read(DEVICE_KEY);
    deviceId = v && /^[A-Za-z0-9_-]{8,40}$/.test(v) ? v : `d-${rand(16)}`;
    if (deviceId !== v) write(DEVICE_KEY, deviceId);
    return deviceId;
  };
  let deviceKey = null;
  /** 기기 비밀 키: 사용 기록이 이 기기 것임을 증명한다(서버엔 해시만 감). 처음 쓸 때 만들고 그 뒤 바뀌지 않는다. */
  const dkey = () => {
    if (deviceKey) return deviceKey;
    const v = read(DKEY_KEY);
    deviceKey = v && /^[A-Za-z0-9_-]{16,64}$/.test(v) ? v : rand(32);
    if (deviceKey !== v) write(DKEY_KEY, deviceKey);
    return deviceKey;
  };
  let sid = `s-${rand(12)}`;
  let failures = 0;
  let coolUntil = 0;
  let sending = false;
  let dirty = false;
  let persistAt = 0;

  // 이 쓰임(앞에 보이는 동안)의 숫자들
  let stretch = { t0: now(), screens: 0, qs: 0, taps: 0, errs: 0 };
  let visible = true;
  let hiddenAt = 0;
  let started = false;
  // 화면
  let cur = null; // { path, shownAt(앞에 보이기 시작한 때), acc(앞에서 보낸 시간 합) }
  let visit = null; // 연습 화면 방문 { kind, t0, n, ok }
  // 한 문항 동안의 숫자(다시 듣기 등)
  let qc = { plays: 0, cams: 0, edits: 0 };
  let tapBurst = { at: 0, n: 0 };
  let seenErrors = new Set();

  const level = () => { const v = read(LEVEL_KEY); return v === 'full' || v === 'errors' || v === 'off' ? v : 'pending'; };
  const collecting = () => !isOff() && (level() === 'full' || level() === 'errors');

  function persist(force = false) {
    const t = now();
    if (!force && t - persistAt < 2000) { dirty = true; return; }
    persistAt = t; dirty = false;
    if (!queue.length) { drop(QUEUE_KEY); return; }
    let s = JSON.stringify(queue);
    while (s.length > MAX_QUEUE_BYTES && queue.length > 10) { queue = queue.slice(Math.ceil(queue.length / 2)); s = JSON.stringify(queue); }
    write(QUEUE_KEY, s);
  }

  /** 이벤트 하나 쌓기. 고르기 전·보내지 않기·'오류만'인데 오류가 아니면 버린다 */
  function track(name, props = {}, screen = null) {
    if (!collecting()) return false;
    if (level() === 'errors' && !ERROR_EVENTS.has(name)) return false;
    const p = {};
    for (const [k, v] of Object.entries(props)) if (v !== undefined && v !== null) p[k] = v;
    const ev = { t: now(), n: name, s: sid, p };
    if (screen) ev.sc = screen;
    else if (cur) ev.sc = cur.path;
    queue.push(ev);
    if (queue.length > MAX_QUEUE) queue = queue.slice(-MAX_QUEUE);
    persist();
    return true;
  }

  /* ── 세션(앞에 보이는 한 번의 쓰임) ── */
  function sessionStart() {
    sid = `s-${rand(12)}`;
    stretch = { t0: now(), screens: 0, qs: 0, taps: 0, errs: 0 };
    seenErrors = new Set();
    track('session_start', { ...env(), first: !hadDevice && level() === 'full' ? true : undefined });
  }
  function sessionEnd() {
    track('session_end', { dur: clampInt((now() - stretch.t0) / 1000, 0, 86400), screens: stretch.screens, qs: stretch.qs, taps: stretch.taps, errs: stretch.errs });
  }

  /* ── 화면 ── */
  const frontMs = () => (cur ? cur.acc + (visible ? now() - cur.shownAt : 0) : 0);
  function leaveScreen(toPath) {
    if (!cur) return;
    track('screen', { ms: clampInt(frontMs(), 0, 3_600_000), from: cur.from || undefined, via: cur.via }, cur.path);
    if (visit && PRACTICE_ROUTES[cur.path]) {
      const ms = clampInt(now() - visit.t0, 0, 14_400_000);
      if (DONE_ROUTES.has(toPath)) track('practice_end', { kind: visit.kind, n: visit.n, ok: visit.ok, ms }, cur.path);
      else if (visit.n > 0 || ms > 5000) track('practice_quit', { kind: visit.kind, at: visit.n, ok: visit.ok, ms, why: online() ? 'exit' : 'offline' }, cur.path);
      visit = null;
    }
  }
  /** 화면이 바뀔 때(해시 주소로 부른다) */
  function screen(hash) {
    if (!collecting()) { cur = null; visit = null; return; }
    const path = normalizeRoute(hash);
    if (cur && cur.path === path && cur.raw === hash) return;
    const prev = cur?.path || '';
    leaveScreen(path);
    cur = { path, raw: hash, shownAt: now(), acc: 0, from: prev };
    stretch.screens += 1;
    qc = { plays: 0, cams: 0, edits: 0 };
    const kind = PRACTICE_ROUTES[path];
    if (kind) {
      visit = { kind, t0: now(), n: 0, ok: 0 };
      const q = queryOf(hash);
      const pid = q.get('pair') || (kind === 'play' ? path.split('/').pop() : '');
      track('practice_start', { kind, pid: token(pid, 24) || undefined, step: token(q.get('unit') || (q.get('mix') ? `mix${q.get('mix')}` : ''), 24) || undefined }, path);
    }
  }

  /* ── 앞/뒤 ── */
  function toBackground() {
    if (!visible) return;
    if (cur) { // 지금 화면에서 보낸 시간을 여기까지 적어 둔다(앱이 그대로 꺼져도 잃지 않게). 열린 횟수에는 안 들어간다(via: auto)
      cur.acc += now() - cur.shownAt;
      track('screen', { ms: clampInt(cur.acc, 0, 3_600_000), via: 'auto' }, cur.path);
      cur.acc = 0;
    }
    sessionEnd();
    track('app_state', { to: 'bg' });
    visible = false; hiddenAt = now();
    persist(true);
  }
  function toForeground() {
    if (visible) return;
    visible = true;
    const away = now() - hiddenAt;
    if (cur) cur.shownAt = now();
    if (away > SESSION_GAP_MS) { sessionStart(); } else { stretch = { t0: now(), screens: 0, qs: 0, taps: 0, errs: 0 }; }
    track('app_state', { to: 'fg' });
  }

  /* ── 문항 ── */
  /** 듣기·입 모양 문제에서 소리/영상을 다시 재생했을 때 'play', 보기 방식을 바꿨을 때 'cam', 답을 바꿨을 때 'edit' */
  function note(what) {
    if (what === 'play') qc.plays += 1; else if (what === 'cam') qc.cams += 1; else if (what === 'edit') qc.edits += 1;
  }
  /** 문항 하나를 마칠 때마다 한 번. 다시 듣기 등 이번 문항의 숫자를 돌려주고(기록에 같이 남기려고) 0으로 되돌린다 */
  function question(info = {}) {
    const stats = { ...qc };
    qc = { plays: 0, cams: 0, edits: 0 };
    stretch.qs += 1;
    if (visit) { visit.n += 1; if (info.ok) visit.ok += 1; }
    const kind = info.kind || 'other';
    const withItem = kind === 'listen' || kind === 'lips' || kind === 'review'; // 말하기·상황 대화는 문장이 사용자 말·글에서 왔을 수 있어 id 를 보내지 않는다
    track('q', {
      kind,
      item: withItem && info.item ? token(info.item, 24) : undefined,
      ok: !!info.ok,
      ms: info.ms ? clampInt(info.ms, 0, 3_600_000) : undefined,
      plays: stats.plays || undefined,
      slow: info.slow ? true : undefined,
      hint: info.hinted ? true : undefined,
      speed: info.speed ? clampInt(info.speed * 100, 0, 400) : undefined,
      pid: info.pid ? token(info.pid, 24) : undefined,
      opts: info.options ? clampInt(info.options, 0, 8) : undefined,
      cams: stats.cams || undefined,
      edits: stats.edits || undefined,
      idx: visit ? visit.n - 1 : undefined,
      pair: Array.isArray(info.pair) ? token(info.pair.join('·'), 12) : undefined,
      band: info.band ? token(info.band, 8) : undefined,
    });
    return stats;
  }

  /* ── 눌림·오류·설정·네트워크 ── */
  function tap(el) {
    if (!collecting() || level() !== 'full') return;
    const t = now();
    if (t - tapBurst.at > 60_000) tapBurst = { at: t, n: 0 };
    if (tapBurst.n >= 120) return; // 1분에 120번 넘게 누르는 건 기록하지 않는다
    const id = tapName(el);
    if (!id) return;
    tapBurst.n += 1; stretch.taps += 1;
    track('tap', { id });
  }
  function jsError({ message, filename, lineno, colno, kind = 'error' } = {}) {
    if (!collecting()) return;
    const msg = scrubMessage(message);
    const key = `${msg}|${fileOf(filename)}|${lineno}`;
    if (seenErrors.has(key) || seenErrors.size >= 20) return; // 같은 오류는 쓰임 하나에 한 번만
    seenErrors.add(key); stretch.errs += 1;
    track('err_js', { msg, src: fileOf(filename) || undefined, ln: lineno || undefined, col: colno || undefined, kind, av: env().av, os: env().os, br: env().br });
  }
  /** 서버 호출이 실패했을 때(api-client 가 알려 준다). 기록 보내기 자신과 '로그인 안 함' 같은 흔한 401 은 뺀다 */
  function apiError({ path, method, status, code, ms }) {
    if (!collecting() || /\/usage\//.test(path)) return;
    if (status === 401 && /\/auth\/session$/.test(path)) return;
    stretch.errs += 1;
    track('err_api', { path: apiPathOf(path), m: String(method || 'GET').toUpperCase(), status: status || 0, code: token(code || '', 32) || undefined, ms: ms ? clampInt(ms, 0, 600_000) : undefined, av: env().av, os: env().os, br: env().br });
  }
  function setting(key, val) { track('setting', { key: token(key, 32), val: token(String(val), 24) }); }
  function network(on) { track('net', { online: !!on }); }

  /* ── 보내기 ── */
  const wire = (events) => ({ deviceId: did(), deviceKey: dkey(), level: level(), events });
  function takeBatch() {
    const out = []; let bytes = 0;
    for (const ev of queue) {
      const n = JSON.stringify(ev).length + 1;
      if (out.length >= BATCH_EVENTS || (out.length && bytes + n > BATCH_BYTES)) break;
      out.push(ev); bytes += n;
    }
    return out;
  }
  /** 쌓인 것을 한 번에 보낸다. 돌려주는 값: 'sent' | 'empty' | 'wait'(곧 다시) | 'off'(안 보내는 설정) | 'busy' */
  async function flush({ keepalive = false, force = false } = {}) {
    if (!collecting()) return 'off';
    if (sending) return 'busy';
    if (!queue.length) return 'empty';
    if (!force && (now() < coolUntil || !online())) return 'wait';
    sending = true;
    try {
      for (let guard = 0; guard < 20 && queue.length; guard += 1) {
        const batch = takeBatch();
        let r;
        try { r = await send(wire(batch), { keepalive }); } catch { r = { ok: false, down: true, status: 0 }; }
        if (r.ok) { queue = queue.slice(batch.length); failures = 0; persist(true); continue; }
        if (r.status === 404 || r.status === 405) { queue = queue.slice(batch.length); coolUntil = now() + 30 * 60_000; persist(true); return 'wait'; } // 서버가 아직 모름(옛 서버): 버리고 30분 쉼
        if (r.status >= 400 && r.status < 500 && r.status !== 429 && r.status !== 408) { queue = queue.slice(batch.length); persist(true); continue; } // 형식이 안 맞는 묶음: 버리고 다음
        failures += 1; coolUntil = now() + Math.min(10 * 60_000, FLUSH_EVERY_MS * 2 ** Math.min(failures, 5)); persist(true);
        return 'wait'; // 네트워크·서버·한도: 기기에 두고 다음에
      }
      return 'sent';
    } finally { sending = false; }
  }

  /** 30초마다 부른다 */
  function tick() {
    if (dirty) persist(true);
    return flush();
  }

  /* ── 설정 ── */
  function setLevel(next) {
    if (next !== 'full' && next !== 'errors' && next !== 'off') return;
    const prev = level();
    write(LEVEL_KEY, next);
    if (next === 'off') { queue = []; persist(true); cur = null; visit = null; return; }
    if (next === 'errors') { queue = queue.filter((e) => ERROR_EVENTS.has(e.n)); persist(true); }
    if (prev === 'pending' || prev === 'off') { // 처음 켠 순간부터 모은다
      sessionStart();
      if (cur === null && typeof deps.currentHash === 'function') screen(deps.currentHash());
    }
    track('consent', { level: next });
  }

  return {
    level, setLevel, track, screen, question, note, tap, jsError, apiError, setting, network, flush, tick,
    toBackground, toForeground, sessionStart, sessionEnd,
    pending: () => queue.length,
    peek: () => queue.map((e) => ({ ...e })),
    deviceId: did,
    deviceKey: dkey,
    sessionId: () => sid,
    started: () => started,
    markStarted: () => { started = true; },
    isVisible: () => visible,
  };
}

/* ───────── 앱에 붙이는 곳 ───────── */
function randomToken(n) {
  const chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
  let out = '';
  try {
    const a = new Uint8Array(n); crypto.getRandomValues(a);
    for (const b of a) out += chars[b % chars.length];
  } catch { for (let i = 0; i < n; i += 1) out += chars[Math.floor(Math.random() * chars.length)]; }
  return out;
}

function envInfo() {
  try {
    const ua = navigator.userAgent || '';
    const uad = navigator.userAgentData;
    const native = typeof window !== 'undefined' && (window.LIPLAB_NATIVE || window.Capacitor?.isNativePlatform?.());
    const plat = native ? String(window.Capacitor?.getPlatform?.() || 'android') : 'web';
    const os = /Android ([\d.]+)/.exec(ua)?.[0] || /iPhone OS ([\d_]+)/.exec(ua)?.[0]?.replace(/_/g, '.') || /Windows NT ([\d.]+)/.exec(ua)?.[0] || /Mac OS X ([\d_]+)/.exec(ua)?.[0]?.replace(/_/g, '.') || (uad?.platform || '');
    const br = /(Edg|Chrome|Firefox|Safari)\/([\d]+)/.exec(ua);
    const root = document.documentElement;
    return {
      app: plat === 'ios' ? 'ios' : plat === 'android' ? 'android' : 'web',
      av: typeof __BUILD__ !== 'undefined' ? String(__BUILD__).slice(0, 24) : undefined,
      os: String(os).slice(0, 24).replace(/[^0-9A-Za-z._ ]/g, '-'),
      br: br ? `${br[1] === 'Edg' ? 'Edge' : br[1]} ${br[2]}` : undefined,
      sw: window.screen?.width, sh: window.screen?.height, dpr: Math.round((window.devicePixelRatio || 1) * 10),
      lang: String(navigator.language || '').slice(0, 12), tzo: Math.abs(new Date().getTimezoneOffset()),
      theme: root.dataset.theme && ['light', 'dark', 'contrast'].includes(root.dataset.theme) ? root.dataset.theme : 'auto',
      txt: root.dataset.bigText ? `x${root.dataset.bigText}` : 'normal',
      pwa: !!window.matchMedia?.('(display-mode: standalone)').matches || undefined,
      online: navigator.onLine !== false,
      reduce: !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches || undefined,
    };
  } catch { return {}; }
}

let singleton = null;
export function getUsage() {
  if (singleton) return singleton;
  const storage = typeof localStorage !== 'undefined' ? localStorage : { getItem: () => null, setItem() {}, removeItem() {} };
  singleton = createUsageLog({
    storage,
    now: () => Date.now(),
    rand: randomToken,
    online: () => (typeof navigator === 'undefined' ? true : navigator.onLine !== false),
    env: envInfo,
    isOff: () => {
      // 전시 모드(exhibit.js 와 같은 표시: 설정 파일·?exhibit=1 로 켠 세션)와 ?usage=off 에서는 모으지 않는다
      try { return !!(window.LIPLAB_EXHIBIT || sessionStorage.getItem('liplab.exhibit') === '1' || new URLSearchParams(location.search).get('usage') === 'off'); } catch { return false; }
    },
    currentHash: () => location.hash,
    send: async (body, { keepalive }) => {
      const { api } = await import('./api-client.js');
      return api('/usage/events', { method: 'POST', body, keepalive });
    },
  });
  return singleton;
}
/** 화면 코드가 쓰는 짧은 이름. 앱을 시작하기 전에 불러도 아무 일이 없다(고르지 않았으면 모으지 않음) */
export const usage = new Proxy({}, { get: (_t, k) => { const u = getUsage(); const v = u[k]; return typeof v === 'function' ? v.bind(u) : v; } });

/** 앱이 시작될 때 한 번: 화면·오류·눌림·앞뒤·네트워크를 붙인다 */
export function startUsageLog() {
  const u = getUsage();
  if (u.started() || typeof window === 'undefined') return u;
  u.markStarted();
  window.addEventListener('error', (e) => u.jsError({ message: e.message, filename: e.filename, lineno: e.lineno, colno: e.colno, kind: 'error' }));
  window.addEventListener('unhandledrejection', (e) => u.jsError({ message: e.reason?.message || String(e.reason ?? ''), kind: 'rejection' }));
  window.addEventListener('hashchange', () => u.screen(location.hash));
  document.addEventListener('click', (e) => u.tap(e.target), { capture: true, passive: true });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { u.toBackground(); u.flush({ keepalive: true, force: true }); } else u.toForeground();
  });
  window.addEventListener('pagehide', () => { u.toBackground(); u.flush({ keepalive: true, force: true }); });
  window.addEventListener('online', () => { u.network(true); u.tick(); retryPendingClear(); });
  window.addEventListener('offline', () => u.network(false));
  setInterval(() => { if (!document.hidden) u.tick(); }, FLUSH_EVERY_MS);
  import('./api-client.js').then((m) => m.setApiObserver?.((r) => u.apiError(r))).catch(() => {});
  if (u.level() === 'full' || u.level() === 'errors') { u.sessionStart(); u.screen(location.hash); }
  setTimeout(retryPendingClear, 5000);
  return u;
}

/** 서버에 있는 내 사용 기록을 지운다(보내기를 끌 때 같이). 돌려주는 값: 지운 개수 | -1(못 지움) */
const CLEAR_KEY = 'liplab.usage.clearing';
export async function clearServerUsage() {
  try { localStorage.setItem(CLEAR_KEY, '1'); } catch { /* 계속 */ }
  try {
    const { api } = await import('./api-client.js');
    const r = await api('/usage/clear', { method: 'POST', body: { deviceId: getUsage().deviceId(), deviceKey: getUsage().deviceKey() } });
    if (r.ok) { try { localStorage.removeItem(CLEAR_KEY); } catch { /* 계속 */ } }
    return r.ok ? (r.data?.deleted ?? 0) : -1;
  } catch { return -1; }
}
/** 지우기가 안 됐으면(오프라인) 앱을 켜거나 인터넷이 돌아올 때 다시 한다. 보내지 않기가 아니게 되면 그만둔다 */
export async function retryPendingClear() {
  try {
    if (localStorage.getItem(CLEAR_KEY) !== '1') return;
    if (getUsage().level() !== 'off') { localStorage.removeItem(CLEAR_KEY); return; }
  } catch { return; }
  await clearServerUsage();
}
