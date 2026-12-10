// 인증 화면 공용 왼쪽 장면 · 파도 타는 도카 (AU1 · AU2 · AU3 공유)
// - 인라인 SVG + 단일 rAF로 3겹 파도, 도카 높이·기울기, 눈 깜빡임, 물보라, 기포 상승·터짐을 60fps 동기화.
// - 모듈 공용 시계(clock)를 써서 #/auth ↔ #/auth/email ↔ #/auth/reset 이동 시에도 파도가 끊기지 않는다.
// - visibilitychange로 백그라운드 탭에서 즉시 정지, prefers-reduced-motion / data-reduce-motion이면 정지 명장면.
// - 장식 그래픽은 aria-hidden="true", 문구만 보조기기에 읽힌다.

import { reducedMotion } from '../motion.js';

const TAU = Math.PI * 2;
const PERIOD = 600;
const DOKA_X = 300;
const STATIC_T = 2.15; // 움직임 줄이기 시 가장 예쁜 정지 순간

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
  return 416
    - 15 * Math.cos(th + 0.9)
    - 5.5 * Math.cos(2 * th + 1.3)
    - 2.0 * Math.cos(3 * th + 2.1);
}

function waveMidY(u) {
  const th = (u / PERIOD) * TAU;
  return 470
    - 25 * Math.cos(th)
    - 9.5 * Math.cos(2 * th - 0.55)
    - 3.2 * Math.cos(3 * th - 1.15);
}

function waveFrontY(u) {
  const th = (u / PERIOD) * TAU;
  return 534
    - 19 * Math.cos(th + 2.3)
    - 6.5 * Math.cos(2 * th + 4.1)
    - 2.2 * Math.cos(3 * th + 5.7);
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
  for (let x = 0; x <= PERIOD * 2; x += step) {
    pts.push([x, fn(x)]);
  }
  return `${pointsToSmoothOpenPath(pts)} L ${PERIOD * 2} ${bottomY} L 0 ${bottomY} Z`;
}

