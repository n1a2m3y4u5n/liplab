// DC3 (카드·기록 묶음) 공용 보조: 전용 CSS 불러오기, 일러스트 채우기, 화면 사이 공유 상태
// 공용 파일은 고치지 않고 이 파일과 dc3-extra.css만 더한다.
import { CARDS, TOGETHER_LINES, QUICK_CARDS } from '../data.js';
import { DC3_ILLUST } from './dc3-illust.js';
import { isExhibit } from '../exhibit.js';

const cssUrl = new URL('./dc3-extra.css', import.meta.url).href;
if (!document.querySelector('link[href*="dc3-extra.css"]')) {
  const l = document.createElement('link');
  l.rel = 'stylesheet';
  l.href = cssUrl;
  l.dataset.dc3 = '';
  document.head.appendChild(l);
}

/* ───────── 일러스트 (인라인 SVG — 테마 변수 자동 상속, 외부 경로 404 방지) ───────── */
export const illustSlot = (name, cls = '') => `<div class="dc3-illust ${cls}" data-illust="${name}" aria-hidden="true">${DC3_ILLUST[name] ?? ''}</div>`;
export async function fillIllust(root) {
  const slots = [...root.querySelectorAll('[data-illust]')];
  slots.forEach((el) => {
    if (!el.innerHTML.trim()) {
      el.innerHTML = DC3_ILLUST[el.dataset.illust] ?? '';
    }
  });
}

/* ───────── 화면 사이 공유 상태 (새로 고치면 처음으로) ───────── */
let nextId = 1;
// 실제 서비스 모드는 빈 상태로 시작한다(저장한 카드·어려웠던 말은 내가 만든 것만). 시안 값은 전시 모드에서만.
const SEED = isExhibit();
export const store = {
  cards: SEED ? CARDS.map((c) => ({ id: nextId++, ...c })) : [],
  together: TOGETHER_LINES.map((text, i) => ({ id: i + 1, text, on: true })),
  hardWords: SEED ? [
    { id: 1, text: '소 / 조', kind: '듣기', note: '첫소리 ㅅ·ㅈ' },
    { id: 2, text: '처방전은 어디서 받나요?', kind: '상황 대화', note: '병원 수납' },
    { id: 3, text: '오이 / 우유', kind: '독화', note: '둥근 입술 ㅗ·ㅜ' },
    { id: 4, text: '천천히 말씀해 주세요', kind: '말하기', note: '부탁 문장' },
    { id: 5, text: '삼천오백 원', kind: '듣기', note: '숫자 구별' },
    { id: 6, text: '2번 진료실로 들어오세요', kind: '상황 대화', note: '병원 안내' },
  ] : [],
};
export const newCardId = () => nextId++;

/* 작업 WIRE: 카드·어려웠던 말·함께 카드는 기기 안에 남긴다(바뀐 게 있을 때만, 화면을 옮기거나 닫을 때 저장) */
const SHARED_KEY = 'liplab.r5.shared.v1';
const sharedSig = () => JSON.stringify([store.cards, store.hardWords, store.together]);
let lastSig = sharedSig();
try {
  const raw = JSON.parse(localStorage.getItem(SHARED_KEY) || 'null');
  if (raw) {
    if (Array.isArray(raw.cards)) store.cards = raw.cards;
    if (Array.isArray(raw.hardWords)) store.hardWords = raw.hardWords;
    if (Array.isArray(raw.together)) store.together = raw.together;
    nextId = Math.max(nextId, ...store.cards.map((c) => (Number(c.id) || 0) + 1), ...store.together.map((c) => (Number(c.id) || 0) + 1));
    lastSig = sharedSig();
  }
} catch { /* 처음 값 유지 */ }
export function saveShared() {
  try {
    const sig = sharedSig();
    if (sig === lastSig) return;
    localStorage.setItem(SHARED_KEY, JSON.stringify({ cards: store.cards, hardWords: store.hardWords, together: store.together }));
    lastSig = sig;
  } catch { /* 저장 못 해도 계속 */ }
}
if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', saveShared);
  window.addEventListener('hashchange', saveShared);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') saveShared(); });
}
export const SHOW_SEQ = QUICK_CARDS;

