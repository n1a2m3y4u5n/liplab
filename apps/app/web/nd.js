// 립랩 새 디자인(피그마 'LipLab New') · 공통 부품
// - 부품은 '문자열을 돌려주는 함수'다. 화면의 render()에서 이어 붙여 쓴다.
// - 모양은 nd.css 의 n- 이름이 정한다. 화면 파일에서는 색·글자 크기를 직접 쓰지 않는다.
// - 고르는 칸과 켜고 끄기는 installNd()가 한 번만 눌림을 붙이고, 바뀌면 이벤트로 알려 준다.
//     고르는 칸: el.addEventListener('n-pick', (e) => e.detail.value)
//     켜고 끄기: el.addEventListener('n-switch', (e) => e.detail.on)

import { ND_ICONS } from './nd-icons.js';
import { BRAND_LOGO } from './brand-logos.js';
import { reducedMotion } from './motion.js';
import { keyOf } from './tts-play.js';
import { doka } from './mascot.js';
// 진짜 소리 모양(313KB)은 시작 묶음에 넣지 않고 따로 받는다. 오는 동안(보통 로딩 화면 사이)은 옛 방식으로 그린다
let SHAPES = {};
export const shapesReady = import('./data/listen-shapes.json', { with: { type: 'json' } }).then((m) => { SHAPES = m.default; }).catch(() => {});

/* ───────── 기본 도구 ───────── */
export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
export const at = (o = {}) => Object.entries(o)
  .filter(([, v]) => v !== undefined && v !== null && v !== false)
  .map(([k, v]) => (v === true ? ` ${k}` : ` ${k}="${esc(v)}"`)).join('');

/** 아이콘. 이름은 nd-icons.js 참고 (today practice play cards records start stop listen talk alert more lips check again gear mic close back …) */
export function nIcon(name, { size, cls = '' } = {}) {
  return `<svg class="n-ico${cls ? ` ${cls}` : ''}" viewBox="0 0 24 24" fill="none" aria-hidden="true"${size ? ` style="width:${size}px;height:${size}px"` : ''}>${ND_ICONS[name] ?? ''}</svg>`;
}

/* ───────── 단추 ───────── */
/** kind: 'main' 파란 단추 | 'plain' 연한 단추 | 'white' 카드 위 흰 단추 | 'text' 바탕 없는 글자 단추 | 'recording' 녹음 중 */
export function nButton({ label, kind = 'plain', icon = '', iconEnd = '', href, id, block = false, disabled = false, type = 'button', cls = '', attrs = {} }) {
  const c = `n-btn${kind === 'plain' ? '' : ` is-${kind}`}${block ? ' is-block' : ''}${cls ? ` ${cls}` : ''}`;
  const inner = `${icon ? nIcon(icon) : ''}<span>${esc(label)}</span>${iconEnd ? nIcon(iconEnd) : ''}`;
  if (href && !disabled) return `<a class="${c}"${at({ href, id, ...attrs })}>${inner}</a>`;
  return `<button type="${type}" class="${c}"${at({ id, disabled, ...attrs })}>${inner}</button>`;
}
/** 뒤로: 실제로 온 화면으로 돌아간다(nav-back.js). href 는 기억이 없을 때 갈 곳 */
export const nBack = ({ href = '#/today', label = '뒤로', id } = {}) => `<a class="n-sq"${at({ href, id, 'aria-label': label, 'data-nav-back': true })}>${nIcon('back')}</a>`;
/** 그만하기(X). 물어보는 창을 먼저 띄우려면 href 없이 id 만 준다 */
export const nQuit = ({ href, label = '그만하기', id } = {}) => (href
  ? `<a class="n-sq is-quit"${at({ href, id, 'aria-label': label, 'data-nav-back': true })}>${nIcon('close')}</a>`
  : `<button type="button" class="n-sq is-quit"${at({ id, 'aria-label': label })}>${nIcon('close')}</button>`);
/** 둥근 듣기 단추. 들려주는 동안 el.classList.add('is-playing') 이면 멈추기 그림이 된다 */
export const nRound = ({ id, label = '듣기', icon = 'start', stop = 'stop', kind = '', attrs = {} } = {}) => `<button type="button" class="n-round${kind ? ` is-${kind}` : ''}"${at({ id, 'aria-label': label, ...attrs })}>${nIcon(icon, { cls: 'n-round__go' })}${nIcon(stop, { cls: 'n-round__stop' })}</button>`;
/** 듣기·보기 설정 단추(톱니바퀴) */
export const nGear = ({ id, label = '듣기 설정' } = {}) => `<button type="button" class="n-gear"${at({ id, 'aria-label': label, 'aria-expanded': 'false', 'aria-haspopup': 'dialog' })}>${nIcon('gear')}</button>`;

/* ───────── 위쪽 ───────── */
export const PHOTO_SVG = '<svg viewBox="0 0 36 36" fill="none" aria-hidden="true"><rect width="36" height="36" rx="18" fill="var(--n-line)"/><path d="M18 20.2C21.4242 20.2 24.2 17.4242 24.2 14C24.2 10.5758 21.4242 7.8 18 7.8C14.5758 7.8 11.8 10.5758 11.8 14C11.8 17.4242 14.5758 20.2 18 20.2Z" fill="var(--n-ink-sub)"/><path d="M5.5 36C5.5 28.2 11 23.2 18 23.2C25 23.2 30.5 28.2 30.5 36H5.5Z" fill="var(--n-ink-sub)"/></svg>';
export const nPhoto = (cls = '') => `<span class="n-photo${cls ? ` ${cls}` : ''}" data-n-photo>${PHOTO_SVG}</span>`;
const LOGIN_KO = { kakao: '카카오', naver: '네이버', google: '구글' };
/** 어떤 회사 계정으로 로그인했는지 사진 오른쪽 아래의 작은 공식 로고. 이메일 계정·모를 때는 비운다 */
export const nLoginMark = (provider) => (BRAND_LOGO[provider] ? `<span class="n-login-mark is-${provider}" role="img" aria-label="${LOGIN_KO[provider]}로 로그인">${BRAND_LOGO[provider]}</span>` : '');
/** 내 사진 + 로그인 표. 표 자리는 setShellUser 가 채운다 */
/** 사진에는 회사 표를 붙이지 않는다(작은 로고만 덩그러니 있어 허술해 보였다). 로그인 회사는 계정 화면에 로고+글로 보인다 */
export const nMePhoto = (cls = '', provider = '') => `<span class="n-me-photo">${nPhoto(cls)}</span>`; // eslint-disable-line no-unused-vars
/** 회사 공식 로고를 그 회사 바탕색 칸에 담은 것(카카오 노랑·네이버 초록·구글 흰 바탕+회색 테두리). 장식이라 읽지 않는다 */
export const nBrandChip = (provider, cls = '') => (BRAND_LOGO[provider] ? `<span class="n-brand-chip is-${provider}${cls ? ` ${cls}` : ''}" aria-hidden="true">${BRAND_LOGO[provider]}</span>` : '');
export const loginName = (provider) => LOGIN_KO[provider] || '';
/** 세션에서 로그인한 회사(연결된 첫 소셜). 없으면 '' */
export const loginProvider = (snap) => (snap?.authenticated && snap.user?.providers?.[0]) || '';

