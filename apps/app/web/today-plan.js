// 오늘 탭 '코치 추천' 카드에 보일 값(TODAY2). 고르는 규칙은 curriculum.js todayPlan 그대로, 여기서는
// 줄 이름·오른쪽 글(4문제·3문장)·오늘 끝냈는지·한 줄 이유(실제 기록에서 나온 말만)를 만든다.
// COACH: AI 코치에서 [적용]한 오늘 계획이 있으면(coach-plan.js coachToday) 그 줄·수를 쓰고, 없으면 규칙 추천 그대로.
// 예전 '바꾸기'(순서 돌리기, liplab.today.rot)는 없앴다 — 순서·양은 코치 대화에서 정한다.
import { todayPlan, mapOf, confusedOf, roParticle, RULE, wrongItems, startReason } from './curriculum.js';
import { coachToday, countText } from './coach-plan.js';

const DAY = 86_400_000;
const EVENTS_KEY = 'liplab.r5.learn.v1';
const OLD_ROT_KEY = 'liplab.today.rot'; // 없앤 '바꾸기' 저장값(남아 있으면 지운다)
const SHOW_N = 3; // 오늘 탭은 한 화면(TODAY3)이라 코치 계획도 3줄까지만
const SEEN_KEY = 'liplab.today.seen';

const readEvents = () => { try { const v = JSON.parse(localStorage.getItem(EVENTS_KEY) || 'null'); return Array.isArray(v?.events) ? v.events : []; } catch { return []; } };
export const dayKey = (t) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

/** 받침이 있으면 '을', 없으면 '를'(자모 낱자는 이름으로 읽는다: ㅅ 시옷 → 을, ㅏ 아 → 를) */
const JAMO_BATCHIM = new Set('ㄱㄴㄷㄹㅁㅂㅅㅇㅈㅊㅋㅌㅍㅎㄲㄸㅃㅆㅉ');
export function eul(w) {
  const ch = String(w || '').slice(-1); if (!ch) return '를';
  if (JAMO_BATCHIM.has(ch)) return '을';
  const code = ch.charCodeAt(0) - 0xac00;
  if (code < 0 || code > 11171) return /[0-9]$/.test(ch) ? ('2459'.includes(ch) ? '를' : '을') : '를';
  return code % 28 === 0 ? '를' : '을';
}
const COUNT = ['', '한', '두', '세', '네', '다섯', '여섯', '일곱', '여덟', '아홉', '열'];
/** 3 → '세 번', 12 → '12번' */
export const times = (n) => (n >= 1 && n <= 10 ? `${COUNT[n]} 번` : `${n}번`);
/** 그 일이 있었던 날들 → '오늘'·'어제'·'그저께'·'최근'(여러 날에 걸쳤으면) */
export function whenWord(ts, now = Date.now()) {
  const days = new Set(ts.map(dayKey));
  if (days.size !== 1) return '최근';
  const d = Math.round((new Date(`${dayKey(now)}T12:00`) - new Date(`${[...days][0]}T12:00`)) / DAY);
  return d === 0 ? '오늘' : d === 1 ? '어제' : d === 2 ? '그저께' : `${d}일 전`;
}

/** 오늘 이 칸에서 한 기록이 있는지(문제 답 또는 판) */
export function doneToday(cell, now = Date.now()) {
  const k = dayKey(now); const rec = cell?.rec; if (!rec) return false;
  return rec.answers.some((a) => dayKey(a.t) === k) || rec.rounds.some((r) => dayKey(r.t) === k);
}

/** 오른쪽 글: 문제 칸은 통과까지 남은 문제 수(듣기는 문제 수를 채웠으면 '섞어서 한 판'), 판 칸은 남은 판(문장·짝·번) 수. 다 채웠으면 '' */
export function leftOf(cell) {
  const st = cell?.stat; if (!st) return '';
  if (cell.kind === 'rounds') { const left = cell.enough - Math.min(st.tries || 0, cell.enough); return left > 0 ? `${left}${cell.word}` : ''; }
  const left = RULE.passN - Math.min(st.n || 0, RULE.passN);
  // 듣기 칸(CURR7): 문제 수를 다 채웠는데 섞어서 판이 없으면 그것만 남았다고. 문제가 남았을 땐 한 줄이 길어지지 않게 문제 수만(계단 화면 통과 줄에 전부 나온다)
  return left > 0 ? `${left}문제` : st.mixMissing ? '섞어서 한 판' : '';
}

