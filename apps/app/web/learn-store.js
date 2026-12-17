// 학습 기록 저장소 (작업 WIRE) — 연습한 것이 기기 안에 실제로 쌓이고, 기록·오늘·복습 화면에 바로 반영된다.
// - 저장: localStorage 'liplab.r5.learn.v1' (시안 처음 값 + 내가 한 연습). 로그인했으면 듣기·독화 회차는 서버 연습 기록(practice-log)에도 올린다.
// - 화면 데이터(data.js·dc3-extra.js의 모양)는 '처음 값'을 한 번 떠 둔 뒤, 매번 처음 값 + 내 기록으로 다시 계산해 제자리에서 고친다.
import { PHONEMES, USER, OPEN_METRICS, TODAY, LISTEN_STEPS } from './data.js';
import {
  store as shared, saveShared, TYPE_PROGRESS, PAST_SESSIONS, CAL_MONTH, SPEAK_DONE_SET, TOP_CONFUSED,
} from './screens/dc3-extra.js';
import authClient from './auth-client.js';
import { noteProgress } from './quit-state.js';
import { api, ensureLearner } from './api-client.js';
import { isExhibit } from './exhibit.js';
import { reviewStore, dropReviewCache } from './review-store.js';
import { stepsForStart } from './real-data.js';
import { usage } from './usage-log.js';
import { eventsFromAttempts, mergeEvents } from './attempt-events.js';
import { firstTries } from './result-stats.js';
import { replayPasses, clearCurr, migrateLegacy, readRounds } from './curriculum.js';

const KEY = 'liplab.r5.learn.v1';
const MAX_EVENTS = 2000; // 다른 기기 기록을 받아 합쳐도 통과 칸을 다시 셀 만큼(FIXA: 400 → 2000)
const MAX_SESSIONS = 60;
const MAX_ATTEMPTS = 5000; // 문항 기록(docs/app/attempt-record.md): 최근 90일, 최대 5,000건
const ATTEMPT_DAYS = 90;

/* ───────── 한글 쪼개기 ───────── */
const CHO = ['ㄱ', 'ㄲ', 'ㄴ', 'ㄷ', 'ㄸ', 'ㄹ', 'ㅁ', 'ㅂ', 'ㅃ', 'ㅅ', 'ㅆ', 'ㅇ', 'ㅈ', 'ㅉ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ'];
const JUNG = ['ㅏ', 'ㅐ', 'ㅑ', 'ㅒ', 'ㅓ', 'ㅔ', 'ㅕ', 'ㅖ', 'ㅗ', 'ㅘ', 'ㅙ', 'ㅚ', 'ㅛ', 'ㅜ', 'ㅝ', 'ㅞ', 'ㅟ', 'ㅠ', 'ㅡ', 'ㅢ', 'ㅣ'];
// 20자모 지도에 있는 글자로 모은다(된소리→평음, 이중모음→기본 모음)
const FOLD = {
  ㄲ: 'ㄱ', ㄸ: 'ㄷ', ㅃ: 'ㅂ', ㅆ: 'ㅅ', ㅉ: 'ㅈ',
  ㅐ: 'ㅏ', ㅑ: 'ㅏ', ㅒ: 'ㅏ', ㅔ: 'ㅓ', ㅕ: 'ㅓ', ㅖ: 'ㅓ', ㅘ: 'ㅏ', ㅙ: 'ㅏ', ㅚ: 'ㅗ', ㅛ: 'ㅗ', ㅝ: 'ㅓ', ㅞ: 'ㅓ', ㅟ: 'ㅜ', ㅠ: 'ㅜ', ㅢ: 'ㅡ',
};
const MAP_LABELS = new Set(PHONEMES.map((p) => p.label));
const fold = (c) => FOLD[c] || c;

/** 한 글자 → [첫소리, 모음] (지도에 있는 글자만, 없으면 null) */
function parts(ch) {
  const code = ch.charCodeAt(0) - 0xac00;
  if (code < 0 || code > 11171) return [null, null];
  const c = fold(CHO[Math.floor(code / 588)]);
  const v = fold(JUNG[Math.floor((code % 588) / 28)]);
  return [c === 'ㅇ' ? null : (MAP_LABELS.has(c) ? c : null), MAP_LABELS.has(v) ? v : null];
}

export function jamoOf(text) {
  const out = [];
  for (const ch of String(text || '')) {
    const [c, v] = parts(ch);
    if (c && !out.includes(c)) out.push(c);
    if (v && !out.includes(v)) out.push(v);
  }
  return out;
}

/** 정답과 고른 보기가 처음 달라지는 자리의 [정답 소리, 고른 소리] (지도에 있는 글자일 때만) */
export function diffPair(answer, chosen) {
  const a = [...String(answer || '')];
  const b = [...String(chosen || '')];
  for (let i = 0; i < Math.min(a.length, b.length); i++) {
    const pa = parts(a[i]);
    const pb = parts(b[i]);
    for (let k = 0; k < 2; k++) {
      if (pa[k] !== pb[k] && (pa[k] || pb[k])) {
        const x = pa[k] || '·';
        const y = pb[k] || '·';
        if (x !== '·' && y !== '·') return [x, y];
        return null;
      }
    }
  }
  return null;
}

/* ───────── 저장 ───────── */
function blank() { return { v: 1, events: [], sessions: [], efforts: [], attempts: [] }; }
let mem = null;

function load() {
  if (mem) return mem;
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (raw && raw.v === 1 && Array.isArray(raw.events)) { mem = { ...blank(), ...raw }; return mem; }
  } catch { /* 저장소 막힘 */ }
  mem = blank();
  return mem;
}
function save() {
  if (!mem) return;
  mem.events = mem.events.slice(-MAX_EVENTS);
  mem.sessions = mem.sessions.slice(-MAX_SESSIONS);
  const from = Date.now() - ATTEMPT_DAYS * 86400000;
  mem.attempts = (mem.attempts || []).filter((a) => a.t >= from).slice(-MAX_ATTEMPTS);
  try { localStorage.setItem(KEY, JSON.stringify(mem)); } catch { /* 저장 못 해도 계속 */ }
}

