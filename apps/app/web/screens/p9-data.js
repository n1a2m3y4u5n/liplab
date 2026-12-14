// P9 · 내 상황 맞춤 대화 데이터 · 기기 내 저장소 · 공용 CSS 로더
// - 모든 저장은 기기 안(localStorage)에만 둔다.
// - 금지어(치료·청력 개선·AI 평가·정확도·합격)와 평가 문구는 쓰지 않는다.

import { store, newCardId } from './dc3-extra.js';
import { apiPost } from '../auth-client.js';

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

export const P9_EXAMPLES = [
  { text: '다음 주 치과 스케일링', place: 'hospital', role: '의사' },
  { text: '학부모 상담', place: 'school', role: '선생님' },
  { text: '은행 대출 상담', place: 'bank', role: '직원' },
  { text: '회사 면접', place: 'work', role: '면접관' },
  { text: '약국에서 약 묻기', place: 'store', role: '약사' },
];

export const P9_PLACES = [
  { id: 'hospital', label: '병원', icon: 'hospital' },
  { id: 'bank', label: '은행', icon: 'bank' },
  { id: 'work', label: '직장', icon: 'briefcase' },
  { id: 'school', label: '학교', icon: 'school' },
  { id: 'store', label: '가게', icon: 'storefront' },
  { id: 'phone', label: '전화', icon: 'phone' },
];

export const P9_ROLES = [
  { id: '의사', label: '의사' },
  { id: '직원', label: '직원' },
  { id: '선생님', label: '선생님' },
  { id: '면접관', label: '면접관' },
  { id: '약사', label: '약사' },
  { id: '상담원', label: '상담원' },
];

export const P9_LENGTHS = [
  { id: 'short', label: '짧게', meta: '4턴', turns: 4 },
  { id: 'normal', label: '보통', meta: '8턴', turns: 8 },
];

export const P9_MODES = [
  { id: 'listen', label: '듣고 이해하기', icon: 'ear', type: 'listen' },
  { id: 'lips', label: '입모양 보고 이해하기', icon: 'lips', type: 'lips' },
  { id: 'speak', label: '내 차례 말하기', icon: 'mic', type: 'speak' },
  { id: 'all', label: '셋 다', icon: 'chat', type: 'talk' },
];

