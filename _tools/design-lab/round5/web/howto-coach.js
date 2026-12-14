// 립랩 5바퀴 · 화면 위 짚어 주기(코치마크) 엔진 (howto-coach.js)
// - 실제 화면의 DOM 요소를 CSS 선택자로 찾아 밝게 뚫고(스포트라이트),
//   그 옆(휴대폰은 위/아래 빈 쪽)에 읽기 쉬운 말풍선을 띄운다.
// - 요소를 못 찾으면 오류 없이 해당 단계를 건너뛴다.
// - tryIt: true 단계는 실제 요소를 누르면 동작하면서 자동으로 다음 단계로 넘어간다.
// - 접근성: Tab 말풍선 단추 이동, Esc 닫기, aria-describedby로 짚은 요소 연결, 움직임 줄이기 대응.

import { icon, doka, esc } from './components.js';
import { reducedMotion } from './motion.js';

let maskUid = 0;
let activeTour = null;
let lastStats = {
  guideId: '',
  totalDefined: 0,
  found: 0,
  skipped: 0,
  skippedTitles: [],
};

function isCalmMode() {
  return reducedMotion() || document.documentElement.dataset.dc1Calm === 'true';
}

function isElementVisible(el) {
  if (!el || !el.isConnected) return false;
  if (el.hidden || el.closest('[hidden]')) return false;
  const cs = window.getComputedStyle(el);
  if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) < 0.05) return false;
  const rect = el.getBoundingClientRect();
  if (rect.width < 3 || rect.height < 3) return false;
  if (el.offsetParent === null && cs.position !== 'fixed' && cs.position !== 'sticky') {
    // SVG 내부 요소(g, rect 등)는 offsetParent가 null일 수 있으므로 예외 허용
    if (!(el instanceof SVGElement)) return false;
  }
  return true;
}

/**
 * 선택자(문자열 또는 문자열 배열)에서 실제로 화면에 보이는 첫 번째 요소를 찾는다.
 * 쉼표로 구분된 여러 후보 중 우선순위대로 검사해 PC/휴대폰 분기를 자연스럽게 처리한다.
 */
export function findVisibleTarget(selectorSpec) {
  if (!selectorSpec) return null;
  const list = Array.isArray(selectorSpec)
    ? selectorSpec
    : String(selectorSpec).split(',').map((s) => s.trim()).filter(Boolean);

  for (const sel of list) {
    try {
      const nodes = document.querySelectorAll(sel);
      for (const node of nodes) {
        if (isElementVisible(node)) return node;
      }
    } catch {
      // 잘못된 선택자 무시
    }
  }
  return null;
}

function getAccessibleName(el) {
  if (!el) return '';
  const aria = el.getAttribute('aria-label');
  if (aria && aria.trim()) return aria.trim();
  const labelledBy = el.getAttribute('aria-labelledby');
  if (labelledBy) {
    const text = labelledBy.split(/\s+/)
      .map((id) => document.getElementById(id)?.textContent || '')
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (text) return text;
  }
  const title = el.getAttribute('title');
  if (title && title.trim()) return title.trim();
  const raw = (el.textContent || '').replace(/\s+/g, ' ').trim();
  return raw.length > 36 ? `${raw.slice(0, 36)}…` : raw;
}

function getFocusable(container) {
  return [...container.querySelectorAll(
    'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
  )].filter((el) => el.offsetParent !== null && !el.hidden);
}

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function ensureRoot() {
  let root = document.getElementById('howto-root');
  if (!root) {
    root = document.createElement('div');
    root.id = 'howto-root';
    document.body.appendChild(root);
  }
  return root;
}

export function isCoachActive() {
  return !!activeTour;
}

export function getLastCoachStats() {
  return { ...lastStats, skippedTitles: [...lastStats.skippedTitles] };
}

function detachTargetBinding(tour) {
  if (!tour) return;
  if (tour.boundTarget) {
    const { el, prevDesc, onTryClick, tryTimer } = tour.boundTarget;
    if (tryTimer) window.clearTimeout(tryTimer);
    if (el && onTryClick) {
      el.removeEventListener('click', onTryClick, true);
    }
    if (el && el.isConnected) {
      if (prevDesc === null) el.removeAttribute('aria-describedby');
      else el.setAttribute('aria-describedby', prevDesc);
      el.classList.remove('hwc-target-active');
    }
    tour.boundTarget = null;
  }
  if (tour.resizeObs) {
    tour.resizeObs.disconnect();
    tour.resizeObs = null;
  }
  if (tour.rafId) {
    window.cancelAnimationFrame(tour.rafId);
    tour.rafId = 0;
  }
}