export const showHref = (text) => `#/cards/show?text=${encodeURIComponent(text)}`;

/* ───────── 기록 화면(T4·R1·R2·R4) 공용 시안 예시 데이터 ───────── */
export const TYPE_PROGRESS = [
  { key: 'listen', name: '듣기', icon: 'ear', done: 3, total: 6, unit: '단계', href: '#/practice?type=listen' },
  { key: 'lips', name: '독화', icon: 'lips', done: 2, total: 5, unit: '단계', href: '#/practice?type=lips' },
  { key: 'speak', name: '말하기', icon: 'mic', done: 2, total: 5, unit: '단계', href: '#/practice?type=speak' },
  { key: 'talk', name: '상황 대화', icon: 'chat', done: 1, total: 4, unit: '곳', href: '#/practice?type=talk' },
];

export const TOP_CONFUSED = [
  { pair: 'ㅅ ↔ ㅈ', a: 'ㅅ', b: 'ㅈ', acc: 58, count: 14, href: '#/practice/review?pair=sj' },
  { pair: 'ㅍ ↔ ㅂ', a: 'ㅍ', b: 'ㅂ', acc: 64, count: 9, href: '#/practice/review?pair=pb' },
  { pair: 'ㅗ ↔ ㅜ', a: 'ㅗ', b: 'ㅜ', acc: 68, count: 7, href: '#/practice/review?pair=ou' },
];

export const LIP_GROUPS = [
  { id: 'closed', label: '입술 닫힘', chars: ['ㅁ', 'ㅂ', 'ㅍ'] },
  { id: 'round', label: '둥근 입술', chars: ['ㅗ', 'ㅜ', 'ㅠ'] },
  { id: 'spread', label: '펴진 입술', chars: ['ㅣ', 'ㅔ', 'ㅐ'] },
  { id: 'open', label: '크게 벌림', chars: ['ㅏ', 'ㅓ', 'ㅑ'] },
  { id: 'teeth', label: '이가 보임', chars: ['ㅅ', 'ㅈ', 'ㅊ'] },
  { id: 'hidden', label: '안 보임', chars: ['ㄱ', 'ㄴ', 'ㄷ', 'ㄹ', 'ㅎ'] },
];

export const SPEAK_DONE_SET = new Set(['ㅁ', 'ㄴ', 'ㅇ', 'ㅏ', 'ㅗ', 'ㅜ', 'ㅣ', 'ㅅ', 'ㅈ']);

export const PAST_SESSIONS = [
  { date: '12월 9일', type: '듣기', typeKey: 'listen', count: 12, wrong: 2, href: '#/practice/review?from=listen' },
  { date: '12월 8일', type: '독화', typeKey: 'lips', count: 8, wrong: 1, href: '#/practice/review?from=lipread' },
  { date: '12월 6일', type: '말하기', typeKey: 'speak', count: 6, wrong: 0, href: '#/practice/speak' },
  { date: '12월 4일', type: '상황 대화', typeKey: 'talk', count: 10, wrong: 3, href: '#/practice/review?from=situation' },
];

export const CAL_MONTH = {
  title: '2026년 12월',
  startOffset: 1, // 2026-12-01 is Tuesday (Mon=0, Tue=1)
  daysInMonth: 31,
  today: 10,
  practiced: new Set([1, 2, 4, 6, 8, 9, 10]),
};

/** 글자가 상자(안쪽 여백 빼고) 안에 꽉 차도록 글자 크기를 맞춘다 */
export function fitText(box, el, { min = 28, max = 420, scale = 1 } = {}) {
  const cs = getComputedStyle(box);
  const w = box.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
  const h = box.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
  if (w <= 0 || h <= 0) return;
  let lo = min; let hi = max;
  for (let i = 0; i < 14; i++) {
    const mid = (lo + hi) / 2;
    el.style.fontSize = `${mid}px`;
    if (el.scrollWidth <= w + 1 && el.offsetHeight <= h) lo = mid; else hi = mid;
  }
  el.style.fontSize = `${Math.max(min, Math.floor(lo * scale))}px`;
}
