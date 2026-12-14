// G0 · 놀이 메뉴 (피그마 '놀이' 42:803 / 79:11296 / 42:1120, 시안 '가. 그림판')
// 여덟 칸이 같은 규칙: 위에 그림, 아래에 이름. 칸 아래 작은 눈금 = 그 놀이의 지금 단계(docs/app/curriculum-ui.md).
// 놀이 칸을 누르면 그 놀이의 단계 사다리(지금 여기 · 추천 · 시작)가 나온다: 폰·태블릿은 아래에서 올라오는 창, PC는 오른쪽 판.
// 랭킹전 칸은 단계 없이 그대로 랭킹전으로 간다(겹치지 않게).
import { nHead, esc, openPanel } from '../nd.js';
import { GAMES, gameMark, lastPick, rememberPick } from '../curriculum.js';
import { currPanel, bindCurr, gameTicks } from './curr-parts.js';
import { QUIZ_ART, SIDE_FACE, NOISE_WORD, svg } from './nd-play-art.js'; // 게임 데이터·3D 를 끌고 오지 않는 작은 그림 모듈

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

const CELLS = [
  { area: 'quiz', key: 'quiz', href: '#/play/quiz', name: '입모양 퀴즈', desc: ['60초 동안 입모양만 보고 맞혀요'], wide: true, pic: `<svg class="npl-onlyphone"${quizPhone.slice(4)}${QUIZ_ART(350).replace('<svg', '<svg class="npl-notphone"').replace('xMinYMax', 'xMinYMin')}` },
  { area: 'route', key: 'route', href: '#/play/route', name: '길 찾기', desc: ['안내를 보고', '건물을 찾아요'], pic: ROUTE },
  { area: 'twenty', key: 'twenty', href: '#/play/twenty', name: '스무고개', desc: ['물어보며', '답을 좁혀요'], pic: TWENTY },
  { area: 'hidden', key: 'hidden', href: '#/play/hidden', name: '소리 숨은그림', desc: ['소리 나는', '물건을 찾아요'], pic: HIDDEN },
  { area: 'order', key: 'order', href: '#/play/situation', name: '손님 응대', desc: ['시끄러운 곳에서', '주문받아요'], pic: ORDER },
  { area: 'ball', key: 'ball', href: '#/play/ball', name: '목소리 공', desc: ['목소리로 공을 띄워 구름 사이를 지나요'], wide: true, pic: BALL },
  { area: 'riddle', key: 'riddle', href: '#/play/riddle', name: '수수께끼·속담', desc: ['빈 곳에 들어갈', '말을 찾아요'], pic: RIDDLE },
  { area: 'rank', href: '#/rank', name: '이번 주 랭킹전', desc: ['모두 소리를', '끄고 겨뤄요'], pic: RANK },
];

const isDesk = () => window.matchMedia('(min-width: 1024px) and (orientation: landscape), (min-width: 1367px)').matches;
let pick = 'quiz';
let panel = { key: 'quiz', open: null };
const picOf = (key) => CELLS.find((c) => c.key === key)?.pic ?? '';

function cell(g) {
  if (!g.key) return `<a class="npl-cell${g.wide ? ' is-wide' : ''}" href="${g.href}" style="grid-area:${g.area}"><span class="npl-cell__pic" aria-hidden="true">${g.pic}</span><span><span class="npl-cell__name">${esc(g.name)}</span></span></a>`;
  const m = gameMark(g.key);
  const where = m && m.at ? `, 지금 ${m.at}단계` : '';
  return `<button type="button" class="npl-cell${g.wide ? ' is-wide' : ''}${g.key === pick ? ' is-picked' : ''}" data-game="${g.key}" aria-pressed="${g.key === pick}" aria-haspopup="dialog" style="grid-area:${g.area}"><span class="npl-cell__pic" aria-hidden="true">${g.pic}</span><span><span class="npl-cell__name">${esc(g.name)}</span><span class="sr-only">${esc(where)}, 단계 고르기</span>${m ? gameTicks(m.total, m.at) : ''}</span></button>`;
}

export function render() {
  pick = GAMES[lastPick('play')] ? lastPick('play') : 'quiz';
  panel = { key: pick, open: null };
  return `<div class="n-page npl-hubpage">
  ${nHead({ title: '놀이' })}
  <div class="ncu-playdesk">
    <nav class="npl-hub" aria-label="놀이 고르기">${CELLS.map(cell).join('')}</nav>
    <aside class="ncu-playside" id="ncu-playside" aria-label="고른 놀이 단계">${currPanel({ ...panel, uid: 'ncu-g' })}</aside>
  </div>
</div>`;
}

export function mount(root) {
  const side = root.querySelector('#ncu-playside');
  const drawSide = () => { side.innerHTML = currPanel({ ...panel, uid: 'ncu-g' }); };
  const offSide = bindCurr(side, { get: () => panel, set: (next) => { panel = next; drawSide(); } });
  let sheet = null;
  const openSheet = (key, from) => {
    let st = { key, open: null, gamePic: picOf(key) };
    const o = openPanel({ title: GAMES[key].name, body: `<div class="ncu-sheetbody">${currPanel({ ...st, uid: 'ncu-s' })}</div>`, width: 520, dim: true, onClose: () => { from?.focus({ preventScroll: true }); sheet = null; } });
    o.over.classList.add('ncu-sheet');
    const body = o.win.querySelector('.ncu-sheetbody');
    const off = bindCurr(body, { get: () => st, set: (next) => { st = next; body.innerHTML = currPanel({ ...st, uid: 'ncu-s' }); } });
    sheet = { close: () => { off(); o.close(); } };
  };
  const onClick = (e) => {
    const b = e.target.closest('[data-game]'); if (!b) return;
    const key = b.dataset.game;
    pick = key; rememberPick('play', key);
    root.querySelectorAll('[data-game]').forEach((x) => { const on = x.dataset.game === key; x.classList.toggle('is-picked', on); x.setAttribute('aria-pressed', String(on)); });
    if (isDesk()) { panel = { key, open: null }; drawSide(); side.querySelector('.ncu-row.is-open .ncu-row__btn')?.focus({ preventScroll: true }); }
    else openSheet(key, b);
  };
  const hub = root.querySelector('.npl-hub');
  hub.addEventListener('click', onClick);
  return () => { offSide(); hub.removeEventListener('click', onClick); sheet?.close(); };
}