export function stopCoachTour({ restoreFocus = true, reason = 'close' } = {}) {
  if (!activeTour) return;
  const tour = activeTour;
  activeTour = null;

  detachTargetBinding(tour);
  document.removeEventListener('keydown', tour.onKey, true);
  window.removeEventListener('resize', tour.onLayout);
  window.removeEventListener('scroll', tour.onLayout, true);

  tour.layer.remove();

  if (restoreFocus) {
    const target = tour.triggerEl && tour.triggerEl.isConnected
      ? tour.triggerEl
      : (document.querySelector('[data-howto-trigger]') || document.getElementById('view'));
    target?.focus?.({ preventScroll: true });
  }

  if (reason === 'finish' && typeof tour.onFinish === 'function') {
    tour.onFinish();
  } else if (reason === 'close' && typeof tour.onClose === 'function') {
    tour.onClose();
  }
}

/**
 * 현재 화면에서 짚을 수 있는 단계를 미리 확인해 목록과 통계를 만든다.
 */
export function resolveAvailableSteps(guide) {
  const rawSteps = Array.isArray(guide?.steps) ? guide.steps : [];
  const available = [];
  const skippedTitles = [];

  for (const step of rawSteps) {
    const el = findVisibleTarget(step.selector);
    if (el) {
      available.push(step);
    } else {
      skippedTitles.push(step.title || String(step.selector));
    }
  }

  return {
    available,
    stats: {
      guideId: guide?.id || '',
      totalDefined: rawSteps.length,
      found: available.length,
      skipped: skippedTitles.length,
      skippedTitles,
    },
  };
}

/**
 * 스포트라이트 + 말풍선 코치마크 투어를 시작한다.
 */
