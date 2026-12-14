// 처음 만나는 화면 · 그림 (도카 · 파도 · 듣는 기기 · 연습 · 소리 체크 장면 · 시작점 바다)
// 그림은 모두 svg 한 장이고 좌표는 피그마 그대로다. 그림 안의 하늘·바다 색은 화면 색(--n-*)이 아니라 그림 색이라 여기(C)에만 적는다.
// 파도는 '지나가는 점'을 부드럽게 이은 선이다. 크기가 셋(pc·tab·phone)인 장면은 svg 세 장을 넣고 css 가 하나만 보여 준다.

const C = {
  white: '#FFFFFF', ink: '#101828', blue: '#155DFC', body: '#66A4FF', orange: '#FF6B3D', point: '#FC4C5C',
  sky: ['#D9ECFF', '#A3D0FF', '#68ADFF'], back: ['#7DB9FF', '#357FFA'], sea: ['#2E7BFF', '#1450E0'],
  shade: '#BCD7FF', cheek: '#68ADFF', bands: ['#2A6BF5', '#1F62F3', '#155DFC', '#1450E0', '#1146C8', '#0F3FB8'], far: '#8CC2FF',
};
const f1 = (n) => String(Math.round(n * 10) / 10);

/* ───────── 선 ───────── */
const every = (x0, step, ys) => ys.map((y, i) => [x0 + step * i, y]);
const zip = (xs, ys) => xs.map((x, i) => [x, ys[i]]);
function curve(pts) {
  let d = `M${f1(pts[0][0])} ${f1(pts[0][1])}`;
  for (let i = 0; i < pts.length - 1; i += 1) {
    const a = pts[Math.max(0, i - 1)]; const b = pts[i]; const c = pts[i + 1]; const e = pts[Math.min(pts.length - 1, i + 2)];
    d += `C${f1(b[0] + (c[0] - a[0]) / 6)} ${f1(b[1] + (c[1] - a[1]) / 6)} ${f1(c[0] - (e[0] - b[0]) / 6)} ${f1(c[1] - (e[1] - b[1]) / 6)} ${f1(c[0])} ${f1(c[1])}`;
  }
  return d;
}
const fillTo = (pts, h) => `${curve(pts)}L${f1(pts[pts.length - 1][0])} ${h}L${f1(pts[0][0])} ${h}Z`;
const lift = (pts, dy) => pts.map(([x, y]) => [x, y + dy]);
const path = (d, o = '') => `<path d="${d}" ${o}/>`;
const grad = (id, y1, y2, stops) => `<linearGradient id="${id}" x1="0" y1="${y1}" x2="0" y2="${y2}" gradientUnits="userSpaceOnUse">${stops.map(([o, c]) => `<stop offset="${o}" stop-color="${c}"/>`).join('')}</linearGradient>`;

let uid = 0;
const nextId = () => `nfa${uid += 1}`;

