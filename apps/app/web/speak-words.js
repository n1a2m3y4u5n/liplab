// 낱말 말해 보기 판(SPEAK34): 3단계 자음 ④ '자음 말해 보기', 4단계 낱말 ④ '낱말 말해 보기'.
// 문장 읽기(p5-speak.js)와 같은 녹음 → 운영 채점기(/speaking/check) → 결과 흐름을 그대로 쓰고, 문장 대신 낱말 6개 안팎을 한 판으로 읽는다.
// - 3단계: 듣기 3단계 자음 짝(listen-stages.json L3-0~L3-11, 화면 번호 3-1~3-12) 하나마다 한 판. 짝의 두(세) 소리가 다 나오게 고른다.
// - 4단계: 듣기 4단계 낱말 자료(L4 엄마·아빠·이모, 김치·국수·수저, 접수·진료·처방, 보건소·주민센터)와 독화 낱말(우유·사과·시계)로 세 판.
// - 낱말은 모두 앱에 이미 있는 낱말(듣기·독화·놀이 자료)이고, 본보기 소리는 이미 만들어 둔 기계 생성 음성(/dev-tts, git 밖)이 있는 것만 썼다.
//   새 낱말을 넣으면 tts-play.js KNOWN_KEYS 에 없으므로 서버 실시간 생성으로 넘어간다(speak-words.test.mjs 가 막는다).
import STAGES from './data/listen-stages.json' with { type: 'json' };

/** 기록 단계 번호: logRound({ k:'speak', s }) 의 s. 옛 말하기 사다리(1~5단계)와 겹치지 않게 6·7을 쓴다 */
export const WORD_STAGE = { 3: 6, 4: 7 };

/** 3단계 자음 짝 → 낱말(앞 소리 차례대로). 소리마다 첫소리(받침 판은 받침)로 들어간다.
 *  한 글자 낱말(손·밥·콩…)은 되도록 뺐다: 지금 채점기는 말소리가 0.35초보다 짧으면 결과를 보류(too_short)하는데,
 *  기계 생성 음성으로 재 보니 한 글자 낱말 9개 중 5개가 보류됐다(두 글자 이상 46개는 0개, SPEAK34 12-17). */
const CONS = {
  'L3-0': ['마늘', '모자', '사자', '수박', '다리', '도장'], // ㅁ·ㅅ·ㄷ
  'L3-1': ['나무', '나물', '냉면', '다리', '도장', '두통'], // ㄴ·ㄷ
  'L3-2': ['마늘', '모자', '마을', '나무', '나물', '눈물'], // ㅁ·ㄴ
  'L3-3': ['바다', '버스', '다리', '도장', '가방', '고기'], // ㅂ·ㄷ·ㄱ
  'L3-4': ['사자', '수박', '시장', '자전거', '주사', '지폐'], // ㅅ·ㅈ
  'L3-5': ['자전거', '주사', '지폐', '치마', '창문', '치약'], // ㅈ·ㅊ
  'L3-6': ['사과', '수박', '시계', '치마', '창문', '치약'], // ㅅ·ㅊ
  'L3-7': ['바다', '버스', '아빠', '오빠', '포도', '파스'], // ㅂ·ㅃ·ㅍ
  'L3-8': ['가방', '고기', '기차', '어깨', '카드', '코피'], // ㄱ·ㄲ·ㅋ
  'L3-9': ['다리', '도장', '딸기', '따로', '택시', '통장'], // ㄷ·ㄸ·ㅌ
  'L3-10': ['사과', '수박', '시계', '시장', '쌀', '눈썹'], // ㅅ·ㅆ (ㅆ 두 글자 낱말이 앱 자료에 눈썹뿐이라 쌀 하나만 한 글자)
  'L3-11': ['김치', '엄마', '눈물', '냉면', '가방', '통장'], // 받침 ㄴ·ㅁ·ㅇ
};
/** 4단계 낱말 판 */
const WORD_BOARDS = [
  { id: 'w4-1', name: '생활 낱말', words: ['모자', '사과', '시계', '포도', '바다', '가방'] }, // 독화·듣기 낱말과 같은 말(우유는 기계 생성 음성에서도 보류(alignment)돼 뺐다)
  { id: 'w4-2', name: '가족과 음식', words: ['엄마', '아빠', '이모', '김치', '국수', '수저'] },
  { id: 'w4-3', name: '병원과 동네', words: ['접수', '진료', '처방', '약국', '보건소', '주민센터'] },
];

const PAIRS = new Map(STAGES.pairs.map((p) => [p.id, p]));
const L3 = STAGES.pairs.filter((p) => p.ready && p.unit === 'L3');

