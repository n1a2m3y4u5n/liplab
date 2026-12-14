// 립랩 5바퀴 · 공용 부품
// 부품은 '문자열을 돌려주는 함수'다. 화면의 render()에서 이어 붙여 쓰고,
// 움직임(파문·파형 끌기·숫자 세기·머리글 줄이기)은 라우터가 enhance(root)로 붙인다.
// 사용법·이름표는 BUILD.md 3절.

import { ICON_PATHS } from './icons.js';
import { doka } from './mascot.js';
import { visIllust } from './vis-illust.js';
import { countUp, ripple, springBack, reducedMotion } from './motion.js';
import { usage } from './usage-log.js';

/* ───────────────────────── 기본 도구 ───────────────────────── */

/** 글자 안전하게 넣기 (사용자 입력·데이터는 꼭 esc로 감싼다) */
export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
export function jamoHtml(s) {
  return esc(s).replace(/([\u3131-\u3163]+)/g, '<span class="jamo">$1</span>');
}
const attrs = (o = {}) => Object.entries(o)
  .filter(([, v]) => v !== undefined && v !== null && v !== false)
  .map(([k, v]) => (v === true ? ` ${k}` : ` ${k}="${esc(v)}"`)).join('');

const DUOTONE_EXCLUDE = new Set([
  'arrow-left', 'arrow-right', 'caret-down', 'caret-left', 'caret-right',
  'check', 'x', 'plus', 'minus', 'replay', 'play', 'play-fill', 'pause',
]);

/** 아이콘 (두 톤 통일: 유형 색·주색 연한 채움 + 먹색 선). size: 'md'(24) | 'sm'(20) | 'xs'(16) */
export function icon(name, { size = 'md', fill = false, duotone = true, cls = '' } = {}) {
  const baseName = name.endsWith('-fill') ? name.slice(0, -5) : name;
  const isFill = fill || name.endsWith('-fill');
  const sz = size === 'sm' ? 'ico-sm' : size === 'xs' ? 'ico-xs' : 'ico';
  if (!isFill && duotone && !DUOTONE_EXCLUDE.has(baseName) && ICON_PATHS[`${baseName}-fill`] && ICON_PATHS[baseName]) {
    const back = ICON_PATHS[`${baseName}-fill`];
    const front = ICON_PATHS[baseName];
    return `<svg class="${sz} ico-duo ${cls}" viewBox="0 0 256 256" aria-hidden="true"><g class="ico-duo__tone">${back}</g><g class="ico-duo__ink">${front}</g></svg>`;
  }
  const key = isFill ? `${baseName}-fill` : baseName;
  const inner = ICON_PATHS[key] ?? ICON_PATHS[name] ?? '';
  return `<svg class="${sz} ${cls}" viewBox="0 0 256 256" fill="currentColor" aria-hidden="true">${inner}</svg>`;
}

/**
 * 화면별 주인공 그림 영역 (유형 색 연한 면 + 물결·기포 결 + 큰 SVG 일러스트 + 2D 도카)
 */
export function heroStage({
  type = 'brand',
  illust = '',
  pose = '',
  kicker = '',
  title = '',
  meta = '',
  stat = '',
  body = '',
  cls = '',
  compact = false,
} = {}) {
  const artHtml = illust
    ? visIllust(illust, { cls: 'vis-hero__svg', decorative: !title })
    : (pose ? `<div class="vis-hero__doka">${doka({ pose, size: compact ? 84 : 108 })}</div>` : '');
  const miniDoka = illust && pose
    ? `<span class="vis-hero__mascot" aria-hidden="true">${doka({ pose, size: compact ? 44 : 52, label: '' })}</span>`
    : '';
  return `<div class="vis-hero${compact ? ' is-compact' : ''} ${cls}" data-hero-type="${esc(type)}">
    <svg class="vis-hero__water" viewBox="0 0 600 180" preserveAspectRatio="none" aria-hidden="true">
      <path d="M0 132 Q 75 112 150 132 T 300 132 T 450 132 T 600 132 L 600 180 L 0 180 Z" class="vis-hero__wave-a"/>
      <path d="M0 150 Q 90 136 180 150 T 360 150 T 540 150 T 600 148 L 600 180 L 0 180 Z" class="vis-hero__wave-b"/>
      <circle cx="520" cy="42" r="14" class="vis-hero__bub"/>
      <circle cx="554" cy="68" r="7" class="vis-hero__bub-solid"/>
      <circle cx="486" cy="24" r="5" class="vis-hero__bub-solid"/>
    </svg>
    <div class="vis-hero__content">
      ${kicker || meta ? `<div class="vis-hero__top">${kicker ? `<span class="vis-hero__kicker">${esc(kicker)}</span>` : ''}${meta ? `<span class="vis-hero__meta num">${meta}</span>` : ''}</div>` : ''}
      ${title ? `<h2 class="vis-hero__title">${jamoHtml(title)}</h2>` : ''}
      ${stat ? `<div class="vis-hero__stat">${stat}</div>` : ''}
      ${body ? `<div class="vis-hero__body">${body}</div>` : ''}
    </div>
    ${artHtml ? `<div class="vis-hero__art">${artHtml}${miniDoka}</div>` : ''}
  </div>`;
}

/* ───────────────────────── 1. 단추 ───────────────────────── */

/**
 * 단추. variant: 'primary'(화면에 하나) | 'secondary' | 'tertiary'
 * href가 있으면 <a>, 없으면 <button>. 4상태(기본·올림·누름·못 누름)는 CSS가 맡는다.
 */
export function button({ label, variant = 'primary', icon: ic, iconRight, href, disabled = false, block = false, id, cls = '', attrs: extra = {} }) {
  const c = `btn btn-${variant}${block ? ' is-block' : ''} ${cls}`.trim();
  const inner = `${ic ? icon(ic, { size: 'sm' }) : ''}<span>${jamoHtml(label)}</span>${iconRight ? icon(iconRight, { size: 'xs' }) : ''}`;
  if (href && !disabled) return `<a class="${c}" href="${esc(href)}"${attrs({ id, ...extra })}>${inner}</a>`;
  return `<button type="button" class="${c}"${attrs({ id, disabled, 'aria-disabled': disabled ? 'true' : undefined, ...extra })}>${inner}</button>`;
}

