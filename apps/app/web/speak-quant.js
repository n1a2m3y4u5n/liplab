// 말하기 정량 분석(SPEAKQ 12-17, 사장님 "너무 정량적인 분석이 없는 것 같음" → 띠 이름만이 아니라 숫자로, 모두 '참고').
// 숫자는 모두 실제 응답·기록에서만 셈한다. 셀 수 없으면 null → 화면은 '–'. 지어내지 않는다.
//
// 계산식(보고서 SPEAKQ-report.md 에 같은 내용)
// - 점수: 채점 응답 scorer.score(BAND 탭이 새로 줄 0~100 점수, 있으면 먼저) → 없으면 scorer.therapist.display(0~100) → 반올림. 보류면 null
// - 크기 dB: 활성 구간 평균 dBFS = 10ms 칸 중 −50dBFS 를 넘는 칸들의 RMS 를 합쳐 20·log10(RMS) (서버 speaking/router.py 와 같은 식).
//   서버가 activeLevelDbfs 를 주면 그 값, 못 받았으면 같은 식을 기기에서 녹음에 돌린다. 기준 범위 −38~−22dBFS:
//   아래 끝은 서버의 '작음' 문턱(activeLevelDbfs < −38, speak-rec.js), 위 끝은 녹음 중 크기 막대 '알맞은 띠' 윗끝 0.75
//   (막대 = (dB+60)/50 → 0.75 = −22.5dB). 마이크 보정이 없어 dB SPL(귀로 듣는 크기)이 아니라 마이크 기준 dBFS 다.
// - 높낮이 반음 폭: 내 높낮이 선의 10~90 백분위 폭(반음) (speak-voice.js ysSpanSemis). 기준은 그 문장 본보기 선의 폭 × 0.6~1.7 (PITCH_FLAT·WIDE)
// - 빠르기 초당 글자 수: 한글 글자 수 ÷ 말한 길이(앞뒤 조용한 곳 뺀 초). 기준 범위 = 본보기 글자/초 ÷ 1.45 ~ ÷ 0.7 (PACE_SLOW·FAST)
// - 문장 평균 점수: 점수가 나온 문장만 산술 평균(반올림). 지난번 대비 = 이번 평균 − 같은 판(같은 열쇠) 바로 전 회차 평균
// - 소리별 정확도: 점수가 나온 문장들의 글자를 초성(소리 없는 ㅇ 뺌)·중성·종성(받침 있을 때만)으로 나눠 '전체' 자리 수,
//   채점기가 짚은 자리(recheck token, 문장마다 최대 1개)를 뺀 것이 '맞음'. % = 맞음/전체 반올림
// - 목소리 목표 범위 안 비율: 잰 문장 중 그 줄 판정이 '알맞아요'(key ok)인 문장 수 / 잰 문장 수
import { split } from './speak-feedback.js';
import { codaRep } from './sound-classes.js';
import { PITCH_FLAT, PITCH_WIDE, PACE_SLOW, PACE_FAST } from './speak-voice.js';

export const DB_OK = [-38, -22];
const ACTIVE_FLOOR = -50; // 서버 ACTIVE_FLOOR_DBFS
const FRAME = 160; // 10ms @16kHz

const r1 = (v) => Math.round(v * 10) / 10;
const num = (v) => typeof v === 'number' && Number.isFinite(v);

/** 채점 응답(scorer)에서 0~100 점수. 보류·없음은 null */
export function scoreOf(sc) {
  if (!sc || sc.status !== 'scored') return null;
  const v = num(sc.score) ? sc.score : num(sc.therapist?.display) ? sc.therapist.display : null;
  return v == null ? null : Math.max(0, Math.min(100, Math.round(v)));
}

