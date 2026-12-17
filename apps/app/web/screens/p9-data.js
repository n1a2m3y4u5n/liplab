// P9 · 내 상황 맞춤 대화 데이터 · 기기 내 저장소 · 공용 CSS 로더
// - 모든 저장은 기기 안(localStorage)에만 둔다.
// - 금지어(치료·청력 개선·AI 평가·정확도·합격)와 평가 문구는 쓰지 않는다.

import { store, newCardId } from './dc3-extra.js';
import { apiPost } from '../auth-client.js';
import { placeTurns, lengthKey, splitThree, placeFromText } from './situation-data.js';
import { emptySetup, toApiBody, titleOf } from './situation-input.js';

let p9CssLoaded = false;
export function ensureP9CSS() {
  if (p9CssLoaded || document.querySelector('link[href*="p9-extra.css"]')) {
    p9CssLoaded = true;
    return;
  }
  p9CssLoaded = true;
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = './screens/p9-extra.css';
  link.dataset.p9Css = '1';
  document.head.appendChild(link);
}

export const P9_PLACES = [
  { id: 'hospital', label: '병원', icon: 'hospital' },
  { id: 'pharmacy', label: '약국', icon: 'hospital' },
  { id: 'bank', label: '은행', icon: 'bank' },
  { id: 'cafe', label: '카페', icon: 'storefront' },
  { id: 'mart', label: '마트', icon: 'storefront' },
  { id: 'office', label: '주민센터', icon: 'buildings' },
  { id: 'transit', label: '대중교통', icon: 'car' },
  { id: 'restaurant', label: '식당', icon: 'fork' },
  { id: 'parcel', label: '택배·우편', icon: 'storefront' },
  { id: 'meeting', label: '회의', icon: 'users' },
  { id: 'phone', label: '전화', icon: 'phone' },
];

/** 말하기 높낮이 그림에 쓰는 본보기 곡선(대화 차례마다 같은 모양을 쓴다) */
const SAMPLE_PITCH = {
  targetPath: 'M 76 218 C 156 156, 238 128, 326 142 C 414 156, 488 108, 570 118 C 626 126, 664 162, 696 196',
  bandPath: 'M 76 194 C 156 132, 238 104, 326 118 C 414 132, 488 84, 570 94 C 626 102, 664 138, 696 172 L 696 220 C 664 186, 626 150, 570 142 C 488 132, 414 180, 326 166 C 238 152, 156 180, 76 242 Z',
  userPath: 'M 76 224 C 156 166, 240 136, 326 148 C 414 160, 488 104, 570 114 C 626 122, 664 156, 696 188',
};

const SAVED_KEY = 'liplab.p9.saved.v1';

/** 현재 작성/연습 중인 세션 상태 (메모리 보관) */
export const p9State = {
  prompt: '',
  place: 'hospital',
  role: '',
  length: 'long',    // 'short' (4턴) | 'long' (8턴) — 장소 대화에서 쓴다
  variant: 0,        // 같은 장소·길이의 몇 번째 대화인지
  turns: 8,          // 내 상황 만들기: 2~12턴
  myRole: '',        // 내 역할 (비우면 적은 글로 알아서)
  otherRole: '',     // 상대 역할 (비우면 적은 글로 알아서)
  level: 'auto',     // 'auto' 내 수준대로 | 'easy' | 'normal' | 'hard'
  mode: 'all',      // 'listen' | 'lips' | 'speak' | 'all'
  swapped: {},      // { [turnId]: boolean }
  aids: {},         // 들을 차례마다 쓴 도움 { [차례 번호]: { again: 다시 듣기 수, text: 글자 봄, lips: 입 모양 봄 } } — 판 끝 분석(RESULT4)
  heard: {},        // 이번 대화에서 내 차례마다 어떻게 됐는지 { [차례 번호]: 'same'|'differ'|'typed'|'picked'|'skip' } — 끝 화면 제목이 결과와 맞게(12-15)
  bookmarked: new Set(), // 어려운 낱말
  completedOnce: false,
  customTurns: null,
  captionStart: '',
  genPromise: null, // 대화 만드는 중(로딩 화면이 기다린다)
  genNote: '',      // 만들지 못했을 때 한 줄 안내(미리 보기에 보여 줌)
  genMeta: null,    // { title, place, myRole, otherRole, model }
  setup: null,      // 내 상황 만들기 입력(자유 글 + 칩). p9-setup.js 가 처음 열 때 채운다
};

/** 보여 줄 대화가 있는지: 장소 장면이거나, 방금 만든 대화(또는 만들지 못해 예시를 보여 드린다고 알린 때)다. 주소로 바로 열면 없음 */
export function hasDialogue(scene = null) {
  return !!scene || isGenerated() || !!p9State.genNote || !!p9State.genPromise;
}
/** 내 상황 입력(없으면 빈 입력) */
export const setupNow = () => (p9State.setup ??= emptySetup());