/** 아이콘만 있는 단추 (닫기·뒤로). label은 화면 읽기용 이름 */
export function iconButton({ icon: ic, label, href, id, cls = '', attrs: extra = {} }) {
  const c = `btn btn-icon ${cls}`.trim();
  if (href) return `<a class="${c}" href="${esc(href)}" aria-label="${esc(label)}"${attrs({ id, ...extra })}>${icon(ic)}</a>`;
  return `<button type="button" class="${c}" aria-label="${esc(label)}"${attrs({ id, ...extra })}>${icon(ic)}</button>`;
}

/** 줄 오른쪽 작은 실행 단추 (복습 →, 크게 보기 →). tone: 'plain' | 'line' | 'warm' */
export function chipButton({ label, icon: ic, iconRight = 'arrow-right', href, tone = 'plain', id, asSpan = false, attrs: extra = {} }) {
  const c = `btn btn-chip${tone === 'line' ? ' is-line' : ''}${tone === 'warm' ? ' is-warm' : ''}`;
  const inner = `${ic ? icon(ic, { size: 'sm' }) : ''}<span>${jamoHtml(label)}</span>${iconRight ? icon(iconRight, { size: 'xs' }) : ''}`;
  if (asSpan) return `<span class="${c}" aria-hidden="true"${attrs({ id, ...extra })}>${inner}</span>`;
  if (href) return `<a class="${c}" href="${esc(href)}"${attrs({ id, ...extra })}>${inner}</a>`;
  return `<button type="button" class="${c}"${attrs({ id, ...extra })}>${inner}</button>`;
}

/** 원형 재생 단추 */
export function playButton({ label = '소리 듣기', id } = {}) {
  return `<button type="button" class="btn btn-play" aria-label="${esc(label)}"${attrs({ id })} data-play>${icon('play-fill', { size: 'md' })}</button>`;
}

/* ───────────────────────── 2. 카드 ───────────────────────── */

/** 정적 카드 (선 0 · 그림자 0). href를 주면 누를 수 있는 카드 */
export function card({ title, meta, body = '', href, cls = '', label, titleSize }) {
  const head = title || meta ? `<div class="card-head">${title ? `<h2 class="card-title${titleSize === 'md' ? ' is-md' : ''}">${jamoHtml(title)}</h2>` : ''}${meta ? `<span class="card-meta num">${meta}</span>` : ''}</div>` : '';
  const tag = href ? 'a' : 'section';
  return `<${tag} class="card ${cls}"${attrs({ href, 'aria-label': label })}>${head}${body}</${tag}>`;
}

/**
 * 큰 제목(.v4-h1). ' · ' 앞뒤를 덩어리로 묶어, 좁으면 점 자리에서만 줄이 바뀌고 그때 점은 감춘다.
 * 'ㅅ과 ㅈ'의 ㅈ만 다음 줄로 떨어지지 않게 한다. (모양은 vis4.css .v4-h1.is-split)
 */
export function bigTitle(text, { style } = {}) {
  const [head, ...rest] = String(text).split(' · ');
  if (!rest.length) return `<h2 class="v4-h1"${attrs({ style })}>${esc(head)}</h2>`;
  return `<h2 class="v4-h1 is-split"${attrs({ style, 'aria-label': text })}><span>${esc(head)}</span> <span class="v4-h1__tail">${esc(rest.join(' · '))}</span></h2>`;
}

/* ───────────────────────── 3. 목록 줄 ───────────────────────── */

/**
 * 목록 한 줄: 이름(굵게)과 값(본문 잉크)을 한 줄 양끝에. 이름 아래 회색 설명 줄은 만들지 않는다.
 * action: chipButton(...) 같은 오른쪽 단추 문자열. href: 줄 전체를 누르는 링크.
 */
export function listRow({ title, icon: ic, value, action, href, solo = false, cls = '', attrs: extra = {} }) {
  const left = `<span class="row__left">${ic ? icon(ic, { size: 'sm' }) : ''}<span class="row__title">${jamoHtml(title)}</span></span>`;
  const right = (value || action || href) ? `<span class="row__right">${value ? `<span class="row__value num">${esc(value)}</span>` : ''}${action ?? ''}${href && !action ? icon('caret-right', { size: 'sm' }) : ''}</span>` : '';
  const c = `row${solo ? ' is-solo' : ''}${cls ? ` ${cls}` : ''}`;
  if (href && !action) return `<a class="${c}" href="${esc(href)}"${attrs(extra)}>${left}${right}</a>`;
  return `<div class="${c}"${attrs(extra)}>${left}${right}</div>`;
}
/** 줄 묶음. card=true면 흰 면 하나 위에 줄을 쌓는다 (카드 안 카드 아님) */
export function list(rows, { card: asCard = true, label } = {}) {
  return `<div class="list${asCard ? ' is-card' : ''}"${attrs({ 'aria-label': label })}>${rows.join('')}</div>`;
}

/* ───────────────────────── 4. 보기 칸 ───────────────────────── */

/** 보기 칸 하나. state: '' | 'selected' | 'correct' | 'wrong' | 'reveal' */
export function optionTile({ label, index, state = '', numbered = false }) {
  const mark = state === 'wrong' ? icon('x', { size: 'xs' }) : icon('check', { size: 'xs' });
  return `<button type="button" class="opt${state ? ` is-${state}` : ''}" data-opt="${esc(label)}" data-index="${index}" aria-pressed="${state === 'selected'}">${numbered ? `<span class="opt__num num">${index + 1}</span>` : ''}<span>${esc(label)}</span><span class="opt__mark" aria-hidden="true">${mark}</span></button>`;
}
/** 2×2 보기 묶음 */
export function optionGrid(options, { numbered = false, selected, label = '보기 선택' } = {}) {
  return `<div class="options" role="group" aria-label="${esc(label)}">${options.map((o, i) => optionTile({ label: o, index: i, numbered, state: o === selected ? 'selected' : '' })).join('')}</div>`;
}

