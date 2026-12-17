// 뒤로 가기 한 규칙: 안드로이드 하드웨어 뒤로와 브라우저 뒤로(popstate)를 같은 순서로 처리한다.
//   1) 떠 있는 창(물어보는 창·시트·사용법 안내)이 있으면 그 창만 닫는다
//   2) 연습·놀이 중(왼쪽 위 X 가 있는 집중 화면)에서 한 문제라도 했으면 "그만할까요?" 를 묻는다(quit-state.js, X 와 같은 규칙. 시작 전·끝 화면은 바로 나감)
//   3) 탭 첫 화면(오늘·연습·놀이·카드·기록)이면 처음엔 안내, 2초 안에 한 번 더 누르면 앱을 닫는다(웹은 브라우저가 나간다)
//   4) 그 밖에는 화면 안 뒤로(nav-back.js 의 backTarget: 세부 → 목록 → 탭 첫 화면)
// 기기 쪽 연결점은 NATIVE-HOOKS.md 에 적었다(window.LIPLAB_NATIVE.onBack / exitApp, window.liplabHandleBack).
import { backTarget, goBack, skipRemember } from './nav-back.js';
import { matchRoute } from './routes.js';
import { openAsk } from './nd.js';
import { toast } from './components.js';
import { hasProgress } from './quit-state.js';

