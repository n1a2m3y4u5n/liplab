// 인증 화면 공용 왼쪽 장면 · 파도 타는 도카 (AU1 · AU2 · AU3 공유)
// - 인라인 SVG + 단일 rAF로 3겹 파도, 도카 높이·기울기·꼭대기 몸 젖힘, 눈 깜빡임,
//   경사 반응 물보라, 기포 상승 및 수면 타원 팝을 60fps 동기화.
// - 모듈 공용 시계(clock)를 써서 #/auth ↔ #/auth/email ↔ #/auth/reset 이동 시에도 파도가 끊기지 않는다.
// - visibilitychange로 백그라운드 탭에서 즉시 정지, prefers-reduced-motion / data-reduce-motion이면 정지 명장면.
// - 장식 그래픽은 aria-hidden="true", 문구만 보조기기에 읽힌다.

import { reducedMotion } from '../motion.js';

const TAU = Math.PI * 2;
const PERIOD = 600;
const DOKA_X = 300;
const RIDER_SCALE = 1; // 사장님 12-10 '애니메이션 비율이 좀 더 커도'
const STATIC_T = 3.65; // 움직임 줄이기 시 가장 예쁜 정지 순간 (파도 마루 가까이 신나게 올라탄 순간)

// 도카 2D 원본 몸통·미소 (mascot.js와 100% 동일)
const DOKA_BODY = 'M24 108C24 57.2 65.2 16 116 16H132C178.4 16 216 53.6 216 100V112C216 165 173 208 120 208H112C63.4 208 24 168.6 24 120V108Z';
const DOKA_MOUTH = 'M90 143C100 172 140 172 150 143';

let uidSeq = 0;

// 화면 전환(AU1↔AU2↔AU3) 간 끊김 없는 공용 시계
const clock = {
  elapsed: 0,
  lastNow: 0,
};

// 실제 바다 파도 형태 (비대칭 스톡스/트로코이드 파형: 넓은 골 + 둥글고 살짝 앞으로 쏠린 마루)
function waveBackY(u) {
  const th = (u / PERIOD) * TAU;
  return 356
    - 21.0 * Math.cos(th + 0.9)
    - 7.5 * Math.cos(2 * th + 1.3)
    - 2.7 * Math.cos(3 * th + 2.1);
}

function waveMidY(u) {
  const th = (u / PERIOD) * TAU;
  return 410
    - 36.0 * Math.cos(th)
    - 13.2 * Math.cos(2 * th - 0.55)
    - 4.3 * Math.cos(3 * th - 1.15);
}

function waveFrontY(u) {
  const th = (u / PERIOD) * TAU;
  return 476
    - 25.5 * Math.cos(th + 2.3)
    - 8.7 * Math.cos(2 * th + 4.1)
    - 3.0 * Math.cos(3 * th + 5.7);
}