// 마루에서 도톰하고 골에서 가늘어지는 실제 바다 흰 거품 띠
function buildFoamRibbonPath(fn, baseY, minThick, maxThick, step = 20) {
  const topPts = [];
  const botPts = [];
  for (let x = 0; x <= PERIOD * 2; x += step) {
    const y = fn(x);
    // y가 작을수록(높을수록) 마루
    const crest = Math.max(0, Math.min(1, (baseY + 26 - y) / 56));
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
    { u: 44, dy: 18, rx: 14, ry: 3.2, op: 0.45 },
    { u: 96, dy: 28, rx: 8, ry: 2.2, op: 0.32 },
    { u: 162, dy: 14, rx: 11, ry: 2.6, op: 0.38 },
    { u: 332, dy: 20, rx: 12, ry: 2.8, op: 0.36 },
    { u: 518, dy: 16, rx: 15, ry: 3.2, op: 0.44 },
    { u: 562, dy: 27, rx: 7, ry: 2.1, op: 0.30 },
  ];
  const out = [];
  for (const rep of [0, PERIOD]) {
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
const PATH_BACK_FOAM = buildFoamRibbonPath(waveBackY, 416, 1.8, 6.5, 20);
const PATH_MID_FILL = buildWaveFillPath(waveMidY, 880, 20);
const PATH_MID_FOAM = buildFoamRibbonPath(waveMidY, 470, 3.2, 13.5, 20);
const FLECKS_MID = buildFoamFlecks(waveMidY);
const PATH_FRONT_FILL = buildWaveFillPath(waveFrontY, 880, 20);
const PATH_FRONT_FOAM = buildFoamRibbonPath(waveFrontY, 534, 2.2, 9.2, 20);
const FLECKS_FRONT = buildFoamFlecks(waveFrontY);

// 물속 기포 7개 (크기·속도·위치·위상 제각각)
const BUBBLES = [
  { x: 78,  r: 6.2,  dur: 3.5, phase: 0.12, amp: 8,  freq: 2.4, startY: 790 },
  { x: 156, r: 10.0, dur: 4.3, phase: 0.48, amp: 11, freq: 1.9, startY: 820 },
  { x: 238, r: 4.8,  dur: 2.9, phase: 0.78, amp: 7,  freq: 2.8, startY: 760 },
  { x: 344, r: 11.4, dur: 4.7, phase: 0.25, amp: 12, freq: 1.7, startY: 810 },
  { x: 422, r: 6.8,  dur: 3.3, phase: 0.64, amp: 9,  freq: 2.3, startY: 775 },
  { x: 492, r: 8.8,  dur: 4.0, phase: 0.90, amp: 10, freq: 2.0, startY: 805 },
  { x: 548, r: 5.2,  dur: 3.1, phase: 0.36, amp: 7,  freq: 2.6, startY: 765 },
];

// 서핑보드 뒤 물보라 점 6개
const SPRAYS = [
  { phase: 0.00, vx: -58, vy: -42, r: 4.2, dur: 0.92 },
  { phase: 0.18, vx: -76, vy: -28, r: 3.0, dur: 0.86 },
  { phase: 0.34, vx: -46, vy: -52, r: 3.5, dur: 0.98 },
  { phase: 0.52, vx: -68, vy: -36, r: 2.6, dur: 0.84 },
  { phase: 0.70, vx: -52, vy: -46, r: 3.8, dur: 0.94 },
  { phase: 0.86, vx: -84, vy: -22, r: 2.4, dur: 0.82 },
];

// 3겹 파도 속도 (px/sec)
const SPEED_BACK = 24;
const SPEED_MID = 56;
const SPEED_FRONT = 86;

export function authBrandHtml() {
  return `<div class="au-brand-mark">
    <img class="au-brand-mark__logo" src="../brand/lockup-ko.svg" alt="립랩" />
  </div>`;
}

/**
 * 왼쪽(모바일은 위쪽) 파도 타는 도카 장면 HTML.
 * @param {object} [o]
 * @param {string} [o.tagline] 기본: "입모양이 보이기<br class=\"au-surf__br\">시작하는 순간까지"
 */
export function renderSurfPane({ tagline = '입모양이 보이기 <br class="au-surf__br">시작하는 순간까지' } = {}) {
  const id = `as${++uidSeq}`;

  const bubblesMarkup = BUBBLES.map((b, i) => `
    <g data-surf-bubble="${i}">
      <circle cx="0" cy="0" r="${b.r}" fill="#FFFFFF" fill-opacity="0.22" stroke="#FFFFFF" stroke-opacity="0.86" stroke-width="1.8"/>
      <circle cx="${(-b.r * 0.32).toFixed(1)}" cy="${(-b.r * 0.32).toFixed(1)}" r="${Math.max(1.4, b.r * 0.24).toFixed(1)}" fill="#FFFFFF" fill-opacity="0.88"/>
    </g>
    <circle data-surf-pop="${i}" cx="0" cy="0" r="${b.r}" fill="none" stroke="#FFFFFF" stroke-opacity="0" stroke-width="2"/>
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
            <stop offset="0%" stop-color="#DCEEFF"/>
            <stop offset="32%" stop-color="#B5DBFF"/>
            <stop offset="56%" stop-color="#6EB2FF"/>
            <stop offset="100%" stop-color="#1449D6"/>
          </linearGradient>

          <!-- 햇살 부드러운 원형 빛 -->
          <radialGradient id="${id}-sun" cx="0.5" cy="0.5" r="0.5">
            <stop offset="0%" stop-color="#FFFFFF" stop-opacity="0.72"/>
            <stop offset="55%" stop-color="#FFFFFF" stop-opacity="0.20"/>
            <stop offset="100%" stop-color="#FFFFFF" stop-opacity="0"/>
          </radialGradient>

          <!-- 뒤 파도 -->
          <linearGradient id="${id}-wb" x1="0" y1="395" x2="0" y2="840" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stop-color="#69AEFF"/>
            <stop offset="45%" stop-color="#3680FA"/>
            <stop offset="100%" stop-color="#1854D8"/>
          </linearGradient>

          <!-- 중간 파도 (도카가 타는 주인공 파도) -->
          <linearGradient id="${id}-wm" x1="0" y1="440" x2="0" y2="840" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stop-color="#2E7BFF"/>
            <stop offset="42%" stop-color="#155DFC"/>
            <stop offset="100%" stop-color="#0E3BB8"/>
          </linearGradient>

          <!-- 앞 파도 (깊은 바다 + 문구 바탕) -->
          <linearGradient id="${id}-wf" x1="0" y1="510" x2="0" y2="840" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stop-color="#1652E4"/>
            <stop offset="45%" stop-color="#0E3AB5"/>
            <stop offset="100%" stop-color="#09247A"/>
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
            <stop offset="100%" stop-color="#CBE0FF"/>
          </linearGradient>
        </defs>

        <!-- 하늘 바탕 + 반투명 큰 원 2개 (예전 dev 로그인의 감성 계승) -->
        <rect x="0" y="0" width="600" height="840" fill="url(#${id}-sky)"/>
        <circle cx="96" cy="112" r="196" fill="#FFFFFF" fill-opacity="0.22"/>
        <circle cx="518" cy="236" r="134" fill="#FFFFFF" fill-opacity="0.16"/>
        <circle cx="300" cy="368" r="168" fill="url(#${id}-sun)"/>

        <!-- 1겹: 원경 파도 -->
        <g data-surf-wave="back" opacity="0.82">
          <path d="${PATH_BACK_FILL}" fill="url(#${id}-wb)"/>
          <path d="${PATH_BACK_FOAM}" fill="#FFFFFF" fill-opacity="0.42"/>
        </g>

        <!-- 2겹: 중경 파도 (도카가 타는 파도) -->
        <g data-surf-wave="mid">
          <path d="${PATH_MID_FILL}" fill="url(#${id}-wm)"/>
          ${FLECKS_MID}
          <path d="${PATH_MID_FOAM}" fill="#FFFFFF" fill-opacity="0.92"/>
        </g>

        <!-- 보드 뒤 물보라 점 -->
        <g data-surf-sprays>${spraysMarkup}</g>

        <!-- 서핑하는 도카 (파도 위상과 실시간 동기화) -->
        <g data-surf-rider transform="translate(${DOKA_X} 465)">
          <!-- 보드 아래 수면 거품 접지 그림자 -->
          <ellipse cx="-2" cy="8" rx="88" ry="10" fill="#0B33A6" fill-opacity="0.20"/>
          <ellipse cx="-44" cy="7" rx="34" ry="5.5" fill="#FFFFFF" fill-opacity="0.72"/>

          <!-- 서핑보드 (오른쪽 코 살짝 들림 + 산호 주황 포인트 띠) -->
          <g transform="translate(0, 0)">
            <!-- 보드 뒤 꼬리 지느러미 -->
            <path d="M -78 7 Q -88 22 -64 18 L -54 8 Z" fill="#FF6B3D"/>
            <!-- 보드 몸체 -->
            <path d="M -98 -1 C -94 -12 -52 -15 8 -14 C 58 -13 94 -16 112 -24 C 118 -27 122 -22 117 -15 C 102 3 62 11 4 11 C -52 11 -94 9 -98 -1 Z" fill="url(#${id}-board)" stroke="#FFFFFF" stroke-width="1.5"/>
            <!-- 립랩 산호 포인트 띠 -->
            <path d="M -88 -2 C -46 -6 14 -6 68 -8 C 86 -9 100 -13 108 -18 C 98 -9 82 -4 64 -2 C 12 1 -46 2 -88 -2 Z" fill="#FF6B3D"/>
            <!-- 도카가 밟는 자리 은은한 그림자 -->
            <ellipse cx="0" cy="-8" rx="46" ry="5.5" fill="#10369E" fill-opacity="0.16"/>
          </g>

          <!-- 2D 도카 (파도 꼭대기에서 아주 살짝 몸을 젖힘 + 6.8초마다 눈 깜빡임) -->
          <g data-surf-doka transform="translate(0, -10)">
            <g transform="scale(0.68) translate(-120, -204)">
              <!-- 하늘 위 선명한 분리용 얇은 백광 테두리 -->
              <path d="${DOKA_BODY}" fill="#FFFFFF" fill-opacity="0.32" transform="translate(0, -2) scale(1.035)" style="transform-origin:120px 112px"/>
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
          <path d="${PATH_FRONT_FOAM}" fill="#FFFFFF" fill-opacity="0.62"/>
        </g>

        <!-- 물속 기포 + 수면 팝 링 -->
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
  const sprayEls = SPRAYS.map((_, i) => svg.querySelector(`[data-surf-spray="${i}"]`));

  // 화면 폭에 맞춰 SVG viewBox 최적화 (PC 세로 600×840 / 휴대폰 가로 띠 0 246 600 342)
  const mqMobile = window.matchMedia('(max-width: 1023.98px)');
  const syncViewBox = () => {
    svg.setAttribute('viewBox', mqMobile.matches ? '0 246 600 342' : '0 0 600 840');
  };
  syncViewBox();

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
    const slope = (waveMidY(uMid + 14) - waveMidY(uMid - 14)) / 28;
    const boardDeg = Math.atan(slope) * (180 / Math.PI) * 0.88;
    // 파도 꼭대기일수록 1에 가까움
    const crestNorm = Math.max(0, Math.min(1, (486 - yMid) / 48));
    const bob = Math.sin(t * 2.4) * 2.2;
    const riderY = yMid - 4 + bob;

    rider.setAttribute('transform', `translate(${DOKA_X} ${riderY.toFixed(2)}) rotate(${boardDeg.toFixed(2)})`);

    // 파도 꼭대기에서 아주 살짝 뒤로 젖히며 신나는 탄성
    const leanDeg = -5.5 * crestNorm - 1.2 * Math.sin(t * 1.9);
    const stretchY = 1 + 0.028 * crestNorm;
    const squashX = 1 - 0.016 * crestNorm;
    dokaEl.setAttribute(
      'transform',
      `translate(0 -10) rotate(${leanDeg.toFixed(2)}) scale(${squashX.toFixed(3)} ${stretchY.toFixed(3)})`,
    );

    // 6.8초마다 자연스러운 눈 깜빡임 (160ms)
    const blinkCycle = t % 6.8;
    let eyeOpen = 1;
    if (blinkCycle >= 2.8 && blinkCycle < 2.97) {
      const p = (blinkCycle - 2.8) / 0.17;
      eyeOpen = 1 - 0.92 * Math.sin(p * Math.PI);
    }
    eyesEl.setAttribute('transform', `translate(0 ${(106 * (1 - eyeOpen)).toFixed(2)}) scale(1 ${eyeOpen.toFixed(3)})`);

    // 서핑보드 꼬리 뒤 물보라 점 6개
    const rad = (boardDeg * Math.PI) / 180;
    const tailX = DOKA_X - 88 * Math.cos(rad);
    const tailY = riderY - 88 * Math.sin(rad) + 2;
    for (let i = 0; i < SPRAYS.length; i++) {
      const sp = SPRAYS[i];
      const p = ((t / sp.dur) + sp.phase) % 1;
      const sx = tailX + sp.vx * p;
      const sy = tailY + sp.vy * p + 68 * p * p;
      const sc = 0.5 + 0.75 * Math.sin(p * Math.PI);
      const op = Math.sin(p * Math.PI) * 0.85;
      const el = sprayEls[i];
      el.setAttribute('transform', `translate(${sx.toFixed(1)} ${sy.toFixed(1)}) scale(${sc.toFixed(2)})`);
      el.setAttribute('fill-opacity', op.toFixed(2));
    }

    // 물속 기포 7개 상승 → 앞 파도 수면에서 톡 터짐
    for (let i = 0; i < BUBBLES.length; i++) {
      const b = BUBBLES[i];
      const p = ((t / b.dur) + b.phase) % 1;
      const bx = b.x + Math.sin(t * b.freq + i * 1.3) * b.amp;
      const surfY = waveFrontY((bx + sxFront) % PERIOD) + 4;
      const bEl = bubbleEls[i];
      const pEl = popEls[i];

      if (p < 0.86) {
        const riseP = p / 0.86;
        const originY = mqMobile.matches ? 596 + (i % 3) * 14 : b.startY;
        const by = originY + (surfY - originY) * riseP;
        const grow = 0.82 + 0.24 * riseP;
        const fadeIn = Math.min(1, riseP * 5);
        bEl.setAttribute('transform', `translate(${bx.toFixed(1)} ${by.toFixed(1)}) scale(${grow.toFixed(2)})`);
        bEl.setAttribute('opacity', (fadeIn * 0.92).toFixed(2));
        pEl.setAttribute('stroke-opacity', '0');
      } else {
        const popP = (p - 0.86) / 0.14;
        const ease = 1 - (1 - popP) * (1 - popP);
        const popScale = 1.0 + 0.95 * ease;
        bEl.setAttribute('opacity', '0');
        pEl.setAttribute('transform', `translate(${bx.toFixed(1)} ${surfY.toFixed(1)}) scale(${popScale.toFixed(2)})`);
        pEl.setAttribute('stroke-opacity', ((1 - popP) * 0.85).toFixed(2));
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
    mqReduce.removeEventListener('change', onMotionPref);
  };
}