/* ───────── 도카 ───────── */
const BODY = 'M24 108C24 57.2 65.2 16 116 16H132C178.4 16 216 53.6 216 100V112C216 165 173 208 120 208H112C63.4 208 24 168.6 24 120V108Z';
const dot = (x, y, r, fill, o = '') => `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}" ${o}/>`;
const MOUTH = {
  smile: (c) => path('M90 143C100 172 140 172 150 143', `stroke="${c}" stroke-width="11.5" stroke-linecap="round" fill="none"`),
  flat: (c) => path('M99.5 154H140.5', `stroke="${c}" stroke-width="11.5" stroke-linecap="round" fill="none"`),
  talk: () => `<ellipse cx="120" cy="152" rx="22" ry="20" fill="${C.ink}"/>${path('M106.5 140C115.5 144 124.5 144 133.5 140C124.5 133 115.5 133 106.5 140Z', `fill="${C.white}"`)}`,
};
/** eye: 두 눈 가운데가 놓일 자리 */
function doka(id, { eye, s, rot = 0, mouth = 'smile', cheeks = 'both', tone = 'blue', edge = 6 }) {
  const white = tone === 'white'; const line = white ? C.ink : C.white;
  const cheek = (x) => dot(x, 118, 12, white ? C.cheek : C.white, 'fill-opacity=".34"');
  return `<g transform="translate(${f1(eye[0])} ${f1(eye[1])}) rotate(${rot}) scale(${s}) translate(-120 -106)">
    <defs><linearGradient id="${id}" x1="44" y1="24" x2="194" y2="196" gradientUnits="userSpaceOnUse"><stop stop-color="${white ? C.white : C.body}"/><stop offset="1" stop-color="${white ? C.shade : C.blue}"/></linearGradient></defs>
    ${path(BODY, `fill="url(#${id})" stroke="${C.white}" stroke-opacity=".45" stroke-width="${edge}"`)}
    ${white ? '' : path('M52 76C58 56 74 42 94 38', `stroke="${C.white}" stroke-opacity=".35" stroke-width="13" stroke-linecap="round" fill="none"`)}
    ${cheeks === 'none' ? '' : cheek(57)}${cheeks === 'both' ? cheek(183) : ''}
    ${dot(96, 106, 15, C.ink)}${dot(144, 106, 15, C.ink)}${dot(91.2, 101.2, 4.2, C.white)}${dot(139.2, 101.2, 4.2, C.white)}
    ${MOUTH[mouth](line)}
  </g>`;
}
/** 입 모양 보기: 입이 크게 보이는 얼굴과 주황 모서리 */
function dokaLips(id) {
  const corner = ['M64 144V138C64 130 68 126 76 126H84', 'M156 126H164C172 126 176 130 176 138V144', 'M176 172V178C176 186 172 190 164 190H156', 'M84 190H76C68 190 64 186 64 178V172'];
  return `<g transform="translate(32.6 -11) scale(.82)">
    <defs><linearGradient id="${id}" x1="44" y1="24" x2="194" y2="196" gradientUnits="userSpaceOnUse"><stop stop-color="${C.body}"/><stop offset="1" stop-color="${C.blue}"/></linearGradient></defs>
    ${path(BODY, `fill="url(#${id})" stroke="${C.white}" stroke-opacity=".45" stroke-width="5"`)}
    ${path('M52 76C58 56 74 42 94 38', `stroke="${C.white}" stroke-opacity=".35" stroke-width="13" stroke-linecap="round" fill="none"`)}
    ${dot(50, 106, 12, C.white, 'fill-opacity=".34"')}${dot(190, 106, 12, C.white, 'fill-opacity=".34"')}
    ${dot(94, 88, 14, C.ink)}${dot(146, 88, 14, C.ink)}${dot(89.5, 83.5, 4.2, C.white)}${dot(141.5, 83.5, 4.2, C.white)}
    <ellipse cx="120" cy="158" rx="30" ry="19" fill="${C.ink}"/>${path('M100 148C113.3 152 126.7 152 140 148C126.7 140 113.3 140 100 148Z', `fill="${C.white}"`)}
    ${corner.map((d) => path(d, `stroke="${C.orange}" stroke-width="9" stroke-linecap="round" fill="none"`)).join('')}
  </g>`;
}

/* ───────── 듣는 기기 ───────── */
const tube = (d) => path(d, `stroke="${C.white}" stroke-width="4.1" stroke-linecap="round" fill="none"`);
const aid = (d) => path(d, `fill="${C.orange}" stroke="${C.white}" stroke-width="2.7"`);
const coil = (x, y) => dot(x, y, 17, C.orange, `stroke="${C.white}" stroke-width="3.4"`) + dot(x, y, 6.12, C.white);
const DEVICE = {
  aid: tube('M194.29 79.5223C187.224 84.6114 182.667 93.9127 184.696 107.633') + dot(185.85, 111.8, 6.46, C.white)
    + aid('M192.666 71.2694C207.34 63.8423 224.241 79.6776 223.002 104.126C221.97 124.5 214.353 140.455 204.166 139.939C194.659 139.458 192.492 128.454 196.576 115.043C200.66 101.633 198.287 94.7038 190.344 90.2162C181.756 85.015 183.596 75.576 192.666 71.2694Z') + dot(209.56, 100.7, 4.76, C.white),
  implant: tube('M202.253 62.1525C210.782 44.6472 202.88 32.239 185.09 37.3076')
    + aid('M191.29 66.0034C203.698 58.1015 221.146 69.3494 220.719 89.7449C220.349 107.421 213.266 120.876 203.748 120.676C194.91 120.491 192.39 110.916 195.337 100.096C198.284 89.275 196.33 85.1532 189.589 82.2914C181.502 78.7212 183.032 70.5915 191.29 66.0034Z') + dot(207.83, 88.1, 4.42, C.white) + coil(171.4, 41.1),
  both: tube('M66.8963 74.8782C74.007 79.9054 78.6444 89.1666 76.7358 102.904') + dot(75.6, 107.06, 6.46, C.white)
    + aid('M68.4488 66.6116C53.71 59.3129 36.9484 75.2951 38.4002 99.732C39.61 120.096 47.3659 135.984 57.548 135.379C67.0512 134.815 69.1212 123.792 64.9206 110.418C60.72 97.0436 63.0319 90.0942 70.9356 85.5375C79.4778 80.2616 77.5556 70.839 68.4488 66.6116Z') + dot(51.8, 96.2, 4.76, C.white)
    + tube('M194.834 72.7271C201.931 54.5943 193.059 42.8598 175.733 49.3388')
    + aid('M184.215 77.4453C195.95 68.5737 214.244 78.386 215.454 98.7501C216.502 116.399 210.521 130.378 201.017 130.943C192.193 131.467 188.913 122.125 190.983 111.103C193.053 100.081 190.775 96.1291 183.825 93.8172C175.478 90.9071 176.352 82.6808 184.215 77.4453Z') + dot(202.5, 98.2, 4.42, C.white) + coil(162.4, 54.2),
};