/** 판 목록. { id, stage(3|4), name, words, pid? , no? } — 3단계는 듣기 화면과 같은 번호(3-1…) */
export const BOARDS = {
  3: L3.filter((p) => CONS[p.id]).map((p, i) => ({ id: p.id, pid: p.id, stage: 3, no: `3-${i + 1}`, set: p.set.slice(0, 3), name: `${p.set.slice(0, 3).join('·')} 말해 보기`, words: CONS[p.id] })),
  4: WORD_BOARDS.map((b, i) => ({ ...b, stage: 4, no: `4-${i + 1}` })),
};
export const boardOf = (id) => [...BOARDS[3], ...BOARDS[4]].find((b) => b.id === id) || null;
export const allWords = () => [...new Set([...BOARDS[3], ...BOARDS[4]].flatMap((b) => b.words))];

/**
 * 오늘 읽을 판 고르기. want: 주소로 받은 짝·판 id. rounds: logRound 기록.
 * 3단계는 듣기에서 자주 틀린 짝(worst)이 있으면 그 짝, 없으면 가장 오래 안 한 판(한 번도 안 했으면 자료 순서대로).
 */
export function pickBoard(stage, { want = '', worst = '', rounds = [] } = {}) {
  const list = BOARDS[stage] || [];
  if (!list.length) return null;
  const hit = list.find((b) => b.id === want);
  if (hit) return hit;
  const bad = list.find((b) => b.id === worst);
  if (bad) return bad;
  const s = WORD_STAGE[stage]; const last = new Map();
  for (const r of rounds) if (r.k === 'speak' && r.s === s && r.x) last.set(r.x, Math.max(last.get(r.x) || 0, r.t || 0));
  return list.reduce((best, b) => ((last.get(b.id) || 0) < (last.get(best.id) || 0) ? b : best), list[0]);
}

/* 낱말 하나의 목표 높낮이 띠. 문장 읽기 표(가로 60~708, 세로 54 높음~266 낮음)와 같은 칸에, 낱말 한 개를 차분하게 말하는
   평서 억양(살짝 올라갔다 끝에서 내려옴)을 그린다. 낱말마다 실제 억양을 잰 값은 아니므로 띠를 넓게 둔다(참고용) */
function wordPaths(syl) {
  const peak = syl <= 1 ? 150 : 138; const end = syl <= 1 ? 178 : 190;
  const target = `M 76 172 C 200 ${peak}, 330 ${peak - 6}, 420 ${peak} C 520 ${peak + 6}, 620 ${end - 14}, 696 ${end}`;
  const up = (y) => y - 30; const dn = (y) => y + 30;
  const band = `M 76 ${up(172)} C 200 ${up(peak)}, 330 ${up(peak - 6)}, 420 ${up(peak)} C 520 ${up(peak + 6)}, 620 ${up(end - 14)}, 696 ${up(end)} `
    + `L 696 ${dn(end)} C 620 ${dn(end - 14)}, 520 ${dn(peak + 6)}, 420 ${dn(peak)} C 330 ${dn(peak - 6)}, 200 ${dn(peak)}, 76 ${dn(172)} Z`;
  return { targetPath: target, bandPath: band, userPath: target, endY: end };
}
/** 판 → 말하기 화면 문항(p5-speak.js 가 쓰는 SPEAK_SESSION_ITEMS 와 같은 모양) */
export function boardItems(board) {
  if (!board) return [];
  return board.words.map((w, i) => ({
    n: i + 1, total: board.words.length, parts: [w], focusIdx: 0, word: true, board: board.id,
    ...wordPaths((w.match(/[가-힣]/g) || []).length),
  }));
}

/** 짝 id 가 듣기 자료에 있는지(시험용) */
export const hasPair = (pid) => PAIRS.has(pid);

/* 채점기가 결과를 보류했을 때 문장 읽기 문구('문장 끝까지' 등)를 낱말 판에 맞게. 보류 이유(reason)는 speak-rec.js 의 ABSTAIN_TEXT 와 같다 */
const WORD_NOTE = {
  too_short: '소리가 짧게 들렸어요. 조금 천천히, 또박또박 말해 볼까요?',
  too_long: '녹음이 너무 길었어요. 화면의 낱말만 말해 볼까요?',
  alignment: '낱말과 소리를 맞춰 보기 어려웠어요. 화면의 낱말을 보며 다시 말해 볼까요?',
  mismatch: '화면의 낱말과 다르게 들렸어요. 낱말을 보며 다시 말해 볼까요?',
  unsupported_text: '이 낱말은 아직 참고 결과를 낼 수 없어요. 녹음은 그대로 들어 볼 수 있어요.',
};
/** checkSentence 결과 → 낱말 판 문구로(보류 이유가 위 표에 있을 때만 text 를 바꾼다) */
export function wordNote(res) {
  if (res?.kind !== 'abstain' || !WORD_NOTE[res.reason]) return res;
  return { ...res, text: WORD_NOTE[res.reason] };
}