/** 치과 스케일링 8턴 시안 예시 대화 (접수 → 증상 묻기 → 마취 여부 → 끝나고 주의 사항) */
export const DENTAL_TURNS = [
  {
    id: 't1',
    stage: '접수',
    speaker: 'other',
    speakerName: '치과 직원',
    text: '안녕하세요, 김지은 님 맞으세요? 오늘 스케일링 예약으로 오셨죠?',
    altText: '어서 오세요, 김지은 님. 오늘 치석 제거 예약하신 것 맞으세요?',
    hardWords: ['스케일링', '예약'],
    quiz: {
      question: '상대가 방금 확인한 내용은 무엇인가요?',
      options: ['오늘 스케일링 예약 여부', '처방전 재발급 여부', '주차권 등록 여부'],
      best: 0,
      note: '접수 창구에서는 이름과 오늘 예약한 진료 내용을 먼저 확인해요.',
    },
  },
  {
    id: 't2',
    stage: '접수',
    speaker: 'me',
    speakerName: '나',
    text: '네, 맞아요. 제가 소리를 잘 못 들어서 천천히 말씀해 주시면 좋겠어요.',
    altText: '네, 김지은입니다. 앞을 보면서 또박또박 말씀해 주세요.',
    hardWords: [],
    pitchParts: ['네, 맞아요.', '천천히 말씀해', '주시면 좋겠어요.'],
    targetPath: 'M 76 218 C 156 156, 238 128, 326 142 C 414 156, 488 108, 570 118 C 626 126, 664 162, 696 196',
    bandPath: 'M 76 194 C 156 132, 238 104, 326 118 C 414 132, 488 84, 570 94 C 626 102, 664 138, 696 172 L 696 220 C 664 186, 626 150, 570 142 C 488 132, 414 180, 326 166 C 238 152, 156 180, 76 242 Z',
    userPath: 'M 76 224 C 156 166, 240 136, 326 148 C 414 160, 488 104, 570 114 C 626 122, 664 156, 696 188',
  },
  {
    id: 't3',
    stage: '증상 묻기',
    speaker: 'other',
    speakerName: '의사',
    text: '네, 알겠습니다. 요즘 양치할 때 잇몸에서 피가 나거나 시린 곳이 있으셨어요?',
    altText: '알겠습니다. 찬물 마실 때 시리거나 붓는 쪽이 있으세요?',
    hardWords: ['잇몸', '시린 곳'],
    quiz: {
      question: '의사가 물어본 증상은 무엇인가요?',
      options: ['잇몸 출혈이나 시림', '턱관절 통증 여부', '어지럼증 여부'],
      best: 0,
      note: '스케일링 전에는 잇몸 출혈이나 유독 시린 부위를 미리 확인해요.',
    },
  },
  {
    id: 't4',
    stage: '증상 묻기',
    speaker: 'me',
    speakerName: '나',
    text: '오른쪽 아래 어금니 쪽이 가끔 시려요. 그쪽만 조금 살살 해 주세요.',
    altText: '오른쪽 아래쪽이 찬물에 시린 편이에요. 천천히 부탁드려요.',
    hardWords: ['어금니'],
    pitchParts: ['오른쪽 아래가', '가끔 시려요.', '살살 해 주세요.'],
    targetPath: 'M 76 206 C 160 148, 244 138, 336 150 C 428 162, 502 122, 582 114 C 636 108, 668 148, 696 184',
    bandPath: 'M 76 182 C 160 124, 244 114, 336 126 C 428 138, 502 98, 582 90 C 636 84, 668 124, 696 160 L 696 208 C 668 172, 636 132, 582 138 C 502 146, 428 186, 336 174 C 244 162, 160 172, 76 230 Z',
    userPath: 'M 76 212 C 160 156, 244 144, 336 154 C 428 164, 502 126, 582 120 C 636 114, 668 150, 696 180',
  },
  {
    id: 't5',
    stage: '마취 여부',
    speaker: 'other',
    speakerName: '의사',
    text: '오른쪽 아래는 조심할게요. 혹시 많이 시리시면 바르는 마취를 해 드릴까요?',
    altText: '시린 곳은 약하게 할게요. 원하시면 표면 마취를 먼저 발라 드릴까요?',
    hardWords: ['바르는 마취'],
    quiz: {
      question: '의사가 제안한 방법은 무엇인가요?',
      options: ['바르는 마취', '엑스레이 촬영', '약 처방'],
      best: 0,
      note: '시림이 걱정될 때는 가글형이나 바르는 마취를 요청할 수 있어요.',
    },
  },
  {
    id: 't6',
    stage: '마취 여부',
    speaker: 'me',
    speakerName: '나',
    text: '네, 바르는 마취로 부탁드릴게요. 불편하면 왼손을 들겠습니다.',
    altText: '일단 마취 없이 해 보고, 많이 시리면 왼손을 들게요.',
    hardWords: [],
    pitchParts: ['바르는 마취로', '부탁드릴게요.', '왼손을 들게요.'],
    targetPath: 'M 76 212 C 158 164, 242 150, 334 156 C 426 162, 504 116, 582 108 C 636 102, 670 138, 696 176',
    bandPath: 'M 76 188 C 158 140, 242 126, 334 132 C 426 138, 504 92, 582 84 C 636 78, 670 114, 696 152 L 696 200 C 670 162, 636 126, 582 132 C 504 140, 426 186, 334 180 C 242 174, 158 188, 76 236 Z',
    userPath: 'M 76 216 C 158 170, 242 154, 334 160 C 426 166, 504 122, 582 114 C 636 108, 670 142, 696 172',
  },
  {
    id: 't7',
    stage: '끝나고 주의 사항',
    speaker: 'other',
    speakerName: '의사',
    text: '스케일링 다 끝났어요. 오늘 하루는 너무 뜨겁거나 매운 음식은 피하시고, 가글만 가볍게 하세요.',
    altText: '모두 마쳤습니다. 오늘은 자극적인 음식과 탄산음료만 피해 주세요.',
    hardWords: ['가글', '매운 음식'],
    quiz: {
      question: '오늘 하루 피하라고 안내한 음식은 무엇인가요?',
      options: ['뜨겁거나 매운 음식', '미지근한 물', '부드러운 흰죽'],
      best: 0,
      note: '스케일링 직후에는 잇몸이 예민해서 자극적인 음식을 하루쯤 피해요.',
    },
  },
  {
    id: 't8',
    stage: '끝나고 주의 사항',
    speaker: 'me',
    speakerName: '나',
    text: '감사합니다. 다음 정기 검진은 언제쯤 다시 오면 될까요?',
    altText: '고맙습니다. 주의 사항을 메모로 하나 적어 주실 수 있나요?',
    hardWords: ['정기 검진'],
    pitchParts: ['감사합니다.', '다음 검진은', '언제 오면 될까요?'],
    targetPath: 'M 76 210 C 160 172, 242 162, 332 166 C 422 170, 500 134, 580 110 C 636 94, 672 78, 696 68',
    bandPath: 'M 76 186 C 160 148, 242 138, 332 142 C 422 146, 500 110, 580 86 C 636 70, 672 54, 696 44 L 696 92 C 672 102, 636 118, 580 134 C 500 158, 422 194, 332 190 C 242 186, 160 196, 76 234 Z',
    userPath: 'M 76 214 C 160 176, 242 166, 332 170 C 422 174, 500 140, 580 116 C 636 100, 672 84, 696 74',
  },
];