/* ───────── 소리 물결 · 그림에 얹는 것 ───────── */
const SOUND = [86, 84.7, 83.4, 86, 91.6, 94, 88.7, 80.4, 69.2, 71.1, 84.4, 101.9, 113.1, 110.4, 93.9, 71.2, 53.3, 48.5, 59.1, 80.5, 104.2, 121.4, 126.6, 119.1, 102.6, 83, 66.4, 56.7, 55.4, 61, 71, 81.9, 91, 94.9, 94.7, 92.2, 89.4, 87.1, 86].map((y) => y - 86);
/** 가운데가 큰 물결 묶음 (소리 크기 고르기) */
const PACKET = Array.from({ length: 61 }, (_, i) => { const t = i / 60; return 34 * Math.sin(Math.PI * t) ** 1.2 * Math.sin(Math.PI * 2 * 5 * t); });
/** 흰 테두리를 두른 파란 물결. w: 전체 폭, amp: 위아래 배율 */
function soundLine(x, y, w, amp = 1, shape = SOUND) {
  const d = curve(shape.map((v, i) => [x + (w * i) / (shape.length - 1), y + v * amp]));
  return path(d, `stroke="${C.white}" stroke-opacity=".8" stroke-width="15" stroke-linecap="round" stroke-linejoin="round" fill="none"`)
    + path(d, `stroke="${C.blue}" stroke-width="7" stroke-linecap="round" stroke-linejoin="round" fill="none"`);
}
const BARS = [[158, 75, 109], [178, 53, 131], [198, 65, 119], [218, 46, 138], [238, 72, 112]]
  .map(([x, a, b]) => `<rect x="${x - 6}" y="${a}" width="12" height="${b - a}" rx="6" fill="${C.point}"/>`).join('');
const BUBBLES = path('M34 14H108C117.333 14 122 18.6667 122 28V40C122 49.3333 117.333 54 108 54H84L72 67L70 54H34C24.6667 54 20 49.3333 20 40V28C20 18.6667 24.6667 14 34 14Z', `fill="${C.white}"`)
  + path('M40 34H102', `stroke="${C.blue}" stroke-width="8" stroke-linecap="round"`)
  + path('M154 22H228C237.333 22 242 26.6667 242 36V48C242 57.3333 237.333 62 228 62H194L190 74L178 62H154C144.667 62 140 57.3333 140 48V36C140 26.6667 144.667 22 154 22Z', `fill="${C.ink}"`)
  + path('M160 42H204', `stroke="${C.white}" stroke-width="8" stroke-linecap="round"`);