export function isGenerated() {
  return Array.isArray(p9State.customTurns) && p9State.customTurns.length > 0 && Boolean(p9State.genMeta);
}

/** 지금 연습할 차례들. 장소 대화나 만든 대화가 없으면 빈 목록(예시 대화로 채우지 않는다) */
export function getActiveTurns() {
  if (!Array.isArray(p9State.customTurns)) return [];
  return p9State.customTurns.map((t) => ({
    ...t,
    text: p9State.swapped[t.id] && t.altText ? t.altText : t.text,
  }));
}

/** 장소 상황 대화(data/situations.json)를 대화 연습 흐름으로 적재. length: 'short'(4턴) | 'long'(8턴) */
export function loadPlaceDialogue(scene, captionStart = '', length = p9State.length, variant = 0) {
  if (!scene) return;
  const len = lengthKey(length);
  const turns = placeTurns(scene.id, len, variant);
  if (!turns) return;
  p9State.prompt = `${scene.title} 상황 대화`;
  p9State.place = scene.id;
  p9State.role = scene.role || '';
  p9State.length = len;
  p9State.variant = Number(variant) || 0;
  p9State.captionStart = captionStart;
  p9State.swapped = {};
  p9State.genMeta = null;
  p9State.customTurns = turns.map((t) => (t.speaker === 'me' ? { ...t, ...SAMPLE_PITCH } : t));
}

const keyPhrase = (t) => (t.hardWords && t.hardWords[0]) || t.text.replace(/[.?!,]/g, '').split(/\s+/).slice(0, 2).join(' ');

/** 상대 말 이해 확인 보기: 정답은 이 턴의 핵심 구절, 나머지는 다른 턴·일반 구절에서. */
function quizFor(turn, idx, all) {
  const key = keyPhrase(turn);
  const pool = [];
  all.forEach((t, j) => {
    if (j === idx) return;
    const k = t.hardWords && t.hardWords[0];   // 다른 턴의 어려운 낱말만(어색한 앞머리 토막은 쓰지 않는다)
    if (k && k !== key && !turn.text.includes(k) && !pool.includes(k)) pool.push(k);
  });
  ['다시 말씀해 주세요', '잠시 기다려 주세요', '주소를 알려 주세요', '비용이 얼마인가요'].forEach((k) => {
    if (k !== key && !pool.includes(k)) pool.push(k);
  });
  const dist = [pool[idx % pool.length], pool[(idx + 1) % pool.length]].filter((v, i, a) => v && a.indexOf(v) === i);
  while (dist.length < 2) dist.push(pool[dist.length] || '다시 말씀해 주세요');
  const best = idx % 3;
  const options = [...dist];
  options.splice(best, 0, key);
  return {
    question: '방금 상대가 말한 내용에 가장 가까운 것은 무엇인가요?',
    options,
    best,
    note: `상대가 한 말: ‘${turn.text}’`,
  };
}

/** API 응답(turns)을 대화 연습 화면이 쓰는 턴 모양으로 바꾼다. */
export function turnsFromApi(res) {
  return res.turns.map((t, i, all) => {
    const base = {
      id: `g-${i}`,
      stage: `${Math.floor(i / 2) + 1}단계`,
      speaker: t.speaker,
      speakerName: t.speaker === 'other' ? (res.other_role || '상대') : '나',
      text: t.text,
      altText: t.text,
      hardWords: (t.hardWords || []).filter((w) => t.text.includes(w)),
    };
    if (t.speaker === 'other') return { ...base, quiz: quizFor(base, i, all) };
    return {
      ...base,
      hint: t.hint || '',
      pitchParts: splitThree(t.text),
      ...SAMPLE_PITCH,
    };
  });
}

const GEN_MESSAGES = {
  GEN_UNAVAILABLE: '지금은 새 대화를 만들 수 없어요. 잠시 뒤에 다시 해 보세요.',
  GEN_FAILED: '새 대화를 만들지 못했어요. 잠시 뒤에 다시 해 보세요.',
  GEN_DECLINED: '이 상황으로는 대화를 만들 수 없어요. 일상 상황으로 다시 적어 주세요.',
  RATE_LIMITED: '대화를 너무 자주 만들었어요. 잠시 뒤에 다시 해 보세요.',
  UNAUTHENTICATED: '로그인하면 적은 상황으로 새 대화를 만들어 드려요.',
  SERVER_UNAVAILABLE: '지금은 서버에 연결할 수 없어요. 잠시 뒤에 다시 해 보세요.',
};