export function startCoachTour({
  guide,
  triggerEl = null,
  onFinish = null,
  onHide = null,
  onClose = null,
} = {}) {
  if (activeTour) {
    stopCoachTour({ restoreFocus: false, reason: 'restart' });
  }

  const { available, stats } = resolveAvailableSteps(guide);
  lastStats = stats;

  if (!available.length) {
    if (typeof onClose === 'function') onClose();
    return false;
  }

  const root = ensureRoot();
  const maskId = `hwc-mask-${++maskUid}`;
  const tone = guide?.tone || 'brand';

  const layer = document.createElement('div');
  layer.className = 'hwc-layer';
  layer.dataset.tone = tone;
  layer.dataset.howtoCoach = guide?.id || '';

  layer.innerHTML = `
    <svg class="hwc-backdrop" aria-hidden="true" focusable="false">
      <defs>
        <mask id="${maskId}">
          <rect x="0" y="0" width="100%" height="100%" fill="#FFFFFF"></rect>
          <rect class="hwc-cutout" x="0" y="0" width="0" height="0" rx="16" ry="16" fill="#000000"></rect>
        </mask>
      </defs>
      <rect class="hwc-dim" x="0" y="0" width="100%" height="100%" mask="url(#${maskId})"></rect>
    </svg>
    <div class="hwc-shield hwc-shield--top" aria-hidden="true"></div>
    <div class="hwc-shield hwc-shield--bottom" aria-hidden="true"></div>
    <div class="hwc-shield hwc-shield--left" aria-hidden="true"></div>
    <div class="hwc-shield hwc-shield--right" aria-hidden="true"></div>
    <div class="hwc-hole-blocker" aria-hidden="true"></div>
    <div class="hwc-ring" aria-hidden="true"></div>
    <div class="hwc-tip" role="dialog" aria-modal="false" aria-labelledby="hwc-tip-title" aria-describedby="hwc-tip-desc" tabindex="-1">
      <div class="hwc-arrow" aria-hidden="true"></div>
      <div class="hwc-tip__inner"></div>
    </div>
    <div class="hwc-sr-live" aria-live="polite" aria-atomic="true"></div>
  `;

  root.appendChild(layer);

  const cutoutEl = layer.querySelector('.hwc-cutout');
  const ringEl = layer.querySelector('.hwc-ring');
  const tipEl = layer.querySelector('.hwc-tip');
  const tipInner = layer.querySelector('.hwc-tip__inner');
  const arrowEl = layer.querySelector('.hwc-arrow');
  const srLive = layer.querySelector('.hwc-sr-live');
  const shieldTop = layer.querySelector('.hwc-shield--top');
  const shieldBottom = layer.querySelector('.hwc-shield--bottom');
  const shieldLeft = layer.querySelector('.hwc-shield--left');
  const shieldRight = layer.querySelector('.hwc-shield--right');
  const holeBlocker = layer.querySelector('.hwc-hole-blocker');

  let idx = 0;
  let currentTarget = null;
  let settleFrames = 0;

  const tour = {
    layer,
    guide,
    steps: available,
    triggerEl,
    onFinish,
    onHide,
    onClose,
    boundTarget: null,
    resizeObs: null,
    rafId: 0,
    onKey: null,
    onLayout: null,
  };
  activeTour = tour;

  function computeHoleRect(targetEl) {
    const raw = targetEl.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const pad = 8;

    let left = clamp(raw.left - pad, 4, vw - 12);
    let top = clamp(raw.top - pad, 4, vh - 12);
    let right = clamp(raw.right + pad, left + 16, vw - 4);
    let bottom = clamp(raw.bottom + pad, top + 16, vh - 4);

    // 아주 큰 카드/무대가 화면 세로를 거의 다 덮는 경우에도 말풍선 자리가 남도록 구멍 높이 상한 보정
    const maxHoleH = !window.matchMedia('(min-width: 1024px) and (orientation: landscape), (min-width: 1367px)').matches ? Math.max(180, vh * 0.56) : Math.max(240, vh * 0.78);
    if (bottom - top > maxHoleH) {
      bottom = Math.min(vh - 4, top + maxHoleH);
    }

    const width = Math.max(16, right - left);
    const height = Math.max(16, bottom - top);
    const cs = window.getComputedStyle(targetEl);
    const br = parseFloat(cs.borderTopLeftRadius) || 14;
    const radius = clamp(br + 4, 12, 24);

    return { left, top, right, bottom, width, height, radius };
  }

  function applyHoleGeometry(h, isTryIt) {
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    cutoutEl.setAttribute('x', String(h.left));
    cutoutEl.setAttribute('y', String(h.top));
    cutoutEl.setAttribute('width', String(h.width));
    cutoutEl.setAttribute('height', String(h.height));
    cutoutEl.setAttribute('rx', String(h.radius));
    cutoutEl.setAttribute('ry', String(h.radius));

    ringEl.style.left = `${h.left}px`;
    ringEl.style.top = `${h.top}px`;
    ringEl.style.width = `${h.width}px`;
    ringEl.style.height = `${h.height}px`;
    ringEl.style.borderRadius = `${h.radius}px`;

    // 구멍 바깥 4면만 막아 실제 요소 클릭(tryIt)을 방해하지 않는다.
    shieldTop.style.cssText = `top:0;left:0;width:${vw}px;height:${Math.max(0, h.top)}px;`;
    shieldBottom.style.cssText = `top:${h.bottom}px;left:0;width:${vw}px;height:${Math.max(0, vh - h.bottom)}px;`;
    shieldLeft.style.cssText = `top:${h.top}px;left:0;width:${Math.max(0, h.left)}px;height:${h.height}px;`;
    shieldRight.style.cssText = `top:${h.top}px;left:${h.right}px;width:${Math.max(0, vw - h.right)}px;height:${h.height}px;`;

    if (isTryIt) {
      holeBlocker.hidden = true;
      ringEl.classList.add('is-try');
    } else {
      holeBlocker.hidden = false;
      holeBlocker.style.cssText = `top:${h.top}px;left:${h.left}px;width:${h.width}px;height:${h.height}px;border-radius:${h.radius}px;`;
      ringEl.classList.remove('is-try');
    }
  }

  function positionTip(h, prefer = '') {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const edge = 12;
    const gap = 14;
    const isMobile = !window.matchMedia('(min-width: 1024px) and (orientation: landscape), (min-width: 1367px)').matches;

    // 먼저 폭을 확정해 높이를 정확히 잰다.
    if (isMobile) {
      const mobileW = Math.min(440, vw - edge * 2);
      tipEl.style.width = `${mobileW}px`;
    } else {
      const deskW = Math.min(392, vw - edge * 2);
      tipEl.style.width = `${deskW}px`;
    }

    const tipRect = tipEl.getBoundingClientRect();
    const tw = tipRect.width;
    const th = tipRect.height;

    const spaceAbove = h.top - edge - gap;
    const spaceBelow = vh - h.bottom - edge - gap;
    const spaceLeft = h.left - edge - gap;
    const spaceRight = vw - h.right - edge - gap;

    let place = 'bottom';

    if (isMobile) {
      if (spaceBelow >= th) place = 'bottom';
      else if (spaceAbove >= th) place = 'top';
      else if (spaceBelow >= spaceAbove) place = 'bottom';
      else place = 'top';
    } else {
      const fits = {
        right: spaceRight >= tw,
        left: spaceLeft >= tw,
        bottom: spaceBelow >= th,
        top: spaceAbove >= th,
      };
      const order = prefer && fits[prefer]
        ? [prefer]
        : ['right', 'left', 'bottom', 'top'];
      const chosen = order.find((p) => fits[p]);
      if (chosen) {
        place = chosen;
      } else {
        // 어떤 방향도 딱 안 맞으면 가장 여유가 큰 쪽을 고른다.
        const scores = [
          { p: 'right', s: spaceRight - tw },
          { p: 'left', s: spaceLeft - tw },
          { p: 'bottom', s: spaceBelow - th },
          { p: 'top', s: spaceAbove - th },
        ].sort((a, b) => b.s - a.s);
        place = scores[0].p;
      }
    }

    let left = edge;
    let top = edge;
    let showArrow = true;

    const targetCx = h.left + h.width / 2;
    const targetCy = h.top + h.height / 2;

    if (place === 'bottom') {
      left = isMobile ? (vw - tw) / 2 : targetCx - tw / 2;
      top = h.bottom + gap;
    } else if (place === 'top') {
      left = isMobile ? (vw - tw) / 2 : targetCx - tw / 2;
      top = h.top - th - gap;
    } else if (place === 'right') {
      left = h.right + gap;
      top = targetCy - th / 2;
    } else if (place === 'left') {
      left = h.left - tw - gap;
      top = targetCy - th / 2;
    }

    // 화면 밖으로 절대 나가지 않게 가둔다.
    left = clamp(left, edge, Math.max(edge, vw - tw - edge));
    top = clamp(top, edge, Math.max(edge, vh - th - edge));

    // 말풍선이 짚은 요소를 덮어 버린 경우(극단적으로 큰 요소) 화살표를 숨긴다.
    const overlaps = !(
      left + tw <= h.left + 2 ||
      left >= h.right - 2 ||
      top + th <= h.top + 2 ||
      top >= h.bottom - 2
    );
    if (overlaps) showArrow = false;

    tipEl.style.left = `${Math.round(left)}px`;
    tipEl.style.top = `${Math.round(top)}px`;
    tipEl.dataset.place = showArrow ? place : 'dock';

    if (showArrow) {
      arrowEl.hidden = false;
      if (place === 'bottom' || place === 'top') {
        const ax = clamp(targetCx - left, 26, Math.max(26, tw - 26));
        arrowEl.style.left = `${Math.round(ax)}px`;
        arrowEl.style.top = '';
      } else {
        const ay = clamp(targetCy - top, 26, Math.max(26, th - 26));
        arrowEl.style.top = `${Math.round(ay)}px`;
        arrowEl.style.left = '';
      }
    } else {
      arrowEl.hidden = true;
    }
  }

  function updateGeometry() {
    if (!activeTour || !currentTarget || !currentTarget.isConnected) return;
    const step = tour.steps[idx];
    const h = computeHoleRect(currentTarget);
    applyHoleGeometry(h, !!step.tryIt);
    positionTip(h, step.prefer || '');
  }

  function runSettleLoop() {
    if (!activeTour) return;
    updateGeometry();
    if (settleFrames > 0) {
      settleFrames -= 1;
      tour.rafId = window.requestAnimationFrame(runSettleLoop);
    } else {
      tour.rafId = 0;
    }
  }

  function goToStep(nextIdx, { focusBtn = 'next', direction = 1 } = {}) {
    if (!activeTour) return;
    detachTargetBinding(tour);

    // 중간에 DOM이 바뀌어 요소가 사라졌을 경우 안전하게 다음/이전 유효 단계로 건너뛴다.
    let targetIdx = nextIdx;
    let foundEl = null;
    while (targetIdx >= 0 && targetIdx < tour.steps.length) {
      foundEl = findVisibleTarget(tour.steps[targetIdx].selector);
      if (foundEl) break;
      targetIdx += direction >= 0 ? 1 : -1;
    }

    if (!foundEl) {
      stopCoachTour({ restoreFocus: true, reason: 'finish' });
      return;
    }

    idx = targetIdx;
    currentTarget = foundEl;
    const step = tour.steps[idx];
    const total = tour.steps.length;
    const isFirst = idx === 0;
    const isLast = idx === total - 1;
    const targetName = step.targetLabel || getAccessibleName(foundEl) || '선택한 부분';
    const curPath = (location.hash || '').replace(/^#/, '').split('?')[0] || '/today';

    // 화면 밖이면 부드럽게 스크롤해 보여 준다.
    const r0 = foundEl.getBoundingClientRect();
    const vh = window.innerHeight;
    const bottomSafe = !window.matchMedia('(min-width: 1024px) and (orientation: landscape), (min-width: 1367px)').matches ? 84 : 24;
    const outOfView = r0.top < 20 || r0.bottom > vh - bottomSafe;
    if (outOfView) {
      try {
        foundEl.scrollIntoView({
          behavior: isCalmMode() ? 'instant' : 'smooth',
          block: r0.height > vh * 0.55 ? 'start' : 'center',
          inline: 'nearest',
        });
      } catch {
        // 구형 환경 무시
      }
    }

    // 말풍선 내용 그리기
    const stepDots = tour.steps.map((_, i) => (
      `<span class="hwc-bar${i < idx ? ' is-done' : i === idx ? ' is-now' : ''}"></span>`
    )).join('');

    const tryPill = step.tryIt
      ? `<div class="hwc-try-pill" id="hwc-try-status">${icon('hand', { size: 'xs' })}<span>직접 해 보기 · 빛나는 곳을 눌러 보세요</span></div>`
      : '';

    const askLink = isLast
      ? `<a class="hwc-ask" href="#/help/contact?from=${encodeURIComponent(curPath)}" data-hwc-ask>그래도 모르겠어요 · 문의하기</a>`
      : '';

    tipInner.innerHTML = `
      <div class="hwc-tip__head">
        <div class="hwc-tip__badge">
          <span class="hwc-step-num" aria-hidden="true">${idx + 1}</span>
          <span class="hwc-step-count num">${idx + 1} / ${total}</span>
          <span class="hwc-doka-mini" aria-hidden="true">${doka({ pose: isLast ? 'cheer' : 'happy', size: 30, blink: false, label: '' })}</span>
        </div>
        <button type="button" class="hwc-close" data-hwc-stop aria-label="안내 그만 보기">
          ${icon('x', { size: 'xs' })}
        </button>
      </div>
      <div class="hwc-bars" aria-hidden="true">${stepDots}</div>
      <h3 class="hwc-tip__title" id="hwc-tip-title">${esc(step.title)}</h3>
      <p class="hwc-tip__body" id="hwc-tip-desc">
        <span class="hwc-sr-only">짚은 곳: ${esc(targetName)}. </span>${esc(step.body)}
      </p>
      ${tryPill}
      ${askLink}
      <div class="hwc-tip__foot">
        <div class="hwc-tip__foot-left">
          ${isLast
            ? '<button type="button" class="hwc-text-btn" data-hwc-hide>이제 보지 않기</button>'
            : '<button type="button" class="hwc-text-btn" data-hwc-stop>그만 보기</button>'}
        </div>
        <div class="hwc-tip__nav">
          ${isFirst ? '' : '<button type="button" class="hwc-btn hwc-btn--prev" data-hwc-prev>이전</button>'}
          <button type="button" class="hwc-btn hwc-btn--next" data-hwc-next>${isLast ? '마치기' : '다음'}</button>
        </div>
      </div>
    `;

    // 접근성: 짚은 요소에 aria-describedby 연결 + 스크린리더 알림
    const prevDesc = foundEl.getAttribute('aria-describedby');
    const mergedDesc = prevDesc ? `${prevDesc} hwc-tip-desc` : 'hwc-tip-desc';
    foundEl.setAttribute('aria-describedby', mergedDesc);
    foundEl.classList.add('hwc-target-active');

    srLive.textContent = `${total}단계 중 ${idx + 1}단계. 짚은 곳: ${targetName}. ${step.title}. ${step.body}`;

    // tryIt: 실제 요소를 누르면 동작 후 자동으로 다음 단계로 넘어간다.
    let onTryClick = null;
    const binding = { el: foundEl, prevDesc, onTryClick: null, tryTimer: 0 };
    if (step.tryIt) {
      onTryClick = () => {
        if (!activeTour || tour.boundTarget !== binding) return;
        const statusEl = tipInner.querySelector('#hwc-try-status');
        if (statusEl) {
          statusEl.classList.add('is-done');
          statusEl.innerHTML = `${icon('check-circle', { size: 'xs' })}<span>잘 누르셨어요! 다음으로 넘어갈게요</span>`;
        }
        window.clearTimeout(binding.tryTimer);
        binding.tryTimer = window.setTimeout(() => {
          if (!activeTour) return;
          if (idx < tour.steps.length - 1) {
            goToStep(idx + 1, { focusBtn: 'next', direction: 1 });
          } else {
            stopCoachTour({ restoreFocus: true, reason: 'finish' });
          }
        }, isCalmMode() ? 120 : 380);
      };
      binding.onTryClick = onTryClick;
      foundEl.addEventListener('click', onTryClick, true);
    }
    tour.boundTarget = binding;

    // 요소 크기 변화 추적
    if (typeof ResizeObserver !== 'undefined') {
      tour.resizeObs = new ResizeObserver(() => updateGeometry());
      tour.resizeObs.observe(foundEl);
    }

    // 즉시 배치 + 스크롤 정착 동안 프레임 추적
    settleFrames = outOfView && !isCalmMode() ? 22 : 3;
    runSettleLoop();

    // 초점 이동: 말풍선 안 진행 단추로 이동해 Tab/Enter 조작이 자연스럽게 이어지게 한다.
    const focusSel = focusBtn === 'prev' ? '[data-hwc-prev]' : '[data-hwc-next]';
    const btn = tipEl.querySelector(focusSel) || tipEl.querySelector('[data-hwc-next]') || tipEl;
    btn?.focus?.({ preventScroll: true });
  }

  tour.onLayout = () => updateGeometry();

  tour.onKey = (e) => {
    if (!activeTour) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopImmediatePropagation();
      stopCoachTour({ restoreFocus: true, reason: 'close' });
      return;
    }
    if (e.key === 'Tab') {
      const list = getFocusable(tipEl);
      if (!list.length) {
        e.preventDefault();
        return;
      }
      const first = list[0];
      const last = list[list.length - 1];
      const cur = document.activeElement;
      if (e.shiftKey) {
        if (cur === first || !tipEl.contains(cur)) {
          e.preventDefault();
          last.focus({ preventScroll: true });
        }
      } else if (cur === last || !tipEl.contains(cur)) {
        e.preventDefault();
        first.focus({ preventScroll: true });
      }
      return;
    }
    if (e.key === 'ArrowRight' && tipEl.contains(document.activeElement)) {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (idx < tour.steps.length - 1) goToStep(idx + 1, { focusBtn: 'next', direction: 1 });
      return;
    }
    if (e.key === 'ArrowLeft' && tipEl.contains(document.activeElement)) {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (idx > 0) goToStep(idx - 1, { focusBtn: 'prev', direction: -1 });
    }
  };

  tipEl.addEventListener('click', (e) => {
    if (e.target.closest('[data-hwc-ask]')) {
      stopCoachTour({ restoreFocus: false, reason: 'nav' });
      return;
    }
    if (e.target.closest('[data-hwc-stop]')) {
      stopCoachTour({ restoreFocus: true, reason: 'close' });
      return;
    }
    if (e.target.closest('[data-hwc-hide]')) {
      if (typeof onHide === 'function') onHide();
      stopCoachTour({ restoreFocus: true, reason: 'hide' });
      return;
    }
    if (e.target.closest('[data-hwc-prev]')) {
      if (idx > 0) goToStep(idx - 1, { focusBtn: 'prev', direction: -1 });
      return;
    }
    if (e.target.closest('[data-hwc-next]')) {
      if (idx < tour.steps.length - 1) {
        goToStep(idx + 1, { focusBtn: 'next', direction: 1 });
      } else {
        stopCoachTour({ restoreFocus: true, reason: 'finish' });
      }
    }
  });

  // 구멍 바깥 어두운 면을 누르면 실수로 배경 버튼이 눌리지 않도록 막고 말풍선에 살짝 시선 집중
  [shieldTop, shieldBottom, shieldLeft, shieldRight, holeBlocker].forEach((s) => {
    s.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (!isCalmMode()) {
        tipEl.classList.remove('is-nudge');
        void tipEl.offsetWidth;
        tipEl.classList.add('is-nudge');
      }
    });
  });

  document.addEventListener('keydown', tour.onKey, true);
  window.addEventListener('resize', tour.onLayout);
  window.addEventListener('scroll', tour.onLayout, true);

  goToStep(0, { focusBtn: 'next', direction: 1 });
  return true;
}