/* ───────── 고르는 칸 그림 (262 x 200) ───────── */
const X18 = (ys) => every(-6, 18, ys);
const XW = [-6, 12, 30, 54, 72, 90, 108, 126, 144, 162, 180, 204, 222, 240, 258, 276];
const SEA = {
  a: { back: X18([124.2, 128, 131.7, 134.5, 135.9, 135.9, 134.6, 132.5, 130.1, 127.9, 126.3, 125.3, 124.6, 124.1, 123.3, 122.1]), front: X18([147.4, 146.6, 147.8, 150.6, 154.7, 159.3, 163.5, 166.7, 168.5, 169, 168.4, 167.4, 166.4, 165.6, 165.2, 165]) },
  b: { back: X18([126.9, 125.7, 124.9, 124.4, 123.7, 122.7, 121.2, 119.5, 118, 117.1, 117.4, 119, 121.8, 125.4, 129.3, 132.8]), front: X18([168.8, 167.9, 166.8, 165.9, 165.4, 165.1, 164.7, 163.8, 161.9, 159.1, 155.6, 152, 148.8, 146.9, 146.8, 148.5]) },
  c: { back: zip(XW, [120.7, 119, 117.6, 117.2, 118.3, 120.7, 124.2, 128, 131.7, 134.5, 135.9, 135.6, 134, 131.7, 129.3, 127.4]), front: zip(XW, [164.5, 163.3, 161.1, 158, 154.4, 150.8, 148, 146.7, 147.2, 149.5, 153.3, 157.8, 162.2, 165.8, 168.1, 169]) },
  d: { back: X18([134.9, 136, 135.7, 134.2, 132, 129.6, 127.5, 126, 125.1, 124.5, 124, 123.1, 121.8, 120.1, 118.5, 117.3]), front: X18([151.5, 155.7, 160.3, 164.3, 167.2, 168.7, 168.9, 168.2, 167.2, 166.2, 165.5, 165.2, 164.9, 164.2, 162.7, 160.2]) },
  yes: { back: X18([128.9, 131.4, 132.7, 132.5, 131.3, 129.9, 128.8, 128.1, 127.7, 127.3, 126.4, 124.8, 122.7, 120.4, 118.7, 117.6]), front: X18([147.4, 145.2, 142.8, 141.5, 143.2, 147, 151.6, 155.2, 156.9, 156.6, 155.3, 154.2, 153.7, 153.4, 152.2, 149.6]) },
  no: { back: X18([128.9, 131.4, 132.7, 132.5, 131.3, 129.9, 128.8, 128.1, 127.7, 127.3, 126.4, 124.8, 122.7, 120.4, 118.7, 117.6]), front: X18([145.6, 143.2, 141.6, 142.1, 145, 149.4, 153.7, 156.4, 157.1, 156.1, 154.7, 153.7, 153.4, 153.1, 151.7, 148.8]) },
};
const PICS = {
  // 듣는 기기
  aid: { sea: SEA.a, mid: true, in: (id) => doka(id, { eye: [134.4, 106.4], s: 0.68, rot: 2.9, cheeks: 'left' }) + DEVICE.aid },
  implant: { sea: SEA.c, mid: true, in: (id) => doka(id, { eye: [132.4, 85.2], s: 0.68, rot: 1.2, cheeks: 'left' }) + DEVICE.implant },
  both: { sea: SEA.b, mid: true, in: (id) => doka(id, { eye: [127.05, 101.3], s: 0.68, rot: -3.4, cheeks: 'none' }) + DEVICE.both },
  none: { sea: SEA.d, mid: true, in: (id) => doka(id, { eye: [128.9, 106], s: 0.68, rot: -1.8 }) },
  // 연습
  listen: { sea: SEA.a, mid: true, in: (id) => doka(id, { eye: [186.15, 113.9], s: 0.6, rot: -1.8 }) + soundLine(10, 86, 114) },
  lips: { sea: { back: SEA.c.back, front: lift(SEA.c.front, 5) }, mid: true, in: dokaLips },
  speak: { sea: SEA.b, mid: true, in: (id) => doka(id, { eye: [77.3, 107.5], s: 0.64, rot: -0.6, mouth: 'talk' }) + BARS },
  talk: { sea: SEA.d, mid: true, in: (id) => doka(`${id}a`, { eye: [74.5, 125.9], s: 0.47, rot: 3.1 }) + doka(`${id}b`, { eye: [189.5, 123.1], s: 0.47, rot: -0.6, tone: 'white' }) + BUBBLES },
  // 소리 체크 답
  yes: { sea: SEA.yes, in: (id) => doka(id, { eye: [183.95, 104.6], s: 0.584, rot: -1.8 }) + soundLine(16, 86, 96) },
  no: { sea: SEA.no, in: (id) => doka(id, { eye: [183.95, 104.6], s: 0.584, rot: -1.8, mouth: 'flat' }) + [26, 48, 70, 92].map((x) => dot(x, 92, 6, C.white)).join('') },
};
/** 고르는 칸에 들어가는 그림 한 장 */
export function picture(name, cls = '') {
  const p = PICS[name]; const id = nextId();
  return `<svg class="nf-pic${cls ? ` ${cls}` : ''}" viewBox="0 0 262 200" preserveAspectRatio="xMidYMid slice" fill="none" aria-hidden="true" focusable="false"><defs>${grad(`${id}s`, 0, 200, [[0, C.sky[0]], [0.62, C.sky[1]], [1, C.sky[2]]])}${grad(`${id}b`, 112, 200, [[0, C.back[0]], [1, C.back[1]]])}${grad(`${id}f`, 130, 200, [[0, C.sea[0]], [1, C.sea[1]]])}</defs>
    <rect width="262" height="200" fill="url(#${id}s)"/>${path(fillTo(p.sea.back, 200), `fill="url(#${id}b)"`)}${p.mid ? path(fillTo(lift(p.sea.front, -10), 200), `fill="url(#${id}f)"`) : ''}
    ${p.in(`${id}d`)}
    ${path(fillTo(p.sea.front, 200), `fill="url(#${id}f)"`)}${path(curve(p.sea.front), `stroke="${C.white}" stroke-opacity=".95" stroke-width="5" stroke-linecap="round"`)}</svg>`;
}

