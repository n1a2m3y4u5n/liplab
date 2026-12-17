// AI 코치(#/coach)와 오늘 탭 '코치 추천'이 같이 쓰는 계산(화면 없음, node 로 시험: coach-plan.test.mjs).
// - 계획 = 칸 id(curriculum.js catalog()) + 문제 수(문제 칸) 또는 판 수(판 칸). 최대 5줄.
// - 계획은 사용자가 [적용]을 눌렀을 때만 저장된다(applyPlan). 저장 키 'liplab.coach.v1' { day:'YYYY-MM-DD', plan:{ items:[{cellId,count,reason}], minutes }, t }
//   오늘 날짜의 계획만 유효하다. 오늘 탭은 coachToday(todayPlan()) 을 부르면 적용된 계획이 있으면 그것을, 없으면 규칙 추천을 그대로 받는다.
// - 서버로 보내는 기록은 summaryFor() 만: 칸별 푼 수·정답률·통과 여부, 헷갈린 짝, 최근 7일 연습한 날 수, 지금 칸. 이름·이메일·녹음은 없다.
// - 코치 첫 말(openingLine)은 AI 호출 없이 기록에서 만든다(비용 0).
// - 통과 규칙(RULE: 12문제·85%·2일)과 점수는 여기서도 서버에서도 바꾸지 않는다.
import { RULE, catalog, cellOf, cellHref, mapOf, todayPlan, roParticle } from './curriculum.js';

const DAY = 86_400_000;
export const COACH_KEY = 'liplab.coach.v1';
export const MAX_ITEMS = 5;
/** 1문제 30초, 1판 1분으로 어림한다(계획 카드의 'N분') */
export const PER_MIN = { answers: 0.5, rounds: 1 };
/** 규칙 추천을 계획 줄로 바꿀 때 기본 수: 문제 칸 8문제, 판 칸 3판 */
export const DEFAULT_COUNT = { answers: 8, rounds: 3 };
/** 계획 수치 범위(서버 service.py LIMITS 와 같아야 한다) */
export const COUNT_RANGE = { answers: [2, 20], rounds: [1, 8] };
export const MAX_MINUTES = 30;
export const RULE_LINE = `통과 판정은 규칙대로 해요 · ${RULE.passN}문제 ${Math.round(RULE.passAcc * 100)}% ${RULE.passDays}일`;