/* ───────── 날짜 ───────── */
const dayKey = (t) => { const d = new Date(t); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; };
const weekStartMs = (now = Date.now()) => {
  const d = new Date(now);
  const dow = (d.getDay() + 6) % 7;
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() - dow).getTime();
};
const KIND_LABEL = { listen: '듣기', lips: '독화', speak: '말하기', talk: '상황 대화', review: '듣기' };
const KIND_TYPE = { listen: 'listen', lips: 'lips', speak: 'speak', talk: 'talk', review: 'listen' };
const KIND_HREF = {
  listen: '#/practice/review?from=listen', lips: '#/practice/review?from=lipread', speak: '#/practice/speak',
  talk: '#/practice/review?from=situation', review: '#/practice/review',
};

/* ───────── 회차 ───────── */
/* ───────── 문항 기록 (docs/app/attempt-record.md, v1) ───────── */
const cut = (v, n = 120) => String(v ?? '').slice(0, n);
export const KIND_WHERE = { listen: '듣기', lips: '독화', speak: '말하기', talk: '상황 대화', review: '복습' };
function makeAttempt({ kind, item, chosen, ok, ms, options, hinted, extra, where, step, shown, answer, heard, turns, t, sid, work }) {
  const a = {
    v: 1, id: `a-${t.toString(36)}-${Math.random().toString(36).slice(2, 6)}`, t, kind,
    where: cut(where || KIND_WHERE[kind] || '', 40), itemId: cut(item, 60), shown: cut(shown || item), answer: cut(answer || item), picked: cut(chosen), ok: !!ok,
  };
  if (step) a.step = cut(step, 40);
  if (sid) a.session = sid;
  if (options?.length >= 2) a.options = options.slice(0, 8).map((o) => cut(o, 40));
  if (heard) a.heard = cut(heard);
  if (Array.isArray(turns) && turns.length) a.turns = turns.slice(0, 12).map((x) => ({ who: x.who === 'me' ? 'me' : 'them', text: cut(x.text) }));
  if (ms) a.ms = Math.min(3_600_000, Math.round(ms)); // 서버는 한 시간까지만 받는다(오래 두고 간 문항이 올리기를 막지 않게)
  if (hinted) a.hinted = true;
  if (extra?.speed) a.speed = extra.speed;
  // 문제를 푼 과정(사용 기록과 같은 숫자): 소리·영상 재생 횟수, 느리게 들음, 보기 방식 바꾼 횟수, 답을 바꾼 횟수
  if (work?.plays) a.plays = Math.min(99, work.plays);
  if (extra?.speed && extra.speed < 1) a.slow = true;
  if (work?.cams) a.cams = Math.min(99, work.cams);
  if (work?.edits) a.edits = Math.min(99, work.edits);
  // 다른 기기에서 진행을 다시 셀 때 쓰는 표시(FIXA, 서버 AttemptIn 선택 필드): 듣기 짝 id·섞기 판, 독화 문장, 말하기 종류
  if (extra?.pid) a.pid = cut(extra.pid, 40);
  if (extra?.mix) a.mix = true;
  if (extra?.sent) a.sent = true;
  if (extra?.sk) a.sk = cut(extra.sk, 12);
  return a;
}
/** 그날(dayStart~다음 날 0시) 문항 기록, 시간순 */
export function attemptsOfDay(dayStartMs) {
  const end = dayStartMs + 86400000;
  return (load().attempts || []).filter((a) => a.t >= dayStartMs && a.t < end).sort((x, y) => x.t - y.t);
}
/** ms 뒤의 문항 기록(판 끝 '지난 7일' 계열 견주기, RESULT3) */
export function attemptsSince(ms) { return (load().attempts || []).filter((a) => a.t >= ms); }
/** 같은 `session` 이 없으면 같은 유형에서 30분 안의 연속 기록을 한 묶음으로 */
export function groupAttempts(list) {
  const groups = [];
  for (const a of list) {
    const g = groups[groups.length - 1];
    const same = g && (a.session ? g.session === a.session : !g.session && g.kind === a.kind && a.t - g.items[g.items.length - 1].t < 1800000);
    if (same) g.items.push(a); else groups.push({ session: a.session || '', kind: a.kind, where: a.where, step: a.step || '', t: a.t, items: [a] });
  }
  return groups;
}

let cur = null; // { kind, t0, n, ok, familiar0:Set }

function familiarSet() {
  return new Set(PHONEMES.filter((p) => p.state === 'familiar').map((p) => p.label));
}

/** 예전 연습 기록의 틀린 것을 복습 목록으로 한 번 가져온다(이미 했으면 아무것도 안 함). 새 기록을 쓰기 전에 불러야 겹쳐 세지 않는다 */
// 어려웠던 말 모음(shared.hardWords)도 복습 목록 하나로 합친다(12-15). 모음 자체는 지우지 않고 남겨 둔다(가져온 말은 다시 세지 않는다)
export function migrateReview() { try { const s = load(); reviewStore().migrate(s.attempts || [], s.events || []); reviewStore().importHard(shared.hardWords); } catch { /* 계속 */ } }

export function beginSession(kind) {
  load();
  applyLearning();
  cur = { kind, t0: Date.now(), n: 0, ok: 0, familiar0: familiarSet(), trials: [], jamo: [], sid: `r5-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}` };
  return cur;
}