/* ───────── 장면 바탕 ───────── */
const SIZES = ['pc', 'tab', 'phone'];
function backdrop(id, w, h, y1, y2) {
  return `<defs>${grad(`${id}s`, 0, h, [[0, C.sky[0]], [0.62, C.sky[1]], [1, C.sky[2]]])}${grad(`${id}b`, y1, h, [[0, C.back[0]], [1, C.back[1]]])}${grad(`${id}f`, y2, h, [[0, C.sea[0]], [0.45, C.blue], [1, C.sea[1]]])}</defs><rect width="${w}" height="${h}" fill="url(#${id}s)"/>`;
}
const sea = (id, pts, h, which) => path(fillTo(pts, h), `fill="url(#${id}${which})"`);
const foam = (pts) => path(curve(pts), `stroke="${C.white}" stroke-opacity=".95" stroke-width="5" stroke-linecap="round"`);
const sceneSvg = (size, w, h, inner, cls = '') => `<svg class="nf-scene__svg is-${size}${cls}" viewBox="0 0 ${w} ${h}" preserveAspectRatio="xMidYMid slice" fill="none" aria-hidden="true" focusable="false">${inner}</svg>`;

/* ───────── 소리 듣는 장면 ───────── */
const HEAR = {
  pc: { w: 548, h: 272, at: [150, 178], eye: [139.9, 122], s: 0.68, dots: [240, 267.5, 295, 322.5, 350], dy: 112, r: 8, py: 238, pw: 120, cx: 274,
    back: every(-6, 30, [168.2, 171.9, 173.1, 172, 169.7, 167.7, 166.6, 166, 164.9, 162.5, 158.8, 155.2, 153.4, 154.4, 158.1, 162.9, 167.1, 169.4, 169.9, 169.6]),
    front: every(-6, 30, [194, 191.9, 189.4, 187.8, 187.1, 186, 183.4, 179.9, 177.2, 178.2, 181, 185.5, 189.4, 191.4, 191.6, 190.8, 190.5, 190.9, 190.8, 189.4]) },
  tab: { w: 722, h: 320, at: [188, 217], eye: [189.9, 147.6], s: 0.748, dots: [292, 332, 372, 412, 452], dy: 134, r: 9, py: 280, pw: 120, cx: 361,
    back: every(-6, 48, [206.9, 211.9, 211.2, 207.7, 205.2, 204.2, 201.7, 196.3, 191, 191.2, 197.6, 204.9, 208.4, 208.4, 208.1, 208.4, 208.4]),
    front: zip([-6, 42, 90, 138, 186, 234, 282, 336, 384, 432, 492, 564, 624, 672, 728], [234, 230.8, 228, 227, 224.6, 219.8, 216.9, 220.6, 227.3, 231.4, 231, 230.9, 229.9, 224.7, 217.8]) },
  phone: { w: 350, h: 230, at: [118, 145], eye: [79.9, 96.8], s: 0.544, dots: [151, 167.5, 184, 200.5, 217], dy: 92, r: 5.5, py: 202, pw: 120, cx: 175,
    back: zip([-6, 18, 42, 78, 102, 126, 150, 174, 198, 222, 246, 270, 294, 318, 342, 366], [136.2, 139.4, 141, 140.3, 138.6, 136.8, 135.4, 134.6, 134.2, 133.5, 132.1, 129.8, 126.8, 123.9, 121.9, 121]),
    front: every(-6, 24, [162, 160.4, 158.3, 156.6, 155.6, 155.1, 154.3, 152.6, 150.1, 147.2, 145.2, 145.5, 147.7, 151.4, 155.3, 158]) },
};
/** 듣는 장면. 가운데 점 다섯 개는 듣는 시간, 아래 흰 점은 지금까지 한 소리 (setHear 로 바꾼다) */
export function hearScene({ total = 6, done = 0, label = '' } = {}) {
  const svgs = SIZES.map((size) => {
    const o = HEAR[size]; const id = nextId(); const gap = 24; const x0 = o.cx - ((total - 1) * gap) / 2;
    return sceneSvg(size, o.w, o.h, `${backdrop(id, o.w, o.h, o.at[0], o.at[1])}${sea(id, o.back, o.h, 'b')}
      ${doka(`${id}d`, { eye: o.eye, s: o.s, rot: -1.8, edge: 5 })}${sea(id, o.front, o.h, 'f')}${foam(o.front)}
      <g>${o.dots.map((x, i) => `<circle class="nf-hear__time" data-t="${i}" cx="${x}" cy="${o.dy}" r="${o.r}"/>`).join('')}</g>
      <g>${Array.from({ length: total }, (_, i) => `<circle class="nf-hear__step" data-s="${i}" cx="${f1(x0 + gap * i)}" cy="${o.py}" r="5"/>`).join('')}</g>`);
  }).join('');
  return `<div class="nf-scene nf-hear" data-done="${done}" role="img" aria-label="${label}">${svgs}</div>`;
}
/** p: 듣는 시간 0~1, done: 지금까지 한 소리 수 */
export function setHear(root, { p, done }) {
  if (p !== undefined) root.querySelectorAll('.nf-hear__time').forEach((c) => c.classList.toggle('is-on', p > 0 && 4 - Number(c.dataset.t) < Math.ceil(p * 5)));
  if (done !== undefined) root.querySelectorAll('.nf-hear__step').forEach((c) => c.classList.toggle('is-on', Number(c.dataset.s) < done));
}

