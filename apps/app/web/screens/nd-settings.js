// 프로필·설정·문의 화면이 같이 쓰는 작은 부품 (모양은 nd-settings.css 의 ns-)
import { esc, at, nIcon, nPick, nSwitch, openAsk } from '../nd.js';
import { prefs, setPref } from './dc1-extra.js';
import { USER } from '../data.js';
import { haptic } from '../motion.js';
import authClient from '../auth-client.js';

/** 뒤로 + 제목. plainBack 이면 온 곳을 기억하지 않고 href 로만 간다(같은 주소 안에서 보기만 바뀔 때) */
export function nsHead({ title = '', back = '#/settings', plainBack = false, line = false } = {}) {
  return `<header class="ns-head"><a class="ns-back"${at({ href: back, 'aria-label': '뒤로', 'data-nav-back': !plainBack })}>${nIcon('back')}</a>${title ? `<h1 class="ns-head__title n-t-title${line ? ' is-line' : ''}">${esc(title)}</h1>` : ''}</header>`;
}

const MORE = nIcon('more', { cls: 'ns-row__more' });
const tagOf = (href) => (href ? 'a' : 'button');
/** 이름 한 줄 */
export const nsRow = ({ icon = '', label, href, id, attrs = {} }) => `<${tagOf(href)} class="ns-row"${at({ href, id, type: href ? undefined : 'button', ...attrs })}>${icon ? nIcon(icon) : ''}<span class="ns-row__name">${esc(label)}</span>${MORE}</${tagOf(href)}>`;
/** 작은 이름 위, 값 아래 */
export const nsRow2 = ({ label, value, href, id, attrs = {} }) => `<${tagOf(href)} class="ns-row is-two"${at({ href, id, type: href ? undefined : 'button', ...attrs })}><span class="ns-row__text"><span class="ns-row__label">${esc(label)}</span><span class="ns-row__value">${esc(value)}</span></span>${MORE}</${tagOf(href)}>`;
export const nsSwitchRow = ({ label, on, id, attrs = {} }) => `<div class="ns-row ns-switchrow"><span class="ns-row__name">${esc(label)}</span>${nSwitch({ on, label, id, attrs })}</div>`;
/** 고르는 칸. n 은 한 줄에 놓을 개수, 0 이면 한 줄에 하나씩 */
export const nsCells = ({ options, value, label, id, n = 2 }) => nPick({ options, value, label, id, cls: `ns-cells${n ? '' : ' is-list'}` }).replace('<div ', `<div style="--ns-n:${n || 1}" `);
export const nsToggle = (o) => nPick({ ...o, cls: `ns-toggle${o.cls ? ` ${o.cls}` : ''}` });