// Catmull-Rom → 부드러운 SVG 3차 베지어 경로 변환
function pointsToSmoothOpenPath(pts) {
  let d = `M ${pts[0][0].toFixed(1)} ${pts[0][1].toFixed(1)}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[Math.min(pts.length - 1, i + 2)];
    const c1x = p1[0] + (p2[0] - p0[0]) / 6;
    const c1y = p1[1] + (p2[1] - p0[1]) / 6;
    const c2x = p2[0] - (p3[0] - p1[0]) / 6;
    const c2y = p2[1] - (p3[1] - p1[1]) / 6;
    d += ` C ${c1x.toFixed(1)} ${c1y.toFixed(1)}, ${c2x.toFixed(1)} ${c2y.toFixed(1)}, ${p2[0].toFixed(1)} ${p2[1].toFixed(1)}`;
  }
  return d;
}

function buildWaveFillPath(fn, bottomY = 880, step = 20) {
  const pts = [];
  for (let x = -PERIOD; x <= PERIOD * 3; x += step) {
    pts.push([x, fn(x)]);
  }
  return `${pointsToSmoothOpenPath(pts)} L ${PERIOD * 3} ${bottomY} L ${-PERIOD} ${bottomY} Z`;
}

// 마루에서 도톰하고 골에서 가늘어지는 실제 바다 흰 거품 띠
function buildFoamRibbonPath(fn, baseY, minThick, maxThick, step = 20) {
  const topPts = [];
  const botPts = [];
  for (let x = -PERIOD; x <= PERIOD * 3; x += step) {
    const y = fn(x);
    const crest = Math.max(0, Math.min(1, (baseY + 24 - y) / 54));
    const slope = (fn(x + 6) - fn(x - 6)) / 12;
    const shoulder = slope > 0 ? Math.min(1, slope * 1.4) * 0.25 : 0;
    const thick = minThick + (maxThick - minThick) * Math.pow(Math.min(1, crest + shoulder), 1.35);
    topPts.push([x, y - 1.2]);
    botPts.push([x, y + thick]);
  }
  const topD = pointsToSmoothOpenPath(topPts);
  botPts.reverse();
  const botD = pointsToSmoothOpenPath(botPts).replace(/^M /, 'L ');
  return `${topD} ${botD} Z`;
}

// 파도 등줄기 위 잔거품 타원들 (2주기 반복)
function buildFoamFlecks(fn) {
  const spots = [
    { u: 44, dy: 18, rx: 14, ry: 3.0, op: 0.44 },
    { u: 96, dy: 28, rx: 8, ry: 2.1, op: 0.30 },
    { u: 162, dy: 14, rx: 11, ry: 2.5, op: 0.36 },
    { u: 332, dy: 20, rx: 12, ry: 2.6, op: 0.34 },
    { u: 518, dy: 16, rx: 15, ry: 3.0, op: 0.42 },
    { u: 562, dy: 26, rx: 7, ry: 2.0, op: 0.28 },
  ];
  const out = [];
  for (const rep of [-PERIOD, 0, PERIOD, PERIOD * 2]) {
    for (const s of spots) {
      const x = s.u + rep;
      const y = fn(s.u) + s.dy;
      out.push(`<ellipse cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" rx="${s.rx}" ry="${s.ry}" fill="#FFFFFF" fill-opacity="${s.op}"/>`);
    }
  }
  return out.join('');
}

// 사전 계산된 정적 경로 문자열 (모듈 로드 시 1회만 생성)
const PATH_BACK_FILL = buildWaveFillPath(waveBackY, 880, 20);
const PATH_BACK_FOAM = buildFoamRibbonPath(waveBackY, 356, 1.6, 6.0, 20);
const PATH_MID_FILL = buildWaveFillPath(waveMidY, 880, 20);
const PATH_MID_FOAM = buildFoamRibbonPath(waveMidY, 410, 3.0, 13.5, 20);
const FLECKS_MID = buildFoamFlecks(waveMidY);
const PATH_FRONT_FILL = buildWaveFillPath(waveFrontY, 880, 20);
const PATH_FRONT_FOAM = buildFoamRibbonPath(waveFrontY, 476, 2.0, 8.5, 20);
const FLECKS_FRONT = buildFoamFlecks(waveFrontY);

// 물속 기포 36개(휴대폰은 24개) — 보이는 폭 전체에 고르게(가로 위치는 보이는 폭의 비율), 크기·속도·출발 깊이를 섞어 풍성하게(12-10 사장님)
const BUBBLES = (() => {
  let seed = 7;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
  const N = 36;
  const out = [];
  for (let i = 0; i < N; i++) {
    const frac = (i + 0.2 + rnd() * 0.6) / N;
    const small = rnd() < 0.55;
    out.push({
      frac,
      r: small ? 2.6 + rnd() * 3.2 : 6 + rnd() * 5.5,
      dur: 2.0 + rnd() * 1.8,
      phase: rnd(),
      amp: 4 + rnd() * 8,
      freq: 1.4 + rnd() * 1.6,
      depth: rnd(),
    });
  }
  return out;
})();