/** 활성 구간 평균 dBFS(서버와 같은 식). 말소리가 하나도 없으면 null */
export function activeDbfs(samples) {
  if (!samples?.length) return null;
  let sq = 0; let n = 0;
  for (let i = 0; i < samples.length; i += FRAME) {
    const end = Math.min(samples.length, i + FRAME); let s = 0;
    for (let k = i; k < end; k += 1) s += samples[k] * samples[k];
    const ms = s / (end - i);
    if (20 * Math.log10(Math.sqrt(ms) || 1e-9) > ACTIVE_FLOOR) { sq += s; n += end - i; }
  }
  return n ? r1(20 * Math.log10(Math.sqrt(sq / n))) : null;
}

/** 크기 줄: {db, lo, hi, key, word, fill}. db 가 없으면 null. clipped 면 '너무 커서 깨졌어요' */
export function loudQ(db, { clipped = false } = {}) {
  if (!num(db)) return null;
  const [lo, hi] = DB_OK;
  const fill = Math.max(0, Math.min(1, (db + 60) / 50)); // 녹음 중 크기 막대와 같은 눈금
  const base = { db: Math.round(db), lo, hi, fill };
  if (clipped) return { ...base, key: 'loud', word: '너무 커서 깨졌어요' };
  if (db < lo) return { ...base, key: 'quiet', word: '조금 작아요' };
  if (db > hi) return { ...base, key: 'loud', word: '조금 커요' };
  return { ...base, key: 'ok', word: '알맞아요' };
}

/** 높낮이 줄: {semi, lo, hi, goal, key, word, fill} */
export function pitchQ(mineSemis, goalSemis) {
  if (!num(mineSemis) || mineSemis < 0 || !(goalSemis > 0)) return null;
  const lo = r1(goalSemis * PITCH_FLAT); const hi = r1(goalSemis * PITCH_WIDE);
  const r = mineSemis / goalSemis;
  const base = { semi: r1(mineSemis), goal: r1(goalSemis), lo, hi, fill: Math.max(0, Math.min(1, r / 2)) };
  if (r < PITCH_FLAT) return { ...base, key: 'flat', word: '조금 평평' };
  if (r > PITCH_WIDE) return { ...base, key: 'wide', word: '많이 오르내려요' };
  return { ...base, key: 'ok', word: '알맞아요' };
}

/** 빠르기 줄: {sps, lo, hi, key, word, fill}. 글자 수·길이를 모르면 null */
export function paceQ(mineSec, modelSec, syllables) {
  if (!(mineSec > 0) || !(modelSec > 0) || !(syllables > 0)) return null;
  const sps = syllables / mineSec; const model = syllables / modelSec;
  const lo = r1(model / PACE_SLOW); const hi = r1(model / PACE_FAST);
  const r = mineSec / modelSec;
  const base = { sps: r1(sps), lo, hi, fill: Math.max(0, Math.min(1, (1 / r) / 2)) };
  if (r > PACE_SLOW) return { ...base, key: 'slow', word: '조금 느려요' };
  if (r < PACE_FAST) return { ...base, key: 'fast', word: '조금 빨라요' };
  return { ...base, key: 'ok', word: '알맞아요' };
}

/* ───────── 소리별 정확도(초성·중성·종성) ───────── */
export const SLOT = [
  { k: 'o', name: '초성', part: '첫소리' },
  { k: 'n', name: '중성', part: '모음' },
  { k: 'c', name: '종성', part: '받침' },
];
/** 문장의 소리 자리들 [{slot:0|1|2, jamo, syl}] — 초성의 소리 없는 ㅇ, 받침 없는 칸은 뺀다. 받침은 채점기처럼 대표음 7개로(ㅅ·ㅈ·ㅊ… → ㄷ).
    철자 기준이라 연음(약은 → 야근)처럼 소리 나는 자리가 옮겨 가는 것은 반영하지 않는다(보고서 약한 점) */
