// G2 · 목소리 공 띄우기 — 내 목소리 높낮이에 따라 공이 오르내리며 비행 거리를 기록 (2D 문법, 내 최고 기록만)
import { button, icon } from '../components.js';
import { haptic, staggerIn } from '../motion.js';

export function render() {
  return `<div class="page">
    <div class="v4-ob-shell" style="max-width:1160px">
      <section class="v4-surface" style="padding:24px;display:flex;flex-direction:column;gap:16px" data-stagger aria-label="목소리 공 띄우기 무대">
        <div style="display:flex;align-items:baseline;justify-content:space-between;gap:12px">
          <div>
            <span class="v4-kicker" data-type="speak">목소리 높낮이 놀이</span>
            <h1 class="v4-h1" style="margin-top:6px">목소리 공 띄우기</h1>
          </div>
          <div style="text-align:right">
            <span class="v4-big-num num" id="gb-dist">124</span><span class="v4-big-unit">m</span>
            <p class="t-meta num" id="gb-best">내 최고 180m</p>
          </div>
        </div>

        <div class="v4-ball-stage" role="img" aria-label="목소리 높낮이에 따라 공이 오르내리는 2D 비행 무대">
          <svg viewBox="0 0 640 300" style="width:100%;height:100%" fill="none">
            <!-- 목표 높이 구름 길 -->
            <path d="M0 175 Q 160 105 320 155 T 640 120" stroke="#3B7A0B" stroke-opacity="0.22" stroke-width="52" stroke-linecap="round"/>
            <path d="M0 175 Q 160 105 320 155 T 640 120" stroke="#3B7A0B" stroke-opacity="0.65" stroke-width="5" stroke-dasharray="12 12" stroke-linecap="round"/>
            <!-- 바닥 물결 -->
            <path d="M0 268 Q 160 250 320 268 T 640 268 L 640 300 L 0 300 Z" fill="#DBEAFE"/>
            <!-- 기포 링 -->
            <circle cx="120" cy="70" r="10" stroke="#155DFC" stroke-opacity="0.28" stroke-width="4"/>
            <circle cx="520" cy="64" r="14" stroke="#3B7A0B" stroke-opacity="0.25" stroke-width="4"/>
            <!-- 목소리 공 (2D 도카 톤) -->
            <g id="gb-ball" transform="translate(210, 146)">
              <circle cx="0" cy="0" r="30" fill="#155DFC"/>
              <path d="M-21 16 A 28 28 0 0 0 24 -12 A 30 30 0 0 1 -21 16 Z" fill="#193CB8" opacity="0.45"/>
              <circle cx="-9" cy="-4" r="4" fill="#FFFFFF"/>
              <circle cx="9" cy="-4" r="4" fill="#FFFFFF"/>
              <path d="M-9 7 Q 0 15 9 7" stroke="#FFFFFF" stroke-width="4" stroke-linecap="round"/>
            </g>
          </svg>
        </div>
      </section>

      <section class="v4-surface" style="padding:26px;display:flex;flex-direction:column;gap:18px;justify-content:center" data-stagger aria-label="목소리 조작">
        <div class="v4-open-pills">
          <div class="v4-open-pill"><span class="v4-open-pill__k">현재 높이</span><span class="v4-open-pill__v" id="gb-pitch">보통 높이</span></div>
          <div class="v4-open-pill"><span class="v4-open-pill__k">목표</span><span class="v4-open-pill__v">초록 길 따라가기</span></div>
        </div>
        ${button({ label: '아~ 소리 내어 공 띄우기', variant: 'primary', icon: 'mic', id: 'gb-fly', block: true })}
        ${button({ label: '낮은 소리로 내리기', variant: 'secondary', id: 'gb-low', block: true })}
      </section>
    </div>
  </div>`;
}

export function mount(root, ctx) {
  ctx.setFocusProgress(6, 10);
  let y = 146;
  let dist = 124;
  let best = Number(localStorage.getItem('liplab.best.ball') || '180');
  const ball = root.querySelector('#gb-ball');
  const distEl = root.querySelector('#gb-dist');
  const bestEl = root.querySelector('#gb-best');
  const pitchEl = root.querySelector('#gb-pitch');
  if (bestEl) bestEl.textContent = `내 최고 ${best}m`;

  const move = (dy, label) => {
    y = Math.max(66, Math.min(226, y + dy));
    dist += 14;
    if (dist > best) {
      best = dist;
      localStorage.setItem('liplab.best.ball', String(best));
      if (bestEl) bestEl.textContent = `내 최고 ${best}m`;
    }
    ball?.setAttribute('transform', `translate(210, ${y})`);
    if (distEl) distEl.textContent = String(dist);
    if (pitchEl) pitchEl.textContent = label;
    haptic('select');
  };

  root.querySelector('#gb-fly')?.addEventListener('click', () => move(-28, '높은 소리 ↑'));
  root.querySelector('#gb-low')?.addEventListener('click', () => move(28, '낮은 소리 ↓'));
  staggerIn(root);
}