// 서핑보드 뒤 물보라 점 8개 (파도 경사·마루 에너지에 반응)
const SPRAYS = [
  { phase: 0.00, vx: -86, vy: -62, r: 4.8, dur: 0.66 },
  { phase: 0.13, vx: -120, vy: -44, r: 3.4, dur: 0.61 },
  { phase: 0.26, vx: -70, vy: -78, r: 3.8, dur: 0.70 },
  { phase: 0.39, vx: -106, vy: -52, r: 3.0, dur: 0.60 },
  { phase: 0.52, vx: -78, vy: -70, r: 4.3, dur: 0.68 },
  { phase: 0.65, vx: -128, vy: -33, r: 2.7, dur: 0.58 },
  { phase: 0.78, vx: -58, vy: -65, r: 3.3, dur: 0.65 },
  { phase: 0.90, vx: -100, vy: -57, r: 2.9, dur: 0.63 },
];

// 3겹 파도 속도 (px/sec)
const SPEED_BACK = 90;
const SPEED_MID = 210;
const SPEED_FRONT = 320;

export function authBrandHtml() {
  return `<div class="au-brand-mark">
    <img class="au-brand-mark__logo" src="../brand/lockup-ko.svg" alt="립랩" />
  </div>`;
}

/**
 * 왼쪽(모바일은 위쪽) 파도 타는 도카 장면 HTML.
 * @param {object} [o]
 * @param {string} [o.tagline] 기본: "입모양이 보이기 <br class=\"au-surf__br\">시작하는 순간까지"
 */