/** 유형 칸 (다른 연습 고르기 2×2 — 유형별 제 색 테두리·아이콘·화살표) */
const TYPE_BY_ICON = { ear: 'listen', eye: 'lips', lips: 'lips', mic: 'speak', chat: 'talk' };
export function typeTile({ name, icon: ic, step, href, type }) {
  const t = type || TYPE_BY_ICON[ic] || 'listen';
  return `<a class="type-tile" data-type="${esc(t)}" href="${esc(href)}" data-ripple>
    <span class="type-tile__name"><span class="type-tile__ico" aria-hidden="true">${icon(ic, { size: 'sm' })}</span><span>${esc(name)}</span></span>
    <span class="type-tile__step">${esc(step)} ${icon('arrow-right', { size: 'xs' })}</span>
  </a>`;
}

/* ───────────────────────── 5. 진행 막대 (물 채우기) ───────────────────────── */

/**
 * 진행 막대. size: 'thin'(6) | 'md'(8) | 'tank'(20, 물결 앞머리 보임)
 * 값 바꾸기: setProgress(el, value, max) — 물이 스프링으로 차오르고 앞머리가 한 번 출렁인다.
 */
export function progress({ value = 0, max = 1, size = 'md', label, id } = {}) {
  const p = max ? Math.max(0, Math.min(1, value / max)) : 0;
  const cls = size === 'thin' ? ' is-thin' : size === 'tank' ? ' is-tank' : '';
  return `<div class="progress${cls}" role="progressbar" aria-valuemin="0" aria-valuemax="${max}" aria-valuenow="${value}"${attrs({ 'aria-label': label, id })} style="--p:${p}" data-progress>
    <span class="progress__water"></span>
    <svg class="progress__wave" viewBox="0 0 20 20" preserveAspectRatio="none" aria-hidden="true"><path d="M10 0 C 16 4, 4 8, 10 10 C 16 12, 4 16, 10 20 L 0 20 L 0 0 Z" fill="currentColor"/></svg>
  </div>`;
}
export function setProgress(el, value, max) {
  if (!el) return;
  const p = max ? Math.max(0, Math.min(1, value / max)) : 0;
  el.style.setProperty('--p', p);
  el.setAttribute('aria-valuenow', value);
  if (max !== undefined) el.setAttribute('aria-valuemax', max);
  el.classList.remove('is-sloshing');
  void el.offsetWidth;
  el.classList.add('is-sloshing');
}

/* ───────────────────────── 6. 이번 주 칸 ───────────────────────── */

/** days: [{label:'월', state:'done'|'today'|'none', today?:true}] — today 는 오늘 연습을 마쳐 'done' 이 된 뒤에도 요일 이름을 강조한다 */
export function weekStrip(days) {
  let i = 0;
  const check = icon('check', { size: 'xs' });
  const now = days.findIndex((d) => d.today || d.state === 'today');
  return `<div class="week">${days.map((d, n) => {
    const st = d.state === 'done' ? 'is-done' : d.state === 'today' ? 'is-today' : '';
    const say = d.state === 'done' ? (n === now ? '오늘 완료' : '완료') : n === now ? '오늘' : n < now ? '쉬었음' : '예정';
    const style = d.state !== 'none' ? ` style="--i:${i++}"` : '';
    return `<div class="week__day"><span class="week__name${n === now ? ' is-today' : ''}">${esc(d.label)}</span><span class="week__mark ${st}"${style} aria-label="${esc(d.label)}요일 ${say}">${d.state === 'done' ? check : ''}</span></div>`;
  }).join('')}</div>`;
}

/* ───────────────────────── 7. 파형 ───────────────────────── */

let waveUid = 0;
const PROFILES = {
  // 마찰음(ㅅ): 첫소리 구간이 잘게 떨리는 작은 소리
  so: (t, onset) => (t < onset ? { a: 0.26 + 0.06 * Math.sin(t * 40), f: 0.115 } : { a: vowelEnv((t - onset) / (1 - onset)), f: 0.046 }),
  // 파찰음(ㅈ): 잠깐 조용 → 짧게 터짐 → 모음
  jo: (t, onset) => {
    const gap = onset * 0.45;
    if (t < gap) return { a: 0.015, f: 0.05 };
    if (t < onset) { const u = (t - gap) / (onset - gap); return { a: 0.85 * Math.exp(-3.2 * u) + 0.12, f: 0.07 }; }
    return { a: vowelEnv((t - onset) / (1 - onset)), f: 0.046 };
  },
  // 격음(ㅊ): 짧은 조용 → 터짐 + 바람 소리 → 모음
  cho: (t, onset) => {
    const gap = onset * 0.25;
    if (t < gap) return { a: 0.015, f: 0.05 };
    if (t < onset) { const u = (t - gap) / (onset - gap); return { a: 0.7 * Math.exp(-2.4 * u) + 0.3, f: 0.1 }; }
    return { a: vowelEnv((t - onset) / (1 - onset)), f: 0.046 };
  },
  // 모음만
  a: (t) => ({ a: vowelEnv(t), f: 0.05 }),
};
function vowelEnv(u) {
  const rise = Math.min(1, u / 0.28);
  const fall = u < 0.45 ? 1 : Math.max(0, 1 - (u - 0.45) / 0.55);
  return 0.18 + 0.78 * Math.sin((rise * Math.PI) / 2) * Math.pow(fall, 1.4);
}
function wavePaths(kind, onset, W, H) {
  const prof = PROFILES[kind] ?? PROFILES.so;
  const mid = H / 2;
  const amp = (H / 2) * 0.92;
  const step = 1;
  let phase = 0;
  const pts = [];
  const env = [];
  for (let x = 6; x <= W - 6; x += step) {
    const t = (x - 6) / (W - 12);
    const { a, f } = prof(t, onset);
    const taper = Math.min(1, t / 0.03, (1 - t) / 0.04);
    const A = a * amp * taper;
    phase += 2 * Math.PI * f * step;
    pts.push([x, mid - A * Math.sin(phase)]);
    env.push([x, A]);
  }
  // 바깥 면은 부드럽게 (이동 평균)
  const sm = env.map((p, i) => {
    let s = 0; let n = 0;
    for (let k = -8; k <= 8; k++) { const q = env[i + k]; if (q) { s += q[1]; n++; } }
    return [p[0], Math.max(1.2, (s / n) * 1.08)];
  });
  const stroke = `M${pts.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join(' L')}`;
  const top = sm.map(([x, a]) => `${x.toFixed(1)} ${(mid - a).toFixed(1)}`);
  const bot = sm.slice().reverse().map(([x, a]) => `${x.toFixed(1)} ${(mid + a).toFixed(1)}`);
  const fill = `M${top.join(' L')} L${bot.join(' L')} Z`;
  return { stroke, fill, mid };
}