export function spotsOf(text) {
  const out = []; let syl = 0;
  for (const ch of String(text || '')) {
    const x = split(ch); if (!x) continue;
    if (x[0] && x[0] !== 'ㅇ') out.push({ slot: 0, jamo: x[0], syl });
    if (x[1]) out.push({ slot: 1, jamo: x[1], syl });
    if (x[2]) out.push({ slot: 2, jamo: codaRep(x[2]) || x[2], syl });
    syl += 1;
  }
  return out;
}
const tokSlot = (tok) => (typeof tok === 'string' && tok.includes(':') ? { o: 0, n: 1, c: 2 }[tok.split(':')[0]] : undefined);
const tokJamo = (tok) => (typeof tok === 'string' && tok.includes(':') ? tok.split(':')[1] : '');

/** says: [{text, score|null, tok}] — 점수가 나온 문장만 센다. → [{k, name, part, ok, n, pct}] (자리가 하나도 없으면 그 줄 없음) */
export function slotAccuracy(says) {
  const rows = SLOT.map((s) => ({ ...s, ok: 0, n: 0 }));
  (says || []).filter((s) => num(s?.score)).forEach((s) => {
    const sp = spotsOf(s.text); const hit = tokSlot(s.tok);
    sp.forEach((p) => { rows[p.slot].n += 1; rows[p.slot].ok += 1; });
    if (hit != null && sp.some((p) => p.slot === hit)) rows[hit].ok -= 1; // 짚은 자리 하나는 '맞음'에서 뺀다(그 문장에 그 자리가 있을 때만)
  });
  return rows.filter((r) => r.n > 0).map((r) => ({ ...r, pct: Math.round((r.ok / r.n) * 100) }));
}

/** 자모별 정확도(기록 탭 약점): [{tok:'o:ㅊ', slot, jamo, label, ok, n, pct, miss}] 짚힌 적 있는 것만, 낮은 % → 많이 짚힘 순 */
export function jamoAccuracy(says) {
  const m = new Map();
  (says || []).filter((s) => num(s?.score)).forEach((s) => {
    const seen = new Map();
    spotsOf(s.text).forEach((p) => { const key = `${SLOT[p.slot].k}:${p.jamo}`; seen.set(key, (seen.get(key) || 0) + 1); });
    seen.forEach((c, key) => { const r = m.get(key) || { tok: key, n: 0, miss: 0 }; r.n += c; m.set(key, r); });
    // 짚힌 소리가 철자에는 없을 때(연음 등 소리 나는 대로 바뀐 자리): 그 문장에서 한 번 나온 것으로 센다
    const hit = tokSlot(s.tok);
    if (hit != null && tokJamo(s.tok)) {
      if (!seen.has(s.tok)) { const r = m.get(s.tok) || { tok: s.tok, n: 0, miss: 0 }; r.n += 1; m.set(s.tok, r); }
      m.get(s.tok).miss += 1;
    }
  });
  return [...m.values()].filter((r) => r.miss > 0).map((r) => {
    const slot = tokSlot(r.tok); const jamo = tokJamo(r.tok);
    return { ...r, slot, jamo, label: `${SLOT[slot].part} ${jamo}`, ok: r.n - r.miss, pct: Math.round(((r.n - r.miss) / r.n) * 100) };
  }).sort((a, b) => a.pct - b.pct || b.miss - a.miss || a.tok.localeCompare(b.tok));
}

/* ───────── 판 끝 요약 ───────── */
const mean = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
/** 한 판 요약. log: [{text, score, tok, alt, voice:{loud, pitch, pace}}] */
export function roundSummary(log) {
  const list = log || [];
  const scores = list.map((x) => (num(x.score) ? x.score : null));
  const got = scores.filter((v) => v != null);
  const avg = got.length ? Math.round(mean(got)) : null;
  const voiceOf = (k, f) => {
    const vs = list.map((x) => x.voice?.[k]).filter(Boolean);
    if (!vs.length) return null;
    return { value: r1(mean(vs.map(f))), inside: vs.filter((v) => v.key === 'ok').length, n: vs.length, lo: vs[0].lo, hi: vs[0].hi };
  };
  const loud = voiceOf('loud', (v) => v.db); if (loud) loud.value = Math.round(loud.value);
  const pitch = voiceOf('pitch', (v) => v.semi);
  if (pitch) { pitch.lo = null; pitch.hi = null; } // 문장마다 본보기 폭이 달라 기준 범위를 하나로 말할 수 없다(범위 안 비율만)
  const pace = voiceOf('pace', (v) => v.sps);
  if (pace) { const ls = list.map((x) => x.voice?.pace).filter(Boolean); pace.lo = r1(Math.min(...ls.map((v) => v.lo))); pace.hi = r1(Math.max(...ls.map((v) => v.hi))); }
  const slots = slotAccuracy(list);
  const weak = jamoAccuracy(list)[0] || null;
  return { scores, avg, scored: got.length, loud, pitch, pace, slots, weak };
}

