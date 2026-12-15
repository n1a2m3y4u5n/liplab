// 처음 만나는 화면 · 파도 장면 (서핑 → 튜브 → 배 → 패러세일링 → 비행기)
// 도카가 탈것을 바꿔 타며 왼쪽에서 오른쪽으로 지나간다. 그림과 움직임은 확정 시안(login-voyage.js)을 그대로 옮겼다.
// 쓰는 곳: 로그인 쪽 화면 4개(au-*.js). mountVoyage(svg, { view, first }) → 정리 함수
//   view 'panel' 왼쪽 칸(PC) · 위쪽 띠(태블릿·휴대폰) | 'full' 화면 가득(로그인 완료)
//   first 처음 나올 탈것. 화면마다 다른 탈것으로 시작한다.
// 화면이 안 보이면 멈추고, 움직임 줄이기에서는 파도에 올라탄 그림 한 장만 그린다.
import { reducedMotion } from '../motion.js';

const TAU = Math.PI * 2;
const PERIOD = 600;
const LIP = 15; // 탈것 앞을 덮는 물 높이(물에 잠긴 느낌)
const ACCENT = '#FF6B3D'; // 원래 서핑보드에 있던 주황

const DOKA_BODY = 'M24 108C24 57.2 65.2 16 116 16H132C178.4 16 216 53.6 216 100V112C216 165 173 208 120 208H112C63.4 208 24 168.6 24 120V108Z';
const DOKA_MOUTH = 'M90 143C100 172 140 172 150 143';

// ── 파도 ────────────────────────────────────────────────
// 움직임 줄이기(기기 설정·앱 설정)에서도 멈추지 않고 '잔잔하게' 움직인다: 파도 높이 0.45배, 시간 0.35배, 흔들림 0.4배,
// 물보라 없음, 기포는 옆으로 흔들리지 않고 천천히 위로만(터지는 모양 없이 사라짐).
export const CALM = { amp: 0.45, time: 0.35, wobble: 0.4 };
let AMP = 1; // 지금 그리는 장면의 파도 높이 배율(그리기는 한 번에 하나라 모듈 값으로 둔다)
const waveBackY = (u) => { const th = (u / PERIOD) * TAU; return 356 - AMP * 21.0 * Math.cos(th + 0.9) - AMP * 7.5 * Math.cos(2 * th + 1.3) - AMP * 2.7 * Math.cos(3 * th + 2.1); };
const waveMidY = (u) => { const th = (u / PERIOD) * TAU; return 410 - AMP * (36.0 * Math.cos(th) + 13.2 * Math.cos(2 * th - 0.55) + 4.3 * Math.cos(3 * th - 1.15)); };
const waveFrontY = (u) => { const th = (u / PERIOD) * TAU; return 476 - AMP * (25.5 * Math.cos(th + 2.3) + 8.7 * Math.cos(2 * th + 4.1) + 3.0 * Math.cos(3 * th + 5.7)); };
const SPEED_BACK = 90, SPEED_MID = 210, SPEED_FRONT = 320;