/**
 * 파형 (연속 외곽선 + 바깥 면 + 재생 커서).
 * mode: 'onset'  첫소리 구간만 강조 (오늘 화면)
 *       'played' 재생한 곳까지 강조 + 커서 (듣기 문제). drag=true면 끌어서 위치를 옮긴다.
 * kind: 'so' | 'jo' | 'cho' | 'a'   onset: 첫소리 구간 끝(0~1)   cursor: 재생 위치(0~1)
 * tone: 'a'(첫째 강조색) | 'b'(둘째 강조색, BC2에서 주황)
 * 조작: waveControl(el) → { set(t), play(ms), stop() }
 */
export function waveform({ kind = 'so', onset = 0.45, mode = 'played', cursor = 0, drag = false, labels = false, tone = 'a', height = 90, width = 318, delay = 0, label = '소리 모양 파형', id } = {}) {
  const uid = `wv${++waveUid}`;
  const H = height;
  const W = width;
  const { stroke, fill, mid } = wavePaths(kind, onset, W, H);
  const split = mode === 'onset' ? onset : cursor;
  const sx = 6 + split * (W - 12);
  const ox = 6 + onset * (W - 12);
  const acc = tone === 'b' ? 'var(--c-accent-2)' : 'var(--c-accent)';
  const accFill = tone === 'b' ? 'var(--c-accent-2-fill)' : 'var(--c-accent-fill)';
  const restInk = mode === 'onset' ? 'var(--c-wave-ink)' : 'var(--c-wave-rest)';
  const cursorTop = mode === 'onset' ? mid - H * 0.36 : 4;
  const cursorBot = mode === 'onset' ? mid + H * 0.36 : H - 4;
  const pct = (x) => `${((x / W) * 100).toFixed(2)}%`;
  const lbl = labels ? `<div class="wave__labels" aria-hidden="true">
    <span class="wave__label${split < onset ? ' is-on' : ''}" data-lbl="onset" style="left:${pct((6 + ox) / 2)}">첫소리 구간</span>
    <span class="wave__label${split >= onset ? ' is-on' : ''}" data-lbl="vowel" style="left:${pct((ox + W - 6) / 2)}">모음 구간</span></div>` : '';
  return `<div class="wave" data-wave data-mode="${mode}" data-onset="${onset}" data-w="${W}" data-drag="${drag}" style="--wave-delay:${delay}ms" role="img" aria-label="${esc(label)}"${attrs({ id })}>
  <svg viewBox="0 0 ${W} ${H}" fill="none">
    <defs>
      <clipPath id="${uid}h"><rect data-clip="hl" x="0" y="0" width="${sx}" height="${H}"/></clipPath>
      <clipPath id="${uid}r"><rect data-clip="rest" x="${sx}" y="0" width="${W - sx}" height="${H}"/></clipPath>
    </defs>
    <line x1="0" y1="${mid}" x2="${W}" y2="${mid}" stroke="var(--c-wave-base)" stroke-width="1"/>
    ${mode === 'played' && labels ? `<line x1="${ox}" y1="${H * 0.14}" x2="${ox}" y2="${H * 0.86}" stroke="var(--c-wave-divider)" stroke-width="1.4" stroke-linecap="round"/>` : ''}
    <g clip-path="url(#${uid}r)">
      <path class="wave__fill-in" d="${fill}" fill="var(--c-wave-fill)"/>
      <path class="wave__stroke-in" pathLength="1" d="${stroke}" stroke="${restInk}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
    </g>
    <g clip-path="url(#${uid}h)">
      <path class="wave__fill-in" d="${fill}" fill="${accFill}"/>
      <path class="wave__stroke-in" pathLength="1" d="${stroke}" stroke="${acc}" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>
    </g>
    <g data-cursor transform="translate(${sx} 0)">
      <line x1="0" y1="${cursorTop}" x2="0" y2="${cursorBot}" stroke="${acc}" stroke-width="2.4" stroke-linecap="round"/>
      <circle cx="0" cy="${cursorTop}" r="${mode === 'onset' ? 3.5 : 5}" fill="${acc}"/>
    </g>
  </svg>${lbl}
</div>`;
}

