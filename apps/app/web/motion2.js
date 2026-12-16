// 립랩 5바퀴 · 공용 모션 엔진 (motion2.js)
// - 기존 motion.js API를 깨지 않고 확장한다.
// - View Transitions API(+ CSS 폴백) · 공유 요소 느낌 · 선택 테두리 · 맞힘/아쉬움 피드백
// - 재생 파형 막대 · 마이크 입력 크기 링 · 3D 자막 음절 채움 통일 · 데스크톱 표지 시차 · 스켈레톤

import { bubbles, waterWave, countUp, reducedMotion } from './motion.js';

const TAB_ORDER = ['today', 'practice', 'play', 'cards', 'records', 'settings'];
const LAYOUT_DEPTH = { tab: 1, sub: 2, onboard: 2, focus: 3, full: 3 };

let lastBackClickAt = 0;
const trail = []; // 지나온 화면 경로(뒤로 방향 판단)
let pendingSharedCard = null;
let pendingSharedAt = 0;
let activeViewTransition = null;
let lastAudioBtn = null;
let lastAudioAt = 0;
let activePlayingBtn = null;
let playingFallbackTimer = 0;

/* ───────────────────────── 1. 전역 위임 감지기 ───────────────────────── */
/** 움직임 줄이기면 html.mo-rm. motion.css 가 미끄러짐을 0 으로, 길이를 짧게 바꾼다(끄지는 않는다) */
function syncReduced() {
  document.documentElement.classList.toggle('mo-rm', reducedMotion());
}