/** 한 문제(또는 한 문장)를 풀었을 때 부른다. ok: 맞음/해냄, chosen: 고른 답(틀렸을 때 헷갈림 짝 계산) */
export function logAttempt({ kind, item, chosen = '', ok, ms = 0, options = null, hinted = false, extra = {}, where = '', step = '', shown = '', answer = '', heard = '', turns = null, trace = false }) {
  noteProgress();
  const s = load();
  migrateReview();
  if (!cur || cur.kind !== kind) beginSession(kind);
  const now = Date.now();
  const ev = { t: now, kind, item: String(item || '').slice(0, 60), ok: !!ok, ...extra };
  if (options && options.length >= 2) ev.opts = options.slice(0, 4).map((o) => String(o).slice(0, 20)); // 헷갈린 짝의 맞힌 비율을 실제 기록으로 셈하는 데 쓴다
  if (kind === 'speak') ev.jamo = jamoOf(item);
  else {
    ev.jamo = kind === 'talk' ? [] : jamoOf(item).slice(0, 2);
    if (!ok && chosen) { ev.pair = diffPair(item, chosen); ev.chosen = String(chosen).slice(0, 20); }
  }
  s.events.push(ev);
  // 사용 기록(usage-log.js): 한 문항을 마쳤다는 이벤트. 이번 문항의 다시 듣기 등 숫자를 돌려받아 문항 기록에도 같이 남긴다
  let work = null;
  try { work = usage.question({ kind, item, ok, ms, hinted: hinted || !!extra?.hint, speed: extra?.speed, pid: extra?.pid, options: options?.length, pair: ev.pair, band: extra?.band, slow: !!(extra?.speed && extra.speed < 1) }); } catch { /* 사용 기록이 안 돼도 연습은 계속 */ }
  const rec = makeAttempt({ kind, item, chosen, ok, ms, options, hinted: hinted || !!extra?.hint, extra, where, step, shown, answer, heard, turns, t: now, sid: cur?.sid, work });
  if (trace) { rec.firstTry = !!ok; rec.hintUsed = false; } // 듣기 '소리만 → 입 모양 힌트 → 소리만 다시'(p1-listen.js): 첫 시도 결과. 힌트·재시험은 아래 두 함수가 채운다
  (s.attempts || (s.attempts = [])).push(rec);
  ev.aid = rec.id; // 서버에서 같은 기록을 다시 받아도 겹치지 않게
  cur.n += 1;
  if (ok) cur.ok += 1;
  if (kind === 'speak' && extra?.hold) cur.held = (cur.held || 0) + 1; // 보류 문장은 회차 '문장 N개' 에서 뺀다
  cur.jamo.push(...ev.jamo);
  if (options && options.length >= 2) cur.trials.push({ at: now, answer: item, picked: chosen || item, options, correct: !!ok, ms, hinted, ...(extra?.pid ? { pid: extra.pid } : {}) });
  // 틀린 말은 '어려웠던 말 모음'에 넣는다
  if (!ok && kind !== 'speak' && chosen) {
    const text = `${item} / ${chosen}`;
    if (!shared.hardWords.some((w) => w.text === text)) {
      shared.hardWords.unshift({ id: Date.now() % 1e9, text, kind: KIND_LABEL[kind] || '듣기', note: ev.pair ? `${ev.pair[0]}·${ev.pair[1]}` : '다시 들어 보기' });
      saveShared();
    }
  }
  save();
  // 복습 목록(review-store.js): 같은 문항 기록(attempt record v1)으로 틀린 것을 모으고, 다시 맞히면 '맞힌 것'으로 옮긴다
  try { reviewStore().record(rec); } catch { /* 복습 목록이 안 돼도 연습은 계속 */ }
  applyLearning();
  return { t: now, id: rec.id };
}

/* ───────── 듣기 힌트·재시험(p1-listen.js) ─────────
   ① 소리만으로 틀리면 ② 입 모양 힌트(3D 얼굴과 함께 듣기) → ③ 소리만 다시.
   통과 계산(curriculum.js recordsOf)은 지금처럼 ① 첫 시도만 센다: 재시험 이벤트는 retest:true 라 거기서 빠지고,
   학습자 모델(learner.js)은 0.5 무게로, 서버(practice-log)는 retest 시도로 받는다(서버 기준: 재시험은 통과의 보조 조건).
   ② 힌트 단계에서 고른 답은 소리만이 아니라서 맞음·틀림 어디에도 세지 않는다. */
const findAttempt = (s, ref) => (ref?.id ? (s.attempts || []).find((a) => a.id === ref.id) : null);
/** ② 입 모양 힌트를 열었다. face: 3D 얼굴이 실제로 떴는지(못 띄우면 false) */
export function logHintUsed(ref, { face = true } = {}) {
  const s = load(); const a = findAttempt(s, ref);
  if (!a) return false;
  a.hintUsed = true; a.hinted = true;
  if (!face) a.hintFace = false;
  save();
  return true;
}
/** ③ 소리만 다시의 결과. ref: 첫 시도 logAttempt 가 돌려준 값. ok: 소리만으로 맞힘 */
export function logRetest(ref, { kind, item, chosen = '', ok, options = null, ms = 0, extra = {} }) {
  const s = load();
  const now = Date.now();
  const a = findAttempt(s, ref);
  if (a) { a.retest = !!ok; a.hintUsed = true; a.hinted = true; if (chosen) a.retestPicked = cut(chosen); }
  const ev = { t: now, kind, item: String(item || '').slice(0, 60), ok: !!ok, retest: true, hint: 1, of: ref?.t || 0, ...extra };
  if (options && options.length >= 2) ev.opts = options.slice(0, 4).map((o) => String(o).slice(0, 20));
  ev.jamo = jamoOf(item).slice(0, 2);
  if (!ok && chosen) { ev.pair = diffPair(item, chosen); ev.chosen = String(chosen).slice(0, 20); }
  s.events.push(ev);
  if (cur && cur.kind === kind && options && options.length >= 2) cur.trials.push({ at: now, answer: item, picked: chosen || item, options, correct: !!ok, ms, hinted: true, retest: true });
  save();
  applyLearning();
  return ev;
}