const TAB_ROOTS = new Set(['/today', '/practice', '/play', '/cards', '/records']);
const EXIT_WINDOW = 2000;
const pathOf = (hash) => (hash || '').replace(/^#/, '').split('?')[0] || '/today';
const native = () => window.LIPLAB_NATIVE || null;

/* 라우터가 그리지 말아야 할 해시 바뀜 수(브라우저 뒤로를 되돌릴 때) */
let hold = 0;
let holdTimer = 0;
export function takeHold() {
  if (hold <= 0) return false;
  hold -= 1;
  return true;
}
function holdRoute(n) {
  hold += n;
  clearTimeout(holdTimer);
  holdTimer = setTimeout(() => { hold = 0; }, 1500); // 짝이 안 맞아도 오래 막지 않는다
}

let lastRootPress = 0;
let asking = null;

function openLayer() {
  return document.querySelector('#overlay-root .n-over, #overlay-root .overlay, #overlay-root [role="dialog"], .howto-scrim, .hwc-root');
}
function closeLayer(layer) {
  if (typeof layer._close === 'function') { layer._close(); return; }
  const over = layer.closest('.n-over');
  if (over && typeof over._close === 'function') { over._close(); return; }
  const target = layer.querySelector?.('[data-hwc-stop], [data-close], [aria-label="닫기"]');
  if (target) { target.click(); return; }
  (document.activeElement || document.body).dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
}

/** 화면 왼쪽 위 X (창 안의 닫기 X 는 아니다) */
const cornerX = () => [...document.querySelectorAll('#view .n-sq.is-quit, #app .n-sq.is-quit')].find((q) => !q.closest('.n-win, [role="dialog"], #overlay-root')) || null;

/** 왼쪽 위 X 가 있는 화면에서 한 문제라도 했을 때만 X 를 '그만할까요?' 로 가로챈다. 시작 전·끝 화면·단계 고르기는 바로 나간다(BACKBTN) */
function quitControl(path) {
  const q = cornerX();
  return q && hasProgress(path) ? q : null;
}

function askQuit(q) {
  if (q.tagName === 'BUTTON') { q.click(); return; } // 화면이 직접 묻는 창을 띄운다
  if (asking) return;
  const href = q.getAttribute('href') || '#/practice';
  asking = openAsk({
    title: '그만할까요?',
    actions: [
      { label: '계속하기' },
      { label: '그만하기', onClick: () => { goBack(href); } },
    ],
    onClose: () => { asking = null; },
  });
}

/** 지금 화면에서 뒤로를 누르면 무엇을 할지 */
function decide(hash) {
  const path = pathOf(hash);
  const layer = openLayer();
  if (layer) return { kind: 'layer', layer };
  const q = quitControl(path);
  if (q) return { kind: 'quit', q };
  if (TAB_ROOTS.has(path)) {
    const now = Date.now();
    if (now - lastRootPress < EXIT_WINDOW) { lastRootPress = 0; return { kind: 'exit' }; }
    lastRootPress = now;
    return { kind: 'root' };
  }
  return { kind: 'parent', target: backTarget(hash) };
}

function act(d) {
  if (d.kind === 'layer') closeLayer(d.layer);
  else if (d.kind === 'quit') askQuit(d.q);
  else if (d.kind === 'root') toast(native() ? '한 번 더 누르면 앱을 닫아요' : '한 번 더 누르면 나가요', { icon: 'info', duration: EXIT_WINDOW });
}

/**
 * 기기 뒤로 단추가 부른다. 앱이 처리했으면 true, 앱을 닫아야 하면 false(기기 쪽이 exitApp 을 부른다).
 */
export function handleBack() {
  const d = decide(location.hash);
  if (d.kind === 'exit') {
    const n = native();
    if (n && typeof n.exitApp === 'function') { n.exitApp(); return true; }
    return false;
  }
  if (d.kind === 'parent') { goBack(d.target); return true; }
  act(d);
  return true;
}

/* ───────── 브라우저 뒤로(popstate): 기록 칸에 번호를 붙여 뒤로인지 앞으로인지 가린다 ───────── */
let idx = 0;
let curIdx = 0;
let keepIdx = null; // 바꿔치기(replace)한 칸은 원래 번호를 그대로 쓴다
let curHash = location.hash || '#/today';
function stamp() {
  const st = history.state;
  if (st && typeof st.lb === 'number') { curIdx = st.lb; idx = Math.max(idx, st.lb); return; }
  if (keepIdx != null) { curIdx = keepIdx; keepIdx = null; } else { idx += 1; curIdx = idx; }
  try { history.replaceState({ ...(st || {}), lb: curIdx }, ''); } catch { /* 막힌 환경 */ }
}

function onPop(e) {
  if (native()) return; // 기기에서는 하드웨어 단추만 쓴다
  // 새로 해시를 바꿀 때도 popstate 가 온다(그때 state 는 비어 있다). 번호가 붙은 칸으로 움직일 때만 뒤로/앞으로다
  if (!e.state || typeof e.state.lb !== 'number') return;
  const to = e.state.lb;
  const back = to < curIdx;
  const from = curHash;
  if (!back) return;
  const d = decide(from);
  if (d.kind === 'exit') return; // 두 번째 누름: 브라우저가 나가게 둔다
  if (d.kind === 'parent') {
    if (pathOf(location.hash) === pathOf(d.target)) { skipRemember(1); return; }
    holdRoute(1); skipRemember(2);
    keepIdx = to;
    goBack(d.target, { replace: true });
    return;
  }
  // 창 닫기·그만할까요·종료 안내: 화면은 그대로 두고 기록만 되돌린다
  holdRoute(2); skipRemember(2);
  history.go(1);
  act(d);
}

let installed = false;
let attached = false;
function attachNative() {
  const n = native();
  if (attached || !n || typeof n.onBack !== 'function') return;
  attached = true;
  n.onBack(handleBack);
}

export function installBackKey() {
  if (installed) return;
  installed = true;
  window.liplabHandleBack = handleBack;
  // 한 문제라도 했을 때 화면의 X 를 누르면 기기 뒤로처럼 '그만할까요?'를 먼저 묻는다(녹음 중 포함. SPEAKSHOT: X 만 확인 없이 나갔다).
  // window 잡기 단계라 nav-back.js(document)보다 먼저 받는다
  window.addEventListener('click', (e) => {
    const q = e.target.closest?.('#view .n-sq.is-quit, #app .n-sq.is-quit');
    if (!q || q.tagName !== 'A' || e.metaKey || e.ctrlKey || e.shiftKey || q.closest('.n-win, [role="dialog"], #overlay-root')) return;
    if (!hasProgress()) return;
    e.preventDefault(); e.stopPropagation();
    askQuit(q);
  }, true);
  stamp();
  window.addEventListener('popstate', onPop);
  window.addEventListener('hashchange', () => { stamp(); curHash = location.hash; });
  attachNative();
  window.addEventListener('liplab:native-ready', attachNative);
}
