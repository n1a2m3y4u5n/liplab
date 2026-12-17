// 복습 목록 저장소 (작업 REVIEW)
// 틀린 문항을 한 줄씩 모아 둔다: 언제 처음·마지막으로 틀렸는지, 몇 번 틀렸는지, 다시 풀어 맞혔는지, 상태(남음·맞힘·숨김·삭제).
// - 저장: localStorage 'liplab.review.v1'. 로그인했으면 서버(PUT /learners/{id}/review-state)와 합친다. 합치는 규칙은 서버와 같다(아래 mergeItem).
// - record() 는 문항 기록(docs/app/attempt-record.md v1: t·kind·where·itemId·answer·picked·ok·options)을 그대로 받는다.
// - 이 파일은 화면·서버 없이도 돈다(시험: review-store.test.mjs). 저장소·시계는 바깥에서 넣을 수 있다.

export const TYPES = [['listen', '듣기'], ['lips', '독화'], ['speak', '말하기'], ['talk', '대화'], ['play', '놀이']];
export const TYPE_NAME = Object.fromEntries(TYPES);
/** 화면(어디서)의 기본 이름(learn-store 의 KIND_WHERE 와 같다) */
export const DEFAULT_WHERE = { listen: '듣기', lips: '독화', speak: '말하기', talk: '상황 대화', play: '놀이' };
/** 화면에 쓰는 '독화 > 독화 퀴즈'. 화면 이름이 유형 이름과 같으면 유형 이름만('듣기') */
/** 예전 이름으로 적힌 기록('입 모양 보기'·'입모양 퀴즈')을 지금 이름('독화'·'독화 퀴즈')으로 보여 준다(12-15 이름 바꿈) */
// CURR7: 옛 듣기 칸 이름('소리 구별'·'소리만 듣기')은 합친 이름 '듣기'로
export const newWhere = (w) => (w === '입 모양 보기' ? '독화' : w === '소리 구별' || w === '소리만 듣기' ? '듣기' : typeof w === 'string' ? w.replace(/^입모양 퀴즈/, '독화 퀴즈') : w);
export const whereText = (it) => { const w = newWhere(it.where); return !w || w === TYPE_NAME[it.type] ? TYPE_NAME[it.type] : `${TYPE_NAME[it.type]} > ${w}`; };

const KEY = 'liplab.review.v1';
const DAY = 86_400_000;
export const SOLVED_DAYS = 30; // 맞힌 것은 30일 보여 주고 정리
export const DELETED_DAYS = 60; // 삭제 표시는 다른 기기가 알 수 있게 60일 남긴다
export const MAX_ITEMS = 500;
const UNDO_MS = 5000;

const clip = (s, n) => String(s ?? '').slice(0, n);
export const keyOf = (type, item) => clip(`${type}:${String(item).trim()}`, 90);

/** 서버와 같은 규칙: 횟수는 큰 쪽, 시각은 넓게, 상태는 가장 나중에 바꾼 쪽 */
export function mergeItem(a, b) {
  const newer = a.last >= b.last ? a : b;
  const status = a.statusAt >= b.statusAt ? a : b;
  return {
    key: a.key, type: a.type, item: a.item, where: newer.where || a.where || b.where, options: newer.options?.length ? newer.options : (a.options?.length ? a.options : b.options || []),
    first: Math.min(a.first, b.first), last: Math.max(a.last, b.last), wrong: Math.max(a.wrong, b.wrong), right: Math.max(a.right, b.right),
    status: status.status, statusAt: status.statusAt,
  };
}

/** 오래된 맞힌 것·삭제 표시를 정리하고, 최근 틀린 순으로 500개까지만 */
export function prune(list, now) {
  return list.filter((it) => {
    const age = now - it.statusAt;
    if (it.status === 'solved') return age <= SOLVED_DAYS * DAY;
    if (it.status === 'deleted') return age <= DELETED_DAYS * DAY;
    return true;
  }).sort((x, y) => y.last - x.last).slice(0, MAX_ITEMS);
}