/* ───────── 소리 크기 고르기 ───────── */
const LOUD = {
  pc: { w: 1120, h: 272, at: [205, 228], x0: 236, dx: 112, bw: 88, tops: [212, 188, 164, 140, 116, 92], s: 0.51, small: 0.46, wave: [190, 76, 2], label: [199, 79],
    back: zip([-6, 66, 138, 210, 282, 354, 426, 498, 570, 642, 714, 786, 858, 930, 1002, 1074, 1126], [224.7, 227.1, 224.3, 221.1, 219.9, 217.6, 212.2, 207.7, 209.5, 216.8, 222.8, 224, 223.2, 223.9, 223.9, 219.2, 213.7]),
    front: zip([-6, 66, 138, 210, 252, 324, 396, 450, 522, 594, 666, 738, 780, 852, 924, 1002, 1074, 1126], [241.2, 238.7, 236.8, 231.8, 230.3, 234.9, 242, 243.2, 241.8, 242, 238.9, 231.8, 230, 233.9, 239.2, 240.6, 243, 244.6]) },
  tab: { w: 722, h: 320, at: [252, 276], x0: 95, dx: 92, bw: 72, tops: [250, 222, 194, 166, 138, 110], s: 0.544, small: 0.5, wave: [180, 77, -1], label: [234, 94],
    back: zip([-6, 48, 102, 156, 210, 264, 318, 372, 408, 444, 498, 552, 606, 660, 728], [270.6, 273.2, 271.1, 268.2, 266.5, 265.7, 263.7, 259.5, 255, 253.6, 257.3, 263.4, 268.3, 269.9, 269]),
    front: zip([-6, 42, 90, 138, 186, 240, 294, 342, 390, 444, 546, 600, 648, 696, 728], [289.2, 287, 286.1, 283.7, 279.8, 278.6, 282.9, 288.6, 291.2, 290.2, 289.7, 286.7, 281.2, 278, 278.4]) },
  phone: { w: 350, h: 300, at: [234, 257], x0: 13.5, dx: 55, bw: 48, tops: [236, 212, 188, 164, 140, 116], s: 0.462, small: 0.462, wave: [110, 58.5, -8.5], label: [220, 100],
    back: every(-6, 24, [252.2, 254.9, 254.3, 251.9, 249.7, 248.5, 247.8, 246.5, 243.6, 239.7, 236.3, 235.5, 238, 242.8, 247.8, 251]),
    front: zip([-6, 18, 42, 66, 90, 114, 144, 168, 192, 216, 246, 270, 312, 336, 360], [269.5, 267.4, 266.5, 265.2, 262.2, 259, 259.1, 263.4, 268.4, 271.1, 270.6, 269.8, 269.8, 267.6, 265.6]) },
};
/** 고른 칸(0~5) 위에 도카가 앉을 자리와 소리 물결 자리 */
function loudSpot(o, i) {
  const s = i === 5 ? o.small : o.s; const half = 96 * s + 4; const x = Math.min(o.w - half, Math.max(half, o.x0 + o.dx * i + o.bw / 2)); // 장면 밖으로 잘리지 않게
  const eye = o.tops[i] + 1.9 - 102 * s; const [w, gap, dy] = o.wave; const amp = 0.45 + i * 0.16;
  const left = x - gap - w;
  if (left >= 12) return { x, eye, s, wx: left, wy: eye + dy, amp };
  // 왼쪽에 자리가 없으면 도카 머리 위에
  return { x, eye, s, wx: Math.max(16, x - w / 2), wy: eye - 92 * s - 14 - 34 * amp, amp };
}
export function loudScene(level = 3) {
  const svgs = SIZES.map((size) => {
    const o = LOUD[size]; const id = nextId();
    const bars = o.tops.map((t, i) => `<rect class="nf-loud__bar" data-i="${i}" x="${o.x0 + o.dx * i}" y="${t}" width="${o.bw}" height="${o.h - t + 20}" rx="14"/>`).join('');
    const tag = (i, text, y) => `<text class="nf-loud__label" data-i="${i}" x="${o.x0 + o.dx * i + o.bw / 2}" y="${y}" text-anchor="middle">${text}</text>`;
    return sceneSvg(size, o.w, o.h, `${backdrop(id, o.w, o.h, o.at[0], o.at[1])}${sea(id, o.back, o.h, 'b')}${bars}
      <g class="nf-loud__move" data-part="doka">${doka(`${id}d`, { eye: [0, 0], s: 1, rot: -1.8, edge: 5 })}</g>
      <g data-part="sound"></g>${sea(id, o.front, o.h, 'f')}${foam(o.front)}${tag(0, '작게', o.label[0])}${tag(5, '크게', o.label[1])}`, '');
  }).join('');
  return `<div class="nf-scene nf-loud" data-level="${level}">${svgs}<div class="nf-loud__hits" role="group" aria-label="소리 크기">${Array.from({ length: 6 }, (_, i) => `<button type="button" class="nf-loud__hit" style="--i:${i}" data-level="${i}" aria-pressed="${i === level}" aria-label="크기 ${i + 1}${i === 0 ? ', 제일 작게' : i === 5 ? ', 제일 크게' : ''}"></button>`).join('')}</div></div>`;
}
export function setLoud(root, level) {
  root.dataset.level = level;
  root.querySelectorAll('.nf-loud__hit').forEach((b, i) => b.setAttribute('aria-pressed', String(i === level)));
  SIZES.forEach((size) => {
    const svg = root.querySelector(`.nf-scene__svg.is-${size}`); const sp = loudSpot(LOUD[size], level);
    svg.querySelectorAll('.nf-loud__bar').forEach((r, i) => r.classList.toggle('is-on', i <= level));
    svg.querySelectorAll('.nf-loud__label').forEach((t) => t.classList.toggle('is-hidden', Number(t.dataset.i) === level));
    svg.querySelector('[data-part="doka"]').style.transform = `translate(${f1(sp.x)}px, ${f1(sp.eye)}px) scale(${sp.s})`;
    svg.querySelector('[data-part="sound"]').innerHTML = soundLine(sp.wx, sp.wy, LOUD[size].wave[0], sp.amp, PACKET);
  });
}