/** 그 칸 한 판의 문제 수(시작 단추 'N문제 시작'). 듣기 한 판 8문제(p1-listen TOTAL_PAIR), 독화 낱말 8문제(p3-lipread TOTAL). 모르면 0 */
const ROUND_N = { 's4.lips': 8 };
export function roundSize(cell) {
  if (!cell) return 0;
  if (cell.src?.[0]?.from === 'listen') return 8;
  return ROUND_N[cell.id] || 0;
}
/** 오른쪽 글(QAFLOW·QAPROD): 통과한 칸은 '복습', 문제 칸은 실제 한 판 문제 수, 판 칸은 비움(남은 수는 이유 줄에) */
export function rightOf(x, cell, next) {
  if (cell?.state === 'passed' && x.why !== 'wrongOnly') return next ? '복습 시작' : '복습';
  const n = x.why === 'wrongOnly' ? x.wrongN : roundSize(cell);
  if (n) return next ? `${n}문제 시작` : `${n}문제`;
  return next ? '시작' : '';
}

/** 헷갈린 짝 하나가 나온 때들(confusedOf 와 같은 기준: 그 단계 듣기 기록 중 틀린 답, 최근 30일) */
function confusedTimes(stage, heard, as, events, now) {
  const since = now - RULE.recentDays * DAY;
  return events.filter((e) => {
    if (e.ok || e.retest || e.t < since || !e.pid || (e.kind !== 'listen' && e.kind !== 'review')) return false;
    const a = Array.isArray(e.pair) ? e.pair[0] : e.item; const b = Array.isArray(e.pair) ? e.pair[1] : e.chosen;
    return a === heard && b === as;
  }).map((e) => e.t);
}

/**
 * 한 줄 이유(왜 골랐는지). 실제 기록·지도에서 나온 말만 쓴다(지어낸 수 없음).
 *  wrong: '어제 ㅅ을 ㅈ으로 세 번 들어서 이 짝을 골랐어요'
 *  now:   '3단계 듣기를 9문제 풀어서 이어서 골랐어요' / '9칸을 통과해서 다음 차례를 골랐어요' / '아직 기록이 없어서 4단계 듣기부터 골랐어요'
 *  next:  '지금 단계를 다 통과해서 복습으로 골랐어요'
 */
export function whyOf(item, { map, events, now, profile = null }) {
  if (!item) return '';
  const cell = map.cells.find((x) => x.id === item.id);
  if (item.why === 'wrong' && item.confused) {
    const { heard, as, n } = item.confused;
    const ts = confusedTimes(item.stage, heard, as, events, now);
    return `${whenWord(ts.length ? ts : [now], now)} ${heard}${eul(heard)} ${as}${roParticle(as)} ${times(n)} 들어서 이 짝을 골랐어요`;
  }
  if (item.why === 'wrong') return `${item.stage}단계에서 최근 틀린 소리가 있어서 이 칸을 골랐어요`; // 짝 기록이 없는 틀림
  if (item.why === 'wrongOnly') return `${item.stage}단계에서 아직 못 맞힌 문제 ${item.wrongN}개를 먼저 골랐어요`;
  if (item.why === 'now' || item.why === 'next') {
    const all = map.rows.find((r) => r.n === item.stage)?.cells.every((x) => x.status !== 'open' || x.state === 'passed');
    if (item.why === 'next' && all) return '지금 단계를 다 통과해서 복습으로 골랐어요';
    const st = cell?.stat;
    const name = `${item.stage}단계 ${cell?.name || ''}`;
    if (st && cell.kind === 'rounds' && st.tries > 0) return `${name}${eul(cell.name)} ${st.tries}${cell.word} 해서 이어서 골랐어요`;
    if (st && cell.kind !== 'rounds' && st.n > 0) return `${name}${eul(cell.name)} ${st.n}문제 풀어서 이어서 골랐어요`;
    const passed = map.cells.filter((x) => x.state === 'passed').length;
    if (passed) return `${passed}칸을 통과해서 다음 차례를 골랐어요`;
    // '기록이 없어서'는 기록이 전혀 없을 때만(QADATA). 새로 시작한 사람은 왜 이 단계부터인지(시작 단계 계산은 그대로)
    if (map.learning && !events.length) return item.stage === map.start ? startReason(profile ?? undefined) : `아직 기록이 없어서 ${name}부터 골랐어요`;
    return `다음 차례라서 ${name}${eul(cell?.name || '')} 골랐어요`;
  }
  return '';
}

/**
 * 코치 추천 카드 값.
 * 돌려주는 값: { items:[{ id, href, name, right, done, next, why }], why, allDone }
 *  name: 헷갈린 짝 줄은 'ㅅ·ㅈ 듣기', 그 밖은 '3단계 듣기'
 *  next: 아직 안 끝낸 첫 줄(파란 단추 줄). right: next 줄은 '4문제 시작', 다른 줄은 '4문제'
 * state: { events, map, now } (없으면 저장소에서)
 */