const SAVED_KEY = 'liplab.p9.saved.v1';

/** 현재 작성/연습 중인 세션 상태 (메모리 보관) */
export const p9State = {
  prompt: '다음 주 치과 스케일링',
  place: 'hospital',
  role: '의사',
  length: 'normal', // 'short' (4턴) | 'normal' (8턴)
  turns: 6,          // 자유 길이 2~12턴 (사장님 12-10 '길이를 좀 더 자유롭게')
  myRole: '',        // 내 역할 (비우면 적은 글로 알아서)
  otherRole: '',     // 상대 역할 (비우면 적은 글로 알아서)
  level: 'auto',     // 'auto' 내 수준대로 | 'easy' | 'normal' | 'hard'
  mode: 'all',      // 'listen' | 'lips' | 'speak' | 'all'
  swapped: {},      // { [turnId]: boolean }
  bookmarked: new Set(), // 어려운 낱말
  completedOnce: false,
  customTurns: null,
  captionStart: '',
  genPromise: null, // 대화 만드는 중(로딩 화면이 기다린다)
  genNote: '',      // 만들지 못했을 때 한 줄 안내(미리 보기에 보여 줌)
  genMeta: null,    // { title, place, myRole, otherRole, model }
};

/** 보여 줄 대화가 있는지: 장소 장면이거나, 방금 만든 대화(또는 만들지 못해 예시를 보여 드린다고 알린 때)다. 주소로 바로 열면 없음 */
export function hasDialogue(scene = null) {
  return !!scene || isGenerated() || !!p9State.genNote || !!p9State.genPromise;
}

export function isGenerated() {
  return Array.isArray(p9State.customTurns) && p9State.customTurns.length > 0 && Boolean(p9State.genMeta);
}