/** 파형 조작기: set(t) 커서 옮기기, play(ms) 처음부터 끝까지 재생 표시, stop() */
export function waveControl(el) {
  if (!el) return null;
  if (el._wave) return el._wave;
  const W = Number(el.dataset.w);
  const onset = Number(el.dataset.onset);
  const hl = el.querySelector('[data-clip="hl"]');
  const rest = el.querySelector('[data-clip="rest"]');
  const cur = el.querySelector('[data-cursor]');
  const lblOn = el.querySelector('[data-lbl="onset"]');
  const lblVo = el.querySelector('[data-lbl="vowel"]');
  let raf = 0;
  let t = 0;
  const api = {
    get t() { return t; },
    set(v) {
      t = Math.max(0, Math.min(1, v));
      const x = 6 + t * (W - 12);
      hl.setAttribute('width', x);
      rest.setAttribute('x', x);
      rest.setAttribute('width', W - x);
      cur.setAttribute('transform', `translate(${x} 0)`);
      lblOn?.classList.toggle('is-on', t < onset);
      lblVo?.classList.toggle('is-on', t >= onset);
      el.dispatchEvent(new CustomEvent('wave:move', { detail: { t } }));
    },
    play(ms = 1200, from = 0) {
      cancelAnimationFrame(raf);
      if (reducedMotion()) { api.set(1); el.dispatchEvent(new CustomEvent('wave:end')); return; }
      const start = performance.now();
      el.dispatchEvent(new CustomEvent('wave:start'));
      const step = (now) => {
        const u = Math.min(1, (now - start) / ms);
        const e = u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2;
        api.set(from + (1 - from) * e);
        if (u < 1) raf = requestAnimationFrame(step);
        else el.dispatchEvent(new CustomEvent('wave:end'));
      };
      raf = requestAnimationFrame(step);
    },
    stop() { cancelAnimationFrame(raf); el.dispatchEvent(new CustomEvent('wave:end')); },
  };
  t = el.dataset.mode === 'onset' ? onset : (() => { const x = Number(cur.getAttribute('transform').match(/translate\(([\d.]+)/)?.[1] ?? 6); return (x - 6) / (W - 12); })();
  el._wave = api;
  return api;
}

/** 오늘 화면 음절 + 파형 한 줄 (누르면 재생 표시). mark: 색칠한 첫소리 구간 위에 붙일 짧은 이름 */
export function wavePair({ syll, kind, onset, tone = 'a', delay = 0, mark = '' }) {
  return `<div class="wave-pair" role="button" tabindex="0" aria-label="${esc(syll)} 소리 모양 보기" data-wave-pair>
    <span class="wave-pair__syll">${esc(syll)}</span>
    ${waveform({ kind, onset, mode: 'onset', tone, height: 44, width: 256, delay, label: `${syll}의 첫소리를 강조한 파형` })}${mark ? `<span class="wave-pair__mark" data-tone="${tone}" aria-hidden="true">${esc(mark)}</span>` : ''}
  </div>`;
}

/* ───────────────────────── 8. 숫자 세기 ───────────────────────── */

/** 큰 숫자 + 작은 단위. count=true면 화면에 나올 때 0부터 센다 */
export function metric({ num, unit = '', count = true, lg = false }) {
  return `<span class="metric"><strong class="metric__num${lg ? ' is-lg' : ''}"${count ? ` data-count="${esc(num)}"` : ''}>${esc(num)}</strong>${unit ? `<span class="metric__unit">${esc(unit)}</span>` : ''}</span>`;
}

/* ───────────────────────── 9. 머리글 (스크롤하면 줄어든다) ───────────────────────── */

/**
 * 화면 머리글. back: 뒤로 갈 주소(2층 화면). settings: 휴대폰에서 오른쪽 위 '설정' (PC에서는 사이드바에 있으니 숨김)
 * actions: 오른쪽에 더 둘 단추 문자열
 */
export function appHeader({ title, back, settings = true, actions = '', mascot = '' }) {
  const lead = back ? iconButton({ icon: 'arrow-left', label: '뒤로', href: back }) : '';
  const set = settings ? `<a class="btn btn-chip is-line only-mobile" href="#/settings" aria-label="설정 열기">${icon('gear', { size: 'sm' })}<span>설정</span></a>` : '';
  return `<header class="app-header" data-shrink><div class="app-header__row"><div class="app-header__lead">${lead}${mascot}<h1 class="app-header__title">${esc(title)}</h1></div><div class="app-header__actions">${actions}${set}</div></div></header>`;
}

/* ───────────────────────── 10. 빈 상태 ───────────────────────── */

/** 빈 상태: 그림(일러스트 또는 도카 표정) + 원인 한 줄 + 바로 할 행동 단추 */
export function emptyState({ pose = 'rest', illust = '', icon: ic, title, text, action, type = 'brand' }) {
  const art = illust
    ? visIllust(illust, { cls: 'empty__illust' })
    : (ic ? `<span class="empty__icon">${icon(ic)}</span>` : doka({ pose, size: 104 }));
  return `<div class="empty" data-hero-type="${esc(type)}"><div class="empty__stage">${art}</div><p class="empty__title">${esc(title)}</p>${text ? `<p class="empty__text">${esc(text)}</p>` : ''}${action ? button({ ...action, variant: 'primary' }) : ''}</div>`;
}

/* ───────────────────────── 11. 고지 줄 ───────────────────────── */

/** 비의료·기계 음성 고지. 주 단추 바로 아래 붙이지 말고 화면 아래쪽 차분한 자리에 둔다 */
export function notice(text, { center = false } = {}) {
  return `<p class="notice${center ? ' is-center' : ''}">${esc(text)}</p>`;
}
/** 인라인 안내 띠 (무음 감지, 미리보기 콘텐츠 같은 예외) */
export function banner({ icon: ic = 'warning', text, action = '' }) {
  return `<div class="banner" role="status">${icon(ic, { size: 'sm' })}<span style="flex:1">${esc(text)}</span>${action}</div>`;
}

/* ───────────────────────── 12. 모달 · 시트 ───────────────────────── */

/**
 * 아래에서 올라오는 시트(PC는 가운데 창). modal=true면 가운데 확인 창.
 * body: 문자열. actions: [{label, variant, onClick, href}] (주 행동은 오른쪽)
 * 돌려주는 값: close() 함수
 */
export function openSheet({ title, body = '', actions = [], modal = false, onClose } = {}) {
  const root = document.getElementById('overlay-root') ?? document.body;
  const scrim = document.createElement('div');
  scrim.className = `scrim${modal ? ' is-modal' : ''}`;
  const titleId = `sheet-t-${Date.now()}`;
  scrim.innerHTML = `<div class="sheet" role="dialog" aria-modal="true" aria-labelledby="${titleId}" tabindex="-1">
    <div class="sheet__grip" aria-hidden="true"></div>
    <div class="sheet__head"><h2 class="sheet__title" id="${titleId}" tabindex="-1">${esc(title)}</h2>${iconButton({ icon: 'x', label: '닫기', attrs: { 'data-close': '' } })}</div>
    <div class="sheet__body">${body}</div>
    ${actions.length ? `<div class="sheet__actions">${actions.map((a, i) => button({ label: a.label, variant: a.variant ?? (i === actions.length - 1 ? 'primary' : 'secondary'), href: a.href, attrs: { 'data-act': i } })).join('')}</div>` : ''}
  </div>`;
  const prev = document.activeElement;
  let closed = false;
  const close = ({ instant = false } = {}) => {
    if (closed) return;
    closed = true;
    document.removeEventListener('keydown', onKey);
    if (instant || reducedMotion()) {
      scrim.remove();
      if (!instant) prev?.focus?.();
      onClose?.();
      return;
    }
    scrim.classList.add('is-closing');
    setTimeout(() => { scrim.remove(); prev?.focus?.(); onClose?.(); }, 200);
  };
  scrim._close = close;
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  scrim.addEventListener('click', (e) => {
    if (e.target === scrim || e.target.closest('[data-close]')) { close(); return; }
    const act = e.target.closest('[data-act]');
    if (act) { const a = actions[Number(act.dataset.act)]; a?.onClick?.(e, close); if (!a?.keepOpen) close(); }
  });
  document.addEventListener('keydown', onKey);
  root.appendChild(scrim);
  enhance(scrim);
  scrim.querySelector('.sheet__title')?.focus({ preventScroll: true });
  return close;
}
export const openModal = (o) => openSheet({ ...o, modal: true });

/** 라우트 전환 시 열려 있는 시트·모달을 모두 정리한다 */
export function closeAllOverlays() {
  const root = document.getElementById('overlay-root');
  if (!root) return;
  [...root.querySelectorAll('.scrim')].forEach((scrim) => {
    if (typeof scrim._close === 'function') scrim._close({ instant: true });
    else scrim.remove();
  });
  root.innerHTML = '';
}

/* ───────────────────────── 13. 토스트 ───────────────────────── */

/** 글이 길수록 오래 보여 준다: 짧은 알림 2.4초, 한 글자에 0.11초씩 더해 최대 9초(소리 대신 눈으로 읽는 시간) */
export const toastDuration = (text) => Math.min(9000, Math.max(2400, 1200 + [...String(text ?? '')].length * 110));

/** 잠깐 떴다 사라지는 알림. 소리 대신 눈으로 알린다. 누르면 바로 닫힌다 */
export function toast(text, { icon: ic = 'check-circle', duration } = {}) {
  let stack = document.querySelector('.toast-stack');
  if (!stack) { stack = document.createElement('div'); stack.className = 'toast-stack'; stack.setAttribute('aria-live', 'polite'); document.body.appendChild(stack); }
  const t = document.createElement('div');
  t.className = 'toast';
  t.setAttribute('role', 'status');
  t.innerHTML = `${ic ? icon(ic, { size: 'sm' }) : ''}<span>${esc(text)}</span>`;
  stack.appendChild(t);
  let gone = false;
  const close = () => { if (gone) return; gone = true; t.classList.add('is-leaving'); setTimeout(() => t.remove(), 220); };
  t.addEventListener('click', close);
  setTimeout(close, duration ?? toastDuration(text));
}

/* ───────────────────────── 보조 부품: 고르기 조각 · 켜고 끄기 · 입력 칸 ───────────────────────── */

/** 2~4개 중 하나 고르기 (속도 보통/0.75배, 연습 유형 등). 바뀌면 'seg:change' 이벤트 */
export function segmented({ options, value, label, block = false, id }) {
  return `<div class="seg${block ? ' is-block' : ''}" role="group" aria-label="${esc(label)}" data-seg${attrs({ id })}>${options.map((o) => {
    const v = typeof o === 'string' ? o : o.value;
    const l = typeof o === 'string' ? o : o.label;
    return `<button type="button" class="seg__opt" data-value="${esc(v)}" aria-pressed="${v === value}">${esc(l)}</button>`;
  }).join('')}</div>`;
}

export const SPEED_OPTIONS = [
  { value: '0.5', label: '0.5배' },
  { value: '0.75', label: '0.75배' },
  { value: '1', label: '보통' },
  { value: '1.25', label: '1.25배' },
];

export function getSavedSpeed(fallback = '1') {
  try {
    const v = localStorage.getItem('liplab.speed');
    if (v === '0.5' || v === '0.75' || v === '1' || v === '1.25') return v;
    const raw = localStorage.getItem('liplab.dc1.v1');
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed?.prefs?.slow) return '0.75';
    }
  } catch { /* ignore */ }
  return fallback;
}