/** 회차 마무리(완료 화면에서). 요약을 돌려준다. 이미 끝낸 회차면 같은 요약을 다시 돌려준다. */
let lastSummary = null;
export function finishSession(kind = null) {
  const s = load();
  if (!cur || cur.n === 0) return lastSummary && (!kind || lastSummary.kind === kind) && Date.now() - lastSummary.at < 600000 ? lastSummary : null;
  const minutes = Math.max(1, Math.round((Date.now() - cur.t0) / 60000));
  const now = Date.now();
  const fam1 = familiarSet();
  const newly = [...fam1].filter((j) => !cur.familiar0.has(j));
  // key: 같은 판끼리 '지난번'을 견주는 열쇠(한 짝이면 짝 id, 섞기면 mix:<단계>). 판 끝 화면(p8)이 currentSession().key 로 미리 적어 둔다
  // avg: 말하기 판 평균 참고 점수(SPEAKQ, 다음 판 '지난번보다 +N점'). 판 끝 화면(p8)이 currentSession().avg 로 미리 적어 둔다
  const rec = { t: now, kind: cur.kind, count: cur.n - (cur.held || 0), wrong: cur.n - cur.ok, minutes, id: cur.sid, ...(cur.key ? { key: cur.key } : {}), ...(typeof cur.avg === 'number' ? { avg: cur.avg } : {}) };
  s.sessions.push(rec);
  save();
  const summary = {
    kind: cur.kind, count: cur.n, ok: cur.ok, minutes, newlyFamiliar: newly, met: [...new Set(cur.jamo)].slice(0, 6), id: rec.id,
    weekDays: USER.weekDays, at: now,
  };
  const sendTrials = cur.trials.slice();
  const startedAt = cur.t0;
  const k = cur.kind;
  cur = null;
  lastSummary = summary;
  applyLearning();
  try { window.dispatchEvent(new Event('liplab:practiced')); } catch { /* 알림 다시 계산은 건너뜀 */ } // 연습을 마치면 다음 알림 다시 계산(notify.js)
  summary.weekDays = USER.weekDays;
  if (k === 'listen' || k === 'lips' || k === 'review') syncPractice({ id: rec.id, kind: k, startedAt, endedAt: now, trials: sendTrials });
  syncAttempts(); // 로그인했으면 이번 회차의 문항 기록도 올린다(실패하면 다음에)
  return summary;
}

export function setEffort(value) {
  const s = load();
  const last = s.sessions[s.sessions.length - 1];
  if (!last) return;
  last.effort = value;
  s.efforts.push({ t: Date.now(), v: value, kind: last.kind });
  save();
  if (last.synced === false) { /* 서버로 못 올린 회차는 다음에 */ }
}

export function currentSession() { return cur; }
/** 지난 회차 요약들(오래된 것부터). 판 끝 화면의 '지난번 n개'에 쓴다 */
export function pastSessions() { return (load().sessions || []).slice(); }

/* ───────── 서버 연습 기록 (로그인했을 때만) ───────── */
// 인터넷이 끊겼거나 서버가 안 될 때 못 올린 회차는 기기에 모아 두었다가(보낼 칸) 다시 연결되면 올린다.
const OUTBOX = 'liplab.outbox';
function readBox() { try { const b = JSON.parse(localStorage.getItem(OUTBOX) || '[]'); return Array.isArray(b) ? b : []; } catch { return []; } }
function writeBox(b) { try { if (b.length) localStorage.setItem(OUTBOX, JSON.stringify(b.slice(-30))); else localStorage.removeItem(OUTBOX); } catch { /* 저장소 없음 */ } }
function keepForLater(item) { const b = readBox().filter((x) => x.id !== item.id); b.push(item); writeBox(b); }
/** 보낼 칸에 남은 회차 수 */
export function pendingUploads() { return readBox().length; }
let flushing = false;
/** 다시 연결됐을 때 부른다. 올린 회차 수를 돌려준다 */
export async function flushOutbox() {
  syncAttempts();
  if (flushing || (typeof navigator !== 'undefined' && navigator.onLine === false)) return 0;
  const box = readBox(); if (!box.length) return 0;
  flushing = true;
  let sent = 0;
  try {
    // 끊겨 있던 동안 '서버 안 됨'으로 기억한 로그인 상태를 새로 확인한다
    try { await authClient.getSession({ force: true }); } catch { /* 아래에서 다시 나중으로 */ }
    for (const item of box) {
      const r = await syncPractice(item); // eslint-disable-line no-await-in-loop
      if (r === 'later') break; // 아직 안 되면 다음에
      writeBox(readBox().filter((x) => x.id !== item.id));
      if (r === 'sent') sent += 1;
    }
  } finally { flushing = false; }
  return sent;
}

/* ───────── 문항 기록 서버 동기화 (로그인했을 때만, attempt record v1) ───────── */
// 올릴 것: 마지막으로 올린 시각 뒤의 기록. 받을 것: 서버가 받은 순서의 커서 뒤 기록(다른 기기에서 한 것). 서버는 기록 id 로 중복을 막는다.
const SYNC_KEY = 'liplab.attempts.sync.v1';
const readSync = () => { try { const v = JSON.parse(localStorage.getItem(SYNC_KEY) || 'null'); return v && typeof v === 'object' ? v : {}; } catch { return {}; } };
const writeSync = (v) => { try { localStorage.setItem(SYNC_KEY, JSON.stringify(v)); } catch { /* 계속 */ } };
let syncing = false;
/* 계정별 기록(FIXA): 이 기기의 학습 기록·통과 칸·받기 커서·복습 목록은 마지막으로 맞춘 계정(owner) 것이다.
   다른 계정으로 들어오면 지금 것을 '<열쇠>@<전 계정>' 으로 옮겨 두고, 새 계정 것이 있으면 되살린다(없으면 빈 기록 → 서버에서 받는다).
   이렇게 해야 A 의 기록이 B 의 지도에 보이거나 B 계정으로 올라가지 않는다. 처음(owner 없음)에는 지금 기록을 그 계정 것으로 삼는다 */