export function getActiveTurns() {
  if (Array.isArray(p9State.customTurns) && p9State.customTurns.length) {
    return p9State.customTurns.map((t) => ({
      ...t,
      text: p9State.swapped[t.id] && t.altText ? t.altText : t.text,
    }));
  }
  const want = Math.max(2, Math.min(12, Number(p9State.turns) || (p9State.length === 'short' ? 4 : 8)));
  const base = want <= 4
    ? [DENTAL_TURNS[0], DENTAL_TURNS[1], DENTAL_TURNS[4], DENTAL_TURNS[5]].slice(0, want)
    : DENTAL_TURNS.slice(0, Math.min(want, DENTAL_TURNS.length)); // 시안: 예시 대화가 8턴이라 그 이상은 생성 서버 연결 뒤
  return base.map((t) => ({
    ...t,
    text: p9State.swapped[t.id] ? t.altText : t.text,
  }));
}

/** P6 장소 상황 대화를 P9-4 대화 연습 흐름으로 변환해 적재 */
export function loadPlaceDialogue(scene, captionStart = 'initial') {
  if (!scene) return;
  p9State.prompt = `${scene.title} 상황 대화`;
  p9State.place = scene.id || 'hospital';
  p9State.role = scene.role || '직원';
  p9State.captionStart = captionStart;
  p9State.swapped = {};

  const turns = [];
  const phrases = scene.phrases || [];
  const cards = scene.cards || [];
  const sampleBand = DENTAL_TURNS[1].bandPath;
  const sampleTarget = DENTAL_TURNS[1].targetPath;
  const sampleUser = DENTAL_TURNS[1].userPath;

  phrases.slice(0, 3).forEach((ph, idx) => {
    const others = phrases.filter((_, j) => j !== idx).map((x) => x.key || x.part);
    const keyWord = ph.key || ph.part;
    const opts = [keyWord, others[0] || '대기 번호', others[1] || '주차 안내'];
    turns.push({
      id: `pl-o-${idx}`,
      stage: ph.part || `${idx + 1}단계`,
      speaker: 'other',
      speakerName: scene.role || '직원',
      text: ph.text,
      altText: ph.text,
      hardWords: keyWord ? [keyWord] : [],
      quiz: {
        question: '방금 상대가 안내한 핵심 내용은 무엇인가요?',
        options: opts,
        best: 0,
        note: `${ph.part} 단계에서는 ‘${keyWord}’ 표현이 자주 나와요.`,
      },
    });
    const myLine = cards[idx % Math.max(1, cards.length)] || '천천히 한 번 더 말씀해 주시겠어요?';
    turns.push({
      id: `pl-m-${idx}`,
      stage: ph.part || `${idx + 1}단계`,
      speaker: 'me',
      speakerName: '나',
      text: myLine,
      altText: myLine,
      hardWords: [],
      pitchParts: myLine.split(' ').slice(0, 3),
      targetPath: sampleTarget,
      bandPath: sampleBand,
      userPath: sampleUser,
    });
  });

  p9State.customTurns = turns;
}

const API_PLACE = [
  [/치과|병원|의원|약국|진료|검진/, 'hospital'], [/은행|통장|대출|카드/, 'bank'], [/학교|학원|교실|선생/, 'school'],
  [/회사|직장|회의|면접|사무/, 'work'], [/전화|콜센터/, 'phone'], [/가게|카페|식당|마트|편의점|미용|택배|매장/, 'store'],
];

/** 말을 3토막(높낮이 선 아래 글자)으로 나눈다. */
function splitThree(text) {
  const words = String(text).split(/\s+/).filter(Boolean);
  if (words.length < 3) return [text, '', ''];
  const out = ['', '', ''];
  words.forEach((w, i) => {
    const k = Math.min(2, Math.floor((i * 3) / words.length));
    out[k] += (out[k] ? ' ' : '') + w;
  });
  return out;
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
  const sample = DENTAL_TURNS[1];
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
      targetPath: sample.targetPath,
      bandPath: sample.bandPath,
      userPath: sample.userPath,
    };
  });
}

