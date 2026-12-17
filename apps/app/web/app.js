// 립랩 5바퀴 · 한 페이지 앱 틀과 해시 라우터
// - index.html 하나에서 32화면(#/today, #/practice/listen 등)을 갈아 끼운다.
// - 틀: 휴대폰 아래 4탭(+ 위 설정), PC 왼쪽 사이드바, 집중 화면 위 진행 막대.
// - 처음 열면 round4/loading2 기반 로딩 화면이 나온 뒤 오늘 화면으로 간다.

import './native/boot.js'; // 앱(Capacitor) 안에서만 동작. 웹에서는 아무 일도 안 함
import './real-purge.js'; // 실제 모드인데 전시 시안 기록이 남아 있으면 지움(다른 모듈이 저장소를 읽기 전에)
import { ROUTE_MAP, matchRoute } from './routes.js';
import { iconButton, progress, setProgress, enhance, installPressFeedback, closeAllOverlays, toast } from './components.js';
import { initTheme } from './theme.js';
import { showLoading, openGate } from './loading.js';
import { applyPrefs } from './screens/dc1-extra.js';
import { stop as stopTts } from './tts-play.js';
import authClient from './auth-client.js';
import { isExhibit, isLoginPreview, installExhibitStyle, applyBaseRecords, applyMemorySeed, installIdleReset, takeResume } from './exhibit.js';
import { applyRealDefaults } from './real-data.js';
import { startNotify } from './notify.js';
import { initReview, noteError } from './review.js';
import { installMotion2, runRouteTransition, enhanceMotion2 } from './motion2.js';
import { nIcon, nMePhoto, installNd, closeNdOverlays, esc, setShellUser, loginProvider } from './nd.js';
import { USER } from './data.js';
import { installBackKey, takeHold } from './back-key.js';
import { resetProgress } from './quit-state.js';
import { installDevice } from './device.js';
import { flushOutbox, syncAttempts } from './learn-store.js';
import { otaStart } from './native/ota.js';
import { startUsageLog } from './usage-log.js';
import { maybeAskUsageConsent } from './usage-consent.js';
import './curriculum.js'; // 듣기 다음 짝을 연습 탭 사다리와 같게(learner.useLadder 를 이 모듈이 건다)