const ls = () => { try { return globalThis.localStorage || null; } catch { return null; } };
export const dayKey = (now = Date.now()) => { const d = new Date(now); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

/** 서버 검사용 칸 목록(apps/api/.../coach/catalog.json 과 같아야 한다. _qa/coach-catalog.mjs 로 만든다) */
export function catalogForServer() {
  return catalog().map((x) => ({ id: x.id, title: x.title, kind: x.kind, status: x.status, line: x.line }));
}

const kindOf = (cellId) => cellOf(cellId)?.kind || 'answers';
export const unitOf = (cellId) => (kindOf(cellId) === 'rounds' ? (cellOf(cellId)?.word === '짝' ? '짝' : cellOf(cellId)?.word === '문장' ? '문장' : cellOf(cellId)?.word === '번' ? '번' : '판') : '문제');
export const countText = (cellId, n) => `${n}${unitOf(cellId)}`;
export const baseCount = (cellId) => DEFAULT_COUNT[kindOf(cellId)];
export function minutesOf(items) {
  const m = items.reduce((a, it) => a + (it.count || 0) * PER_MIN[kindOf(it.cellId)], 0);
  return Math.max(1, Math.round(m));
}
/** 계획 줄 이름: "3단계 ㅅ·ㅈ 소리 구별"이 아니라 칸 이름 그대로 "3단계 자음 · ① 소리 구별" */
export const itemTitle = (cellId) => { const c = cellOf(cellId); return c ? `${c.n}단계 ${c.name}` : cellId; };

/** 규칙 추천(todayPlan 결과) → 계획 { items:[{cellId,count,reason,href}], minutes } */
export function planFromRule(rule) {
  const items = (rule || []).slice(0, MAX_ITEMS).map((r) => ({ cellId: r.id, count: baseCount(r.id), reason: '', href: r.href || '' }));
  return { items, minutes: minutesOf(items) };
}

/* ───── 저장 ───── */
function read() { try { const v = JSON.parse(ls()?.getItem(COACH_KEY) || 'null'); return v && typeof v === 'object' ? v : {}; } catch { return {}; } }
function write(v) { try { ls()?.setItem(COACH_KEY, JSON.stringify(v)); } catch { /* 저장 못 해도 화면은 계속 */ } }

/** 칸 id·수치를 다시 검사해서 깨끗한 계획만 남긴다(저장소가 손상돼도 오늘 탭이 깨지지 않게) */
export function cleanPlan(plan) {
  const seen = new Set(); const items = [];
  for (const it of plan?.items || []) {
    const c = cellOf(it?.cellId);
    if (!c || c.status !== 'open' || seen.has(c.id)) continue;
    const [lo, hi] = COUNT_RANGE[c.kind];
    const n = Math.round(Number(it.count));
    if (!(n >= lo && n <= hi)) continue;
    seen.add(c.id); items.push({ cellId: c.id, count: n, reason: String(it.reason || '').slice(0, 60) });
    if (items.length >= MAX_ITEMS) break;
  }
  return items.length ? { items, minutes: minutesOf(items) } : null;
}
/** [적용]: 오늘 계획으로 저장. 돌려주는 값: 저장한 계획(잘못된 줄은 빠짐) 또는 null */
export function applyPlan(plan, now = Date.now()) {
  const p = cleanPlan(plan); if (!p) return null;
  const v = read(); v.day = dayKey(now); v.plan = p; v.t = now; write(v); return p;
}
/** 오늘 적용한 계획(없거나 어제 것이면 null) */
export function appliedToday(now = Date.now()) {
  const v = read(); if (v.day !== dayKey(now)) return null;
  return cleanPlan(v.plan);
}
export function clearApplied() { const v = read(); delete v.plan; delete v.day; write(v); }

/** 지금 오늘 계획: 적용한 것이 있으면 그것, 없으면 규칙 추천. { items, minutes, from:'coach'|'rule' } */
export function currentPlan(state = {}) {
  const now = state.now ?? Date.now();
  const a = appliedToday(now);
  if (a) return { ...a, from: 'coach' };
  let rule = []; try { rule = state.rule ?? todayPlan(state); } catch { rule = []; }
  return { ...planFromRule(rule), from: 'rule' };
}

/**
 * 오늘 탭 '코치 추천'용(TODAY2 가 부른다): 적용한 코치 계획이 있으면 todayPlan 과 같은 모양의 줄로 돌려주고, 없으면 rule 그대로.
 * 코치 줄에는 count·unit·reason 이 더 있고 label 은 "4문제 시작", why 는 'coach'.
 */
export function coachToday(rule, now = Date.now()) {
  const a = appliedToday(now); if (!a) return rule;
  return a.items.map((it) => {
    const c = cellOf(it.cellId);
    return { id: c.id, stage: c.n, col: c.c, title: `${c.n}단계 ${c.row} · ${c.mark} ${c.name}`, name: `${c.mark} ${c.name}`, href: cellHref(c, { events: [] }), label: `${countText(c.id, it.count)} 시작`, why: 'coach', count: it.count, unit: unitOf(c.id), reason: it.reason };
  });
}

/** 바뀐 줄 표시: next 의 줄마다 prev(이전 수, 새 칸이면 0)와 changed. changedN = 바뀐 줄 수 */
export function diffPlan(prev, next) {
  const before = new Map((prev?.items || []).map((x) => [x.cellId, x.count]));
  const items = (next?.items || []).map((x) => { const p = before.get(x.cellId) ?? 0; return { ...x, prev: p, changed: p !== x.count }; });
  return { items, changedN: items.filter((x) => x.changed).length };
}

/* ───── 서버로 보내는 요약(개인정보 최소) ───── */
export function summaryFor(state = {}) {
  const now = state.now ?? Date.now();
  const events = state.events ?? readEvents();
  const map = state.map ?? mapOf({ ...state, events, now });
  const cells = [];
  for (const x of map.cells) {
    if (x.status !== 'open' || !x.stat || !x.ever) continue;
    const s = x.stat;
    cells.push(s.kind === 'rounds' ? { id: x.id, n: s.tries, acc: null, passed: x.state === 'passed' } : { id: x.id, n: s.n, acc: Math.round((s.acc || 0) * 100), passed: x.state === 'passed' });
  }
  const confused = wrongPairs(events, now - RULE.recentDays * DAY).slice(0, 5).map(({ heard, as, n }) => ({ heard, as, n }));
  const days = new Set(); for (const e of events) if (e.t >= now - 7 * DAY && e.t <= now) days.add(dayKey(e.t));
  return { cells: cells.slice(0, 24), confused, days7: days.size, cur: map.cur || null };
}
function readEvents() { try { const v = JSON.parse(ls()?.getItem('liplab.r5.learn.v1') || 'null'); return Array.isArray(v?.events) ? v.events : []; } catch { return []; } }
/** 틀린 듣기 답의 짝(들은 것 → 고른 것) 많은 것부터. since 이후만 */
function wrongPairs(events, since, until = Infinity) {
  const m = new Map();
  for (const e of events) {
    if (e.ok || !(e.t >= since && e.t < until) || !(e.kind === 'listen' || e.kind === 'review') || e.retest) continue;
    const a = Array.isArray(e.pair) ? e.pair[0] : e.item; const b = Array.isArray(e.pair) ? e.pair[1] : e.chosen;
    if (!a || !b) continue;
    const k = `${a}|${b}`; const cur = m.get(k) || { heard: String(a).slice(0, 8), as: String(b).slice(0, 8), n: 0, t: 0 };
    cur.n += 1; cur.t = Math.max(cur.t, e.t); m.set(k, cur);
  }
  return [...m.values()].sort((x, y) => y.n - x.n || y.t - x.t);
}

/* ───── 첫 말(AI 없이) ───── */
const NATIVE = ['', '한', '두', '세', '네', '다섯', '여섯', '일곱', '여덟', '아홉', '열'];
const times = (n) => (n >= 1 && n <= 10 ? `${NATIVE[n]} 번` : `${n}번`);
/** 을/를: 자모 낱자는 이름으로 읽는다(자음 이름은 모두 받침 있음 → 을, 모음 이름은 받침 없음 → 를) */
export function eulReul(w) {
  const ch = String(w || '').slice(-1); if (!ch) return '를';
  if (/[ㄱ-ㅎ]/.test(ch)) return '을';
  if (/[ㅏ-ㅣ]/.test(ch)) return '를';
  const code = ch.charCodeAt(0) - 0xac00;
  if (code < 0 || code > 11171) return '를';
  return code % 28 === 0 ? '를' : '을';
}
function whenWord(t, now) {
  const d = Math.round((new Date(dayKey(now)).getTime() - new Date(dayKey(t)).getTime()) / DAY);
  return d <= 0 ? '오늘' : d === 1 ? '어제' : d < 7 ? `${d}일 전에` : '지난번에';
}
/**
 * 코치 첫 말. 가장 최근에 연습한 날 가장 많이 헷갈린 짝 → "어제 ㅅ을 ㅈ으로 세 번 들었어요. 오늘은 그 짝부터 할까요?"
 * 헷갈린 짝이 없으면 지금 칸, 기록이 없으면 첫 추천 칸으로.
 */
export function openingLine(state = {}) {
  const now = state.now ?? Date.now();
  const events = state.events ?? readEvents();
  const recent = events.filter((e) => e.t <= now && e.t >= now - RULE.recentDays * DAY);
  if (recent.length) {
    const last = Math.max(...recent.map((e) => e.t));
    const start = new Date(dayKey(last)).getTime();
    const top = wrongPairs(recent, start, start + DAY)[0];
    if (top && top.n >= 1) return `${whenWord(last, now)} ${top.heard}${eulReul(top.heard)} ${top.as}${roParticle(top.as)} ${times(top.n)} 들었어요. 오늘은 그 짝부터 할까요?`;
  }
  let map = null; try { map = state.map ?? mapOf({ ...state, events, now }); } catch { map = null; }
  const cur = map?.cur ? cellOf(map.cur) : null;
  if (!recent.length || !cur) return cur ? `아직 기록이 없어요. 오늘은 ${cur.n}단계 ${cur.name}부터 가볍게 해 볼까요?` : '오늘은 얼마나 연습할지 말해 주세요. 계획을 맞춰 드릴게요.';
  return `최근 7일 중 ${summaryDays(events, now)}일 연습했어요. 오늘은 ${cur.n}단계 ${cur.name}${eulReul(cur.name)} 이어서 할까요?`;
}
const summaryDays = (events, now) => { const s = new Set(); for (const e of events) if (e.t >= now - 7 * DAY && e.t <= now) s.add(dayKey(e.t)); return s.size; };

/** 빠른 질문 칩(폰 2개, PC 3개). 헷갈린 짝이 있으면 첫 칩은 그 소리 */
export function quickChips(state = {}) {
  const now = state.now ?? Date.now();
  const events = state.events ?? readEvents();
  const top = wrongPairs(events, now - RULE.recentDays * DAY)[0];
  return [top ? `왜 ${top.heard}${top.heard.length === 1 && /[ㄱ-ㅎ]/.test(top.heard) ? '이' : eulReul(top.heard) === '을' ? '이' : '가'} 어려워요?` : '오늘 뭐부터 할까요?', '쉬운 걸로', '내일 계획 보기'];
}