export function renderSurfPane({ tagline = '입모양이 보이기 <br class="au-surf__br">시작하는 순간까지' } = {}) {
  const id = `as${++uidSeq}`;

  // 측면 시점에 맞춘 납작한 수평 타원 파문 + 톡 튀는 미세 물방울 2개
  const bubblesMarkup = BUBBLES.map((b, i) => `
    <g data-surf-bubble="${i}">
      <circle cx="0" cy="0" r="${b.r}" fill="#FFFFFF" fill-opacity="0.22" stroke="#FFFFFF" stroke-opacity="0.88" stroke-width="1.8"/>
      <circle cx="${(-b.r * 0.32).toFixed(1)}" cy="${(-b.r * 0.32).toFixed(1)}" r="${Math.max(1.5, b.r * 0.25).toFixed(1)}" fill="#FFFFFF" fill-opacity="0.90"/>
    </g>
    <g data-surf-pop="${i}" opacity="0">
      <ellipse cx="0" cy="0" rx="${(b.r * 1.05).toFixed(1)}" ry="${(b.r * 0.34).toFixed(1)}" fill="none" stroke="#FFFFFF" stroke-width="1.8"/>
      <circle data-pop-drop-l="${i}" cx="-5" cy="-4" r="1.7" fill="#FFFFFF"/>
      <circle data-pop-drop-r="${i}" cx="5" cy="-5" r="1.4" fill="#FFFFFF"/>
    </g>
  `).join('');

  const spraysMarkup = SPRAYS.map((s, i) => `
    <circle data-surf-spray="${i}" cx="0" cy="0" r="${s.r}" fill="#FFFFFF" fill-opacity="0"/>
  `).join('');

  return `<aside class="au-surf-pane" aria-label="립랩 브랜드 소개">
    <div class="au-surf-stage" aria-hidden="true">
      <svg class="au-surf-svg" data-surf-svg viewBox="0 0 600 840" preserveAspectRatio="xMidYMid slice" fill="none" aria-hidden="true" focusable="false">
        <defs>
          <!-- 위는 맑은 하늘색 → 아래는 깊은 바다색 브랜드 파랑 그라데이션 -->
          <linearGradient id="${id}-sky" x1="0" y1="0" x2="0" y2="840" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stop-color="#D9ECFF"/>
            <stop offset="26%" stop-color="#AED7FF"/>
            <stop offset="48%" stop-color="#68ADFF"/>
            <stop offset="100%" stop-color="#1449D6"/>
          </linearGradient>

          <!-- 햇살 부드러운 원형 빛 -->
          <radialGradient id="${id}-sun" cx="0.5" cy="0.5" r="0.5">
            <stop offset="0%" stop-color="#FFFFFF" stop-opacity="0.72"/>
            <stop offset="55%" stop-color="#FFFFFF" stop-opacity="0.20"/>
            <stop offset="100%" stop-color="#FFFFFF" stop-opacity="0"/>
          </radialGradient>

          <!-- 뒤 파도 -->
          <linearGradient id="${id}-wb" x1="0" y1="335" x2="0" y2="840" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stop-color="#68ADFF"/>
            <stop offset="45%" stop-color="#357FFA"/>
            <stop offset="100%" stop-color="#1854D8"/>
          </linearGradient>

          <!-- 중간 파도 (도카가 타는 주인공 파도) -->
          <linearGradient id="${id}-wm" x1="0" y1="382" x2="0" y2="840" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stop-color="#2E7BFF"/>
            <stop offset="42%" stop-color="#155DFC"/>
            <stop offset="100%" stop-color="#0E3BB8"/>
          </linearGradient>

          <!-- 앞 파도 (깊은 바다 + 문구 바탕) -->
          <linearGradient id="${id}-wf" x1="0" y1="454" x2="0" y2="840" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stop-color="#1652E4"/>
            <stop offset="48%" stop-color="#0D37AD"/>
            <stop offset="100%" stop-color="#08206E"/>
          </linearGradient>

          <!-- 도카 몸통 (앱 토큰 자동 연동) -->
          <linearGradient id="${id}-db" x1="44" y1="24" x2="194" y2="196" gradientUnits="userSpaceOnUse">
            <stop offset="0%" style="stop-color:var(--doka-top, #66A4FF)"/>
            <stop offset="100%" style="stop-color:var(--doka-bottom, #155DFC)"/>
          </linearGradient>

          <!-- 도카 말랑 하이라이트 -->
          <radialGradient id="${id}-dh" cx="0.5" cy="0.5" r="0.5">
            <stop offset="0%" stop-color="#FFFFFF" style="stop-opacity:var(--doka-hl, 0.42)"/>
            <stop offset="65%" stop-color="#FFFFFF" stop-opacity="0.12"/>
            <stop offset="100%" stop-color="#FFFFFF" stop-opacity="0"/>
          </radialGradient>

          <!-- 서핑보드 덱 부드러운 입체 -->
          <linearGradient id="${id}-board" x1="0" y1="-12" x2="0" y2="14" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stop-color="#FFFFFF"/>
            <stop offset="72%" stop-color="#F1F6FF"/>
            <stop offset="100%" stop-color="#C8DDFF"/>
          </linearGradient>
        </defs>

        <!-- 하늘 바탕 + 반투명 큰 원 2개 (예전 dev 로그인의 감성 계승) -->
        <rect x="-1200" y="0" width="3000" height="840" fill="url(#${id}-sky)"/>
        <circle cx="92" cy="84" r="184" fill="#FFFFFF" fill-opacity="0.22"/>
        <circle cx="516" cy="186" r="128" fill="#FFFFFF" fill-opacity="0.16"/>
        <circle cx="300" cy="304" r="176" fill="url(#${id}-sun)"/>

        <!-- 1겹: 원경 파도 -->
        <g data-surf-wave="back" opacity="0.82">
          <path d="${PATH_BACK_FILL}" fill="url(#${id}-wb)"/>
          <path d="${PATH_BACK_FOAM}" fill="#FFFFFF" fill-opacity="0.44"/>
        </g>

        <!-- 2겹: 중경 파도 (도카가 타는 파도) -->
        <g data-surf-wave="mid">
          <path d="${PATH_MID_FILL}" fill="url(#${id}-wm)"/>
          ${FLECKS_MID}
          <path d="${PATH_MID_FOAM}" fill="#FFFFFF" fill-opacity="0.94"/>
        </g>

        <!-- 보드 뒤 물보라 점 -->
        <g data-surf-sprays>${spraysMarkup}</g>

        <!-- 서핑하는 도카 (파도 위상과 실시간 동기화) -->
        <g data-surf-rider transform="translate(${DOKA_X} 410)">
          <!-- 보드 아래 수면 거품 접지 그림자 & 앞코 물결 거품 -->
          <ellipse cx="-2" cy="9" rx="92" ry="10" fill="#0B33A6" fill-opacity="0.20"/>
          <ellipse cx="-48" cy="8" rx="38" ry="5.5" fill="#FFFFFF" fill-opacity="0.78"/>
          <ellipse cx="74" cy="3" rx="22" ry="4" fill="#FFFFFF" fill-opacity="0.60"/>

          <!-- 서핑보드 (오른쪽 코 살짝 들림 + 산호 주황 포인트 띠) -->
          <g transform="translate(0, 0)">
            <path d="M -80 7 Q -90 22 -66 18 L -55 8 Z" fill="#FF6B3D"/>
            <path d="M -100 -1 C -96 -12 -52 -15 8 -14 C 60 -13 96 -16 114 -24 C 120 -27 124 -22 119 -15 C 104 3 64 11 4 11 C -52 11 -96 9 -100 -1 Z" fill="url(#${id}-board)" stroke="#FFFFFF" stroke-width="1.5"/>
            <path d="M -90 -2 C -46 -6 14 -6 70 -8 C 88 -9 102 -13 110 -18 C 100 -9 84 -4 66 -2 C 12 1 -46 2 -90 -2 Z" fill="#FF6B3D"/>
            <ellipse cx="0" cy="-8" rx="48" ry="5.5" fill="#10369E" fill-opacity="0.16"/>
          </g>

          <!-- 2D 도카 (파도 꼭대기에서 신나게 몸을 젖힘 + 6.8초마다 눈 깜빡임) -->
          <g data-surf-doka transform="translate(0, -10)">
            <g transform="scale(0.73) translate(-120, -204)">
              <path d="${DOKA_BODY}" fill="#FFFFFF" fill-opacity="0.36" transform="translate(0, -2) scale(1.035)" style="transform-origin:120px 112px"/>
              <path d="${DOKA_BODY}" fill="url(#${id}-db)"/>
              <ellipse cx="78" cy="56" rx="40" ry="22" transform="rotate(-32 78 56)" fill="url(#${id}-dh)"/>
              <circle cx="57" cy="118" r="12" style="fill:var(--doka-cheek, #FFFFFF);fill-opacity:var(--doka-cheek-op, 0.34)"/>
              <circle cx="183" cy="118" r="12" style="fill:var(--doka-cheek, #FFFFFF);fill-opacity:var(--doka-cheek-op, 0.34)"/>
              <!-- 두 눈 (y=106 중심 깜빡임) -->
              <g data-surf-eyes>
                <circle cx="96" cy="106" r="15" style="fill:var(--doka-eye, #101828)"/>
                <circle cx="91.2" cy="101.2" r="4.2" fill="#FFFFFF" style="fill-opacity:var(--doka-catch, 0.95)"/>
                <circle cx="144" cy="106" r="15" style="fill:var(--doka-eye, #101828)"/>
                <circle cx="139.2" cy="101.2" r="4.2" fill="#FFFFFF" style="fill-opacity:var(--doka-catch, 0.95)"/>
              </g>
              <path d="${DOKA_MOUTH}" stroke-width="11.5" stroke-linecap="round" style="stroke:var(--doka-smile, #FFFFFF)"/>
            </g>
          </g>
        </g>

        <!-- 3겹: 전경 깊은 바다 파도 -->
        <g data-surf-wave="front">
          <path d="${PATH_FRONT_FILL}" fill="url(#${id}-wf)"/>
          ${FLECKS_FRONT}
          <path d="${PATH_FRONT_FOAM}" fill="#FFFFFF" fill-opacity="0.60"/>
        </g>

        <!-- 물속 기포 + 수면 원근 타원 팝 -->
        <g data-surf-bubbles>${bubblesMarkup}</g>
      </svg>
    </div>

    <div class="au-surf-copy">
      <p class="au-surf__tagline">${tagline}</p>
    </div>
  </aside>`;
}