const GEN_MESSAGES = {
  GEN_UNAVAILABLE: '지금은 새 대화를 만들 수 없어서 예시 대화를 보여 드려요.',
  GEN_FAILED: '새 대화를 만들지 못해서 예시 대화를 보여 드려요. 잠시 뒤에 다시 해 보세요.',
  GEN_DECLINED: '이 상황으로는 대화를 만들 수 없어서 예시 대화를 보여 드려요. 일상 상황으로 다시 적어 주세요.',
  RATE_LIMITED: '대화를 너무 자주 만들었어요. 잠시 뒤에 다시 해 보세요. 지금은 예시 대화예요.',
  UNAUTHENTICATED: '로그인하면 적은 상황으로 새 대화를 만들어 드려요. 지금은 예시 대화예요.',
  SERVER_UNAVAILABLE: '지금은 서버에 연결할 수 없어서 예시 대화를 보여 드려요.',
};

/** 적은 상황으로 서버에서 대화를 만든다. 성공하면 customTurns를 채우고, 실패하면 예시 대화로 두고 한 줄 안내를 남긴다. */
export function generateDialogue() {
  const text = (p9State.prompt || '').trim();
  p9State.genNote = '';
  p9State.genMeta = null;
  p9State.customTurns = null;
  const job = (async () => {
    try {
      const body = { situation: text.slice(0, 200), turns: p9State.turns, difficulty: p9State.level };
      if ((p9State.myRole || '').trim()) body.my_role = p9State.myRole.trim().slice(0, 30);
      if ((p9State.otherRole || '').trim()) body.other_role = p9State.otherRole.trim().slice(0, 30);
      const res = await apiPost('/gen/situation', body);
      if (!res || !Array.isArray(res.turns) || res.turns.length < 2) throw new Error('empty');
      p9State.customTurns = turnsFromApi(res);
      p9State.genMeta = { title: res.title, place: res.place, myRole: res.my_role, otherRole: res.other_role, model: res.model };
      if (res.other_role) p9State.role = res.other_role;
      const hit = API_PLACE.find(([re]) => re.test(`${res.place} ${text}`));
      if (hit) p9State.place = hit[1];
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

export function getModeMeta(id) {
  return P9_MODES.find((m) => m.id === id) ?? P9_MODES[3];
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

export function saveCurrentSituation() {
  const list = getSavedSituations();
  const title = (p9State.prompt || '다음 주 치과 스케일링').trim();
  const entry = {
    id: `${Date.now()}`,
    title,
    place: p9State.place,
    role: p9State.role,
    length: p9State.length,
    mode: p9State.mode,
    date: '오늘',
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

export function loadSituationIntoState(item) {
  if (!item) return;
  p9State.prompt = item.title || '다음 주 치과 스케일링';
  p9State.place = item.place || 'hospital';
  p9State.role = item.role || '의사';
  p9State.length = item.length || 'normal';
  p9State.mode = item.mode || 'all';
  p9State.customTurns = null;
  p9State.captionStart = '';
}

/** 적은 글에서 장소·상대 역할을 알아서 고름 (P6 입력창·P9-1 공용) */
const PLACE_WORDS = [
  ['hospital', '의사', /병원|치과|진료|약|의원|검진|수술|스케일링|간호/],
  ['bank', '직원', /은행|대출|통장|계좌|카드|적금|송금/],
  ['school', '선생님', /학교|학부모|선생님|담임|수업|학원/],
  ['work', '면접관', /면접|입사/],
  ['work', '직원', /회사|직장|회의|상사|팀장|출근|보고/],
  ['phone', '상담원', /전화|콜센터|상담원|고객센터|예약/],
  ['store', '직원', /가게|카페|식당|주문|편의점|마트|미용실|택배/],
];
export function guessPlaceRole(text) {
  for (const [place, role, re] of PLACE_WORDS) if (re.test(text)) return { place, role };
  return { place: 'store', role: '직원' };
}