let installed = false;
export function installMotion2() {
  if (installed || typeof document === 'undefined') return;
  installed = true;
  syncReduced();
  try { window.matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', syncReduced); } catch { /* 옛 브라우저 */ }
  try { new MutationObserver(syncReduced).observe(document.documentElement, { attributes: true, attributeFilter: ['data-reduce-motion'] }); } catch { /* ignore */ }

  // 뒤로가기 클릭 감지 → pop 전환 방향 보장
  document.addEventListener('click', (e) => {
    const backEl = e.target.closest?.('.app-header a[aria-label="뒤로"], #focus-exit, [data-nav-back]');
    if (backEl) {
      lastBackClickAt = performance.now();
      return;
    }
    // 공유 요소 후보 카드 기억 (600ms 유효)
    const cardEl = e.target.closest?.(
      '.v4-game-card, .v4-extra-game-tile, .v4-t1-hub-tile, .v4-lane-card, .dc3-tile, .gm1-hub-rank-row, .v4-stepper-row',
    );
    if (cardEl) {
      pendingSharedCard = cardEl;
      pendingSharedAt = performance.now();
    }

    // 소리 재생 관련 단추 클릭 추적 (tts-play 이벤트와 연동)
    const audioBtn = e.target.closest?.(
      '[data-play], #btn-t1-compare, #btn-rev-replay, #btn-speak-sample-m, #btn-speak-sample-pc, [data-mo-audio]',
    );
    if (audioBtn) {
      lastAudioBtn = audioBtn;
      lastAudioAt = performance.now();
    }

    // 선택 가능한 타일 클릭 시 테두리 그려짐 1회
    if (!reducedMotion()) {
      const selEl = e.target.closest?.(
        '.opt, .hub-type-tile, .gm3-mode-tile, .gm1-level-tile, .dc1-choice, .p8-effort-btn, .p4-pair-btn, .speed-btn, .seg__opt, .dc3-map-tab, .gm1-lb-game-chip',
      );
      if (selEl && !selEl.disabled) {
        selEl.classList.remove('mo-just-selected');
        void selEl.offsetWidth;
        selEl.classList.add('mo-just-selected');
        window.setTimeout(() => selEl.classList.remove('mo-just-selected'), 260);
      }
    }
  }, true);

  // 기기·브라우저 뒤로(기록 되짚기)만 '뒤로'로 본다. 해시만 바뀌어도 popstate 가 오므로 popstate 는 쓰지 않는다
  try {
    window.navigation?.addEventListener('navigate', (e) => { if (e.navigationType === 'traverse') lastBackClickAt = performance.now(); });
  } catch { /* Navigation API 없음: 아래 지나온 길로 판단 */ }

  // TTS 재생 이벤트 연동 → 재생 중인 단추에 미니 실제 파형 막대 표시
  window.addEventListener('liplab:tts-start', (e) => {
    const durSec = Number(e.detail?.duration) || 1.4;
    const rate = Number(e.detail?.rate) || 1;
    const btn = (lastAudioBtn && lastAudioBtn.isConnected && performance.now() - lastAudioAt < 2500)
      ? lastAudioBtn
      : document.querySelector('#view [data-play]');
    if (!btn) return;
    startButtonEq(btn, Math.max(450, Math.round((durSec * 1000) / rate) + 120));
  });

  window.addEventListener('liplab:tts-end', () => {
    stopButtonEq();
  });
}

/* ───────────────────────── 2. 화면 전환 (View Transitions API + CSS 폴백) ───────────────────────── */
export function computeNavDirection(prevRoute, nextRoute) {
  if (!nextRoute) return 'none';
  if (!prevRoute) { trail.length = 0; trail.push(nextRoute.path); return 'first'; }
  if (prevRoute.path === nextRoute.path) return 'none';
  // 지나온 길: 바로 전전 화면으로 돌아가면 뒤로
  const back = trail.length > 1 && trail[trail.length - 2] === nextRoute.path;
  if (back) trail.pop(); else trail.push(nextRoute.path);
  if (trail.length > 30) trail.splice(0, trail.length - 30);
  if (back || performance.now() - lastBackClickAt < 700) return 'pop';
  if (nextRoute.layout === 'full') return 'rise';

  const prevDepth = LAYOUT_DEPTH[prevRoute.layout] || 2;
  const nextDepth = LAYOUT_DEPTH[nextRoute.layout] || 2;
  if (prevRoute.layout === 'tab' && nextRoute.layout === 'tab') {
    const pi = TAB_ORDER.indexOf(prevRoute.tab);
    const ni = TAB_ORDER.indexOf(nextRoute.tab);
    if (pi >= 0 && ni >= 0 && pi !== ni) return ni > pi ? 'tab-fwd' : 'tab-back';
    return 'tab-fwd';
  }
  if (nextDepth > prevDepth) return 'push';
  if (nextDepth < prevDepth) return 'pop';
  return 'push';
}

const DEST_HERO_SEL = '.gm1-hero-box, .v4-t1-hero, .c1-stage, .gm1-podium-card, .p8-hero, .listen-wave-card';

let dirTimer = 0;
/** 전환이 끝나면 방향 표시를 지운다(나중에 화면 안에서 다시 그려지는 칸이 또 올라오지 않게) */
function clearDirSoon(ms) {
  clearTimeout(dirTimer);
  dirTimer = window.setTimeout(() => { delete document.documentElement.dataset.moDir; }, ms);
}

/** 화면이 바뀐 뒤: 누른 단추가 사라져 초점이 갈 곳을 잃었으면 새 화면 제목으로 옮긴다(스크롤은 그대로) */
function settleFocus(view) {
  requestAnimationFrame(() => {
    const a = document.activeElement;
    if (a && a !== document.body && a.isConnected) return; // 화면이 스스로 초점을 둔 곳은 건드리지 않는다
    if (document.querySelector('#overlay-root > :not([hidden]):not([role="status"])')) return; // 숨긴 알림 자리(복습 되돌리기 등)는 창이 아니다
    const h = view.querySelector('h1') || view.querySelector('h2');
    if (!h) return;
    if (!h.hasAttribute('tabindex')) { h.setAttribute('tabindex', '-1'); h.setAttribute('data-mo-focus', ''); }
    h.focus({ preventScroll: true });
  });
}

/** View Transition 이 없는 브라우저(iOS 17 이하·옛 WebView)용: 옛 화면을 그대로 본뜬 복사본을 새 화면 밑에 깔아 둔다.
 *  새 화면이 불투명 바탕째 나타나는 동안 밑에서 옛 화면이 보이므로 흰 바탕이 드러나지 않는다. 다 나타난 뒤 걷는다.
 *  복사본은 누를 수 없고(inert) 낭독기에 안 읽히며, 새 화면 뒤(문서 순서)에 두어 id·SVG 참조는 새 화면 것이 먼저 잡힌다 */
if (typeof document.startViewTransition !== 'function') document.documentElement.classList.add('mo-novt');
function dropGhosts() { document.querySelectorAll('.mo-ghost').forEach((g) => g.remove()); document.documentElement.classList.remove('mo-fb-on'); }
function makeGhost(view) {
  const r = view.getBoundingClientRect();
  const vh = window.innerHeight;
  if (!r.width || r.bottom <= 0 || r.top >= vh) return null;
  const g = view.cloneNode(true);
  g.removeAttribute('id');
  g.querySelectorAll('[id]').forEach((el) => { if (!el.closest('svg')) el.removeAttribute('id'); });
  g.querySelectorAll('[autofocus],[data-mo-focus]').forEach((el) => { el.removeAttribute('autofocus'); el.removeAttribute('data-mo-focus'); });
  const from = view.querySelectorAll('canvas'); // 캔버스는 복사해도 비어 있으니 그림을 옮겨 그린다(3D 는 비어 보일 수 있음)
  g.querySelectorAll('canvas').forEach((c, i) => { try { c.getContext('2d')?.drawImage(from[i], 0, 0); } catch { /* 3D 캔버스 */ } });
  g.classList.remove('is-entering', 'mo-fb', 'mo-will-transform', 'mo-vt-swapped', 'mo-vt-fresh');
  g.classList.add('mo-ghost');
  g.setAttribute('aria-hidden', 'true');
  g.inert = true;
  const top = Math.max(0, r.top), h = Math.min(vh, r.bottom) - top;
  Object.assign(g.style, { left: `${r.left}px`, top: `${top}px`, width: `${r.width}px`, height: `${h}px` });
  const inner = r.top - top; // 위로 스크롤돼 잘린 만큼 안쪽을 올린다
  if (inner) g.style.setProperty('--mo-ghost-y', `${inner}px`);
  view.after(g);
  document.documentElement.classList.add('mo-fb-on', 'mo-novt'); // 복사본이 깔려 있다는 표시(app.js updateNav 가 복사본까지 숨기지 않게) · body 투명
  const gr = g.getBoundingClientRect(); // 조상에 transform 이 있으면 fixed 기준이 달라지니 맞춘다
  if (Math.abs(gr.left - r.left) > 0.5 || Math.abs(gr.top - top) > 0.5) {
    g.style.left = `${2 * r.left - gr.left}px`; g.style.top = `${2 * top - gr.top}px`;
  }
  return g;
}

export function runRouteTransition(view, prevRoute, nextRoute, doDomSwap) {
  let dir = computeNavDirection(prevRoute, nextRoute);
  // 기록 탭은 들어갈 때 움직임 없이 바로 완성된 모습으로(사장님 12-16 RECFIX). 다른 화면으로 나갈 때는 그대로
  if (nextRoute?.path === '/records' && dir !== 'first') dir = 'none';
  const rm = reducedMotion();
  if (rm && dir !== 'none' && dir !== 'first') dir = 'fade';
  const animate = dir !== 'none' && dir !== 'first';
  // 깜빡임 방지(12-14): 옛 화면에 남은 is-entering 을 먼저 뗀다. 안 떼면 아래에서 data-mo-dir 를 붙이는 순간
  // 탭 첫 화면 차례 등장(투명에서 시작)이 옛 화면에 다시 걸려, 전환이 찍는 옛 화면 사진이 하얗게 빈다. 새 화면은 doDomSwap 이 다시 붙인다
  view.classList.remove('is-entering');
  dropGhosts();

  // 진행 중 이전 전환이 있으면 즉시 스킵 (빠른 연속 이동·backtest 안정성 보장)
  if (activeViewTransition) {
    try { activeViewTransition.skipTransition?.(); } catch { /* ignore */ }
    activeViewTransition = null;
  }

  const sharedSrc = (!rm && dir === 'push' && pendingSharedCard && pendingSharedCard.isConnected && performance.now() - pendingSharedAt < 700)
    ? pendingSharedCard
    : null;
  pendingSharedCard = null;

  const clearFallbackClasses = () => {
    view.classList.remove('mo-dir-push', 'mo-dir-pop', 'mo-dir-tab-fwd', 'mo-dir-tab-back', 'mo-dir-rise', 'mo-dir-fade', 'mo-will-transform', 'mo-vt-swapped', 'mo-vt-fresh', 'mo-fb');
  };
  const swap = () => { doDomSwap(); settleFocus(view); };

  if (dir === 'none') {
    clearFallbackClasses();
    delete document.documentElement.dataset.moDir;
    swap();
    // 같은 화면을 다시 그릴 때(로그인 확인이 로그인 화면으로 되돌림, 같은 주소 다시 열기): 예전 등장 효과(투명→불투명)가
    // 다시 돌면 같은 화면이 한 프레임 하얘졌다 나타난다(운영 liplab.app 60fps 녹화로 잡음). 등장 없이 그대로 바꿔 끼운다
    view.classList.add('mo-vt-swapped', 'mo-vt-fresh');
    window.setTimeout(() => view.classList.remove('mo-vt-fresh'), 600);
    return;
  }

  document.documentElement.dataset.moDir = dir;
  if (!animate) {
    clearFallbackClasses();
    swap();
    clearDirSoon(800);
    return;
  }

  // View Transitions API 지원 시 사용 (동기 DOM 교체로 타이밍 안전 보장)
  if (typeof document.startViewTransition === 'function') {
    if (sharedSrc) sharedSrc.style.viewTransitionName = 'mo-hero-card';
    document.documentElement.classList.add('mo-vt-active');
    let destHero = null;
    try {
      const vt = document.startViewTransition(() => {
        if (sharedSrc) sharedSrc.style.viewTransitionName = '';
        clearFallbackClasses();
        swap();
        // 전환이 이미 새 화면을 들여왔으니, 끝난 뒤 예전 화면 등장(view-in, 투명→불투명)이 한 번 더 돌지 않게 표시한다(깜빡임 원인)
        view.classList.add('mo-vt-swapped', 'mo-vt-fresh'); // fresh: 안쪽 등장은 투명 없이 움직임만(motion.css --mo-o0)
        if (sharedSrc) {
          destHero = view.querySelector(DEST_HERO_SEL);
          if (destHero) destHero.style.viewTransitionName = 'mo-hero-card';
        }
      });
      activeViewTransition = vt;
      const done = () => {
        if (activeViewTransition === vt) activeViewTransition = null;
        document.documentElement.classList.remove('mo-vt-active');
        if (destHero) destHero.style.viewTransitionName = '';
        clearDirSoon(700);
        window.setTimeout(() => view.classList.remove('mo-vt-fresh'), 600); // 가장 늦은 차례 등장(약 600ms)이 끝난 뒤
        settleFocus(view); // 전환 중에는 초점이 안 옮겨지는 브라우저가 있어 끝난 뒤 한 번 더

      };
      vt.ready.catch(() => {}); // 빠르게 넘기면 건너뛴 전환의 ready 가 거절된다(오류 아님)
      vt.finished.then(done, done);
      return;
    } catch {
      if (sharedSrc) sharedSrc.style.viewTransitionName = '';
      document.documentElement.classList.remove('mo-vt-active');
    }
  }

  // CSS 대체 전환 (transform·opacity만): 옛 화면 복사본을 밑에 깔고, 새 화면은 바탕째 나타나며 안쪽은 움직임만
  const ghost = makeGhost(view);
  clearFallbackClasses();
  swap();
  void view.offsetWidth;
  view.classList.add(`mo-dir-${dir}`, 'mo-will-transform');
  if (ghost) {
    view.classList.add('mo-fb', 'mo-vt-fresh');
    window.setTimeout(() => { if (ghost.isConnected) dropGhosts(); view.classList.remove('mo-fb'); }, 520);
    window.setTimeout(() => view.classList.remove('mo-vt-fresh'), 700);
  }
  // 틀이 바뀌는 두 프레임 동안 숨긴 화면에는 초점이 안 들어가므로, 다 나타난 뒤 한 번 더(View Transition 쪽 done 과 같은 일)
  window.setTimeout(() => settleFocus(view), 380);
  if (sharedSrc) {
    const destHero = view.querySelector(DEST_HERO_SEL);
    if (destHero) destHero.classList.add('mo-hero-expand');
  }
  window.setTimeout(() => {
    view.classList.remove('mo-will-transform');
  }, 360);
  clearDirSoon(800);
}

/* ───────────────────────── 3. 학습 피드백 공용 함수 ───────────────────────── */
/** 맞힘 통일 언어: 물결 2겹 + 기포 + 체크 */
export function feedbackCorrect(el) {
  if (!el) return;
  bubbles(el, { count: 7 });
}

/** 아쉬움 통일 언어: 부드러운 잔물결 1회 + '다시 듣기/보기' 단추 숨 쉬듯 강조 (거친 흔들기 금지) */
export function feedbackMiss(tileEl, replayBtnEl) {
  if (tileEl) waterWave(tileEl);
  if (replayBtnEl) pulseReplay(replayBtnEl);
}

/** 다시 듣기 / 다시 보기 단추 2회 부드럽게 숨 쉬듯 강조 후 정지 */
export function pulseReplay(btn) {
  if (!btn || reducedMotion()) return;
  btn.classList.remove('mo-replay-nudge');
  void btn.offsetWidth;
  btn.classList.add('mo-replay-nudge');
  window.setTimeout(() => btn.classList.remove('mo-replay-nudge'), 720);
}

/** 연속 정답 콤보·점수 숫자 굴림 (tabular-nums · 레이아웃 흔들림 0) */
export function rollNumber(el, nextValue, { prefix = '', suffix = '' } = {}) {
  if (!el) return;
  const text = `${prefix}${nextValue}${suffix}`;
  if (reducedMotion()) {
    el.textContent = text;
    return;
  }
  el.innerHTML = `<span class="mo-roll"><span class="mo-roll__in">${text}</span></span>`;
}

/* ───────────────────────── 4. 소리 표시 (미니 파형 막대 · 마이크 링 · 3D 음절 채움) ───────────────────────── */
export function ensureButtonEq(btn) {
  if (!btn || btn.closest('#app[data-nd]') || btn.querySelector(':scope > .mo-eq')) return;
  const eq = document.createElement('span');
  eq.className = 'mo-eq';
  eq.setAttribute('aria-hidden', 'true');
  eq.innerHTML = '<i></i><i></i><i></i><i></i>';
  btn.appendChild(eq);
}

export function startButtonEq(btn, fallbackMs = 1800) {
  stopButtonEq();
  if (!btn) return;
  ensureButtonEq(btn);
  activePlayingBtn = btn;
  btn.classList.add('mo-playing');
  btn.setAttribute('aria-busy', 'true');
  clearTimeout(playingFallbackTimer);
  playingFallbackTimer = window.setTimeout(() => stopButtonEq(), Math.max(450, Math.min(8000, fallbackMs)));
}

export function stopButtonEq() {
  clearTimeout(playingFallbackTimer);
  playingFallbackTimer = 0;
  if (activePlayingBtn) {
    activePlayingBtn.classList.remove('mo-playing');
    activePlayingBtn.removeAttribute('aria-busy');
    activePlayingBtn = null;
  }
}

/** 녹음 중 마이크 둘레 입력 크기 링 부착 */
export function ensureMicRing(btn) {
  if (!btn || btn.querySelector(':scope > .mo-mic-ring')) return;
  btn.classList.add('mo-mic-host');
  const inner = document.createElement('span');
  inner.className = 'mo-mic-ring';
  inner.setAttribute('aria-hidden', 'true');
  const outer = document.createElement('span');
  outer.className = 'mo-mic-ring mo-mic-ring--outer';
  outer.setAttribute('aria-hidden', 'true');
  btn.append(inner, outer);
}

export function setMicLevel(btn, level = 0, active = true) {
  if (!btn) return;
  ensureMicRing(btn);
  const clamped = Math.max(0, Math.min(1, Number(level) || 0));
  btn.style.setProperty('--mo-mic-lv', clamped.toFixed(2));
  btn.classList.toggle('mo-mic-active', !!active);
}

/** 3D 얼굴 말하기 자막 음절 채움 통일 (landing4 동일 방식) */
export function mountSyllableSync(container, text, track) {
  if (!container) return null;
  container.innerHTML = '';
  container.classList.add('mo-syl-strip');
  const sylList = track?.syllables || [];
  const nodes = [];
  let cursor = 0;
  for (const ch of [...String(text || '').normalize('NFC')]) {
    if (/\s/.test(ch)) {
      const sp = document.createElement('span');
      sp.className = 'mo-syl-sp';
      sp.textContent = ch;
      container.appendChild(sp);
    } else if (cursor < sylList.length && sylList[cursor].text === ch) {
      const span = document.createElement('span');
      span.className = 'mo-syl';
      span.textContent = ch;
      span.style.setProperty('--bar', reducedMotion() ? '1' : '0');
      if (reducedMotion()) span.classList.add('is-spoken');
      container.appendChild(span);
      nodes.push({ el: span, t0: sylList[cursor].t0, t1: sylList[cursor].t1, lastPct: -1 });
      cursor += 1;
    } else {
      const span = document.createElement('span');
      span.className = 'mo-syl is-spoken';
      span.textContent = ch;
      span.style.setProperty('--bar', '0');
      container.appendChild(span);
    }
  }
  return { container, nodes };
}

export function updateSyllableSync(state, tSec, ended = false) {
  if (!state || !state.nodes?.length) return;
  const rm = reducedMotion();
  for (let i = 0; i < state.nodes.length; i += 1) {
    const item = state.nodes[i];
    let pct;
    if (rm || ended || tSec >= item.t1) pct = 100;
    else if (tSec <= item.t0) pct = 0;
    else pct = Math.round(((tSec - item.t0) / Math.max(0.01, item.t1 - item.t0)) * 100);

    const spoken = rm || ended || tSec >= item.t0;
    const now = !rm && !ended && tSec >= item.t0 && tSec < item.t1;
    item.el.classList.toggle('is-spoken', spoken);
    item.el.classList.toggle('is-now', now);
    if (pct !== item.lastPct) {
      item.lastPct = pct;
      item.el.style.setProperty('--bar', (pct / 100).toFixed(3));
    }
  }
}

/* ───────────────────────── 5. 스켈레톤 HTML 생성기 ───────────────────────── */
export function skeletonListHtml(rows = 3) {
  return `<section class="mo-skel-card" aria-busy="true" aria-label="불러오는 중">
    ${Array.from({ length: rows }, (_, i) => `
      <div class="mo-skel-row">
        <div style="display:flex;align-items:center;gap:10px;flex:1">
          <span class="mo-skel mo-skel-pill"></span>
          <span class="mo-skel mo-skel-line" style="width:${62 - i * 8}%"></span>
        </div>
        <span class="mo-skel mo-skel-line" style="width:54px"></span>
      </div>
    `).join('')}
  </section>`;
}

export function skeletonDetailHtml() {
  return `<section class="mo-skel-card" aria-busy="true" aria-label="문의 내용 불러오는 중">
    <div style="display:flex;align-items:center;gap:10px">
      <span class="mo-skel mo-skel-pill"></span>
      <span class="mo-skel mo-skel-line" style="width:45%"></span>
    </div>
    <span class="mo-skel mo-skel-line" style="width:88%;height:20px"></span>
    <span class="mo-skel mo-skel-line" style="width:72%"></span>
    <span class="mo-skel mo-skel-line" style="width:58%"></span>
  </section>`;
}

/* ───────────────────────── 6. 화면 공통 자동 강화 (enhanceMotion2) ───────────────────────── */
function animateSvgRings(root) {
  if (reducedMotion()) return;
  root.querySelectorAll('.v4-ring-wrap svg circle:nth-of-type(2), .v4-t4-ring svg circle:nth-of-type(2)').forEach((c) => {
    const dash = Number(c.getAttribute('stroke-dasharray'));
    const target = Number(c.getAttribute('stroke-dashoffset'));
    if (!Number.isFinite(dash) || !Number.isFinite(target)) return;
    c.classList.add('mo-ring-anim');
    c.setAttribute('stroke-dashoffset', String(dash));
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        c.setAttribute('stroke-dashoffset', String(target));
      });
    });
  });
}