export function mergeLists(a, b, now) {
  const by = new Map();
  for (const it of [...a, ...b]) by.set(it.key, by.has(it.key) ? mergeItem(by.get(it.key), it) : it);
  return prune([...by.values()], now);
}

/** 서버·저장소에서 온 것은 믿지 않고 모양을 다시 맞춘다 */
function clean(raw) {
  if (!raw || typeof raw !== 'object' || !TYPE_NAME[raw.type] || !raw.item) return null;
  const n = (v) => (Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0);
  const st = ['open', 'solved', 'hidden', 'deleted'].includes(raw.status) ? raw.status : 'open';
  return {
    key: keyOf(raw.type, raw.item), type: raw.type, item: clip(raw.item, 60), where: clip(raw.where, 40),
    options: Array.isArray(raw.options) ? raw.options.map((o) => clip(o, 40)).filter(Boolean).slice(0, 4) : [],
    first: n(raw.first), last: n(raw.last), wrong: n(raw.wrong), right: n(raw.right), status: st, statusAt: n(raw.statusAt),
  };
}

function blank() { return { v: 1, items: {}, auto: true, migrated: false, dirty: false, hard: [] }; }

/** 예전 '어려웠던 말 모음'(store.hardWords)의 갈래 이름 → 복습 유형 */
const HARD_TYPE = { 듣기: 'listen', 독화: 'lips', '입 모양': 'lips', 말하기: 'speak', '상황 대화': 'talk', '내 상황': 'talk', 대화: 'talk' };

/**
 * 복습 목록. storage: { getItem, setItem } (기본은 localStorage), now: () => 밀리초.
 * 목록을 바꾸는 함수는 바뀐 것을 저장하고 'change' 를 알린다(subscribe).
 */
