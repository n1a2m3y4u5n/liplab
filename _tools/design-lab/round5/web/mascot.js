// 립랩 5바퀴 · 마스코트 도카 (round4/mascot2 D1 몸통·얼굴을 그대로 옮김)
// 색은 테마 토큰(--doka-*)을 따라간다. 사장님이 '보라 원본(D1)'을 고르면 <html data-mascot="d1">.
// 3D·이모지 아님: 2D 벡터 한 장. 표정은 mascot2/D1/poses.svg의 5종.

let uid = 0;

const BODY = 'M24 108C24 57.2 65.2 16 116 16H132C178.4 16 216 53.6 216 100V112C216 165 173 208 120 208H112C63.4 208 24 168.6 24 120V108Z';

const FACES = {
  base: {
    tilt: 0, cheekY: 118,
    eyes: (eye) => `
      <g class="doka__eye"><circle cx="96" cy="106" r="15" style="fill:${eye}"/><circle cx="91.2" cy="101.2" r="4.2" fill="#FFFFFF" style="fill-opacity:var(--doka-catch)"/></g>
      <g class="doka__eye"><circle cx="144" cy="106" r="15" style="fill:${eye}"/><circle cx="139.2" cy="101.2" r="4.2" fill="#FFFFFF" style="fill-opacity:var(--doka-catch)"/></g>`,
    mouth: 'M94 145C102 171 138 171 146 145',
  },
  happy: {
    tilt: -3, cheekY: 119,
    eyes: (eye) => `
      <path d="M82 110C87 95 105 95 110 110" stroke-width="10.5" stroke-linecap="round" style="stroke:${eye}"/>
      <path d="M130 110C135 95 153 95 158 110" stroke-width="10.5" stroke-linecap="round" style="stroke:${eye}"/>`,
    mouth: 'M88 142C98 174 142 174 152 142',
  },
  cheer: {
    tilt: -5, cheekY: 116,
    eyes: (eye) => `
      <g class="doka__eye"><circle cx="96" cy="102" r="15.5" style="fill:${eye}"/><circle cx="91" cy="97" r="4.6" fill="#FFFFFF" style="fill-opacity:var(--doka-catch)"/></g>
      <g class="doka__eye"><circle cx="144" cy="102" r="15.5" style="fill:${eye}"/><circle cx="139" cy="97" r="4.6" fill="#FFFFFF" style="fill-opacity:var(--doka-catch)"/></g>`,
    mouth: 'M90 142C100 170 140 170 150 142',
  },
  think: {
    tilt: 4, cheekY: 118,
    eyes: (eye) => `
      <g class="doka__eye"><circle cx="103" cy="100" r="14.5" style="fill:${eye}"/><circle cx="98.4" cy="95.4" r="4" fill="#FFFFFF" style="fill-opacity:var(--doka-catch)"/></g>
      <g class="doka__eye"><circle cx="151" cy="100" r="14.5" style="fill:${eye}"/><circle cx="146.4" cy="95.4" r="4" fill="#FFFFFF" style="fill-opacity:var(--doka-catch)"/></g>`,
    mouth: 'M110 152C119 156 131 155 138 149',
  },
  rest: {
    tilt: 0, cheekY: 120,
    eyes: (eye) => `
      <path d="M82 106C88 117 104 117 110 106" stroke-width="9.5" stroke-linecap="round" style="stroke:${eye}"/>
      <path d="M130 106C136 117 152 117 158 106" stroke-width="9.5" stroke-linecap="round" style="stroke:${eye}"/>`,
    mouth: 'M103 148C110 160 130 160 137 148',
  },
  oops: {
    tilt: 6, cheekY: 118,
    eyes: (eye) => `
      <path d="M84 93L108 117M108 93L84 117" stroke-width="9.5" stroke-linecap="round" style="stroke:${eye}"/>
      <path d="M132 93L156 117M156 93L132 117" stroke-width="9.5" stroke-linecap="round" style="stroke:${eye}"/>`,
    mouth: 'M96 164C106 144 134 144 144 164',
  },
};

/**
 * 도카 SVG 문자열.
 * @param {object} o
 * @param {'base'|'happy'|'cheer'|'think'|'rest'|'oops'} [o.pose='base']
 * @param {number} [o.size=120]  CSS 픽셀 크기
 * @param {boolean} [o.alive=false]  숨쉬기·깜빡임 (로딩 중에만 권장)
 * @param {string} [o.label='립랩 도우미 도카']
 */
export function doka({ pose = 'base', size = 120, alive = false, blink = true, label = '립랩 도우미 도카' } = {}) {
  const f = FACES[pose] ?? FACES.base;
  const id = `dk${++uid}`;
  const eye = 'var(--doka-eye)';
  const cls = `doka${alive ? ' is-alive' : ''}${blink ? ' is-blink' : ''}`;
  const a11y = label ? `role="img" aria-label="${label}"` : 'aria-hidden="true"';
  return `<svg class="${cls}" style="width:${size}px;height:${size}px" viewBox="0 0 240 240" fill="none" ${a11y}>
  <defs>
    <linearGradient id="${id}b" x1="44" y1="24" x2="194" y2="196" gradientUnits="userSpaceOnUse">
      <stop offset="0%" style="stop-color:var(--doka-top)"/><stop offset="100%" style="stop-color:var(--doka-bottom)"/>
    </linearGradient>
    <radialGradient id="${id}h" cx="0.5" cy="0.5" r="0.5">
      <stop offset="0%" stop-color="#FFFFFF" style="stop-opacity:var(--doka-hl)"/>
      <stop offset="65%" stop-color="#FFFFFF" stop-opacity="0.12"/>
      <stop offset="100%" stop-color="#FFFFFF" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="${id}s" cx="0.5" cy="0.5" r="0.5">
      <stop offset="0%" style="stop-color:var(--doka-shadow);stop-opacity:0.18"/><stop offset="100%" style="stop-color:var(--doka-shadow);stop-opacity:0"/>
    </radialGradient>
  </defs>
  <ellipse cx="120" cy="221" rx="64" ry="9" fill="url(#${id}s)"/>
  <g class="doka__body"><g transform="rotate(${f.tilt} 120 112)">
    <path d="${BODY}" fill="url(#${id}b)"/>
    <ellipse cx="78" cy="56" rx="40" ry="22" transform="rotate(-32 78 56)" fill="url(#${id}h)"/>
    <circle cx="57" cy="${f.cheekY}" r="12" style="fill:var(--doka-cheek);fill-opacity:var(--doka-cheek-op)"/>
    <circle cx="183" cy="${f.cheekY}" r="12" style="fill:var(--doka-cheek);fill-opacity:var(--doka-cheek-op)"/>
    ${f.eyes(eye)}
    <path d="${f.mouth}" stroke-width="11.5" stroke-linecap="round" style="stroke:var(--doka-smile)"/>
  </g></g>
</svg>`;
}