function animateBigNumbers(root) {
  if (reducedMotion()) return;
  const targets = root.querySelectorAll(
    '.v4-big-num, .v4-t4-ring__pct, .gm1-result-num, .p8-metrics .metric__num:not([data-count])',
  );
  targets.forEach((el) => {
    if (el.dataset.moCounted === '1') return;
    const raw = (el.textContent || '').trim();
    // "10/12", "86", "35%", "14" 등 순수 숫자 또는 앞 숫자만 안전하게 카운트업
    const m = raw.match(/^(\d+)(%|\/\d+)?$/);
    if (!m) return;
    const to = Number(m[1]);
    if (!Number.isFinite(to) || to <= 0) return;
    el.dataset.moCounted = '1';
    countUp(el, to, { from: 0, duration: 360, suffix: m[2] || '' });
  });
}

function animateDoneNumber(root) {
  root.querySelectorAll('.n-done__big .n-num, [data-motion="count"]').forEach((el) => {
    if (el.dataset.moCounted === '1') return;
    const raw = (el.textContent || '').trim();
    const m = raw.match(/^(\d{1,4})(%?)$/);
    if (!m) return;
    const to = Number(m[1]);
    el.dataset.moCounted = '1';
    if (reducedMotion() || to <= 0) return;
    el.style.display = 'inline-block';
    el.style.minWidth = `${el.getBoundingClientRect().width}px`;
    countUp(el, to, { from: 0, duration: 600, suffix: m[2] });
    window.setTimeout(() => { el.style.minWidth = ''; el.style.display = ''; }, 760);
  });
}

