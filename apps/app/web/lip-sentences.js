// 입 모양 3단계 '문장 읽기' 자료와 규칙 (화면 없이 node 로 시험한다: lip-sentences.test.mjs)
// - 문장은 이미 앱에 있는 말하기 문장(data.js SPEAK_SENTENCES)·상황 대화(data/situations.json)·병원 문장에서 2~4어절 일상 문장만 골랐다.
//   3D 얼굴(practice-3d.js buildMouthTrack)은 한글이면 어떤 문장이든 입 움직임을 만든다. 숫자·영문은 입 움직임이 없어서 넣지 않았다.
// - 보기 4개: 정답 + 입 모양이 가장 비슷한 문장 3개. 입 모양 비슷함은 글자마다 (입술 닫힘·혀끝·안쪽) 첫소리, (벌림·옆으로 폄·둥글게) 모음,
//   (입술 닫힘·그 밖) 받침을 묶어 비교한다. 소리는 다르지만 입만 보면 헷갈리는 짝이 보기로 나온다.
import { lipHint } from './lip-hint.js';

export const SENTENCES = [
  { text: '처음 오셨어요?', where: '병원' },
  { text: '어디가 불편해서 오셨어요?', where: '병원' },
  { text: '머리가 아파요.', where: '병원' },
  { text: '어제부터 열이 났어요.', where: '병원' },
  { text: '열이 나세요?', where: '병원' },
  { text: '드시는 약 있으세요?', where: '병원' },
  { text: '예약하고 왔어요.', where: '병원' },
  { text: '이틀 전부터 목이 아파요.', where: '병원' },
  { text: '신분증 보여 주시겠어요?', where: '병원' },
  { text: '처방전 주시겠어요?', where: '약국' },
  { text: '이 약은 언제 먹어요?', where: '약국' },
  { text: '이거 얼마예요?', where: '가게' },
  { text: '물 좀 주세요.', where: '가게' },
  { text: '카드로 계산할게요.', where: '가게' },
  { text: '포장해 주세요.', where: '가게' },
  { text: '봉투 필요하세요?', where: '가게' },
  { text: '할인 쿠폰 있으세요?', where: '가게' },
  { text: '찾으시는 물건 있으세요?', where: '가게' },
  { text: '어서 오세요. 주문하시겠어요?', where: '카페' },
  { text: '드시고 가세요?', where: '카페' },
  { text: '시럽은 넣어 드릴까요?', where: '카페' },
  { text: '몇 분이세요?', where: '식당' },
  { text: '어서 오세요. 예약하셨어요?', where: '식당' },
  { text: '메뉴판 좀 보여 주세요.', where: '식당' },
  { text: '조금만 맵게 해 주세요.', where: '식당' },
  { text: '하나 추가해 주세요.', where: '식당' },
  { text: '어디까지 가세요?', where: '길' },
  { text: '길을 찾으세요?', where: '길' },
  { text: '통장을 새로 만들고 싶어요.', where: '은행' },
  { text: '무엇을 보내세요?', where: '우체국' },
  { text: '화면 잘 보이세요?', where: '회의' },
  { text: '천천히 말해 주세요.', where: '일상' },
  { text: '오늘 날씨가 좋네요.', where: '일상' },
  { text: '도와주셔서 고맙습니다.', where: '일상' },
  { text: '다시 한번 말해 주시겠어요?', where: '일상' },
  { text: '고맙습니다. 기다릴게요.', where: '일상' },
];
export const ROUND = 6; // 한 판 문제 수

const ONSET = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';
const ONSET_GROUP = 'GGDDDDBBBDDGDDDGDBG'; // B 입술 닫힘 · D 혀끝(이 사이가 보임) · G 안쪽(입술 모양은 모음을 따른다)
const VOWEL_GROUP = 'AEAEEEEEOOOOOOOOOOIII'; // ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ → A 크게 벌림 · E 가운데 · O 둥글게 · I 옆으로 폄
const CODA_LIPS = new Set([10, 14, 16, 17, 18, 26]); // 받침 중 입술이 닫히는 것: ㄻ ㄿ ㅁ ㅂ ㅄ ㅍ

/** 글자마다 입 모양 묶음 [첫소리, 모음, 받침]. 한글이 아닌 것은 빼고, 띄어쓰기는 '|' */
export function lipCode(text) {
  const out = [];
  for (const ch of String(text).normalize('NFC')) {
    const c = ch.codePointAt(0) - 0xac00;
    if (c >= 0 && c <= 11171) {
      const o = Math.floor(c / 588); const v = Math.floor((c % 588) / 28); const k = c % 28;
      out.push(ONSET_GROUP[o] + VOWEL_GROUP[v] + (CODA_LIPS.has(k) ? 'B' : '-'));
    } else if (/\s/.test(ch) && out.length && out[out.length - 1] !== '|') out.push('|');
  }
  while (out[out.length - 1] === '|') out.pop();
  return out;
}
export const wordCount = (text) => String(text).trim().split(/\s+/).filter(Boolean).length;

