// DC1 도우미: 전용 CSS 붙이기 · 그림 · 답 저장 · 보기 설정 적용
import { icon, esc, toast } from '../components.js';
import { enableReminder, startReminder } from '../reminder.js';
import { DC1_ILLUST } from './dc1-illust.js';
import { usage } from '../usage-log.js';

let cssOn = false;
export function useCss() {
  if (cssOn || document.querySelector('link[href*="dc1-extra.css"]')) { cssOn = true; return; }
  cssOn = true;
  const l = document.createElement('link');
  l.rel = 'stylesheet';
  l.href = new URL('./dc1-extra.css', import.meta.url).href;
  document.head.appendChild(l);
}

/** 테마 따라 색이 바뀌는 일러스트 (인라인 SVG) */
export function illust(name, cls = '') {
  return `<div class="dc1-illust ${cls}">${DC1_ILLUST[name] ?? ''}</div>`;
}

/* ───────── 저장 (실패해도 화면은 돌아간다) ───────── */
const KEY = 'liplab.dc1.v1';
const mem = {};
function read() {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return { ...mem };
  }
}
export function get(k, d) { const v = read()[k]; return v === undefined ? d : v; }
export function set(k, v) {
  mem[k] = v;
  try { localStorage.setItem(KEY, JSON.stringify({ ...read(), [k]: v })); } catch { /* 저장 못 해도 계속 */ }
}

/* ───────── 매일 연습 알림 (P8·H1 공용, 기본 꺼짐) ───────── */
export const NOTIFY_TIMES = ['오전 9시', '오후 2시', '저녁 8시'];
export function getNotifyTime() {
  try {
    return localStorage.getItem('liplab.notify.time') || '';
  } catch {
    return '';
  }
}
export function setNotifyTime(time) {
  try {
    if (time) localStorage.setItem('liplab.notify.time', time);
    else localStorage.removeItem('liplab.notify.time');
  } catch { /* 저장 못 해도 계속 */ }
  if (time) {
    // 알림 권한은 누른 직후에 한 번 묻는다. 막혀 있으면 허용하는 법을 알려 준다.
    enableReminder().then((p) => {
      if (p === 'denied') toast('브라우저에서 알림이 막혀 있어요. 주소창의 자물쇠에서 알림을 허용해 주세요', { icon: 'info' });
      else if (p === 'unsupported') toast('이 브라우저는 알림을 지원하지 않아요', { icon: 'info' });
    });
  }
}
startReminder();

/* ───────── 보기 설정 (H1·S2 공용) ───────── */
export const PREF_DEFAULT = { big: false, bigbtn: false, silent: false, slow: false, autoplay: true, calm: false, vib: true, size: '100', balance: 0 };
export const PREF_LABEL = {
  big: '글자 크게', bigbtn: '큰 버튼', silent: '소리 없이 화면으로만', slow: '기본 속도', autoplay: '문제 시작 때 자동 재생', calm: '움직임 줄이기', vib: '진동',
};
/** 글자 크기 5단계(%): 작게 · 보통 · 조금 크게 · 크게 · 아주 크게 */
export const TEXT_SIZES = [
  { value: '90', label: '작게' }, { value: '100', label: '보통' }, { value: '120', label: '조금 크게' }, { value: '150', label: '크게' }, { value: '200', label: '아주 크게' },
];
/** 예전 저장값(보통·크게 두 가지, 크게는 '125')을 5단계로 옮긴다: 보통 → 100, 크게 → 150 */
export function sizeOf(p) {
  const v = String(p.size ?? '');
  if (TEXT_SIZES.some((t) => t.value === v)) return v === '100' && p.big ? '150' : v;
  return p.big || v === '125' ? '150' : '100';
}
export function prefs() { const p = { ...PREF_DEFAULT, ...get('prefs', {}) }; p.size = sizeOf(p); p.big = p.size !== '100'; return p; }
export function setPref(k, v) {
  const next = { ...prefs(), [k]: v };
  if (k === 'big') next.size = v ? '150' : '100';
  else if (k === 'size') { next.size = sizeOf({ size: v }); next.big = next.size !== '100'; }
  else if (k === 'slow') {
    try { localStorage.setItem('liplab.speed', v ? '0.75' : '1'); } catch { /* ignore */ }
  }
  set('prefs', next);
  applyPrefs();
  usage.setting(`pref.${k}`, typeof v === 'boolean' ? (v ? 'on' : 'off') : v); // 사용 기록: 글자 크기·진동 같은 설정을 바꾼 것(이름과 고른 값만)
}
export function applyPrefs() {
  const p = prefs();
  const el = document.documentElement;
  const scale = String(p.size);
  if (Number(scale) > 100) el.dataset.textScale = scale; else delete el.dataset.textScale;
  if (scale === '90') el.dataset.textSmall = '1'; else delete el.dataset.textSmall;
  el.dataset.dc1Bigbtn = String(!!p.bigbtn);
  el.dataset.haptic = p.vib ? 'on' : 'off';
  el.dataset.slow = String(!!p.slow);
  el.dataset.silent = String(!!p.silent);
  try { localStorage.setItem('liplab.haptic', p.vib ? 'on' : 'off'); } catch { /* 저장 못 해도 계속 */ }
  if (p.calm) el.dataset.reduceMotion = 'true'; else delete el.dataset.reduceMotion;
}

/* ───────── 고르기 줄 ───────── */
export function choiceList(options, { selected, small = false, label = '보기 고르기' } = {}) {
  return `<div class="dc1-choices" role="radiogroup" aria-label="${esc(label)}">${options.map((o, i) => {
    const on = o === selected;
    return `<button type="button" class="dc1-choice${small ? ' dc1-choice--sm' : ''}${on ? ' is-selected' : ''}" role="radio" aria-checked="${on}" data-choice="${esc(o)}" data-ripple>
      <span class="dc1-choice__key num" aria-hidden="true">${i + 1}</span>
      <span class="dc1-choice__text">${esc(o)}</span>
      <span class="dc1-choice__radio" aria-hidden="true">${icon('check', { size: 'xs' })}</span>
    </button>`;
  }).join('')}</div>`;
}

/** 고르기 줄 묶음에 누르기를 붙인다. onPick(value) */
export function bindChoices(root, onPick) {
  const items = [...root.querySelectorAll('[data-choice]')];
  const pick = (el) => {
    items.forEach((x) => { const on = x === el; x.classList.toggle('is-selected', on); x.setAttribute('aria-checked', String(on)); });
    onPick(el.dataset.choice, el);
  };
  items.forEach((el) => el.addEventListener('click', () => pick(el)));
  return { items, pick: (i) => items[i] && pick(items[i]) };
}

/** 단계 목록(PC 왼쪽) */
export function guideList(steps, now) {
  return `<ul class="dc1-guide" aria-label="단계">${steps.map((s, i) => `<li class="${i < now ? 'is-done' : i === now ? 'is-now' : ''}"><span>${esc(s)}</span>${i < now ? icon('check', { size: 'xs' }) : ''}</li>`).join('')}</ul>`;
}