function animateBadges(root) {
  if (reducedMotion()) return;
  root.querySelectorAll('.gm1-new-badge, .p8-goal-line').forEach((el) => {
    el.classList.add('mo-badge-pop');
  });
}

export function enhanceMotion2(root) {
  if (!root) return () => {};
  const cleanups = [];

  // 재생 단추에 미니 파형 막대 장착
  root.querySelectorAll(
    '[data-play], #btn-t1-compare, #btn-rev-replay, #btn-speak-sample-m, #btn-speak-sample-pc',
  ).forEach(ensureButtonEq);

  // 마이크 단추에 입력 크기 링 장착
  root.querySelectorAll('#btn-speak-mic-m, #btn-speak-mic-pc, #btn-p9-mic, #gb-hold-pad').forEach(ensureMicRing);

  // 3D 로딩 상태에 실제 얼굴 비율 스켈레톤 보강
  root.querySelectorAll('.lip-loading-state').forEach((el) => {
    if (!el.querySelector('.mo-skel-3d')) {
      const sk = document.createElement('div');
      sk.className = 'mo-skel mo-skel-3d';
      sk.setAttribute('aria-hidden', 'true');
      el.prepend(sk);
    }
  });

  // 링 차트 · 결과 숫자 카운트업 · 배지 등장
  animateSvgRings(root);
  animateBigNumbers(root);
  animateDoneNumber(root);
  animateBadges(root);

  return () => {
    stopButtonEq();
    cleanups.forEach((fn) => fn());
  };
}

installMotion2();

if (typeof window !== 'undefined') {
  window.liplabMotion2 = {
    installMotion2,
    runRouteTransition,
    computeNavDirection,
    enhanceMotion2,
    feedbackCorrect,
    feedbackMiss,
    pulseReplay,
    rollNumber,
    ensureButtonEq,
    startButtonEq,
    stopButtonEq,
    ensureMicRing,
    setMicLevel,
    mountSyllableSync,
    updateSyllableSync,
    skeletonListHtml,
    skeletonDetailHtml,
  };
}