const OWNED_KEYS = [KEY, 'liplab.curr.v1', 'liplab.attempts.sync.v1', 'liplab.review.v1'];
export function switchOwner(id) {
  const s = load();
  if (!id || s.owner === id) return false;
  if (!s.owner) { s.owner = id; save(); return false; }
  save();
  try {
    for (const k of OWNED_KEYS) { const v = localStorage.getItem(k); if (v != null) localStorage.setItem(`${k}@${s.owner}`, v); else localStorage.removeItem(`${k}@${s.owner}`); }
    for (const k of OWNED_KEYS) { const v = localStorage.getItem(`${k}@${id}`); if (v != null) { localStorage.setItem(k, v); localStorage.removeItem(`${k}@${id}`); } else localStorage.removeItem(k); }
  } catch { /* 저장소 막힘: 아래에서 빈 기록으로 */ }
  mem = null; cur = null; lastSummary = null;
  load().owner = id; save();
  try { dropReviewCache(); } catch { /* 계속 */ }
  applyLearning();
  return true;
}

/** 돌려주는 값: 'ok' | 'skip'(로그인 안 함·인터넷 없음) | 'fail'. deps: 시험에서 api·ensureLearner·저장소를 바꿔 끼운다 */
export async function syncAttempts(deps = {}) {
  if (syncing) return 'skip';
  syncing = true;
  try {
    let { api: call, ensureLearner: who } = deps;
    if (!call) {
      const snap = authClient.getCachedSession();
      if (!snap.authenticated || snap.serverDown || (typeof navigator !== 'undefined' && navigator.onLine === false)) return 'skip';
      call = api; who = ensureLearner;
    }
    const me = await who();
    if (!me?.id) return 'skip';
    switchOwner(String(me.id));
    const s = load();
    const st = readSync();
    const base = `/learners/${encodeURIComponent(me.id)}/attempts`;
    // 1) 올리기: 100개씩
    const fresh = (s.attempts || []).filter((a) => !a.onServer); // 서버에서 받아 온 기록(onServer)은 다시 올리지 않는다
    for (let i = 0; i < fresh.length; i += 100) {
      const chunk = fresh.slice(i, i + 100);
      let r = await call(base, { method: 'POST', body: { attempts: chunk } }); // eslint-disable-line no-await-in-loop
      if (!r.ok && r.status === 422) {
        // 모양이 안 맞는 기록 하나가 전체를 막지 않게: 하나씩 올리고, 서버가 거절한 것은 건너뛴다
        r = { ok: true };
        for (const one of chunk) {
          const o = await call(base, { method: 'POST', body: { attempts: [one] } }); // eslint-disable-line no-await-in-loop
          if (!o.ok && o.status !== 422) { r = o; break; }
        }
      }
      if (!r.ok) return 'fail';
      chunk.forEach((a) => { a.onServer = true; }); // 올렸거나 서버가 거절한 기록은 다시 올리지 않는다(같은 시각의 기록도 빠지지 않게 시각 대신 표시로)
      save();
    }
    // 2) 받기: 최근 90일, 받은 순서의 커서 뒤부터
    const have = new Set((s.attempts || []).map((a) => a.id));
    let added = 0;
    for (let n = 0; n < 10; n += 1) {
      const q = st.cursor ? `?after=${encodeURIComponent(st.cursor)}&limit=200` : `?since=${Date.now() - ATTEMPT_DAYS * 86400000}&limit=200`;
      const r = await call(`${base}${q}`); // eslint-disable-line no-await-in-loop
      if (!r.ok) return 'fail';
      for (const a of r.data?.items || []) if (!have.has(a.id)) { have.add(a.id); (s.attempts || (s.attempts = [])).push({ ...a, onServer: true }); added += 1; }
      if (r.data?.nextCursor) st.cursor = r.data.nextCursor;
      writeSync(st);
      if (!r.data?.hasMore) break;
    }
    if (added) s.attempts.sort((x, y) => x.t - y.t);
    if (added || !s.ev2) { mergeServerAttempts(s); save(); applyLearning(); }
    return 'ok';
  } catch { return 'fail'; } finally { syncing = false; }
}

/**
 * 받은 문항 기록을 events 로도 합친다(FIXA): 오늘 탭·내 길·복습·소리 지도·통과 칸이 다른 기기에서도 같은 진행으로 보이게.
 * 처음 한 번(ev2 표시 전)은 가진 문항 기록 전부를, 그 뒤로는 서버에서 받은 것(onServer)만 본다. 합친 뒤 통과 칸을 기록으로 다시 센다.
 */
export function mergeServerAttempts(s = load()) {
  const src = (s.attempts || []).filter((a) => a.onServer || !s.ev2);
  const added = mergeEvents(s.events, eventsFromAttempts(src, { jamoOf, diffPair }));
  s.ev2 = 1;
  if (added) {
    s.events = s.events.slice(-MAX_EVENTS);
    try { save(); replayPasses({ events: s.events }); } catch { /* 통과 칸은 다음 지도 계산에서 */ }
    // 옛 단계 → 새 칸 옮기기도 받은 기록으로 다시(빈 기기에서 지도를 먼저 열면 기록이 오기 전에 한 번 돌고 끝났다, QADATA). 더하기만 한다
    try { migrateLegacy({ force: true }); } catch { /* 계속 */ }
    try { window.dispatchEvent(new Event('liplab:synced')); } catch { /* 화면 없음(시험) */ }
  }
  return added;
}