export function createReviewStore({ storage, now = Date.now, key = KEY } = {}) {
  const disk = storage ?? (typeof localStorage !== 'undefined' ? localStorage : null);
  let state = null;
  const listeners = new Set();

  const read = () => {
    if (state) return state;
    state = blank();
    try {
      const raw = JSON.parse(disk?.getItem(key) || 'null');
      if (raw && raw.v === 1 && raw.items) {
        for (const x of Object.values(raw.items)) { const c = clean(x); if (c) state.items[c.key] = c; }
        state.auto = raw.auto !== false; state.migrated = !!raw.migrated; state.dirty = !!raw.dirty;
        state.hard = Array.isArray(raw.hard) ? raw.hard.filter((x) => typeof x === 'string') : [];
      }
    } catch { /* 저장소가 막혔거나 깨졌으면 빈 목록으로 */ }
    return state;
  };
  const write = ({ dirty = true } = {}) => {
    const s = read();
    s.items = Object.fromEntries(prune(Object.values(s.items), now()).map((x) => [x.key, x]));
    if (dirty) s.dirty = true;
    try { disk?.setItem(key, JSON.stringify(s)); } catch { /* 저장 못 해도 계속 */ }
    listeners.forEach((fn) => fn());
  };

  const all = () => Object.values(read().items);

  /**
   * 한 문항을 풀었을 때. ok 가 false 면 목록에 올리거나 횟수를 늘린다.
   * ok 가 true 이고 이미 '남음' 이면 맞힌 횟수를 늘리고, 자동 정리가 켜져 있으면 '맞힘' 으로 옮긴다.
   * 돌려주는 값: 'added' | 'wrong' | 'solved' | 'right' | null
   */
  function record(a) {
    const { t = now(), where = '', ok } = a;
    const type = a.kind === 'review' ? 'listen' : a.kind; // 복습에서 다시 푼 결과(kind 'review')는 듣기 문항이다
    const item = String(a.itemId ?? a.item ?? '').trim();
    if (!TYPE_NAME[type] || !item) return null;
    const s = read();
    const k = keyOf(type, item);
    const cur = s.items[k];
    const opts = [...new Set([...(a.options || []), a.answer || item, a.picked || ''].map((o) => clip(o, 40)).filter(Boolean))].slice(0, 4);
    const at = t;
    const place = a.kind === 'review' ? '복습' : where;
    if (!ok) {
      if (!cur) {
        s.items[k] = clean({ type, item, where: place || DEFAULT_WHERE[type], options: opts, first: at, last: at, wrong: 1, right: 0, status: 'open', statusAt: at });
        write();
        return 'added';
      }
      cur.wrong += 1; cur.last = Math.max(cur.last, at); cur.where = clip(place || cur.where || DEFAULT_WHERE[type], 40);
      if (opts.length > cur.options.length) cur.options = opts;
      if (cur.status === 'solved' || cur.status === 'deleted') { cur.status = 'open'; cur.statusAt = at; } // 다시 틀리면 목록에 돌아온다. 숨긴 것은 숨긴 채로 센다
      write();
      return 'wrong';
    }
    if (!cur || cur.status !== 'open') return null;
    cur.right += 1;
    if (s.auto) { cur.status = 'solved'; cur.statusAt = at; write(); return 'solved'; }
    write();
    return 'right';
  }

  /** 상태 바꾸기: 지정한 것들을 한꺼번에. 되돌리기용으로 바뀌기 전 모습을 돌려준다 */
  function setStatus(keys, status, at = now()) {
    const s = read();
    const before = [];
    for (const k of keys) {
      const it = s.items[k];
      if (!it || it.status === status) continue;
      before.push({ ...it });
      it.status = status; it.statusAt = at;
    }
    if (before.length) write();
    return { before, at: now(), expires: now() + UNDO_MS };
  }
  /** setStatus 가 돌려준 것으로 되돌린다. 5초가 지났으면(또는 그 사이 더 바뀌었으면) 하지 않는다 */
  function undo(snap) {
    if (!snap?.before?.length || now() > snap.expires) return false;
    const s = read();
    const t = now();
    for (const b of snap.before) {
      const cur = s.items[b.key];
      if (!cur) continue;
      // 상태 바뀐 시각을 지금으로 올려야 서버·다른 기기에서도 '되돌린 것' 이 이긴다
      s.items[b.key] = { ...cur, status: b.status, statusAt: t, wrong: Math.max(cur.wrong, b.wrong), right: Math.max(cur.right, b.right) };
    }
    write();
    return true;
  }

  /** 목록 보기: status 기본 'open', type 'all', sort 'recent' | 'many' */
  function list({ status = 'open', type = 'all', sort = 'recent' } = {}) {
    const rows = all().filter((x) => x.status === status && (type === 'all' || x.type === type));
    return rows.sort(sort === 'many' ? (a, b) => b.wrong - a.wrong || b.last - a.last : (a, b) => b.last - a.last);
  }
  function counts(status = 'open') {
    const out = { all: 0 };
    for (const t of TYPES) out[t[0]] = 0;
    for (const x of all()) if (x.status === status) { out.all += 1; out[x.type] += 1; }
    return out;
  }
  const statusCounts = () => ({ open: counts('open').all, solved: counts('solved').all, hidden: counts('hidden').all });
  const get = (k) => read().items[k] || null;

  const autoTidy = () => read().auto;
  function setAutoTidy(on) { read().auto = !!on; write({ dirty: false }); }

  /** 서버에서 받은 목록을 합친다(로그인한 사람) */
  function applyRemote(remote) {
    const s = read();
    const merged = mergeLists(Object.values(s.items), (remote || []).map(clean).filter(Boolean), now());
    s.items = Object.fromEntries(merged.map((x) => [x.key, x]));
    s.dirty = false;
    try { disk?.setItem(key, JSON.stringify(s)); } catch { /* 계속 */ }
    listeners.forEach((fn) => fn());
  }
  const forSync = () => prune(all(), now());
  const isDirty = () => read().dirty;
  const markClean = () => { read().dirty = false; try { disk?.setItem(key, JSON.stringify(read())); } catch { /* 계속 */ } };

  /**
   * 예전 연습 기록에서 틀린 것을 한 번만 가져온다.
   * attempts: 문항 기록(attempt record v1). events: 그보다 앞선 첫소리 통계용 기록 [{ t, kind, item, ok, chosen }] —
   * 가장 이른 문항 기록보다 앞선 것만 쓴다(겹쳐 세지 않게). 가져오기 전의 맞힘 기록은 없으니 모두 '남음' 으로 둔다.
   */
  function migrate(attempts, events = []) {
    const s = read();
    if (s.migrated) return 0;
    const firstAttempt = Math.min(Infinity, ...(attempts || []).map((a) => a.t));
    const old = (events || []).filter((e) => e.t < firstAttempt).map((e) => ({ t: e.t, kind: e.kind, itemId: e.item, picked: e.chosen, answer: e.item, ok: e.ok, options: [e.item, e.chosen] }));
    const before = Object.keys(s.items).length;
    for (const a of [...old, ...(attempts || [])].sort((x, y) => x.t - y.t)) {
      if (a.ok || !a.itemId) continue;
      const type = a.kind === 'review' ? 'listen' : a.kind;
      if (!TYPE_NAME[type]) continue;
      const k = keyOf(type, a.itemId);
      const cur = s.items[k];
      if (cur) { cur.wrong += 1; cur.first = Math.min(cur.first, a.t); cur.last = Math.max(cur.last, a.t); continue; }
      const c = clean({ type, item: a.itemId, where: a.kind === 'review' ? '복습' : a.where || DEFAULT_WHERE[type], options: [...new Set([...(a.options || []), a.answer, a.picked].filter(Boolean))], first: a.t, last: a.t, wrong: 1, right: 0, status: 'open', statusAt: a.t });
      if (c) s.items[k] = c;
    }
    s.migrated = true;
    const n = Object.keys(s.items).length - before;
    write({ dirty: n > 0 });
    return n;
  }

  /**
   * '어려웠던 말 모음'을 복습 목록 하나로 합친다(12-15 사장님: 어려웠던 말과 복습이 따로 있어 헷갈림).
   * hard: [{ text, kind }] — text 는 '정답 / 고른 답' 이거나 말 한 줄. 한 번 가져온 말(text)은 다시 세지 않는다.
   * 같은 말은 한 줄로 모으고 틀린 횟수를 더한다. 다만 이미 있던 줄의 보기에 같은 '고른 답'이 있으면
   * (연습 문항 '정답 / 고른 답') 문항 기록으로 이미 셌으니 다시 세지 않는다. 돌려주는 값: 새로 생긴 줄 수
   */
  function importHard(hard, at = now()) {
    const s = read();
    const seen = new Set(s.hard || []);
    const made = new Set();
    let n = 0; let changed = false;
    for (const w of hard || []) {
      const text = String(w?.text ?? '').trim();
      if (!text || seen.has(text)) continue;
      seen.add(text); changed = true;
      const [a, b] = text.split(' / ');
      const item = clip(a.trim(), 60);
      if (!item) continue;
      const type = HARD_TYPE[w.kind] || 'play';
      const k = keyOf(type, item);
      const cur = s.items[k] || Object.values(s.items).find((x) => x.item === item && x.status !== 'deleted');
      if (cur) {
        const alt = b ? clip(b.trim(), 40) : '';
        // 이미 있던 줄에 같은 '고른 답'이 있으면 문항 기록으로 이미 센 것. 다른 답으로 놓친 것·놀이에서 담은 것은 한 번 더 센다
        if (made.has(cur.key) || !alt || !cur.options.includes(alt)) { cur.wrong += 1; cur.last = Math.max(cur.last, at); }
        if (alt && !cur.options.includes(alt)) cur.options = [...new Set([...cur.options, item, alt])].slice(0, 4);
        continue;
      }
      const where = w.kind && w.kind !== TYPE_NAME[type] && !HARD_TYPE[w.kind] ? w.kind : DEFAULT_WHERE[type];
      const c = clean({ type, item, where, options: b ? [item, b.trim()] : [], first: at, last: at, wrong: 1, right: 0, status: 'open', statusAt: at });
      if (!c) continue;
      s.items[c.key] = c; made.add(c.key); n += 1;
    }
    if (!changed) return 0;
    s.hard = [...seen].slice(-1000);
    write({ dirty: n > 0 || made.size > 0 });
    return n;
  }

  /** 이 기기의 복습 기록을 모두 지운다('이 기기의 기록 지우기') */
  function wipe() { state = blank(); try { disk?.setItem(key, JSON.stringify(state)); } catch { /* 계속 */ } listeners.forEach((fn) => fn()); }
  const subscribe = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };

  return { record, setStatus, undo, list, counts, statusCounts, get, autoTidy, setAutoTidy, applyRemote, forSync, isDirty, markClean, migrate, importHard, wipe, subscribe };
}