export function setSavedSpeed(v) {
  if (v !== '0.5' && v !== '0.75' && v !== '1' && v !== '1.25') return;
  try { localStorage.setItem('liplab.speed', v); } catch { /* ignore */ }
  usage.setting('speed', v);
}

export function getSavedCam(fallback = 'mouth') {
  try {
    const v = localStorage.getItem('liplab.cam');
    if (v === 'mouth' || v === 'front' || v === 'side') return v;
  } catch { /* ignore */ }
  return fallback;
}
export function setSavedCam(v) {
  if (v !== 'mouth' && v !== 'front' && v !== 'side') return;
  try { localStorage.setItem('liplab.cam', v); } catch { /* ignore */ }
}

export function getSavedCaption(fallback = 'initial') {
  try {
    const v = localStorage.getItem('liplab.caption');
    if (v === 'hide' || v === 'initial' || v === 'full') return v;
  } catch { /* ignore */ }
  return fallback;
}
export function setSavedCaption(v) {
  if (v !== 'hide' && v !== 'initial' && v !== 'full') return;
  try { localStorage.setItem('liplab.caption', v); } catch { /* ignore */ }
}

export function getSavedSoundOn(fallback = false) {
  try {
    const v = localStorage.getItem('liplab.lip.sound');
    if (v === '1') return true;
    if (v === '0') return false;
  } catch { /* ignore */ }
  return fallback;
}
export function setSavedSoundOn(on) {
  try { localStorage.setItem('liplab.lip.sound', on ? '1' : '0'); } catch { /* ignore */ }
}

export function getSavedCaptionOn(fallback = true) {
  try {
    const v = localStorage.getItem('liplab.lip.cap');
    if (v === '1') return true;
    if (v === '0') return false;
  } catch { /* ignore */ }
  return fallback;
}
export function setSavedCaptionOn(on) {
  try { localStorage.setItem('liplab.lip.cap', on ? '1' : '0'); } catch { /* ignore */ }
}

export function getSavedCardScale(fallback = 1) {
  try {
    const v = Number(localStorage.getItem('liplab.card.scale'));
    if (Number.isFinite(v) && v >= 0.5 && v <= 1.2) return v;
  } catch { /* ignore */ }
  return fallback;
}
export function setSavedCardScale(v) {
  try { localStorage.setItem('liplab.card.scale', String(v)); } catch { /* ignore */ }
}

/** 화면 위 작은 '보기 설정' 단추 (속도·각도·자막 등을 한 곳으로 접는다) */
export function viewSettingsButton({ id = 'btn-view-settings', label = '보기 설정' } = {}) {
  return `<button type="button" class="btn btn-chip is-line vis-vset-btn" id="${esc(id)}" aria-label="${esc(label)} 열기" data-ripple>${icon('sliders', { size: 'sm' })}<span>${esc(label)}</span></button>`;
}

