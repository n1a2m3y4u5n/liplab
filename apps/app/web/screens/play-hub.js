// G0 · 놀이 메뉴 (피그마 '놀이' 42:803 / 79:11296 / 42:1120, 시안 '가. 그림판')
// 여덟 칸이 같은 규칙: 위에 그림, 아래에 이름과 설명. 휴대폰은 설명이 두 줄로 나뉜다.
import { nHead, esc } from '../nd.js';
import { QUIZ_ART, SIDE_FACE, NOISE_WORD, svg } from './nd-play-parts.js';

export const nd = true;

const ink = 'var(--n-ink)'; const soft = 'var(--n-blue-soft)'; const line = 'var(--n-line)'; const point = 'var(--n-point)';
const st = (color, w) => `fill="none" stroke="${color}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"`;

const quizPhone = svg(310, 96, `<g transform="translate(0 -8.5) scale(0.316)">${SIDE_FACE}</g><path fill="var(--n-screen)" d="M122 25.6H294A16 16 0 0 1 310 41.6V73.6A16 16 0 0 1 294 89.6H122A16 16 0 0 1 106 73.6V67.6L94.4 60.1L106 47.6V41.6A16 16 0 0 1 122 25.6Z"/><rect x="166" y="39.6" width="36" height="36" rx="8" fill="${soft}"/><rect x="214" y="39.6" width="36" height="36" rx="8" fill="${soft}"/>`);
const ROUTE = svg(215, 118, `${[0, 78, 156].map((x) => [0, 68].map((y) => `<rect x="${x}" y="${y}" width="59" height="50" rx="10" fill="${x === 156 && y === 0 ? soft : line}"/>`).join('')).join('')}<path d="M68.5 106V67C68.5 62.6 72 59 76.5 59H138.5C143 59 146.5 55.4 146.5 51V33C146.5 28.6 150 25 154.5 25H188M177 13L189 25L177 37" ${st(ink, 6)}/><circle cx="68.5" cy="107" r="10" fill="${ink}"/>`);
const TWENTY = svg(216, 118, `${[25, 59, 93].map((y, r) => Array.from({ length: r === 2 ? 6 : 7 }, (_, i) => `<circle cx="${(11 + 32.17 * i).toFixed(1)}" cy="${y}" r="11" fill="${r ? soft : ink}"/>`).join('')).join('')}<path d="M196 88C196 77.5 212 77.5 212 88C212 94.5 204 94 204 100.5" ${st(ink, 4.5)}/><circle cx="204" cy="108.5" r="3" fill="${ink}"/>`);
const HIDDEN = svg(215, 118, `<path d="M59 56C59 26 101 26 101 56" ${st(ink, 6)}/><path d="M51 72C51 60 63 52 79 52C95 52 107 60 107 72L113 100C114.2 107.2 109 112 103 112H55C49 112 43.8 107.2 45 100L51 72Z" fill="${ink}"/><path d="M51 90L36 73" ${st(ink, 11)}/><path d="M19 68C19 59.2 26.2 52 35 52M4 67C4 50 17 37 34.2 37" ${st(point, 5.6)}/><circle cx="180" cy="28" r="25" fill="${soft}"/><path d="M180 14V28L188 34" ${st('var(--n-screen)', 4.5)}/><path d="M146 72H190V98C190 105 184.6 111 178 111H158C151.4 111 146 105 146 98V72Z" fill="${soft}"/><path d="M193 80C209 77 209 101 193 99" ${st(soft, 6)}/><path d="M3 115H212" ${st(ink, 6)}/>`);
const BALL = svg(490, 118, `<g fill="${soft}"><rect x="98" width="74" height="30" rx="15"/><rect x="398" width="92" height="30" rx="15"/><rect x="330" y="88" width="150" height="30" rx="15"/><rect x="364" y="66" width="84" height="30" rx="15"/></g><path d="M3 72C28 72 38 24 66 24C94 24 104 98 134 98C162 98 172 28 202 28C228 28 236 64 264 48" ${st(point, 6)}/><circle cx="282" cy="38" r="20" fill="${ink}"/>`);
const RANK = svg(215, 118, `<g fill="${soft}"><path d="M0 118V102C0 96.67 2.67 94 8 94H44V118H0Z"/><path d="M43 118V80C43 74.67 45.67 72 51 72H87V118H43Z"/><path d="M129 118V36C129 30.67 131.67 28 137 28H173V118H129Z"/><path d="M172 118V14C172 8.67 174.67 6 180 6H215V118H172Z"/></g><path d="M86 118V58C86 52.67 88.67 50 94 50H130V118H86Z" fill="${ink}"/><circle cx="107.5" cy="34" r="12" fill="${ink}"/>`);
const ORDER = `<div class="npl-say"><span class="npl-say__first">따뜻한${NOISE_WORD}</span><span>두 잔이요</span></div>`;
const RIDDLE = '<div class="npl-blank">발 없는 말이<span><i></i>간다</span></div>';

const GAMES = [
  { area: 'quiz', href: '#/play/quiz', name: '입모양 퀴즈', desc: ['60초 동안 입모양만 보고 맞혀요'], wide: true, pic: `<svg class="npl-onlyphone"${quizPhone.slice(4)}${QUIZ_ART(350).replace('<svg', '<svg class="npl-notphone"').replace('xMinYMax', 'xMinYMin')}` },
  { area: 'route', href: '#/play/route', name: '길 찾기', desc: ['안내를 보고', '건물을 찾아요'], pic: ROUTE },
  { area: 'twenty', href: '#/play/twenty', name: '스무고개', desc: ['물어보며', '답을 좁혀요'], pic: TWENTY },
  { area: 'hidden', href: '#/play/hidden', name: '소리 숨은그림', desc: ['소리 나는', '물건을 찾아요'], pic: HIDDEN },
  { area: 'order', href: '#/play/situation', name: '손님 응대', desc: ['시끄러운 곳에서', '주문받아요'], pic: ORDER },
  { area: 'ball', href: '#/play/ball', name: '목소리 공', desc: ['목소리로 공을 띄워 구름 사이를 지나요'], wide: true, pic: BALL },
  { area: 'riddle', href: '#/play/riddle', name: '수수께끼·속담', desc: ['빈 곳에 들어갈', '말을 찾아요'], pic: RIDDLE },
  { area: 'rank', href: '#/rank', name: '이번 주 랭킹전', desc: ['모두 소리를', '끄고 겨뤄요'], pic: RANK },
];

export const render = () => `<div class="n-page">
  ${nHead({ title: '놀이' })}
  <nav class="npl-hub" aria-label="놀이 고르기">${GAMES.map((g) => `<a class="npl-cell${g.wide ? ' is-wide' : ''}" href="${g.href}" style="grid-area:${g.area}"><span class="npl-cell__pic" aria-hidden="true">${g.pic}</span><span><span class="npl-cell__name">${esc(g.name)}</span><span class="npl-cell__desc">${g.desc.map((d) => `<span>${esc(d)} </span>`).join('')}</span></span></a>`).join('')}</nav>
</div>`;