/** 두 문장의 입 모양 거리(0 = 똑같아 보임). 글자 단위 편집 거리(글자끼리는 다른 부분 수/3) ÷ 긴 쪽 길이 + 어절 수 차이 */
export function lipDistance(a, b) {
  const x = lipCode(a); const y = lipCode(b);
  const sub = (p, q) => (p === q ? 0 : (p === '|' || q === '|') ? 1 : [0, 1, 2].filter((i) => p[i] !== q[i]).length / 3);
  let prev = Array.from({ length: y.length + 1 }, (_, j) => j);
  for (let i = 1; i <= x.length; i++) {
    const cur = [i];
    for (let j = 1; j <= y.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + sub(x[i - 1], y[j - 1]));
    prev = cur;
  }
  return prev[y.length] / Math.max(1, x.length, y.length) + 0.15 * Math.abs(wordCount(a) - wordCount(b));
}

/** 보기 4개: 정답 + 입 모양이 가장 가까운 3개. 정답 자리는 seed 로 돌린다 */
export function optionsFor(answer, pool = SENTENCES.map((s) => s.text), seed = 0) {
  const near = pool.filter((t) => t !== answer).map((t) => ({ t, d: lipDistance(answer, t) }))
    .sort((p, q) => p.d - q.d || (p.t < q.t ? -1 : 1)).slice(0, 3).map((p) => p.t);
  const at = ((seed % 4) + 4) % 4;
  const opts = [...near]; opts.splice(at, 0, answer);
  return opts;
}

/** 한 판 문제 고르기: 지난번에 본 문장은 뒤로, 틀린 문장은 앞으로. 같은 날엔 같은 순서(날짜로 섞음) */
export function pickRound({ seen = [], missed = [], day = 0, n = ROUND } = {}) {
  const h = (s) => { let v = 2166136261 ^ day; for (const ch of s) { v ^= ch.charCodeAt(0); v = Math.imul(v, 16777619); } return v >>> 0; };
  const score = (t) => (missed.includes(t) ? 0 : seen.includes(t) ? 2 : 1);
  const order = SENTENCES.map((s) => s.text).sort((a, b) => score(a) - score(b) || h(a) - h(b));
  return order.slice(0, n).map((text, i) => {
    const s = SENTENCES.find((x) => x.text === text);
    return { answer: text, where: s.where, words: wordCount(text), options: optionsFor(text, undefined, h(text) + i) };
  });
}

/* 기기에 적는 것: 마지막 판에 본 문장·틀린 문장(다음 판 고르기에만 쓴다) */
const KEY = 'liplab.lipsent.v1';
const ls = () => { try { return globalThis.localStorage || null; } catch { return null; } };
export function readSeen() { try { const v = JSON.parse(ls()?.getItem(KEY) || 'null'); return { seen: Array.isArray(v?.seen) ? v.seen : [], missed: Array.isArray(v?.missed) ? v.missed : [] }; } catch { return { seen: [], missed: [] }; } }
export function saveSeen({ seen = [], missed = [] }) { try { ls()?.setItem(KEY, JSON.stringify({ seen: seen.slice(-24), missed: missed.slice(-12) })); } catch { /* 못 적어도 계속 */ } }

const KO = ['', '한', '두', '세', '네', '다섯'];
/** 힌트 한 줄: "병원에서 · 세 마디" */
const baseHint = (where, words) => `${where === '일상' ? '일상에서' : `${where}에서`} · ${KO[words] || words} 마디`;
/** 문장 힌트: 장소 · 마디 수. 같은 장소·마디 수인 보기가 있으면 정답에만 맞는 입 모양 하나를 더한다(페르소나 평가 12-15: 힌트가 보기 둘에 맞음) */
export function hintOf(it) {
  const base = baseHint(it.where, it.words);
  const twins = (it.options || []).filter((o) => o !== it.answer && (() => { const s = SENTENCES.find((x) => x.text === o); return s && baseHint(s.where, wordCount(o)) === base; })());
  if (!twins.length) return base;
  const h = lipHint(it.answer, twins);
  return h.includes('같은 보기가 있어요') ? base : `${base} · ${h.split(' · ')[0]}`;
}