/** 3D 얼굴 아래 늘 보이는 동영상 플레이어 스타일 조작 줄 (다시 보기 · 천천히 · 입 크게) */
export function facePlayerBar({ slowOn = false, zoomOn = false, idPrefix = 'fp' } = {}) {
  return `<div class="face-player-bar" role="toolbar" aria-label="3D 재생 조작">
    <button type="button" class="face-player-btn" id="${esc(idPrefix)}-replay" aria-label="다시 보기 (단축키 R)" data-ripple>
      ${icon('replay', { size: 'sm' })}<span>다시 보기</span>
    </button>
    <button type="button" class="face-player-btn${slowOn ? ' is-on' : ''}" id="${esc(idPrefix)}-slow" aria-pressed="${slowOn}" aria-label="천천히 0.75배 켜기/끄기 (단축키 S)" data-ripple>
      ${icon('timer', { size: 'sm' })}<span>천천히</span>
    </button>
    <button type="button" class="face-player-btn${zoomOn ? ' is-on' : ''}" id="${esc(idPrefix)}-zoom" aria-pressed="${zoomOn}" aria-label="입 크게 확대 켜기/끄기 (단축키 Z)" data-ripple>
      ${icon('search', { size: 'sm' })}<span>입 크게</span>
    </button>
  </div>`;
}

/** 공용 '보기 설정' 시트 — 필요한 항목만 모아 보여 주고 바꾸면 즉시 저장·반영한다 */
export function openViewSettings({
  title = '보기 설정',
  speed,
  onSpeed,
  cam,
  camOpts = [
    { value: 'mouth', label: '입 크게' },
    { value: 'front', label: '정면' },
    { value: 'side', label: '옆모습' },
  ],
  onCam,
  caption,
  captionOpts = [
    { value: 'hide', label: '숨김' },
    { value: 'initial', label: '첫소리 힌트' },
    { value: 'full', label: '전체' },
  ],
  onCaption,
  captionOn,
  onCaptionOn,
  soundOn,
  onSoundOn,
  extraHtml = '',
  onMount,
} = {}) {
  const blocks = [];
  if (speed !== undefined) {
    blocks.push(`<div class="vset-group"><span class="vset-label">재생 속도</span>${speedButtons({ value: speed, id: 'vset-speed', label: '재생 속도', block: true })}</div>`);
  }
  if (cam !== undefined) {
    blocks.push(`<div class="vset-group"><span class="vset-label">보는 각도</span>${segmented({ options: camOpts, value: cam, label: '보는 각도', block: true, id: 'vset-cam' })}</div>`);
  }
  if (caption !== undefined) {
    blocks.push(`<div class="vset-group"><span class="vset-label">자막 단계</span>${segmented({ options: captionOpts, value: caption, label: '자막 단계', block: true, id: 'vset-cap' })}</div>`);
  }
  if (captionOn !== undefined || soundOn !== undefined) {
    const toggles = [];
    if (captionOn !== undefined) toggles.push(toggleRow({ label: '자막 힌트 보기', checked: !!captionOn, name: 'vset-cap-on' }));
    if (soundOn !== undefined) toggles.push(toggleRow({ label: '소리 함께 켜기', checked: !!soundOn, name: 'vset-sound-on' }));
    blocks.push(`<div class="vset-toggles">${toggles.join('')}</div>`);
  }
  if (extraHtml) blocks.push(extraHtml);

  const close = openSheet({
    title,
    body: `<div class="vset-body">${blocks.join('')}</div>`,
    actions: [{ label: '닫기', variant: 'primary' }],
  });

  const scrim = document.querySelector('#overlay-root .scrim:last-child');
  if (scrim) {
    scrim.querySelector('#vset-speed')?.addEventListener('speed:change', (e) => {
      setSavedSpeed(e.detail.value);
      onSpeed?.(e.detail.value);
    });
    scrim.querySelector('#vset-cam')?.addEventListener('seg:change', (e) => {
      setSavedCam(e.detail.value);
      onCam?.(e.detail.value);
    });
    scrim.querySelector('#vset-cap')?.addEventListener('seg:change', (e) => {
      setSavedCaption(e.detail.value);
      onCaption?.(e.detail.value);
    });
    scrim.querySelector('input[name="vset-cap-on"]')?.addEventListener('change', (e) => {
      setSavedCaptionOn(e.target.checked);
      onCaptionOn?.(e.target.checked);
    });
    scrim.querySelector('input[name="vset-sound-on"]')?.addEventListener('change', (e) => {
      setSavedSoundOn(e.target.checked);
      onSoundOn?.(e.target.checked);
    });
    onMount?.(scrim, close);
  }
  return close;
}

export function getAutoplayEnabled() {
  try {
    const raw = localStorage.getItem('liplab.dc1.v1');
    if (raw) {
      const parsed = JSON.parse(raw);
      if (typeof parsed?.prefs?.autoplay === 'boolean') return parsed.prefs.autoplay;
    }
  } catch { /* ignore */ }
  return true;
}

/**
 * 재생 속도 단추 묶음 (0.5배 · 0.75배 · 보통 · 1.25배).
 * 테두리 있는 단추 묶음 + 고른 것은 색 채움 + 각 44px 이상 + localStorage 기억.
 */
export function speedButtons({ value, id, label = '재생 속도', compact = false, block = false } = {}) {
  const cur = (value === '0.5' || value === '0.75' || value === '1' || value === '1.25') ? value : getSavedSpeed();
  return `<div class="speed-group${compact ? ' is-compact' : ''}${block ? ' is-block' : ''}" role="group" aria-label="${esc(label)}" data-speed-group${attrs({ id })}>${SPEED_OPTIONS.map((o) => `<button type="button" class="speed-btn" data-speed="${esc(o.value)}" aria-pressed="${o.value === cur}" data-ripple>${esc(o.label)}</button>`).join('')}</div>`;
}

/** 켜고 끄기 한 줄 (설정) */
export function toggleRow({ label, checked = false, name }) {
  return `<label class="switch-row"><span class="switch-row__label">${esc(label)}</span><span class="switch"><input type="checkbox" role="switch"${attrs({ name, checked })}><span class="switch__track"></span><span class="switch__thumb"></span></span></label>`;
}