/** 돌려주는 값: 'sent' 올림 · 'later' 나중에(보낼 칸에 둠) · 'skip' 올릴 것 없음·거절됨 */
async function syncPractice(item) {
  const { id, kind, startedAt, endedAt, trials } = item;
  const valid = trials.filter((t) => t.options.every((o) => /^[가-힣]{1,4}$/.test(o)) && /^[가-힣]{1,4}$/.test(t.answer) && /^[가-힣]{1,4}$/.test(t.picked) && new Set(t.options).size === t.options.length && t.options.includes(t.answer) && t.options.includes(t.picked));
  if (!valid.length) return 'skip';
  const offline = () => typeof navigator !== 'undefined' && navigator.onLine === false;
  if (offline()) { keepForLater(item); return 'later'; }
  try {
    const snap = authClient.getCachedSession();
    if (snap.serverDown) { keepForLater(item); return 'later'; }
    if (!snap.authenticated) return 'skip'; // 로그인 안 했으면 기기 안에만 둔다(자동 로그인은 말하기에서만)
    const who = await ensureLearner();
    if (who.reason === 'down') { keepForLater(item); return 'later'; }
    if (!who.id) return 'skip';
    const body = {
      sessions: [{
        id: id.slice(0, 64),
        unit: kind === 'lips' ? 'lips:round' : 's-j-ch', // 숙제 진척이 세어 주는 단원 이름(ㅅ·ㅈ·ㅊ 듣기 / 둥근 입술 독화)
        title: kind === 'lips' ? '독화 연습' : (kind === 'review' ? '헷갈린 짝 복습' : '듣기 연습'),
        focus: '',
        startedAt: Math.min(startedAt, valid[0].at),
        endedAt: Math.max(endedAt, valid[valid.length - 1].at),
        trials: valid.map((t, i) => ({
          at: t.at, contrast: `${t.answer}-${t.options.find((o) => o !== t.answer) || t.answer}`.slice(0, 40), options: t.options, answer: t.answer, picked: t.picked,
          correct: t.correct, retest: !!t.retest, hinted: !!t.hinted, ms: Math.min(Math.max(0, Math.round(t.ms || 0)), 600000), voice: 'synth',
        })),
      }],
    };
    const res = await api(`/learners/${who.id}/practice-log`, { method: 'POST', body });
    if (res.down) { keepForLater(item); return 'later'; }
    const s = load();
    const rec = s.sessions.find((r) => r.id === id);
    if (rec) { rec.synced = res.ok; save(); }
    return res.ok ? 'sent' : 'skip';
  } catch { keepForLater(item); return 'later'; } // 기기 기록은 이미 저장됨
}

/* ───────── 화면 데이터에 반영 ───────── */
let base = null;
function snapshotBase() {
  if (base) return;
  base = {
    phon: Object.fromEntries(PHONEMES.map((p) => [p.label, p.state])),
    speak: new Set(SPEAK_DONE_SET),
    week: USER.week.map((d) => d.state),
    weekDays: USER.weekDays,
    weekMinutes: USER.weekMinutes,
    familiar: USER.familiar,
    clarity: OPEN_METRICS.clarity,
    clarityNext: OPEN_METRICS.clarityNext,
    monthDays: OPEN_METRICS.monthDays,
    practiced: new Set(CAL_MONTH.practiced),
    past: PAST_SESSIONS.map((x) => ({ ...x })),
    type: TYPE_PROGRESS.map((x) => x.done),
    confused: TOP_CONFUSED.map((x) => ({ ...x })),
    steps: LISTEN_STEPS.map((x) => ({ state: x.state, progress: x.progress ? [...x.progress] : null })),
    pairs: TODAY.review.pairs.map((p) => [...p]),
    line: TODAY.review.line,
  };
}

/** 소리 체크가 찾은 시작점(저장소 'liplab.dc1.v1' 의 startPoint). 건너뛰었으면 null */
export function savedStartPoint() {
  try { const v = JSON.parse(localStorage.getItem('liplab.dc1.v1') || '{}')?.startPoint; return Number.isInteger(v) ? v : null; } catch { return null; }
}

const monthOfCal = () => {
  const m = /(\d{4})년\s*(\d{1,2})월/.exec(CAL_MONTH.title || '');
  return m ? [Number(m[1]), Number(m[2])] : [new Date().getFullYear(), new Date().getMonth() + 1];
};