const TABS = [
  { id: 'today', label: '오늘', href: '#/today' },
  { id: 'practice', label: '연습', href: '#/practice' },
  { id: 'play', label: '놀이', href: '#/play' },
  { id: 'cards', label: '카드', href: '#/cards' },
  { id: 'records', label: '기록', href: '#/records' },
];
// 로그인 필수(사장님 12-10 "메뉴로 들어가려면 로그인 필수로"): 아래 경로만 로그인 없이 열린다.
// 서버가 꺼진 시연 환경에서는 막지 않고 그대로 연다(앱을 아예 못 쓰는 일을 막음).
const PUBLIC_PATHS = new Set(['/auth', '/auth/email', '/auth/reset', '/auth/done', '/help/contact', '/cards/view', '/error']);
async function loginGate(path) {
  if (PUBLIC_PATHS.has(path)) return true;
  if (path === '/settings/account' && /[?&]view=terms/.test(location.hash)) return true; // 가입하기 전에도 약관은 읽을 수 있어야 한다
  let snap;
  try { snap = await authClient.getSession(); } catch { return true; }
  if (!snap || snap.authenticated || snap.serverDown) return true;
  if (isExhibit()) {
    // 전시 모드: 세션이 없으면 로그인 화면 대신 데모 계정으로 바로 들어간다. 실패해도 막지 않는다.
    try { await authClient.demoLogin(); } catch { /* 서버 꺼짐·데모 닫힘이어도 앱은 연다 */ }
    return true;
  }
  const next = location.hash && location.hash !== '#' && location.hash !== '#/' ? location.hash.replace(/^#/, '') : '/today';
  location.replace(`#/auth?next=${encodeURIComponent(next)}`);
  return false;
}
// 인터넷 없이도 쓰는 화면: 대화 카드, 기기에 남은 기록, 이미 받은 짝으로 하는 복습(소리 파일이 없으면 기기 음성으로 읽는다)
const OFFLINE_SAFE_PATHS = new Set(['/today', '/cards', '/cards/show', '/cards/across', '/cards/edit', '/cards/together',
  '/practice', '/practice/review', '/practice/complete', '/records', '/error',
  '/practice/map', '/practice/stages']); // 지도·단계 화면은 기기 기록으로 계산만 한다(QAFLOW: 끊기면 막혔다)
// 연습·놀이 중에 끊겨도 판 화면은 걷지 않는다(소리를 못 받을 때만 그 화면이 알린다, QAFLOW)
const KEEP_ON_OFFLINE = (path) => path.startsWith('/practice/') || path.startsWith('/play/');
/** 끊겨도 바뀔 수 있게 끊김 안내 화면과 지도·단계 화면 조각을 미리 받아 둔다(웹: 못 받으면 주소만 바뀌고 옛 화면이 남았다) */
function preloadOfflineScreens() {
  for (const p of ['/error', '/practice/map', '/practice/stages']) { try { ROUTE_MAP.get(p)?.load?.().catch(() => {}); } catch { /* 계속 */ } }
}


let syncedFor = ''; // 서버 문항 기록을 이번 실행에서 받은 계정
/** 옆 메뉴(PC)·나 화면의 계정 자리: 로그인한 사람의 이름(소셜 닉네임, 없으면 '내 계정')과 로그인한 회사 로고 */
authClient.subscribe((snap) => {
  if (!snap.loaded) return;
  setShellUser({ name: snap.authenticated && snap.user ? authClient.formatAccountLabel(snap.user) : (USER.name || '내 정보'), provider: loginProvider(snap) });
  // 로그인한 것이 확인되면(앱을 켰을 때·다른 기기에서 처음 로그인했을 때) 서버 문항 기록을 한 번 받아 진행을 맞춘다(FIXA).
  // 예전에는 판을 끝내거나 기록 탭을 열 때만 받아서, 새 기기의 오늘 탭·내 길이 비어 있었다(QAPROD)
  const who = snap.authenticated ? snap.user?.id || 'me' : '';
  if (who && who !== syncedFor && !isExhibit()) { syncedFor = who; syncAttempts().catch(() => {}); }
  if (!snap.authenticated) syncedFor = '';
});
// 받은 기록을 합쳤으면 진행을 보여 주는 화면은 다시 그린다(연습 판 중에는 건드리지 않는다)
const SYNC_REDRAW = new Set(['/today', '/practice', '/practice/map', '/practice/stages', '/records']);
window.addEventListener('liplab:synced', () => { try { if (SYNC_REDRAW.has(parseHash().path)) renderRoute(); } catch { /* 다음 화면에서 */ } });

function buildShell() {
  const app = document.getElementById('app');
  app.innerHTML = `
    <aside class="n-side" aria-label="옆 메뉴">
      <a class="n-side__logo" href="#/today" aria-label="립랩, 오늘로 가기">
        <img src="./brand/lockup-ko.svg" alt="" />
      </a>
      <nav class="n-side__menu" aria-label="메뉴">
        ${TABS.map((t) => `<a class="n-side__item" data-tab="${t.id}" href="${t.href}">${nIcon(t.id)}<span>${t.label}</span></a>`).join('')}
      </nav>
      <a class="n-side__item n-side__me" data-tab="settings" href="#/settings">${nMePhoto()}<span data-n-user>${esc(USER.name || '내 정보')}</span><span class="sr-only"> 프로필</span></a>
    </aside>

    <div class="app-col">

      <header class="focus-top" id="focus-top" aria-label="연습 진행">
        ${iconButton({ icon: 'x', label: '연습 나가기', href: '#/today', id: 'focus-exit' })}
        ${progress({ value: 1, max: 12, label: '연습 진행률', id: 'focus-progress' })}
        <span class="focus-top__count num" id="focus-count"></span>
        <div class="focus-top__extra" id="focus-extra"></div>
      </header>

      <header class="onboard-top" aria-label="시작 안내">
        <a class="onboard-top__brand" href="#/today" aria-label="립랩">
          <img class="onboard-top__logo" src="./brand/lockup-ko.svg" alt="립랩" />
        </a>
        <a class="btn btn-tertiary" href="#/today">처음 화면 건너뛰기</a>
      </header>

      <main class="view" id="view" tabindex="-1"></main>
    </div>

    <nav class="n-tabs" aria-label="메뉴">
      ${TABS.map((t) => `<a class="n-tabs__item" data-tab="${t.id}" href="${t.href}">${nIcon(t.id)}<span>${t.label}</span></a>`).join('')}
    </nav>
  `;
}


function parseHash() {
  const raw = location.hash.replace(/^#/, '');
  if (!raw || raw === '/') return { path: '/today', query: new URLSearchParams(), isRoot: true };
  let [p, q = ''] = raw.split('?');
  let path = p.startsWith('/') ? p : `/${p}`;
  if (path === '/explore') path = '/practice/situation';
  if (path === '/records/report') { // 병원 보고서는 없앴다: 기록으로
    path = '/records';
    try { history.replaceState(null, '', '#/records'); } catch { /* ignore */ }
  }
  if (path === '/settings/help') { // 옛 '문의 및 리뷰' 중간 화면은 없앴다: 문의 폼으로
    path = '/help/contact';
    try { history.replaceState(null, '', '#/help/contact'); } catch { /* ignore */ }
  }
  if (path === '/help/contact/done' || path === '/help/inquiries') { // 접수 확인·내 문의 목록은 문의하기 화면의 '내 문의' 칸으로 합쳤다
    path = '/help/contact';
    q = 'tab=mine';
    try { history.replaceState(null, '', '#/help/contact?tab=mine'); } catch { /* ignore */ }
  }
  if (path === '/play/doka') {
    path = '/play';
    try { history.replaceState(null, '', '#/play'); } catch { /* ignore */ }
  }
  if (path === '/play/cafe') {
    path = '/play/situation';
    try { history.replaceState(null, '', `#/play/situation${q ? `?${q}` : ''}`); } catch { /* ignore */ }
  }
  // 12-10 FX5: 합친 화면으로 옛 주소 돌리기 (죽은 링크 0)
  const qs = new URLSearchParams(q);
  if (path === '/play/quiz' && qs.get('mode') === 'rank') {
    path = '/rank';
    qs.delete('mode');
    try { history.replaceState(null, '', '#/rank'); } catch { /* ignore */ }
  } else if (path === '/rank/board' && qs.get('game') === 'quiz') {
    qs.set('game', 'lipread');
    try { history.replaceState(null, '', '#/rank/board?game=lipread'); } catch { /* ignore */ }
  } else if (path === '/practice/my-situation/preview') {
    path = '/practice/my-situation';
    qs.set('made', '1');
    try { history.replaceState(null, '', '#/practice/my-situation?made=1'); } catch { /* ignore */ }
  }
  return { path, query: qs, isRoot: false };
}

let cleanupScreen = null;
let cleanupEnhance = null;
let renderSeq = 0;
let lastValidHash = '#/today';

function updateNav(route, { deferLayout = false } = {}) {
  const app = document.getElementById('app');
  // 화면 밀림(CLS): 틀(위 줄·탭)이 바뀌면 보던 화면이 통째로 밀리므로, 새 화면이 그려지는 순간에 같이 바꾼다.
  const applyLayout = () => {
    const changed = app.dataset.screen && app.dataset.layout !== route.layout;
    app.dataset.layout = route.layout;
    app.dataset.screen = route.id;
    // 화면 전환(View Transition) 중에는 숨기지 않는다: 그때 숨기면 전환이 찍는 새 화면 사진이 빈 판이 되어 번쩍인다(12-14). 밀림은 전환 사진이 가린다
    if (changed && !document.documentElement.classList.contains('mo-vt-active')) {
      // 틀이 바뀌어 #view가 위아래로 움직이는 한두 프레임은 보이지 않게 둔다(같은 칸이 밀린 것으로 세어지지 않도록, 새 화면은 투명에서 시작).
      // 옛 화면 복사본(View Transition 없는 브라우저, motion2.js makeGhost)이 깔려 있으면 그것까지 가리지 않게 새 화면만 숨긴다
      const v = (document.documentElement.classList.contains('mo-fb-on') && document.getElementById('view')) || document.querySelector('#app .app-col') || document.getElementById('view');
      if (v) {
        v.style.visibility = 'hidden';
        requestAnimationFrame(() => requestAnimationFrame(() => { v.style.visibility = ''; }));
      }
    }
  };
  if (!deferLayout) applyLayout();
  document.querySelectorAll('[data-tab]').forEach((el) => {
    const on = el.dataset.tab === route.tab;
    el.classList.toggle('is-active', on);
    if (on) el.setAttribute('aria-current', 'page');
    else el.removeAttribute('aria-current');
  });
  const top = document.getElementById('focus-top');
  if (top) top.classList.remove('is-fallback');
  const exit = document.getElementById('focus-exit');
  if (exit) exit.setAttribute('href', route.back || '#/today');
  const extra = document.getElementById('focus-extra');
  if (extra) extra.innerHTML = '';
  const count = document.getElementById('focus-count');
  if (count) count.textContent = '';
  setProgress(document.getElementById('focus-progress'), 0, 1);
  return applyLayout;
}

/** 새 디자인 화면은 모듈에서 `export const nd = true` 로 알린다. 배치를 바꾸려면 `export const layout = 'focus'` */
function applyScreenMode(mod, route) {
  const app = document.getElementById('app');
  if (mod.nd) app.dataset.nd = 'true'; else delete app.dataset.nd;
  app.dataset.layout = mod.layout || route.layout;
}

async function mountErrorScreen(seq, kind, { from = '', retry = lastValidHash } = {}) {
  const errRoute = ROUTE_MAP.get('/error');
  if (!errRoute || seq !== renderSeq) return;
  if (kind !== 'offline') noteError(); // 오류 화면이 뜬 때를 적어 둔다(리뷰 요청은 최근 오류가 없을 때만)
  const q = new URLSearchParams();
  q.set('kind', kind);
  if (from) q.set('from', from);
  if (retry) q.set('retry', retry);
  const applyLayout = updateNav(errRoute, { deferLayout: true });
  document.title = `립랩 — ${errRoute.title}`;
  const mod = await errRoute.load();
  if (seq !== renderSeq) return;
  const ctx = {
    route: errRoute,
    query: q,
    lastValidHash,
    go(to) { location.hash = to.startsWith('#') ? to : `#${to}`; },
    back() { location.hash = '#/today'; },
    setFocusProgress() {},
    setFocusExtra() { return null; },
    setFocusFallback() {},
  };
  const view = document.getElementById('view');
  // 오류 화면(없는 화면·오프라인·불러오기 실패)도 다른 화면과 같은 전환으로 바꾼다: 옛 화면이 순간 사라져 빈 화면이 번쩍이지 않게(12-14)
  const prev = prevMotionRoute;
  prevMotionRoute = errRoute;
  runRouteTransition(view, prev, errRoute, () => {
    applyLayout();
    applyScreenMode(mod, errRoute);
    view.classList.remove('is-entering');
    view.innerHTML = mod.render(ctx);
    void view.offsetWidth;
    view.classList.add('is-entering');
    cleanupEnhance = enhance(view);
    if (typeof mod.mount === 'function') {
      const ret = mod.mount(view, ctx);
      if (typeof ret === 'function') cleanupScreen = ret;
    }
    window.scrollTo({ top: 0, behavior: 'instant' });
  });
}

let prevMotionRoute = null;

async function renderRoute() {
  const seq = ++renderSeq;
  stopTts();
  closeNdOverlays();
  closeAllOverlays();
  const { path, query, isRoot } = parseHash();
  const matched = matchRoute(path);
  const found = matched.route;
  const params = matched.params;

  if (cleanupScreen) { try { cleanupScreen(); } catch { /* ignore */ } cleanupScreen = null; }
  if (cleanupEnhance) { try { cleanupEnhance(); } catch { /* ignore */ } cleanupEnhance = null; }

  if (isLoginPreview() && !(path === '/auth' || path.startsWith('/auth/'))) {
    // 로그인 화면 미리보기: 로그인 화면들 밖으로는 나가지 않음
    location.replace('#/auth');
    return;
  }
  if (path === '/story' || path.startsWith('/story/')) {
    // 스토리 모드는 없앴다(사장님 12-14). 예전 주소·즐겨찾기로 들어오면 오늘로
    location.replace('#/today');
    return;
  }
  if (isExhibit() && (path === '/auth' || path.startsWith('/auth/') || path.startsWith('/onboarding'))) {
    // 전시 모드: 로그인·첫 시작·소리 체크 화면은 건너뛰고 홈으로
    if (!(await loginGate('/today'))) return;
    if (seq !== renderSeq) return;
    location.replace('#/today');
    return;
  }
  if (!(await loginGate(found ? path : '/today'))) return;
  if (seq !== renderSeq) return;

  if (!found && !isRoot) {
    await mountErrorScreen(seq, 'notfound', { from: path });
    return;
  }

  if (typeof navigator !== 'undefined' && navigator.onLine === false && !OFFLINE_SAFE_PATHS.has(path)) {
    await mountErrorScreen(seq, 'offline', { retry: location.hash || '#/today' });
    return;
  }

  const route = found || ROUTE_MAP.get('/today');
  if (route.path !== '/error') {
    lastValidHash = location.hash || `#${route.path}`;
  }

  const applyLayout = updateNav(route, { deferLayout: true });
  document.title = `립랩 — ${route.title}`;

  // 3D 얼굴 화면: 화면 코드를 받는 동안부터 물 차오름 로딩 화면을 띄운다(느린 회선에서 누른 뒤 반응 없는 시간이 없게).
  // 화면이 얼굴을 붙이면 그 얼굴이 같은 로딩 화면을 이어받고, 다 준비되면 걷힌다. 여기 손잡이는 화면을 붙인 뒤 놓는다.
  const preGate = route.face3d && !/(?:^|[?&])no3d=1/.test(location.search + location.hash) ? openGate() : null;
  const dropPreGate = () => preGate?.cancel();
  if (preGate) setTimeout(dropPreGate, 20000);
  let mod;
  try {
    mod = await route.load();
  } catch {
    dropPreGate();
    await mountErrorScreen(seq, 'load', { retry: location.hash || '#/today' });
    return;
  }
  if (seq !== renderSeq) { dropPreGate(); return; } // 그사이 다른 화면으로 이동함

  const ctx = {
    route,
    query,
    params,
    lastValidHash,
    go(to) { location.hash = to.startsWith('#') ? to : `#${to}`; },
    back() { location.hash = route.back || '#/today'; },
    setFocusProgress(value, max) {
      setProgress(document.getElementById('focus-progress'), value, max);
      const c = document.getElementById('focus-count');
      if (c) c.textContent = max ? `${value}/${max}` : '';
    },
    setFocusExtra(html) {
      const ex = document.getElementById('focus-extra');
      if (ex) { ex.innerHTML = html; enhance(ex); }
      return ex;
    },
    setFocusFallback(on) {
      const top = document.getElementById('focus-top');
      if (top) top.classList.toggle('is-fallback', !!on);
    },
  };

  try {
    const view = document.getElementById('view');
    const prev = prevMotionRoute;
    prevMotionRoute = route;
    runRouteTransition(view, prev, route, () => {
      applyLayout();
      applyScreenMode(mod, route);
      view.classList.remove('is-entering');
      view.innerHTML = mod.render(ctx);
      void view.offsetWidth;
      view.classList.add('is-entering');

      cleanupEnhance = enhance(view);
      if (typeof mod.mount === 'function') {
        const ret = mod.mount(view, ctx);
        if (typeof ret === 'function') cleanupScreen = ret;
      }
      try { enhanceMotion2(view); } catch { /* ignore */ }
      window.scrollTo({ top: 0, behavior: 'instant' });
      dropPreGate();
    });
  } catch {
    dropPreGate();
    if (route.path !== '/error') {
      await mountErrorScreen(seq, 'load', { retry: location.hash || '#/today' });
    }
  }
}

function installLoginPreviewGuard() {
  const st = document.createElement('style');
  st.textContent = '#au-dev,.au-dev-tag,.au-alert{display:none !important}';
  document.head.appendChild(st);
  const msg = () => toast('미리보기 화면이라 실제 로그인은 되지 않아요', { icon: 'info' });
  document.addEventListener('submit', (e) => { e.preventDefault(); e.stopImmediatePropagation(); msg(); }, true);
  document.addEventListener('click', (e) => {
    if (e.target.closest?.('.au-social-btn, [data-provider]')) { e.preventDefault(); e.stopImmediatePropagation(); msg(); }
  }, true);
}

/** 본문 글꼴(Pretendard)을 기다린다. 이미 받아 둔 기기는 바로 true, 못 받거나 ms 넘게 늦으면 false */
const BODY_FONT = '500 19px "Pretendard Variable"';
function fontReady(ms) {
  const load = document.fonts?.load?.(BODY_FONT);
  if (!load) return Promise.resolve(true);
  return Promise.race([load.then((f) => f.length > 0, () => false), new Promise((r) => { setTimeout(() => r(false), ms); })]);
}
/** 글꼴이 늦으면 첫 화면은 기기 글꼴로 그리고(html.font-wait), 글꼴이 도착해도 그 화면에서는 바꾸지 않는다.
 *  다음에 화면이 바뀔 때(어차피 새로 그릴 때) 바꾼다 → 글꼴 바뀜으로 화면이 밀리지 않는다 */
const fontSwapOnRoute = () => {
  const html = document.documentElement;
  if (html.classList.contains('font-wait') && document.fonts?.check?.(BODY_FONT)) html.classList.remove('font-wait');
};

async function boot() {
  if (isLoginPreview()) installLoginPreviewGuard();
  if (isExhibit()) {
    installExhibitStyle();
    applyBaseRecords();
    try { await applyMemorySeed(); } catch { /* 시안 데이터가 없어도 앱은 열린다 */ }
  } else {
    // 실제 서비스 모드: 시안 값을 지우고 '처음이에요' 상태에서 시작한다(내 기록은 learn-store 가 채운다)
    applyRealDefaults();
  }
  initTheme();
  applyPrefs();
  buildShell();
  installPressFeedback();
  installMotion2();
  installNd();

  installBackKey();
  installDevice();
  startUsageLog(); // 사용 기록: 고르기 전에는 아무것도 모으지 않는다(usage-consent.js)
  window.addEventListener('hashchange', () => { if (!takeHold()) { resetProgress(); fontSwapOnRoute(); renderRoute(); } });
  (window.requestIdleCallback || ((f) => setTimeout(f, 1500)))(preloadOfflineScreens);
  window.addEventListener('offline', () => {
    const { path } = parseHash();
    if (OFFLINE_SAFE_PATHS.has(path)) {
      toast('인터넷이 끊겼어요. 대화 카드와 복습은 그대로 할 수 있어요.', { icon: 'info' });
    } else if (KEEP_ON_OFFLINE(path)) {
      toast('인터넷이 끊겼어요. 하던 연습은 이어서 할 수 있어요.', { icon: 'info' });
    } else {
      const seq = ++renderSeq;
      if (cleanupScreen) { try { cleanupScreen(); } catch { /* ignore */ } cleanupScreen = null; }
      if (cleanupEnhance) { try { cleanupEnhance(); } catch { /* ignore */ } cleanupEnhance = null; }
      mountErrorScreen(seq, 'offline', { retry: location.hash || '#/today' });
    }
  });
  const upload = () => flushOutbox().then((n) => { if (n > 0) toast(`못 올린 연습 기록 ${n}개를 올렸어요`, { icon: 'check-circle' }); }).catch(() => {});
  window.addEventListener('online', () => {
    upload();
    const app = document.getElementById('app');
    if (app?.dataset.screen === 'E1') {
      toast('인터넷이 다시 연결됐어요', { icon: 'check-circle' });
      const target = lastValidHash && !lastValidHash.startsWith('#/error') ? lastValidHash : '#/today';
      if (location.hash === target) renderRoute();
      else location.hash = target;
    }
  });

  const qs = new URLSearchParams(location.search);
  const { isRoot } = parseHash();
  const exhibit = isExhibit();
  const resumeLoading = exhibit && takeResume();
  const forceLoading = qs.get('loading') === '1' || resumeLoading;
  const skipLoading = qs.get('nol') === '1' || qs.get('clean') === '1';
  const seen = sessionStorage.getItem('liplab.loaded') === '1';

  // 첫 화면은 본문 글꼴이 온 뒤에 그린다(최대 1.5초, 그동안은 index.html 의 로고 대기 화면).
  // 글꼴이 그린 뒤에 도착해 바뀌면 글줄 길이·높이가 달라져 오늘 탭 등 화면 전체가 몇 px 밀린다(느린 회선 CLS 0.02)
  if (!(await fontReady(1500))) document.documentElement.classList.add('font-wait');
  await renderRoute();
  upload();
  window.LiplabNative?.hideSplash?.(); // 시작 화면(로고)은 첫 화면이 그려진 지금 숨긴다
  window.__liplabBooted = true; document.getElementById('boot-guard')?.remove(); // index.html 의 로고 대기 화면 지움 + OTA 되돌림 감시 해제
  otaStart(); // 앱에서만: 첫 화면이 그려졌음을 알리고(안 알리면 새 묶음을 이전 것으로 되돌림) 새 화면 묶음을 조용히 확인
  if (!isExhibit()) { initReview(); startNotify(); } // 똑똑한 연습 알림: 켜 둔 사람에게만 계산·예약(꺼져 있으면 아무것도 안 함)
  maybeAskUsageConsent(parseHash().path);
  window.addEventListener('hashchange', () => maybeAskUsageConsent(parseHash().path));

  if (forceLoading || (isRoot && !skipLoading && !seen)) {
    sessionStorage.setItem('liplab.loaded', '1');
    await showLoading();
    if (!exhibit && isRoot && localStorage.getItem('liplab.start') === 'onboarding') {
      location.hash = '#/onboarding/welcome';
    }
  }
}

boot().then(() => { if (isExhibit()) installIdleReset({ stopMedia: stopTts }); });