/* ───────── 날짜 글 ───────── */
export const dayStart = (t) => { const d = new Date(t); return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(); };
/** 오늘 · 어제 · 12월 14일 (해가 다르면 2025년 12월 14일) */
export function dayText(t, now = Date.now()) {
  const diff = Math.round((dayStart(now) - dayStart(t)) / DAY);
  if (diff <= 0) return '오늘';
  if (diff === 1) return '어제';
  const d = new Date(t);
  const md = `${d.getMonth() + 1}월 ${d.getDate()}일`;
  return d.getFullYear() === new Date(now).getFullYear() ? md : `${d.getFullYear()}년 ${md}`;
}

/* ───────── 다시 풀기 길 ───────── */
const REVIEW_HREF = '#/practice/review';
const REDO_HREF = { lips: '#/practice/lipread', speak: '#/practice/speak', talk: '#/practice/situation', play: '#/play' };
/** 보기가 둘 이상이고 정답이 그 안에 있는 듣기 문항이면 복습 문제로 바로 풀 수 있다 */
export const canQuiz = (it) => it.type === 'listen' && it.options.length >= 2 && it.options.includes(it.item);
/** 다시 풀 곳: 풀 수 있는 듣기 문항은 그 문항 하나의 복습 문제, 그 밖은 그 유형의 연습 화면 */
export const redoHref = (it) => (canQuiz(it) ? `${REVIEW_HREF}?go=1&k=${encodeURIComponent(it.key)}` : (REDO_HREF[it.type] || '#/practice/listen'));