export function planCard(state = {}) {
  const now = state.now ?? Date.now();
  const events = state.events ?? readEvents();
  const map = state.map ?? mapOf({ ...state, events, now });
  try { localStorage.removeItem(OLD_ROT_KEY); } catch { /* 없어도 된다 */ }
  const all = coachToday(todayPlan({ ...state, events, map, now }), now);
  const coach = all.length > 0 && all[0].why === 'coach';
  const raw = coach ? all.slice(0, SHOW_N) : all;
  const items = raw.map((p) => {
    const cell = map.cells.find((x) => x.id === p.id);
    let name = `${p.stage}단계 ${cell?.name || p.name}`; let confused = null;
    if (p.why === 'wrong') {
      // 이름·이유·주소가 같은 짝이 되게: 주소의 짝(p.pid) 안에서 가장 많이 헷갈린 방향을 고른다(QADATA 심각 1)
      confused = (p.pid && confusedOf(p.stage, { events, now, max: 1, pid: p.pid })[0]) || confusedOf(p.stage, { events, now, max: 1 })[0] || null;
      if (confused) name = `${confused.heard}·${confused.as} 듣기`;
    }
    const left = coach ? countText(p.id, p.count) : leftOf(cell);
    return { id: p.id, href: p.href, name, why: p.why, stage: p.stage, confused, left, done: doneToday(cell, now), cell };
  });
  if (coach) { // 코치 계획은 고친 그대로(건너뛰기·틀린 것만 바꿔 넣기 없음)
    const nextIdx = items.findIndex((x) => !x.done);
    const out = items.map(({ cell, ...x }, i) => ({ ...x, next: i === nextIdx, passed: cell?.state === 'passed', right: i === nextIdx ? `${x.left} 시작` : x.left }));
    const why = all.length > SHOW_N ? `코치와 정한 오늘 계획이에요 · ${all.length}개 중 ${SHOW_N}개` : '코치와 정한 오늘 계획이에요';
    return { items: out, why, allDone: !!out.length && nextIdx < 0, map, coach: true };
  }
  // POLISH1: 지금 단계 칸이 '곧 열려요'라 다음 단계 칸으로 건너뛸 때 — 지금 단계에 아직 못 맞힌 문제(틀린 것만)가 있으면 그걸 먼저,
  // 그래도 남는 다음 단계 줄은 이름 앞에 '다음 단계 ·' 를 붙여 왜 건너뛰었는지 보이게 한다
  const cur = map.curRow;
  const jump = items.findIndex((x) => x.stage > cur);
  if (jump >= 0) {
    let wrongN = 0; try { wrongN = wrongItems(cur, { events, now }).length; } catch { wrongN = 0; }
    if (wrongN > 0) items.splice(jump, 1, { id: `wrong.s${cur}`, href: `#/practice/listen?wrong=${cur}`, name: `${cur}단계 틀린 것만`, why: 'wrongOnly', stage: cur, wrongN, confused: null, left: `${wrongN}문제`, done: false });
  }
  for (const x of items) if (x.stage > cur) x.name = `다음 단계 · ${x.name}`;
  const order = items;
  const nextIdx = order.findIndex((x) => !x.done);
  const out = order.map(({ cell, ...x }, i) => ({ ...x, next: i === nextIdx, passed: cell?.state === 'passed', right: rightOf(x, cell, i === nextIdx) }));
  // 이유 한 줄은 파란 단추 줄 기준, 통과까지 남은 수는 이 줄에 붙인다
  const lead = order[nextIdx] || order[0];
  let why = whyOf(lead, { map, events, now, profile: state.profile });
  if (lead && lead.why !== 'wrongOnly' && lead.cell?.state !== 'passed' && lead.left) why = `${why} · 통과까지 ${lead.left}`;
  return { items: out, why, allDone: !!out.length && nextIdx < 0, map };
}

/** 지난번에 이 화면에서 본 '끝낸 줄'·'오늘 한 날' → 이번에 새로 생긴 것만 팝(한 번만) */
export function newlyDone(ids, weekToday, now = Date.now()) {
  let seen = { day: '', ids: [], week: false };
  try { const v = JSON.parse(localStorage.getItem(SEEN_KEY) || 'null'); if (v && v.day === dayKey(now)) seen = v; } catch { /* 처음 */ }
  const fresh = ids.filter((id) => !seen.ids.includes(id));
  const week = !!weekToday && !seen.week;
  try { localStorage.setItem(SEEN_KEY, JSON.stringify({ day: dayKey(now), ids: [...new Set([...seen.ids, ...ids])], week: seen.week || !!weekToday })); } catch { /* 계속 */ }
  return { ids: fresh, week, first: !seen.day };
}