/** 적은 상황(자유 글 + 고른 칩)으로 서버에서 대화를 만든다. 성공하면 customTurns 를 채우고, 실패하면 한 줄 안내만 남긴다(예시 대화로 채우지 않는다). */
export function generateDialogue() {
  p9State.genNote = '';
  p9State.genMeta = null;
  p9State.customTurns = null;
  const setup = setupNow();
  const job = (async () => {
    try {
      const body = toApiBody(setup, { turns: p9State.turns, level: p9State.level });
      if (!body.situation) throw new Error('empty');
      p9State.prompt = body.situation; // 가림이 끝난 글(만드는 중 화면에 그대로 보여 준다)
      const res = await apiPost('/gen/situation', body);
      if (!res || !Array.isArray(res.turns) || res.turns.length < 2) throw new Error('empty');
      p9State.customTurns = turnsFromApi(res);
      p9State.genMeta = { title: res.title, place: res.place, myRole: res.my_role, otherRole: res.other_role, model: res.model };
      if (res.other_role) p9State.role = res.other_role;
      p9State.place = placeFromText(`${res.place} ${setup.place} ${body.situation}`) || p9State.place;
      return true;
    } catch (err) {
      p9State.customTurns = null;
      p9State.genNote = GEN_MESSAGES[err?.code] || GEN_MESSAGES.GEN_FAILED;
      return false;
    }
  })();
  p9State.genPromise = job;
  job.finally(() => { if (p9State.genPromise === job) p9State.genPromise = null; });
  return job;
}

export function getPlaceMeta(id) {
  return P9_PLACES.find((p) => p.id === id) ?? P9_PLACES[0];
}

/** 한글 문장의 첫소리(초성)만 남기는 힌트 변환 */
const CHOSEONG = ['ㄱ', 'ㄲ', 'ㄴ', 'ㄷ', 'ㄸ', 'ㄹ', 'ㅁ', 'ㅂ', 'ㅃ', 'ㅅ', 'ㅆ', 'ㅇ', 'ㅈ', 'ㅉ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ'];
export function toInitialHint(text) {
  return [...String(text || '')].map((ch) => {
    const code = ch.codePointAt(0) ?? 0;
    if (code >= 0xac00 && code <= 0xd7a3) {
      return CHOSEONG[Math.floor((code - 0xac00) / 588)];
    }
    return ch;
  }).join('');
}

/** 어려운 낱말 토글 + R3 어려웠던 말 모음(store.hardWords) 연동 */
export function toggleHardWord(word, note = '내 상황 대화') {
  if (!word) return false;
  if (p9State.bookmarked.has(word)) {
    p9State.bookmarked.delete(word);
    const idx = store.hardWords.findIndex((w) => w.text === word && w.kind === '내 상황');
    if (idx >= 0) store.hardWords.splice(idx, 1);
    return false;
  }
  p9State.bookmarked.add(word);
  if (!store.hardWords.some((w) => w.text === word)) {
    const maxId = store.hardWords.reduce((m, w) => Math.max(m, w.id || 0), 0);
    store.hardWords.unshift({ id: maxId + 1, text: word, kind: '내 상황', note });
  }
  return true;
}

/** 이 대화의 내 차례 문장들을 대화 카드(store.cards)에 저장 */
export function saveDialogueToCards() {
  const turns = getActiveTurns().filter((t) => t.speaker === 'me');
  let added = 0;
  turns.forEach((t) => {
    if (!store.cards.some((c) => c.text === t.text)) {
      store.cards.unshift({
        id: newCardId(),
        cat: '내 상황',
        text: t.text,
      });
      added += 1;
    }
  });
  return added;
}

/** 기기 내 '내 상황 목록' 읽기/쓰기 */
export function getSavedSituations() {
  try {
    const raw = localStorage.getItem(SAVED_KEY);
    if (!raw) return [];
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

/** 지금 입력과 만든 대화의 이름을 '전에 만든 상황'에 담는다(기기 안에만). 새 형식은 setup 에 입력을 통째로 둔다 */
export function saveCurrentSituation() {
  const list = getSavedSituations();
  const setup = setupNow();
  const title = (p9State.genMeta?.title || titleOf(setup) || '내 상황').trim();
  const entry = {
    id: `${Date.now()}`,
    title,
    place: p9State.place,
    role: p9State.role,
    length: p9State.length,
    mode: p9State.mode,
    date: '오늘',
    setup: JSON.parse(JSON.stringify(setup)),
    turns: p9State.turns,
  };
  const filtered = list.filter((x) => !(x.title === entry.title && x.place === entry.place));
  const next = [entry, ...filtered].slice(0, 12);
  try { localStorage.setItem(SAVED_KEY, JSON.stringify(next)); } catch { /* ignore */ }
  return next;
}

export function removeSavedSituation(id) {
  const next = getSavedSituations().filter((x) => x.id !== id);
  try { localStorage.setItem(SAVED_KEY, JSON.stringify(next)); } catch { /* ignore */ }
  return next;
}