/** 제목 줄. back 을 주면 왼쪽에 뒤로, me 를 켜면 오른쪽에 프로필 사진(휴대폰·태블릿만) */
export function nHead({ title, back = '', side = '', me = false, id } = {}) {
  return `<header class="n-head">${back ? nBack({ href: back }) : ''}<h1 class="n-head__title n-t-title"${at({ id })}>${esc(title)}</h1>${side ? `<div class="n-head__side">${side}</div>` : ''}${me ? `<a class="n-head__me" href="#/settings" aria-label="프로필">${nPhoto()}</a>` : ''}</header>`;
}
/** 진행 막대와 '3 / 10' */
export function nProgress({ value = 0, max = 10, id, label = '진행' } = {}) {
  return `<div class="n-progress" role="progressbar"${at({ id, 'aria-label': label, 'aria-valuemin': 0, 'aria-valuemax': max, 'aria-valuenow': value })}><span class="n-progress__bar" style="--p:${max ? value / max : 0}"><i></i></span><span class="n-progress__num">${value} / ${max}</span></div>`;
}
export function setNProgress(el, value, max) {
  if (!el) return;
  el.setAttribute('aria-valuenow', value); el.setAttribute('aria-valuemax', max);
  el.querySelector('.n-progress__bar')?.style.setProperty('--p', max ? value / max : 0);
  const n = el.querySelector('.n-progress__num'); if (n) n.textContent = `${value} / ${max}`;
}
/** 시간 줄: 지금 시간 — 줄 — 전체 시간 */
/** 시간 글: 1분이 안 되면 '0:01' 대신 '1초'(페르소나 평가: 0:01 뜻을 모름). 숫자(초)나 'm:ss' 글을 받는다 */
export const timeText = (v) => { const sec = typeof v === 'number' ? Math.max(0, Math.round(v)) : /^0:(\d\d)$/.test(String(v)) ? Number(String(v).slice(2)) : null; return sec === null ? String(v) : sec < 60 ? `${sec}초` : clock(sec); };
/** 재생 길이 글자: 1초 미만은 소수 한 자리('0.6초'), 그 위는 timeText */
export const lenText = (v) => (typeof v === 'number' && v > 0 && v < 0.95 ? `${Math.max(0.1, Math.round(v * 10) / 10)}초` : timeText(v));
/** 재생 막대: 왼쪽은 늘 '0초'(시작), 오른쪽은 길이(12-15). now 는 예전 호출과 맞추려고 받기만 한다 */
export const nTime = ({ now = '0:00', total = '0:00', p = 0, id } = {}) => `<div class="n-time"${at({ id })}><span data-now>0초</span><span class="n-time__bar" style="--p:${p}"><i></i></span><span data-total>${esc(lenText(total))}</span></div>`;
export const clock = (sec) => { const s = Math.max(0, Math.round(sec || 0)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
export function setNTime(el, { now, total, p }) {
  if (!el) return;
  if (total !== undefined) el.querySelector('[data-total]').textContent = lenText(total); // 왼쪽 '0초'는 그대로 둔다
  if (p !== undefined) el.querySelector('.n-time__bar').style.setProperty('--p', Math.max(0, Math.min(1, p)));
}

/* ───────── 답 칸 ───────── */
/** size: 'practice'(한 글자 문제) | 'title'(낱말) | 'card' | 'body' */
export function nAnswer({ label, value, size = 'title', id, attrs = {} }) {
  return `<button type="button" class="n-answer"${at({ id, 'data-answer': value ?? label, ...attrs })}><span class="n-answer__text n-t-${size}">${esc(label)}</span></button>`;
}
const RESULT = { right: ['맞았어요', 'check'], wrong: ['틀렸어요', 'close'], reveal: ['정답이에요', 'check'] };
export const nResult = (state, text) => `<span class="n-result is-${state}"><span class="n-result__mark">${nIcon(RESULT[state][1])}</span>${esc(text ?? RESULT[state][0])}</span>`;
/** 답 칸에 결과 표시. state: 'right' 맞음 | 'wrong' 고른 것이 틀림 | 'reveal' 정답 알려 주기 | '' 지우기 */
export function markAnswer(el, state, text) {
  if (!el) return;
  el.classList.remove('is-picked', 'is-right', 'is-wrong', 'is-reveal');
  el.querySelector('.n-result')?.remove();
  el.querySelector(':scope > .n-ans-fx')?.remove();
  if (!state) return;
  el.classList.add(`is-${state}`);
  if (el.classList.contains('n-answer')) el.insertAdjacentHTML('afterbegin', answerFx(state)); // 지도 건물 같은 다른 칸은 테두리만
  el.insertAdjacentHTML('beforeend', nResult(state, text));
}
/* ───────── 독화 피드백: 틀린 문항 직후 한 줄 · 끝 결과의 틀린 목록과 헷갈린 짝 ───────── */
/** 틀린 직후 '정답 X · 내 답 Y' 한 줄 + 다시 보기 단추(얼굴을 처음부터 한 번 더). 처음엔 숨겨 두고 showMiss 로 보인다 */
export const nMiss = ({ id = 'n-miss' } = {}) => `<div class="n-miss" id="${esc(id)}" hidden><p class="n-miss__t n-t-body-b"></p>${nButton({ label: '다시 보기', kind: 'white', cls: 'n-miss__again', attrs: { 'data-miss-again': '' } })}</div>`;
export function showMiss(el, answer, picked) {
  if (!el) return;
  const t = el.querySelector('.n-miss__t'); if (t) t.textContent = picked ? `정답 ${answer} · 내 답 ${picked}` : `정답 ${answer}`;
  el.hidden = false;
}
export const hideMiss = (el) => { if (el) el.hidden = true; };
export const MISS_MAX = 5;
/** 틀린 것들 [{answer, picked}] → 헷갈린 짝이 몇 번이었는지 [{a, b, n, both}], 많은 순(같으면 먼저 틀린 순).
    우유를 오이로, 오이를 우유로 고른 것은 같은 짝으로 센다(both: 두 방향 다 있었음 → '우유 ↔ 오이') */
export function missTally(wrongs) {
  const m = new Map();
  (wrongs || []).forEach((w) => {
    if (!w || !w.answer || !w.picked || w.picked === w.answer) return;
    const k = [w.answer, w.picked].sort().join('\u0000'); const cur = m.get(k);
    if (cur) { cur.n += 1; if (cur.a !== w.answer) cur.both = true; } else m.set(k, { a: w.answer, b: w.picked, n: 1, both: false });
  });
  return [...m.values()].map((v, i) => ({ v, i })).sort((x, y) => y.v.n - x.v.n || x.i - y.i).map(({ v }) => v);
}
const missPlay = (label, data) => `<button type="button" class="n-playbtn" aria-label="${esc(label)}" ${data}>${nIcon('start', { cls: 'n-round__go' })}${nIcon('stop', { cls: 'n-round__stop' })}</button>`;
/** 틀린 문항 목록(최대 max 줄 + 나머지 n개). 낱말(6글자까지)은 입 모양 비교 화면으로, 문장은 data-miss 단추(화면이 소리로 짝지어 들려준다) */
export function nMissRows(misses, { max = MISS_MAX } = {}) {
  const list = misses || []; const rest = list.length - max;
  const rows = list.slice(0, max).map((m, i) => {
    const long = m.answer.length > 6 || m.picked.length > 6;
    const act = long ? missPlay(`정답 ${m.answer}, 내 답 ${m.picked} 비교해 듣기`, `data-miss="${i}"`)
      : `<a class="n-playbtn" href="#/practice/lipread/compare?a=${encodeURIComponent(m.answer)}&b=${encodeURIComponent(m.picked)}" aria-label="${esc(`정답 ${m.answer}, 내 답 ${m.picked} 입 모양 다시 보기`)}">${nIcon('start')}</a>`;
    return `<li class="n-playline nmiss-row"><span class="nmiss-row__t n-t-card${long ? ' is-long' : ''}"><span>정답 ${esc(m.answer)}</span><span class="nmiss-row__dot" aria-hidden="true"> · </span><span>내 답 ${esc(m.picked)}</span></span>${act}</li>`;
  }).join('');
  return `<ul class="nfin-list nmiss-list">${rows}</ul>${rest > 0 ? `<p class="nmiss-rest n-t-sub n-c-sub">나머지 ${rest}개</p>` : ''}`;
}
/** 헷갈린 짝 요약: 밥 → 맘 2번 (최대 max 줄 + 나머지 n개) */
export function nMissTally(tally, { max = MISS_MAX, title = '헷갈린 짝' } = {}) {
  const list = tally || []; if (!list.length) return '';
  const rest = list.length - max;
  return `<h2 class="n-t-card nmiss-h">${esc(title)}</h2><ul class="nmiss-tally">${list.slice(0, max).map((t) => `<li class="n-t-body-b">${esc(t.a)} ${t.both ? '↔' : '→'} ${esc(t.b)} <span class="n-num">${t.n}번</span></li>`).join('')}</ul>${rest > 0 ? `<p class="nmiss-rest n-t-sub n-c-sub">나머지 ${rest}개</p>` : ''}`;
}
/** 답을 고른 뒤 다음 문제로 (2026-12-15 페르소나 평가: 1.1초라 정답을 놓침)
 *  맞으면 RIGHT_HOLD_MS(1.6초) 보여 주고 저절로 넘어간다.
 *  틀리면 정답을 보여 준 채 멈추고, 재생 줄 자리에 바뀌어 나오는 '다음 문제' 단추·빈 곳 누르기·Enter 로 넘어간다(답 칸을 덮지 않음).
 *  (다시 듣기·설정 같은 다른 단추는 그대로 쓸 수 있다.) 뜨는 단추는 겹쳐 떠서 화면 배치가 흔들리지 않는다.
 *  돌려주는 함수: 기다림 취소(화면을 나가거나 다른 길로 넘어갈 때) */
export const RIGHT_HOLD_MS = 1600;
export function afterAnswer({ ok, host, next, label = '다음 문제', rightMs = RIGHT_HOLD_MS }) {
  let done = false; let t = 0; let btn = null; let row = null;
  const off = () => {
    done = true; clearTimeout(t);
    document.removeEventListener('click', onTap, true); document.removeEventListener('keydown', onKey, true);
    btn?.remove(); host?.classList.remove('n-next-host'); row?.classList.remove('is-next');
  };
  const go = () => { if (done) return; off(); next(); };
  const onTap = (e) => {
    if (e.target === btn || btn?.contains(e.target)) { e.preventDefault(); go(); return; }
    if (document.querySelector('#overlay-root .n-over, #overlay-root .scrim')) return;
    const hit = e.target.closest?.('a, button, input, select, textarea, label, summary, [role="button"], [role="switch"], [role="slider"], [contenteditable]');
    if (hit && !hit.classList.contains('n-answer')) return; // 다시 듣기 등 다른 단추는 원래 일을 한다
    go();
  };
  const onKey = (e) => { if (e.key === 'Enter' && !e.target.closest?.('a, input, textarea, select') && !(e.target.closest?.('button') && e.target !== btn)) { e.preventDefault(); e.stopPropagation(); go(); } };
  if (ok) { t = setTimeout(go, rightMs); return off; }
  // '다음 문제'는 답 칸을 덮지 않게 재생 줄(.n-playrow, 재생·설정 단추) 자리에 놓는다: 줄 높이는 그대로, 재생·설정만 잠시 숨긴다(흔들림 0).
  // 재생 줄이 없는 화면은 높이를 미리 잡아 둔 빈 줄(.n-next-slot)에
  const scope = host?.closest('.n-screen, main, [data-screen]') || document;
  row = scope.querySelector('.n-playrow') || scope.querySelector('.n-next-slot');
  if (row) {
    row.classList.add('is-next');
    row.insertAdjacentHTML('beforeend', `<button type="button" class="n-btn is-main n-next n-next--row" data-track="next-after-wrong"><span>${esc(label)}</span></button>`);
    btn = row.lastElementChild;
  } else if (host) {
    host.classList.add('n-next-host');
    host.insertAdjacentHTML('beforeend', `<button type="button" class="n-btn is-main n-next" data-track="next-after-wrong"><span>${esc(label)}</span></button>`);
    btn = host.lastElementChild;
  }
  setTimeout(() => {
    if (done) return;
    document.addEventListener('click', onTap, true); document.addEventListener('keydown', onKey, true);
    try { btn?.focus({ preventScroll: true }); } catch { /* 계속 */ }
  }, 0);
  return off;
}
/* 답 칸 파도: 맞음은 초록 파도 + O, 틀림은 빨간 파도 + X(두 획), 정답 다시 보여 주기는 면 + O 만.
   움직임은 motion.css 4절. 파도는 미리 만든 물결을 옆으로 흘리고, 칸 모양으로 잘린다 */
const FX_BUBBLES = [[16, 90, 12], [34, 220, 8], [60, 140, 14], [80, 270, 10], [48, 330, 9]];
function answerFx(state) {
  const sea = state === 'reveal' ? '' : `<span class="n-ans-fx__sea"><svg class="n-ans-fx__wave" viewBox="0 0 200 16" preserveAspectRatio="none"><path d="M0 8C12.5 2 12.5 2 25 8S37.5 14 50 8 62.5 2 75 8 87.5 14 100 8 112.5 2 125 8 137.5 14 150 8 162.5 2 175 8 187.5 14 200 8V16H0Z"/></svg></span>${FX_BUBBLES.map(([x, d, z]) => `<i class="n-ans-fx__b" style="--x:${x}%;--d:${d}ms;--z:${z}px"></i>`).join('')}`;
  const id = `pm${++pencilId}`;
  const tilt = (Math.random() * 10 - 5).toFixed(1); // 칠 때마다 조금씩 다르게 기운다
  const parts = (state === 'wrong' ? PENCIL_X : PENCIL_O).map((p, i) => `<mask id="${id}-${i}" maskUnits="userSpaceOnUse" x="0" y="0" width="100" height="100"><path d="${p.line}" pathLength="1" stroke-width="${p.reach}" style="--d:${p.delay}ms;--t:${p.dur}ms"/></mask><path class="n-ans-fx__lead" d="${p.shape}" mask="url(#${id}-${i})"/>`).join('');
  return `<span class="n-ans-fx is-${state}" aria-hidden="true">${sea}<svg class="n-ans-fx__mark" viewBox="0 0 100 100"><g transform="rotate(${tilt} 50 50)">${parts}</g></svg></span>`;
}

/* 색연필 O·X: 손으로 그은 중심선과 필압(굵기)을 한 번만 계산해 '굵기가 변하는 획 모양'으로 만든다.
   그리는 순서는 획마다 mask 안의 선을 stroke-dashoffset 으로 드러내고, 결(종이 알갱이)은 motion.css 의 작은 무늬 그림을 mask 로 씌운다 */
let pencilId = 0;
const sstep = (a, b, t) => { const x = Math.min(1, Math.max(0, (t - a) / (b - a))); return x * x * (3 - 2 * x); };
function pencilStroke(at, width, t0, t1, { capA = true, capB = true, delay, dur, n = 44, seed = 1 }) {
  let r = seed; const rnd = () => ((r = (r * 16807) % 2147483647) / 2147483647);
  const c = [], w = [];
  for (let i = 0; i <= n; i++) { const t = t0 + ((t1 - t0) * i) / n; c.push(at(t)); w.push(width(t) * (0.92 + 0.16 * rnd())); }
  const L = [], R = [], f = (v) => v.toFixed(1);
  c.forEach(([x, y], i) => {
    const [ax, ay] = c[Math.max(0, i - 1)], [bx, by] = c[Math.min(n, i + 1)];
    const dx = bx - ax, dy = by - ay, k = Math.hypot(dx, dy) || 1, h = (w[Math.max(0, i - 1)] + w[i] * 2 + w[Math.min(n, i + 1)]) / 8;
    L.push([x - (dy / k) * h, y + (dx / k) * h]); R.push([x + (dy / k) * h, y - (dx / k) * h]);
  });
  const cap = (p, q) => `A${f(Math.hypot(p[0] - q[0], p[1] - q[1]) / 2)} ${f(Math.hypot(p[0] - q[0], p[1] - q[1]) / 2)} 0 0 1 ${f(q[0])} ${f(q[1])}`;
  const shape = `M${L.map((p) => `${f(p[0])} ${f(p[1])}`).join('L')}${capB ? cap(L[n], R[n]) : `L${f(R[n][0])} ${f(R[n][1])}`}L${R.reverse().map((p) => `${f(p[0])} ${f(p[1])}`).join('L')}${capA ? cap(R[n], L[0]) : ''}Z`;
  return { shape, line: `M${c.map((p) => `${f(p[0])} ${f(p[1])}`).join('L')}`, reach: f(Math.max(...w) + 3), delay, dur };
}
// O: 왼쪽 위에서 시작해 반시계로 한 바퀴 조금 넘게(1.1바퀴), 살짝 찌그러진 타원, 끝은 시작보다 안쪽으로 들어와 겹친다. 0.45초 한 획
const O_AT = (t) => { const th = (-115 - 396 * t) * (Math.PI / 180), k = 1 + 0.035 * Math.sin(2 * th + 1) - 0.06 * t, tl = -0.2; const x = 36 * k * Math.cos(th), y = 31 * k * Math.sin(th); return [50 + x * Math.cos(tl) - y * Math.sin(tl), 51 + x * Math.sin(tl) + y * Math.cos(tl)]; };
const O_W = (t) => 7.5 * (0.4 + 0.6 * sstep(0, 0.12, t)) * (1 - 0.6 * sstep(0.82, 1, t)) * (0.9 + 0.1 * Math.sin(9 * t));
const PENCIL_O = [pencilStroke(O_AT, O_W, 0, 0.855, { capB: false, delay: 80, dur: 378, seed: 3 }), pencilStroke(O_AT, O_W, 0.84, 1, { capA: false, delay: 458, dur: 72, n: 10, seed: 5 })];
// X: 약간 휜 두 획. 첫 획은 눌러 시작해 끝이 가늘게 빠지고, 둘째 획은 가볍게 시작해 끝이 뭉툭하다. 0.2초씩
const quad = (a, m, b) => (t) => [(1 - t) ** 2 * a[0] + 2 * (1 - t) * t * m[0] + t * t * b[0], (1 - t) ** 2 * a[1] + 2 * (1 - t) * t * m[1] + t * t * b[1]];
const PENCIL_X = [
  pencilStroke(quad([27, 26], [46, 56], [75, 75]), (t) => 8 * (0.55 + 0.45 * sstep(0, 0.15, t)) * (1 - 0.7 * sstep(0.7, 1, t)), 0, 1, { delay: 80, dur: 200, n: 24, seed: 7 }),
  pencilStroke(quad([73, 25], [54, 53], [27, 76]), (t) => 6.5 * (0.35 + 0.65 * sstep(0, 0.25, t)) * (1 - 0.2 * sstep(0.9, 1, t)), 0, 1, { delay: 310, dur: 200, n: 24, seed: 9 }),
];

/* ───────── 고르기 · 켜고 끄기 · 목록 · 입력 ───────── */
export function nPick({ options, value, label, id, cls = '' }) {
  return `<div class="n-pick${cls ? ` ${cls}` : ''}" role="group" data-n-pick${at({ id, 'aria-label': label })}>${options.map((o) => {
    const v = typeof o === 'string' ? o : o.value; const l = typeof o === 'string' ? o : o.label;
    return `<button type="button" class="n-pick__opt" data-value="${esc(v)}" aria-pressed="${String(v) === String(value)}">${esc(l)}</button>`;
  }).join('')}</div>`;
}
export const nSwitch = ({ on = false, label, id, attrs = {} }) => `<button type="button" class="n-switch" role="switch" data-n-switch${at({ id, 'aria-checked': String(!!on), 'aria-label': label, ...attrs })}></button>`;
export const nSwitchRow = ({ label, on, id, icon = '', attrs = {} }) => `<div class="n-switchrow">${icon ? nIcon(icon) : ''}<span class="n-switchrow__name">${esc(label)}</span>${nSwitch({ on, label, id, attrs })}</div>`;
export function nRow({ icon = '', label, note = '', href, id, more = true, attrs = {} }) {
  const tag = href ? 'a' : 'button';
  return `<${tag} class="n-row"${at({ href, id, type: href ? undefined : 'button', ...attrs })}>${icon ? nIcon(icon) : ''}<span class="n-row__name">${esc(label)}</span>${note ? `<span class="n-row__note">${esc(note)}</span>` : ''}${more ? nIcon('more', { cls: 'n-row__more' }) : ''}</${tag}>`;
}
export function nField({ label, id, type = 'text', value = '', placeholder = '', help = '', error = false, attrs = {} }) {
  const hid = help ? `${id}-help` : undefined;
  return `<div class="n-field${error ? ' is-error' : ''}"><label class="n-field__label" for="${esc(id)}">${esc(label)}</label><input class="n-input"${at({ id, type, value, placeholder, 'aria-describedby': hid, 'aria-invalid': error ? 'true' : undefined, ...attrs })}/>${help ? `<p class="n-field__help" id="${hid}">${error ? nIcon('alert') : ''}<span>${esc(help)}</span></p>` : ''}</div>`;
}

/* ───────── 이번 주 · 소리 지도 선명도 ───────── */
/** days: USER.week. 지난 날에 안 했으면 X, 오늘은 파란 테두리, 앞으로 올 날은 빈 동그라미.
 *  d.before(시작하기 전 날, 가입 전)는 X 없이 빈 동그라미 */
export function nWeek(days) {
  const now = days.findIndex((d) => d.today || d.state === 'today');
  return `<div class="n-week" role="list" aria-label="이번 주 연습">${days.map((d, i) => {
    const done = d.state === 'done';
    const missed = !done && !d.before && now >= 0 && i < now;
    const say = done ? '했어요' : missed ? '못 했어요' : i === now ? '오늘' : d.before ? '시작 전' : '아직이에요';
    return `<div class="n-day${done ? ' is-done' : ''}${missed ? ' is-missed' : ''}${!done && d.before ? ' is-before' : ''}${i === now ? ' is-today' : ''}" role="listitem" aria-label="${esc(d.label)}요일 ${say}"><span aria-hidden="true">${esc(d.label)}</span><span class="n-day__mark" aria-hidden="true">${done ? nIcon('check') : missed ? nIcon('close') : ''}</span></div>`;
  }).join('')}</div>`;
}
export const nGauge = (on, total = 20) => `<div class="n-gauge" role="img" aria-label="소리 ${total}개 중 ${on}개">${Array.from({ length: total }, (_, i) => `<i${i < on ? ' class="is-on"' : ''}></i>`).join('')}</div>`;

/* ───────── 소리 물결 ─────────
   글자에서 첫소리와 모음을 읽어 모양을 만든다. 가로 0~1, 세로 -1~1 의 점.
   ㅅ·ㅎ: 잘게 길게 새는 소리 / ㅈ·ㅊ: 잠깐 멈췄다 터지며 새는 소리 / ㄱ·ㄷ·ㅂ: 짧게 터짐 / ㅁ·ㄴ·ㄹ: 부드럽게 울림 */
const CHO = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';
const JUNG = 'ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ';
export function splitSyllable(ch) {
  const c = String(ch || '').charCodeAt(0) - 0xac00;
  if (Number.isNaN(c) || c < 0 || c > 11171) return { cho: '', jung: '' };
  return { cho: CHO[Math.floor(c / 588)], jung: JUNG[Math.floor((c % 588) / 28)] };
}
const KIND = { ㅅ: 's', ㅆ: 's', ㅎ: 's', ㅈ: 'j', ㅉ: 'j', ㅊ: 'j', ㄱ: 'k', ㄲ: 'k', ㄷ: 'k', ㄸ: 'k', ㅂ: 'k', ㅃ: 'k', ㅋ: 'k', ㅌ: 'k', ㅍ: 'k', ㄴ: 'n', ㅁ: 'n', ㄹ: 'n' };
const SPLIT = { s: 0.43, j: 0.3, k: 0.2, n: 0.28 };
const VOWEL_TURNS = { ㅏ: 11, ㅓ: 10, ㅗ: 10.5, ㅜ: 8.5, ㅡ: 9.5, ㅣ: 14, ㅐ: 12, ㅔ: 12.5 };
function onsetY(kind, t, dense = 1) { // t 0~1
  if (kind === 's') return 0.24 * Math.sin(t * Math.PI * 2 * 8 * dense) * (0.82 + 0.18 * Math.sin(t * 9)) * Math.min(1, t * 12, 1);
  if (kind === 'j') { if (t < 0.4) return 0.02 * Math.sin(t * 60); const u = (t - 0.4) / 0.6; return 0.62 * Math.sin(u * Math.PI * 2 * 2.9) * Math.exp(-u * 2.1); }
  if (kind === 'k') { if (t < 0.55) return 0; const u = (t - 0.55) / 0.45; return 0.7 * Math.sin(u * Math.PI * 2 * 2) * Math.exp(-u * 1.8); }
  return 0.3 * Math.sin(t * Math.PI * 2 * 4) * Math.min(1, t * 5);
}
function vowelY(jung, t) {
  const turns = VOWEL_TURNS[jung] ?? 10.5;
  const rise = Math.min(1, t * 5.5);
  const fall = t < 0.34 ? 1 : Math.pow(Math.max(0, 1 - (t - 0.34) / 0.66), 1.25);
  return 0.92 * rise * fall * Math.sin(t * Math.PI * 2 * turns + 0.2) * (0.94 + 0.06 * Math.sin(t * 21));
}
/** 한 글자의 물결 점. {split, onset:[[x,y]], vowel:[[x,y]], cho, jung} */
export function soundShape(syl, n = 420, dense = 1) { // dense: 크게 볼 때 첫소리를 더 잘게
  const { cho, jung } = splitSyllable(syl);
  const kind = KIND[cho];
  const real = SHAPES[keyOf(syl)]; // 진짜 소리 크기(data/listen-shapes.json). 없으면 아래 옛 방식
  if (real?.p?.length) {
    const cyc = Math.max(4, Math.round(real.d * 11)); const sp = kind && real.s ? real.s : 0;
    const gain = Math.max(...real.p) - Math.min(...real.p) < 0.3 ? 0.08 : 0.92; // 고르게 깔린 소리(조용한 방)는 거의 납작하게
    const onset = []; const vowel = [];
    for (let i = 0; i <= n; i += 1) {
      const x = i / n; const f = x * (real.p.length - 1); const a = Math.floor(f);
      const amp = real.p[a] + (real.p[Math.min(real.p.length - 1, a + 1)] - real.p[a]) * (f - a);
      const pt = [x, gain * amp * Math.sin(x * Math.PI * 2 * cyc)];
      if (x < sp) onset.push(pt); else vowel.push(pt);
    }
    if (onset.length) onset.push(vowel[0]);
    return { split: sp, onset, vowel, cho: sp ? cho : '', jung };
  }
  const split = kind ? SPLIT[kind] : 0;
  const onset = []; const vowel = [];
  for (let i = 0; i <= n; i += 1) {
    const x = i / n;
    if (x < split) onset.push([x, onsetY(kind, x / split, dense)]);
    else vowel.push([x, vowelY(jung, (x - split) / (1 - split))]);
  }
  if (onset.length) onset.push(vowel[0]);
  return { split, onset, vowel, cho: kind ? cho : '', jung };
}
/** 낱말·문장의 물결 점(글자마다 한 덩어리). seed 글자라 같은 말은 늘 같은 모양 */
export function speechShape(text, n = 520) {
  const s = [...String(text || '').replace(/[^가-힣\s]/g, '')];
  const chars = s.length ? s : ['아'];
  const pts = [];
  for (let i = 0; i <= n; i += 1) {
    const x = i / n; const k = Math.min(chars.length - 1, Math.floor(x * chars.length));
    const u = x * chars.length - k; const ch = chars[k];
    if (ch === ' ') { pts.push([x, 0]); continue; }
    const code = ch.charCodeAt(0);
    const amp = 0.45 + ((code * 7919) % 100) / 200;
    const turns = 3 + ((code * 31) % 3);
    pts.push([x, amp * Math.sin(Math.PI * Math.min(1, u * 1.04)) * Math.sin(u * Math.PI * 2 * turns)]);
  }
  return pts;
}
/** 점 → svg 길. 세로 -1~1 을 h 안에 pad 만큼 띄워 넣는다 */
export function wavePath(pts, w, h, pad = 4) {
  const mid = h / 2; const amp = h / 2 - pad;
  return pts.map(([x, y], i) => `${i ? 'L' : 'M'}${(x * w).toFixed(1)} ${(mid - y * amp).toFixed(1)}`).join('');
}
/** 물결 바깥 면(연한 파랑). 점마다 둘레 크기를 부드럽게 이어 닫힌 길로 만든다 */
export function waveBody(pts, w, h, pad = 4, grow = 0.06) {
  const mid = h / 2; const amp = h / 2 - pad; const win = Math.max(4, Math.round(pts.length / 26));
  const env = pts.map((_, i) => { let m = 0; for (let k = Math.max(0, i - win); k <= Math.min(pts.length - 1, i + win); k += 1) m = Math.max(m, Math.abs(pts[k][1])); return m; });
  const soft = env.map((_, i) => { let s = 0; let c = 0; for (let k = Math.max(0, i - win); k <= Math.min(env.length - 1, i + win); k += 1) { s += env[k]; c += 1; } return Math.min(1, s / c + grow); });
  const top = pts.map(([x], i) => `${i ? 'L' : 'M'}${(x * w).toFixed(1)} ${(mid - soft[i] * amp).toFixed(1)}`).join('');
  const bot = [...pts].reverse().map(([x], i) => `L${(x * w).toFixed(1)} ${(mid + soft[pts.length - 1 - i] * amp).toFixed(1)}`).join('');
  return `${top}${bot}Z`;
}
/** 첫소리를 색으로 보여 주는 물결 (오늘 · 소리 지도 · 복습). tone: 'blue' | 'point'. names 를 켜면 아래에 ㅅ · ㅗ */
export function nSoundWave({ syl, tone = 'blue', names = false, thin = false, cls = '', label } = {}) {
  const W = 413; const H = 97; const s = soundShape(syl);
  const col = tone === 'point' ? 'var(--n-point)' : 'var(--n-blue)';
  return `<div class="n-wave n-wave--sound${thin ? ' is-thin' : ''}${cls ? ` ${cls}` : ''}" role="img" aria-label="${esc(label ?? `${syl} 소리 모양`)}"><svg viewBox="0 0 ${W} ${H}"><path class="n-wave__vowel" d="${wavePath(s.vowel, W, H)}" style="stroke:var(--n-ink)"/>${s.onset.length ? `<path class="n-wave__onset" d="${wavePath(s.onset, W, H)}" style="stroke:${col}"/>` : ''}</svg>${names ? `<div class="n-wave__names" aria-hidden="true">${s.cho ? `<span style="left:${(s.split * 50).toFixed(1)}%">${s.cho}</span>` : '<span></span>'}<span style="left:${((1 + s.split) * 50).toFixed(1)}%">${s.jung}</span></div>` : ''}</div>`;
}

/* ───────── 얼굴 자리 ───────── */
/** 3D 얼굴이 없을 때 보이는 빈 얼굴 */
export const nFaceBlank = (cls = '') => `<div class="n-face${cls ? ` ${cls}` : ''}" aria-hidden="true"><svg viewBox="0 0 366 480" fill="var(--n-line)"><path d="M183 0C254 0 311 58 311 142C311 232 262 326 242 326V366C242 384 256 390 276 396C330 412 366 440 366 480H0C0 440 36 412 90 396C110 390 124 384 124 366V326C104 326 55 232 55 142C55 58 112 0 183 0Z"/></svg></div>`;

/* ───────── 떠 있는 창 ───────── */
function trap(win, close) {
  return (e) => {
    if (e.key === 'Escape') { e.stopPropagation(); close(); return; }
    if (e.key !== 'Tab') return;
    const f = [...win.querySelectorAll('a[href],button:not(:disabled),input,textarea,select,[tabindex="0"]')].filter((x) => x.offsetParent !== null);
    if (!f.length) { e.preventDefault(); return; }
    const first = f[0]; const last = f[f.length - 1];
    if (e.shiftKey && (document.activeElement === first || document.activeElement === win)) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  };
}
function openOver(html, { cls, onClose, closeOnBack = true }) {
  const root = document.getElementById('overlay-root') ?? document.body;
  const over = document.createElement('div');
  over.className = `n-over ${cls}`;
  over.innerHTML = html;
  const win = over.querySelector('.n-win'); const prev = document.activeElement;
  let closed = false;
  // 닫을 때 짧게 사라진다(motion.css 7절). now 면(화면을 떠날 때) 바로 지운다
  const close = (now) => {
    if (closed) return; closed = true; document.removeEventListener('keydown', onKey, true);
    if (now === true) over.remove();
    else { over.classList.add('is-leaving'); setTimeout(() => over.remove(), 170); }
    onClose?.(now === true); prev?.focus?.({ preventScroll: true });
  };
  const onKey = trap(win, close);
  over._close = close;
  over.addEventListener('click', (e) => { if ((closeOnBack && e.target === over) || e.target.closest('[data-close]')) close(); });
  document.addEventListener('keydown', onKey, true);
  root.appendChild(over);
  win.focus({ preventScroll: true });
  return { over, win, close };
}
/** 듣기·보기 설정 창. anchor(톱니바퀴)를 주면 태블릿·PC에서는 그 옆에, 휴대폰은 아래쪽에 뜬다.
    place: 'above' 단추 위쪽 오른쪽 맞춤 | 'beside' 단추 오른쪽. body 는 문자열. 돌려주는 값 {win, close} */
export function openPanel({ title, body, anchor, width = 360, place = 'above', dim, onClose } = {}) {
  const phone = window.matchMedia('(max-width: 599.98px)').matches;
  const useDim = dim ?? phone;
  const id = `n-win-${Date.now()}`;
  const o = openOver(`<section class="n-win" role="dialog" aria-modal="true" aria-labelledby="${id}" tabindex="-1" style="--n-win-w:${width}px"><div class="n-win__head"><h2 class="n-t-card" id="${id}">${esc(title)}</h2><button type="button" class="n-win__close" data-close aria-label="닫기">${nIcon('close')}</button></div>${body}</section>`, {
    cls: `is-panel${useDim ? ' has-dim' : ''}${anchor && !phone ? ' is-placed' : ''}`,
    onClose: () => { anchor?.setAttribute('aria-expanded', 'false'); onClose?.(); },
  });
  anchor?.setAttribute('aria-expanded', 'true');
  if (anchor && !phone) {
    const r = anchor.getBoundingClientRect(); const b = o.win.getBoundingClientRect(); const m = matchMedia('(min-width: 1024px) and (orientation: landscape), (min-width: 1367px)').matches ? 20 : 56;
    let left = place === 'beside' ? r.right - 22 : r.right + 264 - b.width;
    let top = place === 'beside' ? r.top - 12 - b.height : r.top - 26 - b.height;
    left = Math.max(m, Math.min(left, innerWidth - b.width - m));
    top = Math.max(20, Math.min(top, innerHeight - b.height - 20));
    o.win.style.left = `${left}px`; o.win.style.top = `${top}px`;
  }
  return o;
}
/** 물어보는 창. actions: [{label, kind, onClick, href}] 왼쪽부터. 누르면 닫힌다(keepOpen 이면 그대로) */
export function openAsk({ title, text = '', body = '', actions = [], onClose } = {}) {
  const id = `n-ask-${Date.now()}`;
  const o = openOver(`<section class="n-win" role="dialog" aria-modal="true" aria-labelledby="${id}" tabindex="-1"><div><h2 class="n-t-card" id="${id}">${esc(title)}</h2>${text ? `<p class="n-win__text">${esc(text)}</p>` : ''}</div>${body}<div class="n-btns">${actions.map((a, i) => nButton({ label: a.label, kind: a.kind ?? (i === actions.length - 1 ? 'main' : 'plain'), href: a.href, attrs: { 'data-act': i } })).join('')}</div></section>`, { cls: 'is-ask has-dim', onClose });
  o.over.addEventListener('click', (e) => { const b = e.target.closest('[data-act]'); if (!b) return; const a = actions[Number(b.dataset.act)]; if (!a?.keepOpen) o.close(); a?.onClick?.(e, o.close); });
  return o;
}
/** 크게 읽는 창(공지 등): 폰은 아래에서 올라오는 거의 전체 높이 판, 태블릿·PC는 가운데 넓은 창. html 은 .n-win 하나를 담는다.
    닫기([data-close])·배경·Esc·뒤로 가기로 닫히고 포커스는 창 안에 머문다. onClose(now): now 는 화면을 떠나며 바로 닫힐 때 true */
export function openRead(html, { onClose, cls = '' } = {}) {
  return openOver(html, { cls: `is-read has-dim${cls ? ` ${cls}` : ''}`, onClose });
}
export function closeNdOverlays() { document.querySelectorAll('#overlay-root .n-over').forEach((o) => o._close?.(true)); }

/* ───────── 한 번만 붙이는 눌림 ───────── */
let installed = false;
export function installNd() {
  if (installed) return; installed = true;
  document.addEventListener('click', (e) => {
    const opt = e.target.closest?.('[data-n-pick] .n-pick__opt');
    if (opt) {
      const box = opt.closest('[data-n-pick]');
      box.querySelectorAll('.n-pick__opt').forEach((x) => x.setAttribute('aria-pressed', String(x === opt)));
      box.dispatchEvent(new CustomEvent('n-pick', { detail: { value: opt.dataset.value, el: opt }, bubbles: true }));
      return;
    }
    const sw = e.target.closest?.('[data-n-switch]');
    if (sw) {
      const on = sw.getAttribute('aria-checked') !== 'true';
      sw.setAttribute('aria-checked', String(on));
      sw.dispatchEvent(new CustomEvent('n-switch', { detail: { on, id: sw.id }, bubbles: true }));
    }
  });
}
/** 옆 메뉴의 이름 바꾸기 (로그인하거나 이름을 고쳤을 때) */
export function setShellUser({ name, provider } = {}) {
  if (name) document.querySelectorAll('[data-n-user]').forEach((el) => { el.textContent = name; });
  if (provider !== undefined) { const m = nLoginMark(provider); document.querySelectorAll('[data-n-login]').forEach((el) => { if (el.innerHTML !== m) el.innerHTML = m; }); }
}

/** 살짝 나타나기. 움직임 줄이기면 아무것도 하지 않는다 */
export function appear(el, { y = 8, ms = 240 } = {}) {
  if (!el || reducedMotion() || !el.animate) return;
  el.animate([{ opacity: 0, transform: `translateY(${y}px)` }, { opacity: 1, transform: 'none' }], { duration: ms, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' });
}

/* ───────── 끝난 화면 (연습 완료 · 놀이 끝 · 대화 마침 · 이야기 마침이 같은 틀) ─────────
   왼쪽(위) 하늘색: 그만하기 X · 제목 · 큰 숫자 · 그림(막대나 눈금) / 오른쪽(아래): 제목 · 목록 · 단추 두 개
   actions 는 [하고 싶은 것(파랑), 나가기] 차례. PC는 위아래, 휴대폰·태블릿은 [나가기][파랑] 나란히 */
export function nDone({ exit = '#/today', title, big = '', unit = '', art = '', sideTitle = '', side = '', actions = [], cls = '', after = '' }) {
  return `<div class="n-focus n-done${cls ? ` ${cls}` : ''}">
    <section class="n-stage"><div class="n-topbar">${nQuit({ href: exit, label: '나가기' })}</div><h1 class="n-stage__q n-t-title">${esc(title)}</h1><div class="n-done__sum">${big ? `<p class="n-done__big"><strong class="n-t-practice n-num">${esc(big)}</strong>${unit ? `<span class="n-done__unit">${esc(unit)}</span>` : ''}</p>` : ''}${art}</div></section>
    <section class="n-choose"><div class="n-done__side">${sideTitle ? `<h2 class="n-t-card">${esc(sideTitle)}</h2>` : ''}${side}</div><div class="n-done__acts">${actions.map((a, i) => nButton({ kind: i === 0 ? 'main' : 'plain', ...a })).join('')}</div>${after}</section>
  </div>`;
}
/**
 * 빈 상태(공용): 화면 가운데(가로·세로)에 도카 그림 + 제목 + 한 줄 + 단추. 단추 폭은 320~400px.
 * - 부모가 세로 flex 이면 남는 높이를 채워 세로 가운데가 된다(.n-empty 는 flex:1).
 * - subHtml 은 이미 안전한 글(고정 문구)만 넣는다. action 은 nButton() 이 돌려준 문자열.
 * - small: 목록 위에 걸러 낸 결과가 빈 경우처럼 작게(도카 작게, 높이 낮게).
 * 빈 상태는 새로 만들지 말고 이것을 쓴다(자동 검사 qa-empty.mjs 가 가운데 정렬을 잰다).
 */
export function nEmpty({ title, subHtml = '', action = '', pose = 'rest', small = false, cls = '', id, role = '' } = {}) {
  return `<section class="n-empty${small ? ' is-small' : ''}${cls ? ` ${cls}` : ''}"${at({ id, role })}><div class="n-empty__in">${doka({ pose, size: small ? 72 : 120, label: '' })}<h2 class="n-t-title n-empty__t">${esc(title)}</h2>${subHtml ? `<p class="n-t-body n-c-sub n-empty__s">${subHtml}</p>` : ''}${action ? `<div class="n-empty__act">${action}</div>` : ''}</div></section>`;
}
/** 문제마다 막대 하나: 맞힌 것은 파랑, 아닌 것은 연한 파랑 */
export const nBars = (oks, label = '') => `<div class="n-bars" role="img" aria-label="${esc(label || `${oks.length}개 중 ${oks.filter(Boolean).length}개 맞음`)}">${oks.map((ok) => `<i${ok ? ' class="is-on"' : ''}></i>`).join('')}</div>`;
/** 목록 한 줄: 큰 글자 + 오른쪽 둥근 듣기 단추 */
export const nPlayLine = ({ text, label, attrs = {}, cls = '' }) => `<div class="n-playline${cls ? ` ${cls}` : ''}"><span class="n-playline__text n-t-title">${Array.isArray(text) ? text.map((t) => `<span>${esc(t)}</span>`).join('') : esc(text)}</span><button type="button" class="n-playbtn"${at({ 'aria-label': label ?? '듣기', ...attrs })}>${nIcon('start', { cls: 'n-round__go' })}${nIcon('stop', { cls: 'n-round__stop' })}</button></div>`;

/* ───────── ①②③④ 원 숫자 → CSS 원 칩(FIXB, QADESIGN 사소: 글꼴 대체로 작은 글자에서 ⊙처럼 보이던 것) ─────────
   root 안의 글자에서만 바꾼다(aria-label 등 속성은 그대로라 화면 읽기는 원래 이름). 여러 번 불러도 된다 */
const CIRCLED = { '①': '1', '②': '2', '③': '3', '④': '4' };
export function circleMarks(root) {
  if (!root || typeof document === 'undefined') return;
  const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode: (n) => (/[①-④]/.test(n.nodeValue) && !n.parentElement?.closest('svg, script, style, .n-cnum, .n-cmark, textarea') ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT),
  });
  const nodes = []; while (walk.nextNode()) nodes.push(walk.currentNode);
  for (const t of nodes) {
    // 한 덩어리 span 으로 감싼다(flex 부모에서 글자·칩이 따로 떨어져 띄어쓰기가 사라지지 않게)
    const frag = document.createElement('span'); frag.className = 'n-cmark';
    t.nodeValue.split(/([①-④])/).forEach((part) => {
      if (!part) return;
      if (CIRCLED[part]) { const s = document.createElement('span'); s.className = 'n-cnum'; s.textContent = CIRCLED[part]; frag.appendChild(s); }
      else frag.appendChild(document.createTextNode(part));
    });
    t.replaceWith(frag);
  }
}