/**
 * 파도 타는 도카 모션 시작 (단일 rAF · 탭 비가시 정지 · 움직임 줄이기 대응).
 * @param {HTMLElement} root
 * @returns {() => void} cleanup
 */
export function mountSurfPane(root) {
  const svg = root?.querySelector('[data-surf-svg]');
  if (!svg) return () => {};

  const wBack = svg.querySelector('[data-surf-wave="back"]');
  const wMid = svg.querySelector('[data-surf-wave="mid"]');
  const wFront = svg.querySelector('[data-surf-wave="front"]');
  const rider = svg.querySelector('[data-surf-rider]');
  const dokaEl = svg.querySelector('[data-surf-doka]');
  const eyesEl = svg.querySelector('[data-surf-eyes]');
  const bubbleEls = BUBBLES.map((_, i) => svg.querySelector(`[data-surf-bubble="${i}"]`));
  const popEls = BUBBLES.map((_, i) => svg.querySelector(`[data-surf-pop="${i}"]`));
  const popDropL = BUBBLES.map((_, i) => svg.querySelector(`[data-pop-drop-l="${i}"]`));
  const popDropR = BUBBLES.map((_, i) => svg.querySelector(`[data-pop-drop-r="${i}"]`));
  const sprayEls = SPRAYS.map((_, i) => svg.querySelector(`[data-surf-spray="${i}"]`));

  // 화면 폭에 맞춰 SVG viewBox 최적화
  // PC(1024+): 0 0 600 840 / 휴대폰(1023 이하, 390×222): 0 218 600 342 (하단 깊은 바다에 문구가 거품·기포 없이 깔끔히 앉음)
  const mqMobile = window.matchMedia('(max-width: 1023.98px), (max-width: 1366px) and (orientation: portrait)');
  // 그림 칸의 가로세로 비율에 맞춰 장면을 옆으로 넓혀 보여 준다(확대하지 않음, 파도는 양옆으로 이어짐)
  let vbX = 0, vbW = 600, vbY0 = 0, vbH = 840;
  const syncViewBox = () => {
    const r = svg.getBoundingClientRect();
    const aspect = r.width > 0 && r.height > 0 ? r.width / r.height : 600 / 840;
    const tablet = mqMobile.matches && window.innerWidth >= 600;
    const H = !mqMobile.matches ? 840 : (tablet ? 470 : 360);
    const y0 = !mqMobile.matches ? 0 : (tablet ? 140 : 210);
    const W = H * aspect;
    vbX = 300 - W / 2; vbW = W; vbY0 = y0; vbH = H;
    svg.setAttribute('viewBox', `${vbX.toFixed(1)} ${y0} ${W.toFixed(1)} ${H}`);
  };
  syncViewBox();
  const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(syncViewBox) : null;
  ro?.observe(svg);

  const renderAt = (t) => {
    const sxBack = (t * SPEED_BACK) % PERIOD;
    const sxMid = (t * SPEED_MID) % PERIOD;
    const sxFront = (t * SPEED_FRONT) % PERIOD;

    wBack.setAttribute('transform', `translate(${(-sxBack).toFixed(2)} 0)`);
    wMid.setAttribute('transform', `translate(${(-sxMid).toFixed(2)} 0)`);
    wFront.setAttribute('transform', `translate(${(-sxFront).toFixed(2)} 0)`);

    // 중경 파도 위상과 도카 높이·기울기 정확히 동기화
    const uMid = (DOKA_X + sxMid) % PERIOD;
    const yMid = waveMidY(uMid);
    const slope = (waveMidY(uMid + 16) - waveMidY(uMid - 16)) / 32;
    const rawDeg = Math.atan(slope) * (180 / Math.PI) * 0.9;
    const boardDeg = Math.max(-18, Math.min(18, rawDeg));

    // 파도 꼭대기(crestNorm) 및 오르막 경사 에너지(climbNorm) 계산
    const crestNorm = Math.max(0, Math.min(1, (440 - yMid) / 66));
    const climbNorm = Math.max(0, Math.min(1, -slope * 2.2));
    const bob = Math.sin(t * 5.2) * 3.2;
    const riderY = yMid - 1.5 + bob;

    rider.setAttribute('transform', `translate(${DOKA_X} ${riderY.toFixed(2)}) rotate(${boardDeg.toFixed(2)}) scale(${RIDER_SCALE})`);

    // 파도 꼭대기에서 분명하게 느껴지는 신나는 몸 젖힘 + 탄성 스쿼시/스트레치
    const leanDeg = -9.5 * crestNorm - 1.6 * Math.sin(t * 2.1);
    const shiftX = -4.5 * crestNorm;
    const stretchY = 1 + 0.052 * crestNorm;
    const squashX = 1 - 0.030 * crestNorm;
    dokaEl.setAttribute(
      'transform',
      `translate(${shiftX.toFixed(2)} -10) rotate(${leanDeg.toFixed(2)}) scale(${squashX.toFixed(3)} ${stretchY.toFixed(3)})`,
    );

    // 6.8초마다 자연스러운 눈 깜빡임 (170ms)
    const blinkCycle = t % 6.8;
    let eyeOpen = 1;
    if (blinkCycle >= 2.8 && blinkCycle < 2.97) {
      const p = (blinkCycle - 2.8) / 0.17;
      eyeOpen = 1 - 0.92 * Math.sin(p * Math.PI);
    }
    eyesEl.setAttribute('transform', `translate(0 ${(106 * (1 - eyeOpen)).toFixed(2)}) scale(1 ${eyeOpen.toFixed(3)})`);

    // 서핑보드 꼬리 뒤 물보라 점 8개 (오르막·마루 구간에서 분사 거리·높이·밝기 상승)
    const energy = 0.72 + 0.78 * Math.max(crestNorm, climbNorm);
    const rad = (boardDeg * Math.PI) / 180;
    const tailX = DOKA_X - 90 * Math.cos(rad);
    const tailY = riderY - 90 * Math.sin(rad) + 2;
    for (let i = 0; i < SPRAYS.length; i++) {
      const sp = SPRAYS[i];
      const p = ((t / sp.dur) + sp.phase) % 1;
      const sx = tailX + sp.vx * energy * p;
      const sy = tailY + sp.vy * energy * p + 74 * p * p;
      const sc = (0.45 + 0.78 * Math.sin(p * Math.PI)) * (0.85 + 0.25 * energy);
      const op = Math.sin(p * Math.PI) * Math.min(0.96, 0.56 + 0.36 * energy);
      const el = sprayEls[i];
      el.setAttribute('transform', `translate(${sx.toFixed(1)} ${sy.toFixed(1)}) scale(${sc.toFixed(2)})`);
      el.setAttribute('fill-opacity', op.toFixed(2));
    }

    // 물속 기포 상승 → 앞 파도 수면에서 원근 수평 타원 파문 + 미세 물방울로 톡 터짐
    const isMob = mqMobile.matches;
    const bottom = vbY0 + vbH;
    for (let i = 0; i < BUBBLES.length; i++) {
      const b = BUBBLES[i];
      const bEl = bubbleEls[i];
      const pEl = popEls[i];
      if (isMob && i % 3 === 2) { bEl.setAttribute('opacity', '0'); pEl.setAttribute('opacity', '0'); continue; }
      // 가운데 문구 뒤를 지나는 기포는 옅게(글자가 묻히지 않게)
      const central = b.frac > 0.24 && b.frac < 0.76;
      const alpha = central ? (isMob ? 0.5 : 0.72) : 0.92;
      const p = ((t / b.dur) + b.phase) % 1;
      const bx = vbX + b.frac * vbW + Math.sin(t * b.freq + i * 1.3) * b.amp;
      const surfY = waveFrontY((((bx + sxFront) % PERIOD) + PERIOD) % PERIOD) + 5;

      if (p < 0.85) {
        const riseP = p / 0.85;
        // 출발 깊이: 보이는 바닥 근처~수면 아래 사이에서 제각각(가운데는 문구보다 위에서 출발)
        const deep = central ? Math.min(bottom - 20, 476 + (bottom - 476) * 0.62) : bottom - 6;
        const shallow = 476 + (deep - 476) * 0.45;
        const originY = shallow + (deep - shallow) * b.depth;
        const by = originY + (surfY - originY) * riseP;
        const grow = 0.82 + 0.22 * riseP;
        const fadeIn = Math.min(1, riseP * 5);
        bEl.setAttribute('transform', `translate(${bx.toFixed(1)} ${by.toFixed(1)}) scale(${grow.toFixed(2)})`);
        bEl.setAttribute('opacity', (fadeIn * alpha).toFixed(2));
        pEl.setAttribute('opacity', '0');
      } else {
        const popP = (p - 0.85) / 0.15;
        const ease = 1 - (1 - popP) * (1 - popP);
        const sxPop = 0.95 + 1.15 * ease;
        const syPop = 0.72 + 0.42 * ease;
        bEl.setAttribute('opacity', '0');
        pEl.setAttribute('transform', `translate(${bx.toFixed(1)} ${surfY.toFixed(1)}) scale(${sxPop.toFixed(2)} ${syPop.toFixed(2)})`);
        pEl.setAttribute('opacity', ((1 - popP) * 0.88 * alpha).toFixed(2));
        // 미세 물방울 2개 살짝 위로 튀어오름
        const hopY = -6 * Math.sin(popP * Math.PI);
        popDropL[i].setAttribute('transform', `translate(${(-4 * ease).toFixed(1)} ${hopY.toFixed(1)})`);
        popDropR[i].setAttribute('transform', `translate(${(4 * ease).toFixed(1)} ${(hopY * 1.15).toFixed(1)})`);
      }
    }
  };

  let rafId = 0;
  let stopped = false;

  const stopLoop = () => {
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
  };

  const tick = (now) => {
    if (stopped) return;
    if (document.hidden || reducedMotion()) {
      stopLoop();
      if (reducedMotion()) renderAt(STATIC_T);
      return;
    }
    if (!clock.lastNow) clock.lastNow = now;
    const dt = Math.min(0.05, Math.max(0, (now - clock.lastNow) / 1000));
    clock.lastNow = now;
    clock.elapsed += dt;
    renderAt(clock.elapsed);
    rafId = requestAnimationFrame(tick);
  };

  const startOrFreeze = () => {
    stopLoop();
    if (stopped) return;
    if (reducedMotion()) {
      renderAt(STATIC_T);
      return;
    }
    if (document.hidden) return;
    clock.lastNow = performance.now();
    renderAt(clock.elapsed);
    rafId = requestAnimationFrame(tick);
  };

  const onVis = () => {
    if (document.hidden) {
      stopLoop();
      clock.lastNow = 0;
    } else {
      startOrFreeze();
    }
  };

  const mqReduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  const onMotionPref = () => startOrFreeze();

  const mo = new MutationObserver(startOrFreeze);
  mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-reduce-motion'] });

  document.addEventListener('visibilitychange', onVis);
  mqMobile.addEventListener('change', syncViewBox);
  mqReduce.addEventListener('change', onMotionPref);

  startOrFreeze();

  return () => {
    stopped = true;
    stopLoop();
    clock.lastNow = 0;
    mo.disconnect();
    document.removeEventListener('visibilitychange', onVis);
    mqMobile.removeEventListener('change', syncViewBox);
    ro?.disconnect();
    mqReduce.removeEventListener('change', onMotionPref);
  };
}