/** 입력 칸 (항상 보이는 위 이름표). multiline=true면 여러 줄 */
export function field({ label, placeholder = '', value = '', help, multiline = false, name, id, error = false }) {
  const fid = id ?? `f-${Math.random().toString(36).slice(2, 8)}`;
  const input = multiline
    ? `<textarea class="field__input" id="${fid}"${attrs({ name, placeholder })}>${esc(value)}</textarea>`
    : `<input class="field__input" id="${fid}"${attrs({ name, placeholder, value })}>`;
  return `<div class="field${error ? ' is-error' : ''}"><label class="field__label" for="${fid}">${esc(label)}</label>${input}${help ? `<p class="field__help">${esc(help)}</p>` : ''}</div>`;
}

/** 도카 (마스코트) · 일러스트 모음 다시 내보내기 */
export { doka, visIllust };

/* ───────────────────────── 움직임 붙이기 ───────────────────────── */

/**
 * root 안의 부품에 움직임을 붙인다. 라우터가 화면을 그린 뒤 자동으로 부른다.
 * 돌려주는 값: 정리 함수 (화면을 떠날 때 라우터가 부른다)
 */
export function enhance(root) {
  const cleanups = [];

  // 파형: 그려지며 등장, 끌기
  root.querySelectorAll('[data-wave]').forEach((el) => {
    const ctl = waveControl(el);
    if (!reducedMotion()) {
      el.classList.add('is-drawing');
      setTimeout(() => el.classList.remove('is-drawing'), 1200);
    }
    if (el.dataset.drag === 'true') {
      const toT = (e) => { const r = el.getBoundingClientRect(); return (e.clientX - r.left) / r.width; };
      let down = false;
      el.addEventListener('pointerdown', (e) => { down = true; el.setPointerCapture?.(e.pointerId); ctl.stop(); ctl.set(toT(e)); });
      el.addEventListener('pointermove', (e) => { if (down) ctl.set(toT(e)); });
      el.addEventListener('pointerup', () => { down = false; el.dispatchEvent(new CustomEvent('wave:seek', { detail: { t: ctl.t } })); });
      el.addEventListener('pointercancel', () => { down = false; });
      el.tabIndex = 0;
      el.setAttribute('role', 'slider');
      el.setAttribute('aria-valuemin', '0');
      el.setAttribute('aria-valuemax', '100');
      el.addEventListener('keydown', (e) => {
        if (e.key === 'ArrowRight') { ctl.set(ctl.t + 0.05); e.preventDefault(); }
        if (e.key === 'ArrowLeft') { ctl.set(ctl.t - 0.05); e.preventDefault(); }
      });
      el.addEventListener('wave:move', (e) => el.setAttribute('aria-valuenow', Math.round(e.detail.t * 100)));
    }
  });

  // 오늘 화면 음절 줄: 누르면 그 소리 재생 표시
  root.querySelectorAll('[data-wave-pair]').forEach((row) => {
    const w = waveControl(row.querySelector('[data-wave]'));
    const go = () => { w.play(760, 0); };
    row.addEventListener('click', go);
    row.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } });
    row.querySelector('[data-wave]').addEventListener('wave:end', () => setTimeout(() => w.set(Number(row.querySelector('[data-wave]').dataset.onset)), 500));
  });

  // 숫자 세기
  root.querySelectorAll('[data-count]').forEach((el) => {
    const to = Number(el.dataset.count);
    if (!Number.isNaN(to)) countUp(el, to, { duration: 560, decimals: String(el.dataset.count).includes('.') ? 1 : 0 });
  });

  // 진행 막대 물 차오르기 (화면 진입 시 0 → 목표치)
  if (!reducedMotion()) {
    root.querySelectorAll('[data-progress]').forEach((bar) => {
      const target = bar.style.getPropertyValue('--p');
      if (!target || Number(target) <= 0) return;
      bar.style.setProperty('--p', '0');
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          bar.style.setProperty('--p', target);
          bar.classList.add('is-sloshing');
        });
      });
    });
  }

  // 고르기 조각
  root.querySelectorAll('[data-seg]').forEach((seg) => {
    seg.addEventListener('click', (e) => {
      const b = e.target.closest('.seg__opt');
      if (!b) return;
      seg.querySelectorAll('.seg__opt').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      seg.dispatchEvent(new CustomEvent('seg:change', { detail: { value: b.dataset.value }, bubbles: true }));
    });
  });

  // 재생 속도 단추 묶음 (값 기억 + 같은 화면 동기화)
  root.querySelectorAll('[data-speed-group]').forEach((grp) => {
    grp.addEventListener('click', (e) => {
      const b = e.target.closest('.speed-btn');
      if (!b) return;
      const val = b.dataset.speed;
      setSavedSpeed(val);
      document.querySelectorAll('[data-speed-group]').forEach((g) => {
        g.querySelectorAll('.speed-btn').forEach((x) => x.setAttribute('aria-pressed', String(x.dataset.speed === val)));
      });
      grp.dispatchEvent(new CustomEvent('speed:change', { detail: { value: val }, bubbles: true }));
    });
  });

  // 머리글 줄이기
  const head = root.querySelector('[data-shrink]');
  if (head) {
    const onScroll = () => head.classList.toggle('is-condensed', window.scrollY > 8);
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
    cleanups.push(() => window.removeEventListener('scroll', onScroll));
  }

  return () => cleanups.forEach((f) => f());
}

/** 문서 전체에 한 번: 누르는 대상마다 파문 + 손 뗄 때 스프링 (app.js가 부른다) */
export function installPressFeedback() {
  const SEL = '.btn, .opt, .type-tile, .seg__opt, .speed-btn, .hub-type-tile, .prac-step-row, .p6-place-btn, a.row, button.row, .theme-opt, .nav-item, .tab-item, [data-ripple]';
  document.addEventListener('pointerdown', (e) => {
    const el = e.target.closest(SEL);
    if (!el || el.disabled) return;
    if (el.classList.contains('tab-item') || el.classList.contains('nav-item')) return; // 탭은 색만 바뀐다
    ripple(el, e);
  });
  document.addEventListener('pointerup', (e) => {
    const el = e.target.closest('.btn-primary, .btn-play');
    if (el && !el.disabled) springBack(el);
  });
}