/** 글자 보통 · 글자 크게 */
export function nsSizes() {
  const big = !!prefs().big;
  const cell = (on, v, name) => `<button type="button" class="ns-size${v === 'big' ? ' is-big' : ''}" data-ns-size="${v}" aria-pressed="${on}"><span class="ns-size__a" aria-hidden="true">가</span><span class="ns-size__line" aria-hidden="true">천천히 말해 주세요</span><span class="n-t-body-b">${name}</span></button>`;
  return `<div class="ns-sizes" role="group" aria-label="글자 크기">${cell(!big, 'normal', '글자 보통')}${cell(big, 'big', '글자 크게')}</div>`;
}
/** 글자 크기 칸과 [data-ns-pref] 켜고 끄기를 붙인다. 떼는 함수를 돌려준다 */
export function bindPrefs(root, after) {
  const onClick = (e) => {
    const b = e.target.closest('[data-ns-size]'); if (!b) return;
    setPref('big', b.dataset.nsSize === 'big');
    root.querySelectorAll('[data-ns-size]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    haptic('select');
  };
  const onSwitch = (e) => {
    const k = e.target.dataset.nsPref; if (!k) return;
    setPref(k, e.detail.on); haptic('select'); after?.(k, e.detail.on);
  };
  root.addEventListener('click', onClick); root.addEventListener('n-switch', onSwitch);
  return () => { root.removeEventListener('click', onClick); root.removeEventListener('n-switch', onSwitch); };
}

/* ───────── 접었다 펴는 글 ───────── */
let foldSeq = 0;
/** items: [[질문, 답(\n 줄바꿈)]] . open 번째만 펼쳐 둔다 */
export const nsFolds = (items, open = -1) => `<div class="ns-folds">${items.map(([q, a], i) => {
  const id = `ns-fold-${foldSeq += 1}`; const on = i === open;
  return `<div class="ns-fold"><button type="button" class="ns-fold__q" aria-expanded="${on}" aria-controls="${id}"><span>${esc(q)}</span>${nIcon('more')}</button><p class="ns-fold__a" id="${id}"${on ? '' : ' hidden'}>${esc(a)}</p></div>`;
}).join('')}</div>`;
export function bindFolds(root) {
  const onClick = (e) => {
    const b = e.target.closest('.ns-fold__q'); if (!b) return;
    const on = b.getAttribute('aria-expanded') !== 'true';
    b.setAttribute('aria-expanded', String(on));
    document.getElementById(b.getAttribute('aria-controls')).hidden = !on;
  };
  root.addEventListener('click', onClick);
  return () => root.removeEventListener('click', onClick);
}

/* ───────── 창 ───────── */
/** openAsk 와 같다. form 이면 태블릿·PC에서 안쪽을 넓게 (적는 창) */
export function nsAsk({ form = false, ...opts }) {
  const o = openAsk(opts);
  o.over.classList.add('ns-ask');
  if (form) o.over.classList.add('is-form');
  return o;
}
/** 여러 개 중 하나 고르는 창 */
export function askChoice({ title, options, value, onSave }) {
  let v = value;
  const o = nsAsk({
    form: true, title,
    body: nsCells({ options, value, label: title, n: 0 }),
    actions: [{ label: '취소' }, { label: '저장하기', onClick: () => onSave(v) }],
  });
  o.win.addEventListener('n-pick', (e) => { v = e.detail.value; });
  return o;
}
/** 창 안 오류 줄 */
export const askError = () => `<p class="ns-ask__err" role="alert" hidden>${nIcon('alert')}<span></span></p>`;
export function setAskError(win, text) {
  const p = win.querySelector('.ns-ask__err'); if (!p) return;
  p.hidden = !text; p.querySelector('span').textContent = text || '';
}
/** 입력 칸 하나의 오류 (붉은 테두리 + 아래 글) */
export function setFieldError(input, text) {
  const box = input.closest('.n-field'); const id = `${input.id}-help`;
  box.classList.toggle('is-error', !!text);
  let p = box.querySelector('.n-field__help');
  if (!text) { p?.remove(); input.removeAttribute('aria-invalid'); input.removeAttribute('aria-describedby'); return; }
  if (!p) { p = document.createElement('p'); p.className = 'n-field__help'; p.id = id; p.setAttribute('role', 'alert'); box.append(p); }
  p.innerHTML = `${nIcon('alert')}<span>${esc(text)}</span>`;
  input.setAttribute('aria-invalid', 'true'); input.setAttribute('aria-describedby', id);
}
export const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/;

/* ───────── 이름 · 날짜 ───────── */
export function userName(snap = authClient.getCachedSession()) {
  return snap.authenticated && snap.user ? authClient.formatAccountLabel(snap.user) : (USER.name || '내 계정');
}
const day0 = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
export function dateWord(iso) {
  const d = new Date(iso); if (!iso || Number.isNaN(d.getTime())) return '';
  return `${d.getMonth() + 1}월 ${d.getDate()}일`;
}
export function seenWord(iso) {
  const d = new Date(iso); if (!iso || Number.isNaN(d.getTime())) return '';
  const gap = Math.round((day0(new Date()) - day0(d)) / 86400000);
  const h = d.getHours(); const hour = `${h < 12 ? '오전' : '오후'} ${h % 12 || 12}시`;
  if (gap === 0) return `오늘 ${hour}`;
  if (gap === 1) return `어제 ${hour}`;
  return dateWord(iso);
}