/* ───────── 이 기기의 하나뿐인 저장소 ───────── */
let shared = null;
export function reviewStore() {
  if (!shared) {
    shared = createReviewStore();
    shared.subscribe(() => { if (shared.isDirty()) scheduleSync(); });
  }
  return shared;
}

/** 계정이 바뀌어 저장소 값을 바꿔 끼웠을 때(learn-store switchOwner): 다음 reviewStore() 가 새로 읽는다 */
export function dropReviewCache() { shared = null; }

/* ───────── 서버와 맞추기 ───────── */
let timer = 0;
let running = false;
/** 로그인했으면 서버와 합친다. 실패(인터넷 없음·로그인 안 함)는 조용히 넘기고 다음 기회에 다시 한다. 돌려주는 값: 'ok' | 'skip' | 'fail' */
export async function syncReview(deps = {}) {
  if (running) return 'skip';
  running = true;
  try {
    let { api, ensureLearner } = deps;
    if (!api) {
      // 로그인하지 않았거나 인터넷·서버가 안 될 때는 기기 안에만 둔다(자동 로그인은 하지 않는다)
      const auth = (await import('./auth-client.js')).default;
      const snap = auth.getCachedSession();
      if (!snap.authenticated || snap.serverDown || (typeof navigator !== 'undefined' && navigator.onLine === false)) return 'skip';
      ({ api, ensureLearner } = await import('./api-client.js'));
    }
    const me = await ensureLearner();
    if (!me?.id) return 'skip';
    const store = deps.store ?? reviewStore();
    const body = { items: store.forSync() };
    const r = await api(`/learners/${encodeURIComponent(me.id)}/review-state`, { method: 'PUT', body });
    if (!r.ok) return 'fail';
    store.applyRemote(r.data?.items ?? []);
    store.markClean();
    return 'ok';
  } catch { return 'fail'; } finally { running = false; }
}
/** 바뀐 뒤 잠깐(3초) 모아서 한 번만 보낸다 */
export function scheduleSync(ms = 3000) {
  if (typeof window === 'undefined') return;
  clearTimeout(timer);
  timer = setTimeout(() => { syncReview(); }, ms);
}
