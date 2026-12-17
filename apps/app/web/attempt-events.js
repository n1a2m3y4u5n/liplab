// 서버에서 받은 문항 기록(attempt record v1) → 커리큘럼·오늘 탭이 읽는 learn.events 모양으로 (FIXA 12-17)
// 다른 기기에서 로그인하면 기록은 learn.attempts 에만 들어오고, 지도·오늘 탭·복습·소리 지도는 learn.events 를 읽어서 빈 진행으로 보였다.
// 여기서 받은 기록을 events 로 바꿔 합친다. 이미 있는 것(같은 기기에서 한 것)은 다시 넣지 않는다.
// - 첫 시도 = 문항 기록 하나(ok 는 첫 시도 결과). ③ 소리만 다시(retest 값이 있으면)는 retest:true·of=첫 시도 시각 줄을 따로 만든다(통과 집계에서 빠짐).
// - 예전 서버 기록에는 짝 id(pid)·섞기(mix) 표시가 없다: 낱말·보기로 짝을 찾고(같은 낱말·보기는 늘 같은 단계라 단계 셈은 맞음),
//   한 판(session)에 짝이 둘 이상이면 섞기 판으로 본다.
// 순수 함수라 node 로 시험한다(attempt-events.test.mjs).
import STAGES from './data/listen-stages.json' with { type: 'json' };

const LISTENISH = new Set(['listen', 'review']);
const key = (answer, options) => `${answer}|${[...(options || [])].sort().join(',')}`;
let BY_ITEM = null;
function itemIndex() {
  if (BY_ITEM) return BY_ITEM;
  BY_ITEM = new Map();
  for (const p of STAGES.pairs) for (const it of p.items || []) { const k = key(it.answer, it.options); if (!BY_ITEM.has(k)) BY_ITEM.set(k, p.id); }
  return BY_ITEM;
}
/** 낱말·보기로 짝 id 찾기(없으면 '') */
export function pidOfItem(answer, options) {
  if (!answer || !Array.isArray(options) || options.length < 2) return '';
  return itemIndex().get(key(answer, options)) || '';
}

/** 같은 기록인지 가리는 열쇠: 첫 시도는 '종류|시각', ③ 다시는 'r|첫 시도 시각' */
export const eventKey = (e) => (e.retest || e.of ? `r|${e.of || e.t}` : `${e.kind}|${e.t}`);

/**
 * 문항 기록 목록 → events. helpers: { jamoOf, diffPair } (learn-store 의 한글 쪼개기)
 * 돌려주는 값: 시간순 events(첫 시도 + ③ 다시 줄)
 */
export function eventsFromAttempts(attempts, { jamoOf = () => [], diffPair = () => null } = {}) {
  const list = (attempts || []).filter((a) => a && Number.isFinite(a.t) && a.kind);
  // 섞기 판 짐작: pid 가 기록에 없을 때, 한 판에 짝이 둘 이상이면 섞기
  const pidOf = (a) => a.pid || (LISTENISH.has(a.kind) ? pidOfItem(a.itemId || a.answer, a.options) : '');
  const sessPids = new Map();
  for (const a of list) if (a.session && LISTENISH.has(a.kind)) { const p = pidOf(a); if (p) (sessPids.get(a.session) || sessPids.set(a.session, new Set()).get(a.session)).add(p); }
  const out = [];
  for (const a of list) {
    const item = String(a.itemId || a.answer || '').slice(0, 60);
    const ev = { t: a.t, kind: a.kind, item, ok: !!a.ok, aid: a.id };
    const opts = Array.isArray(a.options) && a.options.length >= 2 ? a.options.slice(0, 4).map((o) => String(o).slice(0, 20)) : null;
    if (opts) ev.opts = opts;
    if (a.speed) ev.speed = a.speed;
    if (a.kind === 'speak') {
      ev.jamo = jamoOf(item);
      if (a.sk) ev.sk = a.sk;
    } else {
      ev.jamo = a.kind === 'talk' ? [] : jamoOf(item).slice(0, 2);
      if (!a.ok && a.picked && a.picked !== item) { ev.pair = diffPair(item, a.picked); ev.chosen = String(a.picked).slice(0, 20); }
    }
    if (a.kind === 'lips') { if (a.sent) ev.sent = 1; if (a.hinted) ev.hint = true; }
    let pid = '';
    if (LISTENISH.has(a.kind)) {
      pid = pidOf(a);
      if (pid) {
        ev.pid = pid; if (opts) ev.n = a.options.length;
        const mixed = a.mix != null ? !!a.mix : a.pid ? false : !!(a.session && (sessPids.get(a.session)?.size || 0) > 1); // 새 기록은 pid 가 있으면 mix 없음 = 짝 하나
        if (mixed) ev.mix = 1;
      }
    }
    out.push(ev);
    // ③ 소리만 다시: 첫 시도 기록에 retest 결과가 있으면 따로 한 줄(통과·헷갈린 짝 집계에서는 빠진다)
    if (LISTENISH.has(a.kind) && typeof a.retest === 'boolean') {
      const r = { t: a.t + 1, kind: a.kind, item, ok: a.retest, retest: true, hint: 1, of: a.t, aid: `${a.id}~r` };
      if (opts) r.opts = opts;
      r.jamo = jamoOf(item).slice(0, 2);
      if (pid) { r.pid = pid; if (ev.mix) r.mix = 1; }
      out.push(r);
    }
  }
  return out.sort((x, y) => x.t - y.t);
}

/** 있는 events 에 받은 events 를 겹치지 않게 합친다. 돌려주는 값: 새로 넣은 수 */
export function mergeEvents(events, incoming) {
  const have = new Set(events.map(eventKey));
  for (const e of events) if (e.aid) have.add(`a|${e.aid}`);
  let added = 0;
  for (const e of incoming) {
    const k = eventKey(e);
    if (have.has(k) || (e.aid && have.has(`a|${e.aid}`))) continue;
    have.add(k); if (e.aid) have.add(`a|${e.aid}`);
    events.push(e); added += 1;
  }
  if (added) events.sort((x, y) => x.t - y.t);
  return added;
}