/** 지난번 같은 판 평균. sessions: learn-store 회차 기록 [{kind, key, avg, id, t}] */
export function lastAvg(sessions, { key, exceptId } = {}) {
  if (!key) return null;
  const prev = (sessions || []).filter((s) => s.kind === 'speak' && s.key === key && s.id !== exceptId && num(s.avg)).sort((a, b) => b.t - a.t)[0];
  return prev ? prev.avg : null;
}
/** '+4점' / '−3점' / '지난번과 같아요'. 처음이면 '' */
export function deltaText(now, prev) {
  if (!num(now) || !num(prev)) return '';
  const d = Math.round(now - prev);
  if (!d) return '지난번과 같아요';
  return `지난번보다 ${d > 0 ? '+' : '−'}${Math.abs(d)}점`;
}

/* ───────── 기록 탭: 최근 7일 ───────── */
const DAY = 86400000;
const day0 = (t) => { const d = new Date(t); return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(); };
/** events(learn-store, kind speak 에 score 가 있는 것) → 날짜별 평균 [{t, avg, n}] 최근 7일(오늘 포함), 점수 있는 날만 */
export function weekTrend(events, now = Date.now()) {
  const from = day0(now) - 6 * DAY;
  const by = new Map();
  (events || []).filter((e) => e.kind === 'speak' && num(e.score) && e.t >= from && e.t <= now + DAY).forEach((e) => {
    const k = day0(e.t); const a = by.get(k) || []; a.push(e.score); by.set(k, a);
  });
  return [...by.entries()].sort((a, b) => a[0] - b[0]).map(([t, xs]) => ({ t, avg: Math.round(mean(xs)), n: xs.length }));
}
/** 최근 7일 문장 평균 점수(문장마다 같은 무게). 없으면 null */
export function weekAvg(events, now = Date.now()) {
  const from = day0(now) - 6 * DAY;
  const xs = (events || []).filter((e) => e.kind === 'speak' && num(e.score) && e.t >= from).map((e) => e.score);
  return xs.length ? Math.round(mean(xs)) : null;
}
/** 최근 7일 약점 소리 상위 3 */
export function weekWeak(events, now = Date.now()) {
  const from = day0(now) - 6 * DAY;
  const says = (events || []).filter((e) => e.kind === 'speak' && num(e.score) && e.t >= from).map((e) => ({ text: e.item, score: e.score, tok: e.tok || '' }));
  return jamoAccuracy(says).slice(0, 3);
}

/* ───────── 가장 약한 소리 연습 주소 ───────── */
/** weak(jamoAccuracy 한 줄), boards(speak-words BOARDS[3]), alt(대신 들린 소리) → {label, href} | null */
export function weakPractice(weak, boards = [], alt = '') {
  if (!weak) return null;
  if (weak.slot === 1) return { label: `모음 ${weak.jamo} 말해 보기`, href: '#/practice/speak/vowel' };
  const has = (b, j) => (b.set || []).includes(j);
  const list = weak.slot === 2 ? boards.filter((b) => b.id === 'L3-11' && has(b, weak.jamo)) : boards.filter((b) => b.id !== 'L3-11' && has(b, weak.jamo));
  const b = list.find((x) => alt && has(x, alt)) || list[0];
  return b ? { label: `${b.set.join('·')} 말해 보기`, href: `#/practice/speak?w=3&pair=${b.id}` } : null;
}