/* ───────── 시작점 바다 ───────── */
const rad = (deg) => (deg * Math.PI) / 180;
function buoy(x, y, r, w) {
  const arc = (a, b) => `M${f1(x + r * Math.cos(rad(a)))} ${f1(y + r * Math.sin(rad(a)))}A${r} ${r} 0 0 1 ${f1(x + r * Math.cos(rad(b)))} ${f1(y + r * Math.sin(rad(b)))}`;
  return `<circle cx="${x}" cy="${f1(y)}" r="${r}" stroke="${C.white}" stroke-width="${w}"/>${[0, 90, 180, 270].map((q) => path(arc(q + 24, q + 66), `stroke="${C.orange}" stroke-width="${w}"`)).join('')}`;
}
const board = (x, y, rx, ry, edge) => `<g transform="translate(${x} ${f1(y)}) rotate(-7)"><ellipse rx="${rx}" ry="${ry}" fill="${C.orange}" stroke="${C.white}" stroke-width="${edge}"/><path d="M${f1(-rx * 0.67)} 0H${f1(rx * 0.67)}" stroke="${C.white}" stroke-width="${edge}" stroke-linecap="round"/></g>`;
const START = {
  pc: { w: 1120, h: 300, at: [158, 184], xs: [112, 336, 560, 784, 1008], line: [200.4, 188, 201.8, 201.3, 188.6], ring: [19, 13.7], s: 0.666, up: 82, board: [85, 12, 4.1, 6],
    drops: [[-112, -19.6, 5.7], [-127, -8.2, 3.8], [-99, -34.8, 3.8], [110, -27, 4.8], [123.5, -15.8, 3.8]],
    back: zip([-6, 60, 144, 192, 258, 360, 390, 456, 522, 588, 654, 720, 786, 852, 990, 1074, 1126], [171.3, 176.3, 176.1, 173.1, 171, 169.8, 167.4, 162.7, 158.2, 158.7, 164.3, 170.4, 173.6, 173.5, 173.3, 174.4, 174]),
    front: zip([-6, 78, 150, 222, 294, 366, 450, 522, 612, 714, 804, 876, 948, 1026, 1098, 1126], [204.7, 202.7, 198.7, 197.1, 192.2, 185.9, 189.9, 199.1, 202, 201.7, 200, 191.2, 185.4, 190.5, 196.6, 197.5]) },
  tab: { w: 722, h: 320, at: [170, 200], xs: [74, 217.5, 361, 504.5, 648], line: [214.9, 208.3, 205.3, 214.8, 212.3], ring: [17, 12.2], s: 0.626, up: 77.7, board: [66.6, 9.5, 3.2, 5], drops: [],
    back: zip([-6, 42, 96, 144, 192, 246, 294, 342, 390, 438, 498, 546, 594, 642, 708, 728], [185.2, 190.1, 190.7, 188.2, 185.6, 184.4, 183.3, 180.3, 175.5, 171.8, 173.1, 178.5, 184.3, 187.5, 187.5, 187.2]),
    front: zip([-6, 54, 102, 150, 198, 246, 294, 348, 396, 444, 510, 606, 654, 702, 728], [217.6, 216.4, 213, 211.6, 209.9, 205.2, 201, 203.6, 210.6, 215.1, 214.7, 215.2, 211.6, 204.6, 201.5]) },
};
function startWide(size, pick) {
  const o = START[size]; const id = nextId(); const x = o.xs[pick]; const y = o.line[pick]; const b = o.board;
  return sceneSvg(size, o.w, o.h, `${backdrop(id, o.w, o.h, o.at[0], o.at[1])}${sea(id, o.back, o.h, 'b')}
    ${o.xs.map((bx, i) => (i === pick ? '' : buoy(bx, o.line[i] - 8, o.ring[0], o.ring[1]))).join('')}
    ${doka(`${id}d`, { eye: [x, y - o.up], s: o.s, rot: -1.8, edge: 5 })}${sea(id, o.front, o.h, 'f')}${foam(o.front)}
    ${board(x, y - b[3], b[0], b[1], b[2])}${o.drops.map(([dx, dy, r]) => dot(f1(x + dx), f1(y + dy), r, C.white)).join('')}`);
}
const ROWS = {
  back: [31.2, 33.3, 33.6, 32.5, 30.9, 29.8, 29.4, 28.9, 27.5, 25.3, 22.8, 21.4, 22, 24.4, 27.7, 30.3],
  bands: [
    [43.8, 44.6, 43.2, 41.6, 41, 40.2, 38.2, 35.6, 34.8, 36.9, 40.4, 42.7, 43, 42.6, 42.8, 43],
    [96.4, 95.4, 94.8, 93.2, 90.9, 89.9, 91.8, 95.4, 98.1, 98.5, 97.7, 97.5, 97.5, 96.3, 93.3, 90.3],
    [148.2, 146.2, 145.1, 146.8, 150.4, 153.3, 153.9, 152.9, 152.1, 152, 151, 148.4, 145.4, 144.7, 146.9, 150],
    [201.8, 205.3, 208.5, 209.4, 208.2, 206.9, 206.4, 205.6, 203.4, 200.6, 199.7, 201.7, 205.1, 207.3, 207.7, 207.5],
    [264.7, 263.4, 261.7, 260.8, 260.2, 258.4, 255.9, 254.8, 256.6, 260.1, 262.7, 263.2, 262.7, 262.7, 262.9, 261.6],
    [315.3, 314.7, 313.4, 311.2, 310, 311.5, 315.1, 318, 318.7, 317.9, 317.4, 317.4, 316.4, 313.6, 310.5, 309.7],
  ],
  at: [93.4, 146.6, 209.4, 261, 311.3],
};
function startRows(pick) {
  const id = nextId(); const H = 336;
  const floats = (i) => (i === pick ? doka(`${id}d`, { eye: [64, ROWS.at[i] - 31.8], s: 0.285, rot: -1.8, edge: 2.8 }) : buoy(64, ROWS.at[i] - 8, 12, 8.6));
  return sceneSvg('phone', 350, H, `<defs>${grad(`${id}s`, 0, 90, [[0, C.sky[0]], [1, C.sky[1]]])}</defs><rect width="350" height="${H}" fill="url(#${id}s)"/>${path(fillTo(every(-6, 24, ROWS.back), H), `fill="${C.far}"`)}
    ${ROWS.bands.map((ys, n) => { const pts = every(-6, 24, ys); return `${n > 0 ? floats(n - 1) : ''}${path(fillTo(pts, H), `fill="${C.bands[n]}"`)}${path(curve(pts), `stroke="${C.white}" stroke-opacity=".9" stroke-width="3.5" stroke-linecap="round"`)}${n > 0 && n - 1 === pick ? board(64, ROWS.at[pick] - 1, 43.7, 6.3, 2.1) : ''}`; }).join('')}`);
}
/** 시작점 다섯 곳. pick: 0~4 */
export function startScene(names, pick) {
  return `<div class="nf-scene nf-start">${startWide('pc', pick)}${startWide('tab', pick)}${startRows(pick)}<ol class="nf-start__names" aria-label="시작점 다섯 곳">${names.map((n, i) => `<li class="nf-start__name${i === pick ? ' is-on' : ''}" style="--i:${i}"${i === pick ? ' aria-current="step"' : ''}><span>${n}</span></li>`).join('')}</ol></div>`;
}