function smooth(pts) {
  let d = `M ${pts[0][0].toFixed(1)} ${pts[0][1].toFixed(1)}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(pts.length - 1, i + 2)];
    d += ` C ${(p1[0] + (p2[0] - p0[0]) / 6).toFixed(1)} ${(p1[1] + (p2[1] - p0[1]) / 6).toFixed(1)}, ${(p2[0] - (p3[0] - p1[0]) / 6).toFixed(1)} ${(p2[1] - (p3[1] - p1[1]) / 6).toFixed(1)}, ${p2[0].toFixed(1)} ${p2[1].toFixed(1)}`;
  }
  return d;
}
const X0 = -PERIOD * 2, X1 = PERIOD * 4;
function fillPath(fn, off = 0) {
  const pts = [];
  for (let x = X0; x <= X1; x += 20) pts.push([x, fn(x) + off]);
  return `${smooth(pts)} L ${X1} 880 L ${X0} 880 Z`;
}
function foamPath(fn, baseY, minT, maxT) {
  const top = [], bot = [];
  for (let x = X0; x <= X1; x += 20) {
    const y = fn(x);
    const crest = Math.max(0, Math.min(1, (baseY + 24 - y) / 54));
    const slope = (fn(x + 6) - fn(x - 6)) / 12;
    const shoulder = slope > 0 ? Math.min(1, slope * 1.4) * 0.25 : 0;
    const th = minT + (maxT - minT) * Math.pow(Math.min(1, crest + shoulder), 1.35);
    top.push([x, y - 1.2]); bot.push([x, y + th]);
  }
  bot.reverse();
  return `${smooth(top)} ${smooth(bot).replace(/^M /, 'L ')} Z`;
}
function flecks(fn) {
  const spots = [
    { u: 44, dy: 18, rx: 14, ry: 3.0, op: 0.44 }, { u: 96, dy: 28, rx: 8, ry: 2.1, op: 0.30 },
    { u: 162, dy: 14, rx: 11, ry: 2.5, op: 0.36 }, { u: 332, dy: 20, rx: 12, ry: 2.6, op: 0.34 },
    { u: 518, dy: 16, rx: 15, ry: 3.0, op: 0.42 }, { u: 562, dy: 26, rx: 7, ry: 2.0, op: 0.28 },
  ];
  let out = '';
  for (let rep = X0; rep < X1; rep += PERIOD) for (const s of spots) {
    out += `<ellipse cx="${s.u + rep}" cy="${(fn(s.u) + s.dy).toFixed(1)}" rx="${s.rx}" ry="${s.ry}" fill="#FFFFFF" fill-opacity="${s.op}"/>`;
  }
  return out;
}
const makePaths = () => ({
  backFill: fillPath(waveBackY), backFoam: foamPath(waveBackY, 356, 1.6, 6.0),
  midFill: fillPath(waveMidY), midFoam: foamPath(waveMidY, 410, 3.0, 13.5), midLip: fillPath(waveMidY, LIP), midFlecks: flecks(waveMidY),
  frontFill: fillPath(waveFrontY), frontFoam: foamPath(waveFrontY, 476, 2.0, 8.5), frontFlecks: flecks(waveFrontY),
});
const PATHS = new Map();
/** 파도 높이 배율 a 의 길(처음 쓸 때 만든다) */
function pathsFor(a) {
  if (!PATHS.has(a)) { const was = AMP; AMP = a; PATHS.set(a, makePaths()); AMP = was; }
  return PATHS.get(a);
}

const BUBBLES = (() => {
  let seed = 7;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
  const out = [];
  for (let i = 0; i < 36; i++) {
    const frac = (i + 0.2 + rnd() * 0.6) / 36;
    const small = rnd() < 0.55;
    out.push({ frac, r: small ? 2.6 + rnd() * 3.2 : 6 + rnd() * 5.5, dur: 2.0 + rnd() * 1.8, phase: rnd(), amp: 4 + rnd() * 8, freq: 1.4 + rnd() * 1.6, depth: rnd() });
  }
  return out;
})();
const SPRAYS = [
  { phase: 0.00, vx: -86, vy: -62, r: 4.8, dur: 0.66 }, { phase: 0.13, vx: -120, vy: -44, r: 3.4, dur: 0.61 },
  { phase: 0.26, vx: -70, vy: -78, r: 3.8, dur: 0.70 }, { phase: 0.39, vx: -106, vy: -52, r: 3.0, dur: 0.60 },
  { phase: 0.52, vx: -78, vy: -70, r: 4.3, dur: 0.68 }, { phase: 0.65, vx: -128, vy: -33, r: 2.7, dur: 0.58 },
  { phase: 0.78, vx: -58, vy: -65, r: 3.3, dur: 0.65 }, { phase: 0.90, vx: -100, vy: -57, r: 2.9, dur: 0.63 },
];
const PUFFS = 7;

// ── 도카 ────────────────────────────────────────────────
// 기준점은 도카 바닥 가운데(0,0)
const doka = (id, s, over = '') => `<g transform="scale(${s}) translate(-120,-204)">
    <path d="${DOKA_BODY}" fill="#FFFFFF" fill-opacity="0.36" transform="translate(0,-2) scale(1.035)" style="transform-origin:120px 112px"/>
    <path d="${DOKA_BODY}" fill="url(#${id}-db)"/>
    <ellipse cx="78" cy="56" rx="40" ry="22" transform="rotate(-32 78 56)" fill="url(#${id}-dh)"/>
    <circle cx="57" cy="118" r="12" fill="#FFFFFF" fill-opacity="0.34"/>
    <circle cx="183" cy="118" r="12" fill="#FFFFFF" fill-opacity="0.34"/>
    <g data-eyes>
      <circle cx="96" cy="106" r="15" fill="#101828"/><circle cx="91.2" cy="101.2" r="4.2" fill="#FFFFFF" fill-opacity="0.95"/>
      <circle cx="144" cy="106" r="15" fill="#101828"/><circle cx="139.2" cy="101.2" r="4.2" fill="#FFFFFF" fill-opacity="0.95"/>
    </g>
    <path d="${DOKA_MOUTH}" stroke="#FFFFFF" stroke-width="11.5" stroke-linecap="round" fill="none"/>
    ${over}
  </g>`;

// ── 탈것 그림 ────────────────────────────────────────────
const surfSvg = (id) => `
  <ellipse cx="-2" cy="9" rx="92" ry="10" fill="#0B33A6" fill-opacity="0.20"/>
  <ellipse cx="-48" cy="8" rx="38" ry="5.5" fill="#FFFFFF" fill-opacity="0.78"/>
  <ellipse cx="74" cy="3" rx="22" ry="4" fill="#FFFFFF" fill-opacity="0.60"/>
  <path d="M -80 7 Q -90 22 -66 18 L -55 8 Z" fill="${ACCENT}"/>
  <path d="M -100 -1 C -96 -12 -52 -15 8 -14 C 60 -13 96 -16 114 -24 C 120 -27 124 -22 119 -15 C 104 3 64 11 4 11 C -52 11 -96 9 -100 -1 Z" fill="url(#${id}-board)" stroke="#FFFFFF" stroke-width="1.5"/>
  <path d="M -90 -2 C -46 -6 14 -6 70 -8 C 88 -9 102 -13 110 -18 C 100 -9 84 -4 66 -2 C 12 1 -46 2 -90 -2 Z" fill="${ACCENT}"/>
  <ellipse cx="0" cy="-8" rx="48" ry="5.5" fill="#10369E" fill-opacity="0.16"/>
  <g data-doka transform="translate(0,-10)">${doka(id, 0.73)}</g>`;

// 튜브: 고리를 조각으로 그리고, 뒤쪽 반 → 도카 → 앞쪽 반 순서로 겹친다
const RING = { cy: -20, ox: 112, oy: 40, ix: 56, iy: 14 };
const ringPt = (a, rx, ry) => `${(Math.cos(a) * rx).toFixed(1)} ${(RING.cy + Math.sin(a) * ry).toFixed(1)}`;
const ringSeg = (a0, a1, color) => {
  const r0 = (a0 * Math.PI) / 180, r1 = (a1 * Math.PI) / 180;
  return `<path d="M ${ringPt(r0, RING.ox, RING.oy)} A ${RING.ox} ${RING.oy} 0 0 1 ${ringPt(r1, RING.ox, RING.oy)} L ${ringPt(r1, RING.ix, RING.iy)} A ${RING.ix} ${RING.iy} 0 0 0 ${ringPt(r0, RING.ix, RING.iy)} Z" fill="${color}" stroke="${color}" stroke-width="0.8"/>`;
};
const ringSegs = (id, list) => list.map(([a, b, c]) => ringSeg(a, b, c ? ACCENT : `url(#${id}-ring)`)).join('');
const tubeSvg = (id) => `
  <g>${ringSegs(id, [[180, 198, 1], [198, 234, 0], [234, 270, 1], [270, 306, 0], [306, 342, 1], [342, 360, 0]])}
    <path d="M ${-RING.ix} ${RING.cy} A ${RING.ix} ${RING.iy} 0 0 1 ${RING.ix} ${RING.cy} A ${RING.ix} ${RING.iy} 0 0 1 ${-RING.ix} ${RING.cy} Z" fill="#0B33A6" fill-opacity="0.38"/>
  </g>
  <g data-doka transform="translate(0,-2)">${doka(id, 0.66)}</g>
  <g>${ringSegs(id, [[0, 18, 0], [18, 54, 1], [54, 90, 0], [90, 126, 1], [126, 162, 0], [162, 180, 1]])}
   <path d="M ${ringPt(2.08, 84, 25)} A 84 25 0 0 0 ${ringPt(1.75, 84, 25)}" stroke="#FFFFFF" stroke-opacity="0.6" stroke-width="5" stroke-linecap="round" fill="none"/>
    <path d="M ${-RING.ox} ${RING.cy} A ${RING.ox} ${RING.oy} 0 0 0 ${RING.ox} ${RING.cy} A ${RING.ox} 29 0 0 1 ${-RING.ox} ${RING.cy} Z" fill="#0B33A6" fill-opacity="0.16"/>
  </g>`;

const boatSvg = (id) => `
  <path d="M -110 -34 C -60 -50 70 -50 128 -50 C 70 -28 -70 -24 -110 -34 Z" fill="#9CC2FF"/>
  <g data-sail>
    <path d="M -30 -226 C -66 -176 -104 -124 -116 -72 C -88 -62 -56 -60 -30 -64 Z" fill="url(#${id}-sail)"/>
    <path d="M -65.5 -172 C -76 -155 -86 -138 -95 -121 C -74 -114 -52 -112 -30 -114 L -30 -164 C -42 -164 -54 -167 -65.5 -172 Z" fill="${ACCENT}"/>
    <path data-flag d="" fill="${ACCENT}"/>
  </g>
  <path d="M -27 -240 L -27 -34" stroke="#FFFFFF" stroke-width="7" stroke-linecap="round"/>
  <path d="M -116 -66 L -24 -60" stroke="#DCE9FF" stroke-width="5" stroke-linecap="round"/>
  <g data-doka transform="translate(44,-20)">${doka(id, 0.58)}</g>
  <path d="M -112 -36 C -66 -24 66 -26 132 -52 C 124 -12 92 22 46 24 L -60 24 C -92 22 -108 0 -112 -36 Z" fill="url(#${id}-hull)"/>
  <path d="M -110 -22 C -62 -10 62 -12 127 -36 C 125 -30 122 -24 119 -19 C 62 3 -58 4 -107 -10 Z" fill="${ACCENT}"/>
  <path d="M -112 -36 C -66 -24 66 -26 132 -52" stroke="#FFFFFF" stroke-width="5" stroke-linecap="round" fill="none"/>`;

// 패러세일링: 낙하산(세로 조각 5개) + 줄 + 도카, 앞에서 끄는 작은 배
const CAN = { w: 104, top: -246, bot: -158 };
const merid = [-1, -0.64, -0.22, 0.22, 0.64, 1];
const canopySvg = () => {
  const h = CAN.bot - CAN.top;
  const colors = [ACCENT, '#FFFFFF', ACCENT, '#FFFFFF', ACCENT];
  let out = '';
  for (let i = 0; i < 5; i++) {
    const a = merid[i] * CAN.w, b = merid[i + 1] * CAN.w;
    out += `<path d="M 0 ${CAN.top} A ${Math.abs(a).toFixed(1)} ${h} 0 0 ${a < 0 ? 0 : 1} ${a.toFixed(1)} ${CAN.bot} Q ${((a + b) / 2).toFixed(1)} ${CAN.bot - 13} ${b.toFixed(1)} ${CAN.bot} A ${Math.abs(b).toFixed(1)} ${h} 0 0 ${b < 0 ? 1 : 0} 0 ${CAN.top} Z" fill="${colors[i]}"/>`;
  }
  return out;
};
const paraSvg = (id) => `
  <path data-rope d="" stroke="#FFFFFF" stroke-width="2.6" stroke-linecap="round" fill="none"/>
  <g data-kite>
    ${merid.map((m) => `<path d="M ${(m * CAN.w).toFixed(1)} ${CAN.bot} L ${m < 0 ? -32 : 32} -112" stroke="#FFFFFF" stroke-opacity="0.95" stroke-width="2"/>`).join('')}
    ${canopySvg()}
    <path d="M -78 -186 A 104 88 0 0 1 -30 -236" stroke="#FFFFFF" stroke-opacity="0.55" stroke-width="6" stroke-linecap="round" fill="none"/>
    <path d="M -32 -112 L 32 -112" stroke="#FFFFFF" stroke-width="5" stroke-linecap="round"/>
    <path d="M -32 -112 L -44 -34 M 32 -112 L 44 -34" stroke="#FFFFFF" stroke-width="5" stroke-linecap="round"/>
    ${doka(id, 0.5, `<g clip-path="url(#${id}-dclip)"><path d="M 18 150 Q 120 231 222 150" stroke="${ACCENT}" stroke-width="13" fill="none"/></g>`)}
  </g>
  <g data-towboat>
    <path d="M -84 -30 L -84 -62 M -96 -62 L -72 -62" stroke="#FFFFFF" stroke-width="5" stroke-linecap="round"/>
    <path d="M -44 -32 L -30 -66 C -28 -70 -24 -72 -20 -72 L 18 -72 C 24 -72 28 -70 32 -65 L 54 -34 Z" fill="#FFFFFF"/>
    <path d="M -30 -36 L -21 -62 L -2 -62 L -2 -36 Z M 8 -36 L 8 -62 L 20 -62 L 38 -36 Z" fill="#2E7BFF"/>
    <path d="M -108 -34 C -50 -32 50 -32 126 -42 C 112 -4 78 24 34 25 L -78 25 C -98 22 -106 -4 -108 -34 Z" fill="url(#${id}-hull)"/>
    <path d="M -108 -22 C -50 -18 50 -19 119 -28 C 116 -22 112 -16 108 -11 C 50 -4 -46 -4 -105 -9 Z" fill="${ACCENT}"/>
  </g>`;

const planeSvg = (id) => `
  <path d="M -104 -14 L -136 -66 C -126 -76 -104 -74 -96 -62 L -66 -24 Z" fill="${ACCENT}"/>
 <path d="M -14 34 L -26 56 M 34 34 L 42 56" stroke="#DCE9FF" stroke-width="6" stroke-linecap="round"/>
  <circle cx="-28" cy="60" r="11" fill="#101828"/><circle cx="-28" cy="60" r="4" fill="#FFFFFF"/>
  <circle cx="44" cy="60" r="11" fill="#101828"/><circle cx="44" cy="60" r="4" fill="#FFFFFF"/>
  <g data-doka transform="translate(-6,-14)">${doka(id, 0.56)}</g>
  <path d="M 48 -34 C 50 -52 58 -64 70 -68 C 74 -56 74 -44 72 -32 Z" fill="#FFFFFF" fill-opacity="0.55" stroke="#FFFFFF" stroke-width="3" stroke-linejoin="round"/>
  <path d="M -132 -16 C -100 -28 -66 -32 -52 -32 C -40 -20 26 -20 40 -34 C 84 -34 116 -24 122 2 C 116 28 72 40 14 38 C -48 36 -106 16 -132 -16 Z" fill="url(#${id}-hull)"/>
  <path d="M -124 -9 C -70 10 50 14 121 6 C 119 12 115 18 109 22 C 50 30 -60 28 -112 4 Z" fill="${ACCENT}"/>
  <path d="M -104 -14 L -150 -22 C -161 -23 -161 -9 -150 -7 L -104 1 C -92 2 -92 -12 -104 -14 Z" fill="#FFFFFF"/>
  <path d="M -18 8 L 44 4 C 56 4 58 14 48 18 L -44 52 C -62 58 -74 46 -62 36 Z" fill="#BCD7FF"/>
  <path d="M -18 8 L 44 4 C 50 4 54 7 54 10 L -60 44 C -64 42 -66 39 -62 36 Z" fill="#FFFFFF"/>
  <ellipse data-disc cx="128" cy="2" rx="9" ry="52" fill="#FFFFFF" fill-opacity="0.34"/>
  <ellipse data-blade cx="128" cy="2" rx="4.5" ry="50" fill="#FFFFFF"/>
  <path d="M 118 -12 C 134 -12 142 -4 142 2 C 142 8 134 16 118 16 Z" fill="${ACCENT}"/>`;

// dur: 화면을 한 번 지나가는 시간(초), wave: 그때의 파도 빠르기, half: 화면 밖으로 완전히 나가는 데 필요한 반폭
const VEHICLES = {
  surf: { label: '서핑', dur: 9, wave: 0.62, half: [150, 150], svg: surfSvg },
  tube: { label: '튜브', dur: 12, wave: 0.42, half: [140, 140], svg: tubeSvg },
  boat: { label: '배', dur: 10.5, wave: 0.5, half: [150, 155], svg: boatSvg },
  para: { label: '패러세일링', dur: 10.5, wave: 0.72, half: [290, 308], svg: paraSvg },
  plane: { label: '비행기', dur: 8, wave: 0.5, half: [170, 190], svg: planeSvg },
};
const ORDER = ['surf', 'tube', 'boat', 'para', 'plane'];

// ── 칸 크기별로 보여 줄 자리 ─────────────────────────────
// y0·H: 그림 좌표에서 보이는 세로 범위. 낮은 띠는 탈것마다 보이는 자리(y)가 달라서 탈것이 바뀔 때 천천히 옮겨 간다.
const K_PC = { surf: 1, tube: 1, boat: 1, para: 1, plane: 1 };
const K_PHONE = { surf: 0.76, tube: 0.86, boat: 0.57, para: 0.52, plane: 0.68 };
const same = (y) => ({ surf: y, tube: y, boat: y, para: y, plane: y });
const BASE_PC = { k: K_PC, paraY: 322, planeY: 232, planeAmp: 34, phone: false };
const BASE_PHONE = { k: K_PHONE, paraY: 360, planeY: 330, planeAmp: 12, phone: true };
const BAND_PC = [ // 태블릿 띠: 높이(px) → 탈것마다 위쪽 끝
  { h: 480, y: { surf: 61, tube: 118, boat: 90, para: 34, plane: 22 } },
  { h: 400, y: { surf: 112, tube: 160, boat: 130, para: 62, plane: 63 } },
  { h: 320, y: { surf: 166, tube: 200, boat: 173, para: 74, plane: 108 } },
];
const BAND_PHONE = { surf: 258, tube: 275, boat: 250, para: 236, plane: 249 };
function pickFit(view, w, h) {
  if (view === 'full') {
    const wide = w >= 1024;
    return { ...BASE_PC, H: wide ? 551 : 771, y: same(wide ? 141 : 27) };
  }
  if (window.matchMedia('(min-width: 1024px) and (orientation: landscape), (min-width: 1367px)').matches) return { ...BASE_PC, H: 840, y: same(0) };
  if (window.matchMedia('(min-width: 600px)').matches) {
    const near = BAND_PC.reduce((a, b) => (Math.abs(b.h - h) < Math.abs(a.h - h) ? b : a));
    return { ...BASE_PC, H: h * 1.1333, y: near.y };
  }
  // 휴대폰: 판이 높을수록(로그인 첫 화면 약 52%) 아래 바닷속만 늘지 않게 보는 자리를 올려 하늘을 더 보인다(수면이 판의 약 40% 높이)
  const H = h * 1.2543;
  const y = h > 220 ? same(h > 300 ? Math.max(0, Math.min(210, 372 - H * 0.42)) : 210) : BAND_PHONE;
  // 여럿이 함께 나오므로 휴대폰 비행기는 작게, 하늘 높이(보이는 판 위쪽 약 15%)로 띄워 물 위 탈것과 겹치지 않게
  return { ...BASE_PHONE, k: { ...K_PHONE, plane: 0.5 }, H, y, planeY: Math.min(330, y.plane + H * 0.15 + 34), planeAmp: 8 };
}

let uid = 0;
function markup(id, P) {
  const bubbles = BUBBLES.map((b) => `<g data-bubble><circle r="${b.r.toFixed(1)}" fill="#FFFFFF" fill-opacity="0.22" stroke="#FFFFFF" stroke-opacity="0.88" stroke-width="1.8"/><circle cx="${(-b.r * 0.32).toFixed(1)}" cy="${(-b.r * 0.32).toFixed(1)}" r="${Math.max(1.5, b.r * 0.25).toFixed(1)}" fill="#FFFFFF" fill-opacity="0.9"/></g><g data-pop opacity="0"><ellipse rx="${(b.r * 1.05).toFixed(1)}" ry="${(b.r * 0.34).toFixed(1)}" fill="none" stroke="#FFFFFF" stroke-width="1.8"/></g>`).join('');
  const lg = (n, x1, y1, x2, y2, stops) => `<linearGradient id="${id}-${n}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" gradientUnits="userSpaceOnUse">${stops.map(([o, c]) => `<stop offset="${o}" stop-color="${c}"/>`).join('')}</linearGradient>`;
  return `<defs>
    ${lg('sky', 0, 0, 0, 840, [[0, '#D9ECFF'], [0.26, '#AED7FF'], [0.48, '#68ADFF'], [1, '#1449D6']])}
    ${lg('wb', 0, 335, 0, 840, [[0, '#68ADFF'], [0.45, '#357FFA'], [1, '#1854D8']])}
    ${lg('wm', 0, 382, 0, 840, [[0, '#2E7BFF'], [0.42, '#155DFC'], [1, '#0E3BB8']])}
    ${lg('wf', 0, 454, 0, 840, [[0, '#1652E4'], [0.48, '#0D37AD'], [1, '#08206E']])}
    ${lg('db', 44, 24, 194, 196, [[0, '#66A4FF'], [1, '#155DFC']])}
    ${lg('board', 0, -12, 0, 14, [[0, '#FFFFFF'], [0.72, '#F1F6FF'], [1, '#C8DDFF']])}
    ${lg('ring', 0, -60, 0, 22, [[0, '#E6F0FF'], [0.5, '#FFFFFF'], [1, '#DCE9FF']])}
    ${lg('hull', 0, -44, 0, 36, [[0, '#FFFFFF'], [0.6, '#F1F6FF'], [1, '#B9D3FF']])}
    ${lg('sail', -116, 0, -30, 0, [[0, '#FFFFFF'], [1, '#E3EEFF']])}
    <radialGradient id="${id}-sun"><stop offset="0" stop-color="#FFFFFF" stop-opacity="0.72"/><stop offset="0.55" stop-color="#FFFFFF" stop-opacity="0.2"/><stop offset="1" stop-color="#FFFFFF" stop-opacity="0"/></radialGradient>
    <radialGradient id="${id}-dh"><stop offset="0" stop-color="#FFFFFF" stop-opacity="0.42"/><stop offset="0.65" stop-color="#FFFFFF" stop-opacity="0.12"/><stop offset="1" stop-color="#FFFFFF" stop-opacity="0"/></radialGradient>
    <clipPath id="${id}-dclip"><path d="${DOKA_BODY}"/></clipPath>
  </defs>
  <rect x="-1500" y="0" width="3600" height="840" fill="url(#${id}-sky)"/>
  <circle cx="92" cy="84" r="184" fill="#FFFFFF" fill-opacity="0.22"/>
  <circle cx="516" cy="186" r="128" fill="#FFFFFF" fill-opacity="0.16"/>
  <circle cx="300" cy="304" r="176" fill="url(#${id}-sun)"/>
  <g data-wave="back" opacity="0.82"><path d="${P.backFill}" fill="url(#${id}-wb)"/><path d="${P.backFoam}" fill="#FFFFFF" fill-opacity="0.44"/></g>
  <g data-wave="mid"><path d="${P.midFill}" fill="url(#${id}-wm)"/><path d="${P.midFoam}" fill="#FFFFFF" fill-opacity="0.94"/></g>
  <g>${ORDER.map((v) => SPRAYS.map((s) => `<circle data-spray="${v}" r="${s.r}" fill="#FFFFFF" fill-opacity="0"/>`).join('')).join('')}</g>
  <g>${Array.from({ length: PUFFS }, () => '<circle data-puff r="10" fill="#FFFFFF" fill-opacity="0"/>').join('')}</g>
  ${ORDER.map((v) => `<g data-v="${v}" visibility="hidden">${VEHICLES[v].svg(id)}</g>`).join('')}
  <g data-wave="lip"><path d="${P.midLip}" fill="url(#${id}-wm)"/>${P.midFlecks}</g>
  ${ORDER.map((v) => `<g data-contact="${v}" opacity="0"><ellipse data-c1 ry="4.5" fill="#FFFFFF" fill-opacity="0.8"/><ellipse data-c2 ry="3.6" fill="#FFFFFF" fill-opacity="0.65"/></g>`).join('')}
  <g data-wave="front"><path d="${P.frontFill}" fill="url(#${id}-wf)"/>${P.frontFlecks}<path d="${P.frontFoam}" fill="#FFFFFF" fill-opacity="0.6"/></g>
  <g>${bubbles}</g>`;
}

const mod = (a, n) => ((a % n) + n) % n;

// 장면 하나(그림 칸 하나)
function scene(svg, view, amp = 1) {
  const id = `vy${++uid}`;
  svg.innerHTML = markup(id, pathsFor(amp));
  let fit = null;
  const $ = (s, r = svg) => r.querySelector(s);
  const $$ = (s, r = svg) => [...r.querySelectorAll(s)];
  const W = { back: $('[data-wave="back"]'), mid: $('[data-wave="mid"]'), lip: $('[data-wave="lip"]'), front: $('[data-wave="front"]') };
  const G = {}; ORDER.forEach((v) => { G[v] = $(`[data-v="${v}"]`); });
  const bubbleEls = $$('[data-bubble]'), popEls = $$('[data-pop]'), puffEls = $$('[data-puff]');
  const sprayOf = {}, contactOf = {};
  ORDER.forEach((v) => { sprayOf[v] = $$(`[data-spray="${v}"]`); const c = $(`[data-contact="${v}"]`); contactOf[v] = { g: c, c1: $('[data-c1]', c), c2: $('[data-c2]', c) }; });
  let vx = 0, vw = 600;
  let y0 = null;
  const put = () => svg.setAttribute('viewBox', `${vx.toFixed(1)} ${y0.toFixed(1)} ${vw.toFixed(1)} ${fit.H.toFixed(1)}`);
  // 여럿이 함께 나올 때는 가장 높이 보여야 하는 탈것에 맞춘다(모두 보이게)
  const yOf = (vs) => (vs.length ? Math.min(...vs.map((v) => fit.y[v])) : (y0 ?? fit.y.surf));
  const fitBox = (vs) => {
    const r = svg.getBoundingClientRect(); const w = r.width || 400; const h = r.height || 300;
    fit = pickFit(view, w, h);
    vw = fit.H * (w / h); vx = 300 - vw / 2; y0 = yOf(vs); put();
  };
  // 탈것이 바뀌면 보이는 자리를 천천히 옮긴다
  const pan = (vs, dt) => {
    const to = yOf(vs); if (Math.abs(to - y0) < 0.1) return;
    y0 += (to - y0) * Math.min(1, dt * 1.6); put();
  };

  const set = (el, a, v) => el.setAttribute(a, v);

  function draw(st) {
    const { t, off } = st;
    AMP = amp;
    const A = st.calm ? CALM.wobble : 1; // 탈것·도카의 흔들림 크기
    const sxB = mod(off * SPEED_BACK, PERIOD), sxM = mod(off * SPEED_MID, PERIOD), sxF = mod(off * SPEED_FRONT, PERIOD);
    set(W.back, 'transform', `translate(${(-sxB).toFixed(2)} 0)`);
    set(W.mid, 'transform', `translate(${(-sxM).toFixed(2)} 0)`);
    set(W.lip, 'transform', `translate(${(-sxM).toFixed(2)} 0)`);
    set(W.front, 'transform', `translate(${(-sxF).toFixed(2)} 0)`);
    const wy = (x) => waveMidY(mod(x + sxM, PERIOD));
    // 긴 탈것은 앞뒤를 평균 내어 파도에 얹는다
    const ride = (x, half) => {
      const l = wy(x - half), c = wy(x), r = wy(x + half);
      return { y: (l + c * 2 + r) / 4, deg: Math.atan((r - l) / (2 * half)) * (180 / Math.PI) };
    };

    const active = new Map(st.actors.map((a) => [a.v, a]));
    let planeOn = false;
    ORDER.forEach((v, vi) => {
    const act = active.get(v), g = G[v], C = contactOf[v], S = sprayOf[v];
    if (!act) { set(g, 'visibility', 'hidden'); set(C.g, 'opacity', '0'); S.forEach((el) => set(el, 'fill-opacity', '0')); return; }
    set(g, 'visibility', 'visible');
    const t = st.t + vi * 1.7, p = act.p; // 탈것마다 흔들림 박자를 어긋나게
    const k = fit.k[v], [hr, hl] = VEHICLES[v].half;
    const from = vx - hr * k, to = vx + vw + hl * k;
    const xAt = (q) => from + (to - from) * q;
    let x = xAt(p);
    let spray = null, touch = null;

    if (v === 'surf') {
      x += 16 * A * Math.sin(t * 0.9);
      const y0 = wy(x), slope = (wy(x + 16) - wy(x - 16)) / 32;
      const deg = Math.max(-18, Math.min(18, Math.atan(slope) * (180 / Math.PI) * 0.9));
      const crest = Math.max(0, Math.min(1, (440 - y0) / 66)), climb = Math.max(0, Math.min(1, -slope * 2.2));
      const y = y0 - 1.5 + Math.sin(t * 5.2) * 3.2 * A;
      set(g, 'transform', `translate(${x.toFixed(2)} ${y.toFixed(2)}) rotate(${deg.toFixed(2)}) scale(${k})`);
      const lean = -9.5 * crest - 1.6 * A * Math.sin(t * 2.1);
      set($('[data-doka]', g), 'transform', `translate(${(-4.5 * crest).toFixed(2)} -10) rotate(${lean.toFixed(2)}) scale(${(1 - 0.03 * crest).toFixed(3)} ${(1 + 0.052 * crest).toFixed(3)})`);
      const rad = (deg * Math.PI) / 180;
      spray = { x: x - 90 * k * Math.cos(rad), y: y - 90 * k * Math.sin(rad) + 2, e: 0.72 + 0.78 * Math.max(crest, climb) };
    }

    if (v === 'tube') {
      const r = ride(x, 62 * k);
      const y = r.y + 1 + Math.sin(t * 1.9) * 3 * A;
      const deg = r.deg * 0.72 + Math.sin(t * 1.25) * 2.4 * A;
      set(g, 'transform', `translate(${x.toFixed(2)} ${y.toFixed(2)}) rotate(${deg.toFixed(2)}) scale(${k})`);
      set($('[data-doka]', g), 'transform', `translate(${(Math.sin(t * 1.25 + 0.6) * 2.4 * A).toFixed(2)} ${(-2 + Math.sin(t * 1.9 + 0.9) * 2 * A).toFixed(2)}) rotate(${(Math.sin(t * 1.25 + 0.8) * 4.5 * A - deg * 0.4).toFixed(2)})`);
      touch = { x, y, deg, l: -100 * k, r: 100 * k, w1: 30 * k, w2: 26 * k };
    }

    if (v === 'boat') {
      const r = ride(x, 84 * k);
      const y = r.y + Math.sin(t * 1.6) * 2.4 * A;
      const deg = r.deg * 0.58 + Math.sin(t * 1.1) * 1.6 * A;
      set(g, 'transform', `translate(${x.toFixed(2)} ${y.toFixed(2)}) rotate(${deg.toFixed(2)}) scale(${k})`);
      set($('[data-doka]', g), 'transform', `translate(44 -20) rotate(${(Math.sin(t * 1.1 + 0.7) * 3 * A - deg * 0.35).toFixed(2)})`);
      set($('[data-sail]', g), 'transform', `translate(-30 0) scale(${(1 + 0.035 * A * Math.sin(t * 1.7)).toFixed(3)} 1) translate(30 0)`);
      const f = (i) => Math.sin(t * 6 - i * 1.1) * (1.5 + i * 1.6) * A;
      set($('[data-flag]', g), 'd', `M -27 -240 Q -44 ${(-244 + f(1)).toFixed(1)} -64 ${(-232 + f(2)).toFixed(1)} Q -46 ${(-224 + f(1)).toFixed(1)} -27 -220 Z`);
      touch = { x, y, deg, l: -92 * k, r: 106 * k, w1: 34 * k, w2: 30 * k };
      spray = { x: x - 108 * k, y: y + 2, e: 0.34 * k };
    }

    if (v === 'para') {
      const bx = x + 150 * k, r = ride(bx, 84 * k);
      const by = r.y + Math.sin(t * 3.2) * 1.8 * A, bdeg = r.deg * 0.8 - 3;
      set($('[data-towboat]', g), 'transform', `translate(${bx.toFixed(2)} ${by.toFixed(2)}) rotate(${bdeg.toFixed(2)}) scale(${k})`);
      const px = x - 150 * k + Math.sin(t * 0.8) * 8 * k * A, py = fit.paraY + Math.sin(t * 1.15) * 12 * k * A + (by - 410) * 0.12;
      const sway = -9 + Math.sin(t * 1.15 + 0.9) * 4.5 * A;
      set($('[data-kite]', g), 'transform', `translate(${px.toFixed(2)} ${py.toFixed(2)}) rotate(${sway.toFixed(2)}) scale(${k})`);
      const rot = (lx, ly, a, s, ox, oy) => { const q = (a * Math.PI) / 180; return [ox + (lx * Math.cos(q) - ly * Math.sin(q)) * s, oy + (lx * Math.sin(q) + ly * Math.cos(q)) * s]; };
      const a = rot(34, -18, sway, k, px, py), b = rot(-84, -62, bdeg, k, bx, by);
      set($('[data-rope]', g), 'd', `M ${a[0].toFixed(1)} ${a[1].toFixed(1)} Q ${((a[0] + b[0]) / 2 - 6 * k).toFixed(1)} ${((a[1] + b[1]) / 2 + 22 * k).toFixed(1)} ${b[0].toFixed(1)} ${b[1].toFixed(1)}`);
      touch = { x: bx, y: by, deg: bdeg, l: -86 * k, r: 92 * k, w1: 36 * k, w2: 28 * k };
      spray = { x: bx - 104 * k, y: by + 2, e: 0.95 * k };
    }

    if (v === 'plane') {
      // 큰 물결처럼 오르내리며 난다. 구름 자국은 조금 전 자리에 남는다.
      const path = (q) => fit.planeY - fit.planeAmp * Math.sin(q * TAU * 1.5 - 0.4) - q * 16 * k;
      const y = path(p) + Math.sin(t * 2.6) * 2.2 * k * A;
      const d = 0.004, deg = Math.atan((path(p + d) - path(p - d)) / (xAt(p + d) - xAt(p - d))) * (180 / Math.PI) * 1.15 - 3;
      set(g, 'transform', `translate(${x.toFixed(2)} ${y.toFixed(2)}) rotate(${deg.toFixed(2)}) scale(${k})`);
      set($('[data-doka]', g), 'transform', `translate(-6 -14) rotate(${(-deg * 0.3 + Math.sin(t * 1.8) * 2.5 * A).toFixed(2)})`);
      set($('[data-blade]', g), 'ry', (14 + 36 * Math.abs(Math.cos(t * 9))).toFixed(1));
      planeOn = true;
      const dist = to - from;
      puffEls.forEach((el, i) => {
        const age = mod(t * 1.5 + i, PUFFS) / PUFFS; // 0 방금 → 1 사라짐
        const q = p - (150 * k + age * 210 * k) / dist;
        set(el, 'transform', `translate(${xAt(q).toFixed(1)} ${(path(q) - 4 * k - age * 6).toFixed(1)}) scale(${((0.45 + age * 1.15) * k).toFixed(2)})`);
        set(el, 'fill-opacity', (0.85 * Math.sin(Math.min(1, age * 5) * Math.PI / 2) * (1 - age) * Math.min(1, (1 - p) * 14)).toFixed(2));
      });
    }

    // 물에 닿는 자리의 흰 거품
    if (touch) {
      set(C.g, 'opacity', '1');
      const put = (el, dx, w) => {
        const cx = touch.x + dx, pulse = 1 + 0.14 * A * Math.sin(t * 3 + dx);
        set(el, 'rx', (w * pulse).toFixed(1));
        set(el, 'transform', `translate(${cx.toFixed(1)} ${(wy(cx) + LIP + 1).toFixed(1)}) rotate(${(ride(cx, 14).deg).toFixed(1)})`);
      };
      put(C.c1, touch.l, touch.w1); put(C.c2, touch.r, touch.w2);
    } else set(C.g, 'opacity', '0');

    if (st.calm) spray = null; // 잔잔할 때는 물보라를 튀기지 않는다
    S.forEach((el, i) => {
      if (!spray) { set(el, 'fill-opacity', '0'); return; }
      const s = SPRAYS[i], q = mod(t / s.dur + s.phase, 1), e = spray.e;
      set(el, 'transform', `translate(${(spray.x + s.vx * e * q).toFixed(1)} ${(spray.y + s.vy * e * q + 74 * Math.min(1, e) * q * q).toFixed(1)}) scale(${((0.45 + 0.78 * Math.sin(q * Math.PI)) * (0.6 + 0.5 * Math.min(1, e))).toFixed(2)})`);
      set(el, 'fill-opacity', (Math.sin(q * Math.PI) * Math.min(0.96, 0.4 + 0.5 * e)).toFixed(2));
    });

    // 눈 깜빡임
    const bc = t % 6.8; let open = 1;
    if (bc >= 2.8 && bc < 2.97) open = 1 - 0.92 * Math.sin(((bc - 2.8) / 0.17) * Math.PI);
    set($('[data-eyes]', g), 'transform', `translate(0 ${(106 * (1 - open)).toFixed(2)}) scale(1 ${open.toFixed(3)})`);
    });
    if (!planeOn) puffEls.forEach((el) => set(el, 'fill-opacity', '0'));

    // 기포
    const phone = fit.phone, bottom = y0 + fit.H;
    BUBBLES.forEach((b, i) => {
      const be = bubbleEls[i], pe = popEls[i];
      if (phone && i % 3 === 2) { set(be, 'opacity', '0'); set(pe, 'opacity', '0'); return; }
      const central = b.frac > 0.24 && b.frac < 0.76, alpha = central ? (phone ? 0.5 : 0.72) : 0.92;
      const q = mod(t / b.dur + b.phase, 1), bx = vx + b.frac * vw + (st.calm ? 0 : Math.sin(t * b.freq + i * 1.3) * b.amp);
      const surfY = waveFrontY(mod(bx + sxF, PERIOD)) + 5;
      if (q < 0.85) {
        const rp = q / 0.85, deep = central ? Math.min(bottom - 20, 476 + (bottom - 476) * 0.62) : bottom - 6, shallow = 476 + (deep - 476) * 0.45;
        const oy = shallow + (deep - shallow) * b.depth;
        set(be, 'transform', `translate(${bx.toFixed(1)} ${(oy + (surfY - oy) * rp).toFixed(1)}) scale(${(0.82 + 0.22 * rp).toFixed(2)})`);
        set(be, 'opacity', (Math.min(1, rp * 5) * alpha).toFixed(2)); set(pe, 'opacity', '0');
      } else if (st.calm) {
        // 잔잔할 때: 수면에서 터지지 않고 그 자리에서 천천히 옅어진다
        const pp = (q - 0.85) / 0.15;
        set(be, 'transform', `translate(${bx.toFixed(1)} ${surfY.toFixed(1)}) scale(1.04)`);
        set(be, 'opacity', ((1 - pp) * alpha).toFixed(2)); set(pe, 'opacity', '0');
      } else {
        const pp = (q - 0.85) / 0.15, ez = 1 - (1 - pp) * (1 - pp);
        set(be, 'opacity', '0');
        set(pe, 'transform', `translate(${bx.toFixed(1)} ${surfY.toFixed(1)}) scale(${(0.95 + 1.15 * ez).toFixed(2)} ${(0.72 + 0.42 * ez).toFixed(2)})`);
        set(pe, 'opacity', ((1 - pp) * 0.88 * alpha).toFixed(2));
      }
    });
  }
  return { draw, fitBox, pan };
}

/** 파도 장면을 svg 에 그리고 움직인다. 돌려주는 값은 정리 함수 */
export function mountVoyage(svg, { view = 'panel', first = 'surf', hold = false } = {}) {
  if (!svg) return () => {};
  const start = ORDER.includes(first) ? first : ORDER[0];
  let calm = reducedMotion();
  let s = scene(svg, view, calm ? CALM.amp : 1);
  // 여럿이 함께: 물 위 탈것은 최대 둘(간격을 두고 차례로 들어온다), 하늘의 비행기는 따로 가끔 지나간다.
  // 빠르기는 탈것마다 0.65~1.45배 사이에서 몇 초마다 새로 정해져 천천히 바뀐다(가다 서다 하듯)
  const WATER = ORDER.filter((v) => v !== 'plane');
  const rnd = (a, b) => a + Math.random() * (b - a);
  const actor = (v, p) => ({ v, p, sp: rnd(0.8, 1.25), to: 1, wait: rnd(1, 3) });
  const st = { t: 0, off: 0.4, actors: [actor(start, view === 'full' ? 0.49 : 0.42)], speed: VEHICLES[start].wave, calm };
  let nextWater = (WATER.indexOf(start) + 1) % WATER.length;
  let waterGap = rnd(0.5, 0.7), airWait = start === 'plane' ? rnd(5, 9) : rnd(1.2, 3);
  const media = window.matchMedia('(prefers-reduced-motion: reduce)');
  let raf = 0; let last = 0; let seen = true;
  const kinds = () => st.actors.map((a) => a.v);

  const step = (dt0) => {
    const dt = st.calm ? dt0 * CALM.time : dt0; // 잔잔할 때는 모든 움직임이 0.35배 빠르기
    st.t += dt;
    const lead = st.actors.find((a) => a.v !== 'plane') || st.actors[0];
    const wave = lead ? VEHICLES[lead.v].wave * (st.calm ? 1 : Math.min(1.25, Math.max(0.8, lead.sp))) : 0.5;
    st.speed += (wave - st.speed) * Math.min(1, dt * 1.4);
    st.off += dt * st.speed;
    if (hold) { // 머무는 화면(반가워요): 왼쪽에서 서핑해 들어와(0.9초) 가운데에서 파도만 탄다. 잔잔할 때는 처음부터 가운데
      const k = st.calm ? 1 : Math.min(1, st.t / 0.9), e = 1 - (1 - k) ** 3;
      st.actors[0].p = 0.16 + (0.5 - 0.16) * e + 0.05 * Math.sin(st.t * 0.35) * e; return;
    }
    st.actors.forEach((a) => {
      a.wait -= dt;
      if (a.wait <= 0) { a.to = st.calm ? 1 : rnd(0.65, 1.45); a.wait = rnd(1.8, 4.2); }
      a.sp += (a.to - a.sp) * Math.min(1, dt * 0.7);
      a.p += (dt * a.sp) / VEHICLES[a.v].dur;
    });
    // 물 위: 뒤따르는 탈것이 앞 탈것을 따라잡지 않게(간격 유지)
    const water = st.actors.filter((a) => a.v !== 'plane').sort((x, y) => y.p - x.p);
    for (let i = 1; i < water.length; i++) water[i].p = Math.min(water[i].p, water[i - 1].p - 0.48);
    st.actors = st.actors.filter((a) => a.p < 1);
    const w2 = st.actors.filter((a) => a.v !== 'plane');
    const back = w2.length ? Math.min(...w2.map((a) => a.p)) : 1;
    if (w2.length < 2 && back >= waterGap) {
      // 하늘을 쓰는 둘(패러세일링 낙하산·비행기)은 함께 띄우지 않는다(작은 화면에서 겹침)
      const busy = (x) => w2.some((a) => a.v === x) || (x === 'para' && st.actors.some((a) => a.v === 'plane'));
      let v = WATER[nextWater]; for (let i = 0; i < WATER.length && busy(v); i++) { nextWater = (nextWater + 1) % WATER.length; v = WATER[nextWater]; }
      nextWater = (nextWater + 1) % WATER.length;
      st.actors.push(actor(v, 0)); waterGap = rnd(0.5, 0.75);
    }
    if (!st.actors.some((a) => a.v === 'plane' || a.v === 'para')) { airWait -= dt; if (airWait <= 0) { st.actors.push(actor('plane', 0)); airWait = rnd(3, 8); } }
    s.pan(kinds(), dt);
  };
  const tick = (now) => {
    raf = requestAnimationFrame(tick);
    if (last) { step(Math.min(0.05, (now - last) / 1000)); s.draw(st); }
    last = now;
  };
  const run = () => {
    cancelAnimationFrame(raf); raf = 0; last = 0;
    const now = reducedMotion();
    if (now !== calm) { calm = now; st.calm = now; s = scene(svg, view, now ? CALM.amp : 1); s.fitBox(kinds()); s.draw(st); } // 설정이 바뀌면 파도 높이를 바꿔 다시 그린다
    if (seen && !document.hidden) raf = requestAnimationFrame(tick);
  };

  s.fitBox(kinds()); s.draw(st); run();
  const size = new ResizeObserver(() => { s.fitBox(kinds()); s.draw(st); });
  size.observe(svg);
  const sight = new IntersectionObserver((list) => { seen = list[list.length - 1].isIntersecting; run(); });
  sight.observe(svg);
  const prefs = new MutationObserver(run); // 설정의 '움직임 줄이기'
  prefs.observe(document.documentElement, { attributes: true, attributeFilter: ['data-reduce-motion'] });
  document.addEventListener('visibilitychange', run);
  media.addEventListener('change', run);
  return () => {
    cancelAnimationFrame(raf); size.disconnect(); sight.disconnect(); prefs.disconnect();
    document.removeEventListener('visibilitychange', run);
    media.removeEventListener('change', run);
  };
}

/** 인사: 장면 속 도카에 2D 손을 붙여 세 번 흔들고 두 번 통통 뛴다(한 번만, 끝나면 손은 사라짐).
    움직임 줄이기면 손만 작고 느리게 두 번(nd-first.css). 도카가 탈것을 타고 움직이는 건 그대로 */
export function greetDoka(svg) {
  if (!svg) return;
  svg.querySelectorAll('[data-doka] > g').forEach((g) => {
    if (g.querySelector('.nf-hand')) return;
    const fill = g.querySelector('path:nth-of-type(2)')?.getAttribute('fill') || '#155DFC';
    const hop = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    hop.setAttribute('class', 'nf-greet');
    while (g.firstChild) hop.appendChild(g.firstChild);
    hop.insertAdjacentHTML('beforeend', `<g class="nf-hand"><path d="M186 128C192 100 212 62 236 46C251 36 271 44 267 62C262 84 240 110 208 138C200 145 188 140 186 128Z" fill="${fill}"/><circle cx="252" cy="52" r="9" fill="#FFFFFF" fill-opacity="0.32"/></g>`);
    g.appendChild(hop);
  });
}

/** 파도 장면이 들어갈 칸. copy 를 주면 아래쪽에 문구를 얹는다 */
export const voyageHtml = ({ copy = '', cls = '' } = {}) => `<div class="nf-wave${cls ? ` ${cls}` : ''}"><svg class="nf-wave__svg" data-nf-voyage preserveAspectRatio="xMidYMid slice" fill="none" aria-hidden="true" focusable="false"></svg>${copy}</div>`;
