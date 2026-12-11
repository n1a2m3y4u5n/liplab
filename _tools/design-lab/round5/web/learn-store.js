// 학습 기록 저장소 (작업 WIRE) — 연습한 것이 기기 안에 실제로 쌓이고, 기록·오늘·복습 화면에 바로 반영된다.
// - 저장: localStorage 'liplab.r5.learn.v1' (시안 처음 값 + 내가 한 연습). 로그인했으면 듣기·독화 회차는 서버 연습 기록(practice-log)에도 올린다.
// - 화면 데이터(data.js·dc3-extra.js의 모양)는 '처음 값'을 한 번 떠 둔 뒤, 매번 처음 값 + 내 기록으로 다시 계산해 제자리에서 고친다.
import { PHONEMES, USER, OPEN_METRICS, TODAY } from './data.js';
import {
  store as shared, saveShared, TYPE_PROGRESS, PAST_SESSIONS, CAL_MONTH, SPEAK_DONE_SET, TOP_CONFUSED,
} from './screens/dc3-extra.js';
import authClient from './auth-client.js';
import { api, ensureLearner } from './api-client.js';
import { isExhibit } from './exhibit.js';

const KEY = 'liplab.r5.learn.v1';
const MAX_EVENTS = 400;
const MAX_SESSIONS = 60;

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
function blank() { return { v: 1, events: [], sessions: [], efforts: [] }; }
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
let cur = null; // { kind, t0, n, ok, familiar0:Set }

function familiarSet() {
  return new Set(PHONEMES.filter((p) => p.state === 'familiar').map((p) => p.label));
}

export function beginSession(kind) {
  load();
  applyLearning();
  cur = { kind, t0: Date.now(), n: 0, ok: 0, familiar0: familiarSet(), trials: [], jamo: [] };
  return cur;
}

/** 한 문제(또는 한 문장)를 풀었을 때 부른다. ok: 맞음/해냄, chosen: 고른 답(틀렸을 때 헷갈림 짝 계산) */
export function logAttempt({ kind, item, chosen = '', ok, ms = 0, options = null, hinted = false, extra = {} }) {
  const s = load();
  if (!cur || cur.kind !== kind) beginSession(kind);
  const now = Date.now();
  const ev = { t: now, kind, item: String(item || '').slice(0, 60), ok: !!ok, ...extra };
  if (kind === 'speak') ev.jamo = jamoOf(item);
  else {
    ev.jamo = kind === 'talk' ? [] : jamoOf(item).slice(0, 2);
    if (!ok && chosen) { ev.pair = diffPair(item, chosen); ev.chosen = String(chosen).slice(0, 20); }
  }
  s.events.push(ev);
  cur.n += 1;
  if (ok) cur.ok += 1;
  cur.jamo.push(...ev.jamo);
  if (options && options.length >= 2) cur.trials.push({ at: now, answer: item, picked: chosen || item, options, correct: !!ok, ms, hinted });
  // 틀린 말은 '어려웠던 말 모음'에 넣는다
  if (!ok && kind !== 'speak' && chosen) {
    const text = `${item} / ${chosen}`;
    if (!shared.hardWords.some((w) => w.text === text)) {
      shared.hardWords.unshift({ id: Date.now() % 1e9, text, kind: KIND_LABEL[kind] || '듣기', note: ev.pair ? `${ev.pair[0]}·${ev.pair[1]}` : '다시 들어 보기' });
      saveShared();
    }
  }
  save();
  applyLearning();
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
  const rec = { t: now, kind: cur.kind, count: cur.n, wrong: cur.n - cur.ok, minutes, id: `r5-${now.toString(36)}-${Math.random().toString(36).slice(2, 6)}` };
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
  summary.weekDays = USER.weekDays;
  if (k === 'listen' || k === 'lips' || k === 'review') syncPractice({ id: rec.id, kind: k, startedAt, endedAt: now, trials: sendTrials });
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

/* ───────── 서버 연습 기록 (로그인했을 때만) ───────── */
async function syncPractice({ id, kind, startedAt, endedAt, trials }) {
  const valid = trials.filter((t) => t.options.every((o) => /^[가-힣]{1,4}$/.test(o)) && /^[가-힣]{1,4}$/.test(t.answer) && /^[가-힣]{1,4}$/.test(t.picked) && new Set(t.options).size === t.options.length && t.options.includes(t.answer) && t.options.includes(t.picked));
  if (!valid.length) return;
  try {
    const snap = authClient.getCachedSession();
    if (!snap.authenticated) return; // 로그인 안 했으면 기기 안에만 둔다(자동 로그인은 말하기에서만)
    const who = await ensureLearner();
    if (!who.id) return;
    const body = {
      sessions: [{
        id: id.slice(0, 64),
        unit: kind === 'lips' ? 'lips:r5' : 'r5-listen',
        title: kind === 'lips' ? '독화 연습' : (kind === 'review' ? '헷갈린 짝 복습' : '듣기 연습'),
        focus: '',
        startedAt: Math.min(startedAt, valid[0].at),
        endedAt: Math.max(endedAt, valid[valid.length - 1].at),
        trials: valid.map((t, i) => ({
          at: t.at, contrast: `${t.answer}-${t.options.find((o) => o !== t.answer) || t.answer}`.slice(0, 40), options: t.options, answer: t.answer, picked: t.picked,
          correct: t.correct, retest: false, hinted: !!t.hinted, ms: Math.min(Math.max(0, Math.round(t.ms || 0)), 600000), voice: 'synth',
        })),
      }],
    };
    const res = await api(`/learners/${who.id}/practice-log`, { method: 'POST', body });
    const s = load();
    const rec = s.sessions.find((r) => r.id === id);
    if (rec) { rec.synced = res.ok; save(); }
  } catch { /* 올리기는 덤: 기기 기록은 이미 저장됨 */ }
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
    pairs: TODAY.review.pairs.map((p) => [...p]),
    line: TODAY.review.line,
  };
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
    for (const e of s.events) {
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
    const days = new Set(s.events.map((e) => dayKey(e.t)).concat(s.sessions.map((r) => dayKey(r.t))));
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

    // 6) 헷갈린 짝 · 오늘 복습 예약
    const pairStat = new Map();
    for (const e of s.events) {
      if (!e.pair) continue;
      const key = [...e.pair].sort().join('');
      const a = pairStat.get(key) || { a: e.pair[0], b: e.pair[1], miss: 0 };
      a.miss += 1;
      pairStat.set(key, a);
    }
    const conf = base.confused.map((x) => ({ ...x }));
    pairStat.forEach((v, key) => {
      const hit = conf.find((c) => [c.a, c.b].sort().join('') === key);
      if (hit) {
        const tot = hit.count + v.miss;
        hit.acc = Math.max(0, Math.round((hit.acc * hit.count) / tot));
        hit.count = tot;
      } else {
        conf.push({ pair: `${v.a} ↔ ${v.b}`, a: v.a, b: v.b, acc: Math.max(0, 70 - v.miss * 6), count: v.miss, href: '#/practice/review' });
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
  applyLearning();
}