export function applyLearning() {
  try {
    snapshotBase();
    const s = load();
    const ws = weekStartMs();
    const [cy, cm] = monthOfCal();

    // 1) 자모 상태 (듣기·독화·복습 시도)
    const stat = {};
    const firsts = firstTries(s.events); // 집계는 첫 시도만(③ 소리만 다시 retest 줄 빼기, 판 끝·기록 탭과 같은 기준)
    for (const e of firsts) {
      if (e.kind === 'speak') continue;
      for (const j of e.jamo || []) { const a = stat[j] || (stat[j] = { ok: 0, n: 0 }); a.n += 1; if (e.ok) a.ok += 1; }
    }
    PHONEMES.forEach((p) => {
      const st = stat[p.label];
      const b = base.phon[p.label];
      if (!st) { p.state = b; return; }
      const acc = st.ok / st.n;
      if (st.n >= 3 && acc >= 0.8) p.state = 'familiar';
      else if (b === 'familiar' && !(st.n >= 4 && acc < 0.5)) p.state = 'familiar';
      else p.state = 'practicing';
    });
    // 2) 말하기 연습 지도
    SPEAK_DONE_SET.clear();
    base.speak.forEach((j) => SPEAK_DONE_SET.add(j));
    for (const e of s.events) if (e.kind === 'speak') (e.jamo || []).forEach((j) => SPEAK_DONE_SET.add(j));

    // 3) 연습한 날 · 이번 주 · 이번 달
    // 놀이·입 모양 비교·목소리 공·말하기 판(curr.v1 rounds)만 한 날도 연습한 날이다(QADATA: 코치 추천은 '끝냄'인데 이번 주 칸은 비었다)
    let roundTs = []; try { roundTs = readRounds().map((r) => r.t).filter(Number.isFinite); } catch { roundTs = []; }
    const days = new Set(s.events.map((e) => dayKey(e.t)).concat(s.sessions.map((r) => dayKey(r.t)), roundTs.map(dayKey)));
    CAL_MONTH.practiced.clear();
    base.practiced.forEach((d) => CAL_MONTH.practiced.add(d));
    let newMonthDays = 0;
    days.forEach((k) => {
      const [y, m, d] = k.split('-').map(Number);
      if (y === cy && m === cm && !base.practiced.has(d)) { CAL_MONTH.practiced.add(d); newMonthDays += 1; }
    });
    OPEN_METRICS.monthDays = base.monthDays + newMonthDays;
    if (!isExhibit()) {
      // 기록 달력의 '오늘' 칸도 실제 날짜로(달력이 다른 달이면 표시하지 않음)
      const now = new Date();
      CAL_MONTH.today = now.getFullYear() === cy && now.getMonth() + 1 === cm ? now.getDate() : 0;
    }
    // 이번 주 칸: 요일은 실제 오늘 날짜로, 연습한 날은 기록 달력(CAL_MONTH)과 같은 날로 맞춘다.
    // 전시 모드는 exhibit.js 가 넣은 값을 처음 값으로 그대로 쓴다.
    const todayIdx = (new Date().getDay() + 6) % 7;
    const seed = isExhibit() ? base.week : USER.week.map((_, i) => {
      const [y, m, d] = dayKey(ws + i * 86400000).split('-').map(Number);
      if (i < todayIdx && y === cy && m === cm && base.practiced.has(d)) return 'done';
      return i === todayIdx ? 'today' : 'none';
    });
    const seedDays = isExhibit() ? base.weekDays : seed.filter((x) => x === 'done').length;
    let newWeek = 0;
    USER.week.forEach((d, i) => {
      const k = dayKey(ws + i * 86400000);
      const was = seed[i];
      d.today = i === todayIdx;
      if (days.has(k) && was !== 'done') { d.state = 'done'; newWeek += 1; } else d.state = was;
    });
    USER.weekDays = seedDays + newWeek;
    USER.weekMinutes = (seedDays ? base.weekMinutes : 0) + s.sessions.filter((r) => r.t >= ws).reduce((a, r) => a + r.minutes, 0);

    // 4) 익숙한 소리 수 · 소리 지도 선명도
    const fam = PHONEMES.filter((p) => p.state === 'familiar').length;
    const famBase = Object.values(base.phon).filter((v) => v === 'familiar').length;
    USER.familiar = Math.max(0, base.familiar + (fam - famBase));
    OPEN_METRICS.clarity = Math.max(0, Math.min(100, base.clarity + 5 * (fam - famBase)));
    OPEN_METRICS.clarityNext = Math.min(100, Math.max(OPEN_METRICS.clarityNext, OPEN_METRICS.clarity + (base.clarityNext - base.clarity)));

    // 5) 지난 연습 목록 · 유형별 단계
    PAST_SESSIONS.length = 0;
    [...s.sessions].reverse().slice(0, 8).forEach((r) => {
      const d = new Date(r.t);
      PAST_SESSIONS.push({ date: `${d.getMonth() + 1}월 ${d.getDate()}일`, type: KIND_LABEL[r.kind] || '듣기', typeKey: KIND_TYPE[r.kind] || 'listen', count: r.count, wrong: r.wrong, href: KIND_HREF[r.kind] || '#/practice/review' });
    });
    base.past.forEach((x) => PAST_SESSIONS.push({ ...x }));
    PAST_SESSIONS.length = Math.min(PAST_SESSIONS.length, 12);
    TYPE_PROGRESS.forEach((t, i) => {
      const k = t.key;
      const passed = s.sessions.filter((r) => KIND_TYPE[r.kind] === k && r.count >= 3 && (r.count - r.wrong) / r.count >= 0.8).length;
      t.done = Math.min(t.total, base.type[i] + passed);
    });

    // 5b) 듣기 단계: 80% 이상 맞힌 회차마다 지금 단계가 한 칸 나아간다
    // 실제 모드는 시작점(소리 체크 결과, 건너뛰었으면 기본값)에서 '지금 단계'를 정한다
    if (!isExhibit()) base.steps = stepsForStart(savedStartPoint());
    LISTEN_STEPS.forEach((x, i) => { x.state = base.steps[i].state; x.progress = base.steps[i].progress ? [...base.steps[i].progress] : undefined; if (!x.progress) delete x.progress; });
    let pass = passedCount('listen');
    while (pass > 0) {
      const i = LISTEN_STEPS.findIndex((x) => x.state === 'now');
      if (i < 0) break;
      const cur = LISTEN_STEPS[i];
      const pr = cur.progress || [0, 6];
      pr[0] += 1; pass -= 1;
      if (pr[0] >= pr[1]) {
        cur.state = 'done'; delete cur.progress;
        const nx = LISTEN_STEPS[i + 1];
        if (nx) { nx.state = 'now'; nx.progress = [0, 6]; }
      } else cur.progress = pr;
    }

    // 6) 헷갈린 짝 · 오늘 복습 예약
    const pairStat = new Map();
    for (const e of firsts) {
      if (!e.pair) continue;
      const key = [...e.pair].sort().join('');
      const a = pairStat.get(key) || { a: e.pair[0], b: e.pair[1], miss: 0, right: 0 };
      a.miss += 1;
      pairStat.set(key, a);
    }
    // 맞힌 문제도 센다: 보기에 그 짝의 다른 소리가 있었던 맞힘은 그 짝의 '맞힌 횟수'
    for (const e of firsts) {
      if (!e.ok || !e.opts) continue;
      for (const o of e.opts) {
        const dp = o === e.item ? null : diffPair(e.item, o);
        const hit = dp && pairStat.get([...dp].sort().join(''));
        if (hit) hit.right += 1;
      }
    }
    const conf = base.confused.map((x) => ({ ...x }));
    pairStat.forEach((v, key) => {
      const hit = conf.find((c) => [c.a, c.b].sort().join('') === key);
      const real = Math.round((100 * v.right) / (v.right + v.miss)); // 실제 기록의 맞힌 비율
      if (hit) {
        const tot = hit.count + v.miss;
        hit.acc = Math.max(0, Math.round((hit.acc * hit.count + real * v.miss) / tot));
        hit.count = tot;
      } else {
        conf.push({ pair: `${v.a} ↔ ${v.b}`, a: v.a, b: v.b, acc: real, count: v.miss, href: '#/practice/review' });
      }
    });
    conf.sort((x, y) => x.acc - y.acc);
    TOP_CONFUSED.length = 0;
    conf.slice(0, 3).forEach((c) => TOP_CONFUSED.push(c));
    // 복습 짝: 틀린 짝을 맨 앞에, 복습에서 맞힌 짝은 뺀다
    const resolved = new Set();
    for (const e of s.events) if (e.kind === 'review' && e.ok && e.jamo) resolved.add(e.item);
    const dueNew = [];
    pairStat.forEach((v) => { dueNew.push([`${v.a}과 ${v.b}`, '헷갈린 소리']); });
    const pairs = dueNew.concat(base.pairs).slice(0, 12);
    TODAY.review.pairs.length = 0;
    pairs.forEach((p) => TODAY.review.pairs.push(p));
    TODAY.review.line = pairs.length ? `복습 예약 · ${pairs[0][0]} 외 ${Math.max(0, pairs.length - 1)}짝` : '복습 예약 없음';
    void resolved;
  } catch { /* 기록 계산이 틀려도 화면은 그대로 */ }
}

/**
 * 복습할 짝: 내가 듣기에서 틀린 낱말과 잘못 고른 낱말(최근 것부터). 이후 복습에서 맞힌 짝은 뺀다.
 * 기록이 없으면 빈 목록(복습 화면이 '오늘은 복습할 짝이 없어요'를 보인다). [{answer, options:[답, 잘못 고른 것]}]
 */
export function reviewItems(max = 6) {
  const s = load();
  const out = []; const seen = new Set();
  const fixedAt = new Map(); // 복습에서 맞힌 마지막 때(낱말별)
  for (const e of s.events) if (e.kind === 'review' && e.ok) fixedAt.set(e.item, e.t);
  for (let i = s.events.length - 1; i >= 0 && out.length < max; i--) {
    const e = s.events[i];
    if ((e.kind !== 'listen' && e.kind !== 'review') || e.ok || !e.chosen || !e.item || e.chosen === e.item) continue;
    if (!/^[가-힣]{1,4}$/.test(e.item) || !/^[가-힣]{1,4}$/.test(e.chosen)) continue;
    const key = [e.item, e.chosen].sort().join('|');
    if (seen.has(key) || (fixedAt.get(e.item) ?? 0) > e.t) continue;
    seen.add(key);
    out.push({ answer: e.item, options: [e.item, e.chosen] });
  }
  return out;
}

/** 80% 이상 맞힌 회차 수(단계를 나아가게 하는 회차) */
export function passedCount(kind) {
  const s = load();
  return s.sessions.filter((r) => KIND_TYPE[r.kind] === kind && r.count >= 3 && (r.count - r.wrong) / r.count >= 0.8).length;
}

export function learnSummary() {
  const s = load();
  return { events: s.events.length, sessions: s.sessions.length };
}

/** 오늘 마친 연습. 없으면 null. {count, wrong, minutes} */
export function sessionToday(kind) {
  const today = dayKey(Date.now());
  return load().sessions.filter((r) => r.kind === kind && dayKey(r.t) === today).pop() ?? null;
}

/** 개발용: 연습 기록 모두 지우기 */
export function resetLearning() {
  mem = blank();
  save();
  try { clearCurr(); } catch { /* 계속 */ } // 통과 칸·판 기록(liplab.curr.v1)도 같이(FIXA: 지운 뒤에도 지도에 통과 칸이 남았다)
  applyLearning();
}


/* ───────── 조건별 기록 · 힘듦 추이 · 내 목소리 · 소리 체크 비교 ───────── */
/** 속도별 기록. 내 연습(속도가 적힌 시도)이 하나라도 있으면 그 값만, 없으면 처음 예시를 돌려준다. */
export function conditionGroups(baseGroups) {
  const s = load();
  const since = Date.now() - 28 * 86400000;
  const evs = s.events.filter((e) => e.t >= since && e.speed != null && e.kind !== 'speak');
  if (!evs.length) return { groups: baseGroups, real: false };
  const bucket = (sp) => (Number(sp) < 1 ? '느린 속도' : Number(sp) > 1 ? '빠른 속도' : '보통 속도');
  const acc = {};
  evs.forEach((e) => { const k = bucket(e.speed); const a = acc[k] || (acc[k] = { ok: 0, of: 0 }); a.of += 1; if (e.ok) a.ok += 1; });
  const order = ['느린 속도', '보통 속도', '빠른 속도'];
  return { groups: [{ group: '말하는 속도', rows: order.filter((k) => acc[k]).map((k) => ({ name: k, ...acc[k] })) }], real: true };
}

/** 주별 힘듦(1~5) : 처음 예시 4주 + 내가 매긴 값이 있는 주는 그 평균으로 바꾸고, 이번 주 값이 있으면 덧붙인다. */
export function effortWeeks(baseWeeks) {
  const s = load();
  if (!s.efforts.length) return { weeks: baseWeeks, real: false };
  const ws = weekStartMs();
  const weeks = baseWeeks.map((w) => ({ ...w }));
  let real = false;
  const byWeek = {};
  s.efforts.forEach((e) => { const k = Math.round((ws - weekStartMs(e.t)) / (7 * 86400000)); (byWeek[k] = byWeek[k] || []).push(e.v); });
  Object.entries(byWeek).forEach(([k, vals]) => {
    const avg = Math.max(1, Math.min(5, Math.round(vals.reduce((a, b) => a + b, 0) / vals.length)));
    const n = Number(k);
    if (n === 0) { weeks.push({ w: '이번 주', v: avg }); real = true; } else if (n >= 1 && n <= weeks.length) { weeks[weeks.length - n].v = avg; real = true; }
  });
  return { weeks, real };
}

/** 내 목소리 첫 녹음·가장 최근 녹음 (말하기에서 쌓임) */
export function recordVoice(snap) {
  if (!snap || !snap.path) return;
  const s = load();
  s.voice = s.voice || {};
  if (!s.voice.first) s.voice.first = snap;
  s.voice.last = snap;
  save();
}
export function getVoice() { return load().voice || null; }

/** 소리 체크 첫 결과와 지금 결과 (O4 가 부른다) */
export function saveCheckResult(r) {
  const s = load();
  const row = { t: Date.now(), heard: r.heard, pairs: r.pairs, words: r.words, digits: r.digits, skip: [r.skipLing, r.skipPair, r.skipWord, r.skipNoise] };
  s.checks = s.checks || [];
  s.checks.push(row);
  s.checks = s.checks.slice(-12);
  save();
}
export function getChecks() { const s = load(); return s.checks || []; }

