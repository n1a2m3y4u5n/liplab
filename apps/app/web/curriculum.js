// 커리큘럼: 유형(듣기·입 모양·말하기·상황 대화)과 놀이마다 단계 사다리 · 지금 여기 · 추천 단계 하나 (docs/app/curriculum-ui.md)
// - 단계는 있는 자료에서만 만든다. 자료가 없는 단계는 ready:false('곧 열려요')이고 추천하지 않는다.
// - 기록: 듣기·입 모양·말하기는 learn-store 의 events, 상황 대화·놀이·입 모양 비교는 이 파일의 판 기록(localStorage 'liplab.curr.v1').
// - 듣기의 추천 짝은 오늘 탭과 같은 learner.recommend() 를 쓴다(오늘 탭 '오늘의 학습'과 같은 곳으로 간다).
// 화면 모듈을 부르지 않는 순수한 계산이라 node 로 시험한다(curriculum.test.mjs).
import STAGES from './data/listen-stages.json' with { type: 'json' };
import { recommend, pairDone, hearingTier, useLadder } from './learner.js';

const DAY = 86_400_000;
const KEY = 'liplab.curr.v1';
const EVENTS_KEY = 'liplab.r5.learn.v1';
const PROFILE_KEY = 'liplab.dc1.v1';
export const RULE = { window: 20, recentDays: 30, passN: 12, passAcc: 0.85, passDays: 2, hardN: 8, hardMargin: 0.1, learnN: 5, ticks: 8, maxRounds: 400 };

/* ───────── 단계 정의 ───────── */
const UNIT_STAGE = { L0: 1, L1: 1, L2: 2, L3: 3, L4: 4, L7: 4, L5: 5, L6: 6 };
export const stageOfUnit = (unit) => UNIT_STAGE[unit] || 0;
/** 소리 확인 시작점(0~4) → 듣기 시작 단계. 시작 단계는 4단계를 넘기지 않는다(알아차리기·구별을 건너뛰지 않게) */
export const START_STAGE = [1, 1, 2, 4, 4];

const R = (enough, word = '번') => ({ kind: 'rounds', enough, word });
/** 유형(연습 탭) */
export const THEMES = {
  listen: {
    key: 'listen', name: '듣기', art: 'listen',
    stages: [
      { name: '소리 알아차리기', line: '소리 있음·없음, 긴 소리·짧은 소리' },
      { name: '모음', line: '아·이·우 모음 소리 구별' },
      { name: '자음', line: 'ㅅ·ㅈ처럼 비슷한 자음 구별' },
      { name: '낱말과 숫자', line: '낱말·가격·시간·번호 듣기' },
      { name: '문장', line: '짧은 문장·질문 듣기' },
      { name: '실생활', line: '소음 속 전화·안내 방송 듣기', noise: true },
    ],
  },
  lips: {
    key: 'lips', name: '독화', art: 'lips',
    stages: [
      { name: '입 모양 비교', line: '두 얼굴을 나란히 놓고 비교', ...R(4, '짝'), href: () => '#/practice/lipread/compare' },
      { name: '낱말 고르기', line: '소리 없이 입만 보고 보기 4개', href: () => '#/practice/lipread' },
      { name: '문장 읽기', line: '입 모양으로 짧은 문장 읽기', href: () => '#/practice/lipread/sentence' },
    ],
  },
  speak: {
    key: 'speak', name: '말하기', art: 'speak',
    stages: [
      { name: '목소리 크기', line: '같은 크기로 소리 이어 내기', ...R(2, '판'), href: () => '#/play/ball?lv=1' },
      { name: '높낮이', line: '낮은 소리·높은 소리 오가기', ...R(2, '판'), href: () => '#/play/ball?lv=2' },
      { name: '길이와 박자', line: '길고 짧은 소리 박자 맞추기', ...R(2, '판'), href: () => '#/practice/speak/rhythm' },
      { name: '모음 만들기', line: 'ㅏ·ㅣ·ㅜ 모음 또렷하게 내기', ...R(2, '판'), href: () => '#/practice/speak/vowel' },
      { name: '문장 읽기', line: '문장 읽고 높낮이 선 보기', ...R(6, '문장'), href: () => '#/practice/speak' },
    ],
  },
  talk: {
    key: 'talk', name: '상황 대화', art: 'talk', auto: true,
    stages: [
      { name: '짧은 대화', line: '주고받기 4번', len: 'short', ...R(2) },
      { name: '긴 대화', line: '주고받기 8번', len: 'long', ...R(2) },
      { name: '시끄러운 곳 대화', line: '소음 속에서 주고받기', len: 'short', noise: true, ...R(2) },
    ],
  },
};
export const THEME_ORDER = ['listen', 'lips', 'speak', 'talk'];

/** 놀이(놀이 탭). param: 놀이 주소에 붙는 단계 값 이름 */
export const GAMES = {
  quiz: { key: 'quiz', name: '독화 퀴즈', href: '#/play/quiz', param: 'band', stages: [
    { name: '천천히', line: '말 0.8배, 느려요' },
    { name: '보통 빠르기', line: '말 1배, 보통이에요' },
    { name: '빠르게', line: '말 1.2배, 빨라요' },
  ] },
  route: { key: 'route', name: '길 찾기', href: '#/play/route', param: 'band', stages: [
    { name: '조용한 길', line: '조용해요 · 말 0.8배' },
    { name: '카페 소음', line: '카페 소음 · 말 1배', noise: true },
    { name: '지하철 소음', line: '지하철 소음 · 말 1배', noise: true },
    { name: '마스크 쓴 안내', line: '입 모양 없음 · 말 1.2배', mask: true },
  ] },
  twenty: { key: 'twenty', name: '스무고개', href: '#/play/twenty', param: 'band', stages: [
    { name: '쉬운 답', line: '답이 사과·시계 같은 낱말' },
    { name: '조금 어려운 답', line: '답이 바나나·열쇠 같은 낱말' },
    { name: '어려운 답', line: '답이 수박·지갑 같은 낱말' },
    { name: '아주 어려운 답', line: '답이 딸기·우산 같은 낱말' },
  ] },
  hidden: { key: 'hidden', name: '소리 숨은그림', href: '#/play/hidden', param: 'band', stages: [
    { name: '쉬운 장면', line: '소리가 하나씩 또렷해요' },
    { name: '어려운 장면', line: '여러 소리가 겹쳐 나요', noise: true },
  ] },
  order: { key: 'order', name: '손님 응대', href: '#/play/situation', param: 'stage', auto: true, stages: [
    { name: '조용한 가게', line: '조용해요 · 말 0.9배' },
    { name: '조금 시끄러운 가게', line: '약한 소음 · 말 1배', noise: true },
    { name: '시끄러운 가게', line: '중간 소음 · 말 1.12배', noise: true },
    { name: '아주 시끄러운 가게', line: '큰 소음 · 말 1.22배', noise: true },
  ] },
  ball: { key: 'ball', name: '목소리 공', href: '#/play/ball', param: 'lv', stages: [
    { name: '잔잔한 바람', line: '같은 크기 · 구름 사이 넓음', ...R(2, '판') },
    { name: '언덕 넘기', line: '높낮이 오가기 · 사이 좁음', ...R(2, '판') },
    { name: '구름 사이 비행', line: '억양 바꾸기 · 사이 가장 좁음', ...R(2, '판') },
  ] },
  riddle: { key: 'riddle', name: '수수께끼·속담', href: '#/play/riddle', param: 'band', stages: [
    { name: '쉬운 문제', line: '보기 3개 · 답이 우편함·연필' },
    { name: '조금 어려운 문제', line: '보기 3개 · 답이 시계·양초' },
    { name: '어려운 문제', line: '보기 3개 · 답이 우산·가위' },
    { name: '아주 어려운 문제', line: '보기 3개 · 답이 거울·별' },
  ] },
};
export const GAME_ORDER = ['quiz', 'route', 'twenty', 'hidden', 'order', 'ball', 'riddle'];
/** 입모양 퀴즈 문항의 b(1~4) → 단계(1 천천히 · 2 보통 · 3 빠르게). 문항 b 는 말 빠르기(0.8·1·1·1.2)와 짝지어 있다 */
export const quizStageOfBand = (b) => (b <= 1 ? 1 : b >= 4 ? 3 : 2);

const defOf = (key) => THEMES[key] || GAMES[key] || null;
const isReady = (st) => st.ready !== false;
const kindOf = (st) => st.kind || 'answers';

/* ───────── 저장소 ───────── */
const ls = () => { try { return globalThis.localStorage || null; } catch { return null; } };
function readJson(key, d) { try { const v = JSON.parse(ls()?.getItem(key) || 'null'); return v ?? d; } catch { return d; } }
function readStore() { const v = readJson(KEY, {}); return v && typeof v === 'object' ? v : {}; }
function writeStore(v) { try { ls()?.setItem(KEY, JSON.stringify(v)); } catch { /* 저장 못 해도 계속 */ } }
const readEvents = () => { const v = readJson(EVENTS_KEY, null); return Array.isArray(v?.events) ? v.events : []; };
const readProfile = () => { const v = readJson(PROFILE_KEY, {}); return v && typeof v === 'object' ? v : {}; };
export const readRounds = () => { const r = readStore().rounds; return Array.isArray(r) ? r : []; };

/** 한 판(또는 한 번) 기록. k: 유형·놀이 열쇠, s: 단계(1부터), n: 문제 수, ok: 맞힌 수, x: 장소·가게·짝 id */
export function logRound({ k, s, n = 1, ok = n, x = '' }, now = Date.now()) {
  if (!defOf(k) || !Number.isInteger(s) || s < 1) return;
  const v = readStore();
  const rounds = (Array.isArray(v.rounds) ? v.rounds : []).concat([{ t: now, k, s, n: Math.max(0, n | 0), ok: Math.max(0, Math.min(n | 0, ok | 0)), ...(x ? { x: String(x).slice(0, 40) } : {}) }]);
  v.rounds = rounds.slice(-RULE.maxRounds);
  if (x) { const recent = (v.recent ||= {}); recent[k] = [String(x), ...(recent[k] || []).filter((y) => y !== String(x))].slice(0, 12); }
  writeStore(v);
}
/** 마지막에 본 유형·놀이(탭을 다시 열면 그대로) */
export const lastPick = (slot) => readStore().pick?.[slot] ?? null;
export function rememberPick(slot, key) { const v = readStore(); (v.pick ||= {})[slot] = key; writeStore(v); }
/** 최근에 한 장소·가게(앞이 최근) */
export const recentOf = (k) => (readStore().recent?.[k] || []).slice();

/* ───────── 기록 → 단계별 답 ───────── */
const PAIRS = new Map(STAGES.pairs.map((p) => [p.id, p]));
/** 유형·놀이의 기록을 단계별로: { [단계]: { answers:[{t,ok,c}], rounds:[{t,n,ok}] } } (c = 보기 수) */
export function recordsOf(key, { events = readEvents(), rounds = readRounds() } = {}) {
  const by = {};
  const slot = (s) => (by[s] ||= { answers: [], rounds: [] });
  if (key === 'listen') {
    for (const e of events) {
      if ((e.kind !== 'listen' && e.kind !== 'review') || !e.pid || e.retest) continue;
      const p = PAIRS.get(e.pid); const s = p ? stageOfUnit(p.unit) : 0;
      if (s) slot(s).answers.push({ t: e.t, ok: !!e.ok, c: Math.max(2, e.n || 2) });
    }
  } else if (key === 'lips') {
    for (const e of events) if (e.kind === 'lips') slot(e.sent ? 3 : 2).answers.push({ t: e.t, ok: !!e.ok, c: Math.max(2, e.opts?.length || 4) });
  } else if (key === 'speak') {
    for (const e of events) if (e.kind === 'speak' && !e.sk) slot(5).rounds.push({ t: e.t, n: 1, ok: 1 }); // sk: 박자·모음(3·4단계)·낱말 말하기(6·7, SPEAK34)는 판 기록으로 센다
  }
  for (const r of rounds) {
    if (r.k === key && !(key === 'talk' && r.x === 'mine')) slot(r.s).rounds.push(r); // 내 상황 대화(x: mine)는 6단계 ④ 칸에만 센다
    else if (key === 'speak' && r.k === 'ball' && r.s <= 2) slot(r.s).rounds.push(r); // 목소리 공 1·2단계 = 말하기 1·2단계
  }
  return by;
}

/** 기기(한국) 날짜 번호: 2026-12-17 → 20261117 꼴(달은 0부터). 같은 날이면 같은 수 */
export const localDay = (t) => { const d = new Date(t); return d.getFullYear() * 10000 + d.getMonth() * 100 + d.getDate(); };
const nextMidnight = (t) => { const d = new Date(t); return new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime(); };

/** 한 단계의 최근 기록 요약 */
export function stageStats(st, rec = { answers: [], rounds: [] }, now = Date.now()) {
  const since = now - RULE.recentDays * DAY;
  const dayOf = localDay; // '서로 다른 2일'은 기기 날짜로 센다(오늘 탭 dayKey·서버 kst_date 와 같게). 세계 표준시로 세면 한국 오전 9시가 날짜 경계였다
  if (kindOf(st) === 'rounds') {
    const xs = rec.rounds.filter((r) => r.t >= since);
    const distinct = new Set(xs.map((r) => r.x || r.t)).size;
    const tries = st.word === '짝' ? distinct : xs.length;
    return { kind: 'rounds', tries, ever: rec.rounds.length, passed: tries >= st.enough, hard: false, ticks: [] };
  }
  // 문제 기록: 답 단위(듣기·입 모양) + 판 단위(놀이)를 최근 것부터 창(20답)만큼
  const items = [
    ...rec.answers.filter((a) => a.t >= since).map((a) => ({ t: a.t, n: 1, ok: a.ok ? 1 : 0, c: a.c, one: true, mx: !!a.mx })),
    ...rec.rounds.filter((r) => r.t >= since && r.n > 0).map((r) => ({ t: r.t, n: r.n, ok: r.ok, c: 4 })),
  ].sort((a, b) => b.t - a.t);
  let n = 0; let ok = 0; let cSum = 0; let mix = 0; const days = new Set(); const ticks = [];
  for (const it of items) {
    if (n >= RULE.window) break;
    n += it.n; ok += it.ok; cSum += it.c * it.n; days.add(dayOf(it.t)); if (it.mx) mix += 1;
    if (it.one && ticks.length < RULE.ticks) ticks.push(it.ok === 1);
  }
  const acc = n ? ok / n : 0;
  const chance = n ? 1 / (cSum / n) : 0.25;
  const ever = rec.answers.length + rec.rounds.reduce((a, r) => a + (r.n || 0), 0);
  return {
    kind: 'answers', n, ok, acc, days: days.size, ever, ticks: ticks.reverse(), mix, // mix: 센 답 중 '섞어서' 판의 답 수(CURR7 듣기 칸 조건)
    passed: n >= RULE.passN && days.size >= RULE.passDays && acc >= RULE.passAcc,
    hard: n >= RULE.hardN && acc < chance + RULE.hardMargin,
  };
}

/* ───────── 사다리 ───────── */
function whyOf(st, n, stat, tone) {
  if (stat.kind === 'rounds') {
    const did = st.word === '짝' ? `${n}단계에서 ${stat.tries}짝을 봤어요.` : st.word === '문장' ? `${n}단계에서 ${stat.tries}문장을 말해 봤어요.` : `${n}단계를 ${stat.tries}${st.word === '판' ? '판' : '번'} 끝까지 했어요.`;
    return `${did} ${tone === 'next' ? '다음 단계도 해 볼래요?' : '한 번 더 해 봐요.'}`;
  }
  return `${n}단계 최근 ${stat.n}번 중 ${stat.ok}번 맞혔어요. ${tone === 'next' ? '다음으로 권해요.' : '조금 더 해요.'}`;
}

/**
 * 유형·놀이 하나의 사다리.
 * 돌려주는 값: { key, name, stages:[{n,name,line,ready,state,stat}], here, start, rec, learning, why, total, ticks }
 *  - here: 지금 여기(시작 단계부터 위로 보며 아직 익숙하지 않은 가장 낮은 열린 단계). 기록이 적으면 null
 *  - start: 시작 위치(기록이 적을 때 점선 도카로만 보인다)
 *  - rec: 추천 단계(늘 열린 단계)
 *  - state: 'passed'(익숙해요) | 'tried'(해 봤어요) | 'skipped'(시작 단계 아래) | 'soon'(곧 열려요) | ''
 */
export function ladderOf(key, opts = {}) {
  const def = defOf(key); if (!def) return null;
  const now = opts.now ?? Date.now();
  const profile = opts.profile ?? readProfile();
  const recs = recordsOf(key, opts);
  const stages = def.stages.map((st, i) => {
    const n = i + 1; const ready = isReady(st);
    return { n, name: st.name, line: st.line, ready, def: st, stat: ready ? stageStats(st, recs[n], now) : null };
  });
  const ready = stages.filter((s) => s.ready);
  const startN = startStageOf(key, profile);
  const start = (ready.find((s) => s.n >= startN) || ready[0]).n;
  // 기록이 적으면 위치를 찍지 않는다: 문제 기록 5답 미만이고 '끝까지 한 판' 기록도 없을 때
  const sum = (kind) => ready.filter((s) => s.stat.kind === kind).reduce((a, s) => a + (s.stat.ever || 0), 0);
  const learning = sum('answers') < RULE.learnN && sum('rounds') < 1;
  const topPassed = Math.max(0, ...ready.filter((s) => s.stat.passed).map((s) => s.n));
  let here = null;
  if (!learning) {
    for (const s of ready) {
      if (s.n < start) continue;
      if (s.stat.passed) continue;
      if (!s.stat.ever && s.n < topPassed) continue; // 위 단계를 익혔으면 기록 없는 아래 단계는 건너뛴 것으로
      here = s.n; break;
    }
  }
  const prevReady = (n) => [...ready].reverse().find((s) => s.n < n) || null;
  const at = (n) => stages[n - 1];
  let rec; let why; let whyN = 0; // whyN: 이유 한 줄이 말하는 단계(그 단계의 최근 답 눈금을 함께 그린다)
  if (learning) {
    rec = start; why = startWhy(key, profile, start);
  } else if (here === null) {
    rec = ready[ready.length - 1].n; why = '모든 단계를 익혔어요. 마음에 드는 단계를 골라요.';
  } else if (at(here).stat.hard && prevReady(here)) {
    rec = prevReady(here).n; why = `${here}단계는 조금 더 쌓고 가요. ${rec}단계부터 권해요.`; whyN = here;
  } else {
    rec = here;
    const prev = prevReady(here); const hs = at(here).stat;
    if (prev && prev.stat.passed && prev.stat.ever) { why = whyOf(prev.def, prev.n, prev.stat, 'next'); whyN = prev.n; }
    else if (hs.ever) { why = whyOf(at(here).def, here, hs, 'more'); whyN = here; }
    else why = `${here}단계를 시작해요.`;
  }
  // 듣기: 단계는 위 사다리 규칙 하나로 정하고, 그 단계 안의 짝만 학습자 모델(learner.recommend)이 고른다.
  // 오늘 탭·완료 화면도 이 답을 쓴다(learner.todayPair → useLadder). 예전에는 모델이 다른 단계를 고르면 '추천 1단계'와 '지금 여기 4단계'가 함께 떴다.
  // 사용자가 고른 짝(pin)과 고도 경로(severe)는 사람이 정한 것이라 그 짝의 단계를 따른다.
  let pair = null; let pairWhy = '';
  if (key === 'listen') {
    const r = opts.listenRec !== undefined ? opts.listenRec : safeRecommend(opts);
    const first = r ? PAIRS.get(r.id) || null : null;
    if (first && (r.why === 'pin' || r.why === 'severe')) {
      pair = first; pairWhy = r.why; rec = stageOfUnit(first.unit); whyN = 0;
      why = r.why === 'pin' ? `고르신 ${first.set.slice(0, 3).join('·')} 짝부터 이어서 해요.` : '청력 정보에 맞춰 소리 알아차리기부터 천천히 해요.';
    } else if (first && stageOfUnit(first.unit) === rec) { pair = first; pairWhy = r.why; }
    else if (opts.listenRec === undefined) {
      const r2 = safeRecommend({ ...opts, stage: rec });
      pair = (r2 && PAIRS.get(r2.id)) || listenPairOf(rec, null, opts.events); pairWhy = r2?.why || 'model';
    } else { pair = listenPairOf(rec, null, opts.events); pairWhy = 'model'; }
    if (here !== null && rec !== here && !at(here).stat.hard) here = rec; // 지금 여기와 추천이 갈라지지 않게(한 칸만 보인다)
  }
  for (const s of stages) {
    s.state = !s.ready ? 'soon' : s.stat.passed ? 'passed' : (here !== null && s.n < here && s.n < start && !s.stat.ever) ? 'skipped' : (s.stat.ever && (here === null || s.n > here)) ? 'tried' : '';
  }
  return { key, name: def.name, auto: !!def.auto, stages, here, start, rec, learning, why, whyN, total: stages.length, pair, pairWhy };
}
function safeRecommend(opts) { try { return recommend({ events: opts.events, profile: opts.profile, stage: opts.stage || 0 }); } catch { return null; } }
useLadder((o) => ladderOf('listen', o)); // 오늘 탭의 다음 짝도 이 사다리를 따른다

/** 시작 단계(기록이 적을 때). 듣기: 소리 확인에서 고른 답(시작점), 고도면 1단계. 다른 것: 1단계 */
export function startStageOf(key, profile = readProfile()) {
  if (key !== 'listen') return 1;
  if (hearingTier(profile) === 'severe') return 1;
  const p = Number.isInteger(profile.startPoint) ? profile.startPoint : 3;
  return START_STAGE[Math.max(0, Math.min(4, p))];
}
/** 새로 시작한 사람에게 '왜 이 단계부터인지' 한 줄(오늘 탭). 시작 단계 계산(startStageOf)은 그대로 */
export function startReason(profile = readProfile()) {
  const n = startStageOf('listen', profile); const row = ROWS6[n - 1]?.name || '';
  if (hearingTier(profile) === 'severe') return `청력 정보에 맞춰 ${n}단계 ${row}부터 골랐어요`;
  if (Number.isInteger(profile.startPoint)) return `소리 확인에서 고른 답을 보고 ${n}단계 ${row}부터 골랐어요`;
  return `소리 확인 전이라 기본으로 ${n}단계 ${row}부터 골랐어요`;
}
function startWhy(key, profile, start) {
  if (key === 'listen') {
    if (hearingTier(profile) === 'severe') return '청력 정보에 맞춰 소리 알아차리기부터 천천히 해요.';
    if (Number.isInteger(profile.startPoint)) return `소리 확인에서 고른 답을 보고 ${start}단계부터 시작해요.`;
    return `소리 체크 전이라 기본 ${start}단계부터 해요. 몇 번 하면 내 단계를 찾아요.`; // 다른 유형의 '1단계부터'와 왜 다른지 보이게
  }
  return `${start}단계부터 시작해요. 몇 번 하면 내 단계를 찾아요.`;
}

/** 고른 단계에 붙는 한 줄(추천과 다를 때). 막지 않는다 */
export function pickNote(lad, n) {
  const s = lad.stages[n - 1];
  if (!s) return '';
  if (!s.ready) return '곧 열려요. 지금은 다른 단계를 골라요.';
  if (n === lad.rec) return '';
  if (n > lad.rec) return `추천보다 ${n - lad.rec}단계 위예요. 어려우면 언제든 내려가도 돼요.`;
  return '복습으로 좋아요.';
}
/** 카드 오른쪽 꼬리표: 추천이 아닌 단계가 추천보다 몇 단계 위·아래인지 */
const KO_N = ['', '한', '두', '세', '네', '다섯', '여섯'];
export function relTag(lad, n) {
  const d = n - lad.rec; if (!d) return '';
  const w = KO_N[Math.abs(d)] || String(Math.abs(d));
  return `${w} 단계 ${d > 0 ? '위' : '아래'}`;
}
/** 단계 상태 글자 */
export const STATE_WORD = { passed: '익숙해요', tried: '해 봤어요', skipped: '', soon: '곧 열려요', '': '' };

/* ───────── 시작 주소 ───────── */
/** 듣기 n단계의 짝: 추천 짝이 그 단계면 그 짝, 아니면 그 단계에서 아직 익숙하지 않은 첫 짝 */
export function listenPairOf(n, recPair = null, events) {
  if (recPair && stageOfUnit(recPair.unit) === n) return recPair;
  const ps = STAGES.pairs.filter((p) => p.ready && stageOfUnit(p.unit) === n);
  return ps.find((p) => !pairDone(p.id, events)) || ps[0] || null;
}
/**
 * 듣기 '자동 섞기': n단계의 소리 짝들에 무게를 매긴다. 안 해 본 짝·최근 자주 틀린 짝은 무겁게, 익숙한 짝은 가볍게.
 * 돌려주는 값: [{p, w}] 무거운 것부터(같으면 원래 순서)
 */
export function mixPlan(n, events = readEvents()) {
  const ps = STAGES.pairs.filter((p) => p.ready && stageOfUnit(p.unit) === n);
  const recent = new Map();
  for (const e of events) if (e.pid && !e.retest) { const a = recent.get(e.pid) || []; a.push(e.ok ? 1 : 0); recent.set(e.pid, a.slice(-8)); }
  return ps.map((p, i) => {
    const a = recent.get(p.id) || [];
    const acc = a.length ? a.reduce((x, y) => x + y, 0) / a.length : null;
    const w = acc === null ? 2 : pairDone(p.id, events) ? 0.5 : 1 + (1 - acc) * 2;
    return { p, w, i };
  }).sort((a, b) => b.w - a.w || a.i - b.i).map(({ p, w }) => ({ p, w }));
}
/** 자동 섞기 문항 total개: 무게대로 짝을 뽑고(짝 2개 이상 섞임), 문항마다 그 짝 id(pid)를 달아 기록이 주제별로 남게 한다 */
export function mixItems(n, { total = 8, events, rand = Math.random } = {}) {
  const plan = mixPlan(n, events);
  if (!plan.length) return [];
  const sum = plan.reduce((a, x) => a + x.w, 0);
  const pick = () => { let r = rand() * sum; for (const x of plan) { r -= x.w; if (r < 0) return x.p; } return plan[plan.length - 1].p; };
  const seq = Array.from({ length: total }, pick);
  if (plan.length > 1 && new Set(seq.map((p) => p.id)).size < 2) seq[seq.length - 1] = plan.find((x) => x.p.id !== seq[0].id).p;
  const used = new Map();
  return seq.map((p) => {
    const k = used.get(p.id) ?? Math.floor(rand() * p.items.length); used.set(p.id, k + 1);
    return { ...p.items[k % p.items.length], pid: p.id, chip: p.chip || '' };
  });
}
/** 단계 시작 주소. place: 상황 대화·손님 응대의 자동 장소 id, variant: 상황 대화 번호 */
export function stageHref(key, n, { pair = null, place = '', variant = 0, events } = {}) {
  const def = defOf(key); const st = def?.stages[n - 1];
  if (!st || !isReady(st)) return '';
  if (key === 'listen') { const p = listenPairOf(n, pair, events); return p ? `#/practice/listen?unit=${p.unit}&pair=${p.id}` : '#/practice/listen/units'; }
  if (key === 'talk') return place ? `#/practice/situation?place=${encodeURIComponent(place)}&len=${st.len}&v=${variant}${st.noise ? '&noise=1' : ''}` : '#/practice/stages?t=talk';
  if (st.href) return st.href();
  if (GAMES[key]) {
    return `${def.href}?${def.param}=${n}${place ? `&shop=${encodeURIComponent(place)}` : ''}`;
  }
  return '';
}
/** 시작 단추 글 */
export function startLabel(key, n, { pair = null, placeName = '' } = {}) {
  const def = defOf(key); const st = def?.stages[n - 1];
  if (!st) return '시작';
  if (key === 'listen') { const p = listenPairOf(n, pair); return p ? `${st.name} ${p.set.slice(0, 3).join('·')} 시작` : `${st.name} 시작`; }
  if (key === 'talk') return placeName ? `${placeName}에서 ${st.name} 시작` : `${st.name} 시작`;
  if (key === 'order') return placeName ? `${placeName}에서 ${n}단계 시작` : `${n}단계 시작`;
  if (GAMES[key]) return `${def.name} ${n}단계 시작`;
  return `${st.name} 시작`;
}

/* ───────── 장소 자동 고르기 ───────── */
const hash = (s) => { let h = 2166136261; for (const ch of s) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };
const CHO = ['ㄱ', 'ㄲ', 'ㄴ', 'ㄷ', 'ㄸ', 'ㄹ', 'ㅁ', 'ㅂ', 'ㅃ', 'ㅅ', 'ㅆ', 'ㅇ', 'ㅈ', 'ㅉ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ'];
const JUNG = ['ㅏ', 'ㅐ', 'ㅑ', 'ㅒ', 'ㅓ', 'ㅔ', 'ㅕ', 'ㅖ', 'ㅗ', 'ㅘ', 'ㅙ', 'ㅚ', 'ㅛ', 'ㅜ', 'ㅝ', 'ㅞ', 'ㅟ', 'ㅠ', 'ㅡ', 'ㅢ', 'ㅣ'];
/** 글에 나온 자모 수(첫소리·가운뎃소리) */
export function jamoCount(text, jamo) {
  const want = new Set(jamo); let c = 0;
  for (const ch of String(text)) {
    const code = ch.charCodeAt(0) - 0xac00;
    if (code < 0 || code > 11171) continue;
    if (want.has(CHO[Math.floor(code / 588)])) c += 1;
    if (want.has(JUNG[Math.floor((code % 588) / 28)])) c += 1;
  }
  return c;
}
/**
 * 장소 하나를 자동으로 고른다. items: [{id, text}] (text: 그 장소에서 나오는 말)
 * 점수: 안 해 본 곳 +3 · 최근 3번 안에 한 곳 -3·-2·-1 · 내 헷갈린 소리가 나온 만큼 +0.5씩(최대 +2) · 같으면 날마다 바뀌는 순서.
 * not: 빼고 고를 id(‘다른 장소로’). 돌려주는 값: { id, why:'new'|'weak'|'mix' }
 */
export function pickPlace(items, { recent = [], weak = [], not = [], day = Math.floor(Date.now() / DAY) } = {}) {
  const pool = items.filter((it) => !not.includes(it.id));
  const list = pool.length ? pool : items;
  if (!list.length) return null;
  const scored = list.map((it) => {
    const i = recent.indexOf(it.id);
    const fresh = i < 0 ? 3 : 0;
    const back = i >= 0 && i < 3 ? -(3 - i) : 0;
    const w = weak.length ? Math.min(2, 0.5 * Math.min(4, jamoCount(it.text || '', weak))) : 0;
    return { it, score: fresh + back + w, w, fresh, tie: hash(`${it.id}:${day}`) };
  }).sort((a, b) => b.score - a.score || a.tie - b.tie);
  const top = scored[0];
  return { id: top.it.id, why: top.fresh ? 'new' : top.w >= 1 ? 'weak' : 'mix' };
}
export const PLACE_WHY = { new: '아직 안 해 본 곳으로 골랐어요.', weak: '헷갈린 소리가 자주 나오는 곳으로 골랐어요.', mix: '최근에 안 한 곳으로 섞어서 골랐어요.' };

/* ───────── 놀이 칸의 작은 눈금 ───────── */
/** 놀이 칸 아래 눈금: { total, at } (at = 지금 단계, 기록이 적으면 0) */
export function gameMark(key, opts = {}) {
  const lad = ladderOf(key, opts); if (!lad) return null;
  return { total: lad.total, at: lad.learning ? 0 : (lad.here ?? lad.total) };
}

/** 놀이 화면이 쓸 단계: 주소의 단계 값(?band= · ?stage= · ?lv=)이 맞으면 그것, 없으면 추천 단계 */
export function stageFor(ctx, key) {
  const def = GAMES[key]; if (!def) return 1;
  const p = Number(ctx?.query?.get(def.param));
  if (Number.isInteger(p) && p >= 1 && p <= def.stages.length) return p;
  try { return ladderOf(key)?.rec || 1; } catch { return 1; }
}
/** 놀이 시작 화면에 붙는 한 줄: "2단계 · 카페 소음" */
export const stageTag = (key, n) => { const st = GAMES[key]?.stages[n - 1]; return st ? `${n}단계 · ${st.name}` : ''; };

/* ═════════════ 6단계 × 3칸 지도 (CURR6 → CURR7, 피그마 '13 단계표·연습·듣기 힌트' 23:6·23:103·23:204) ═════════════
 * 단계(줄): 1 소리 · 2 모음 · 3 자음 · 4 낱말 · 5 문장 · 6 대화
 * 칸(열): 듣기 · 입 모양 보기 · 말해 보기. CURR7(사장님 "소리만이랑 소리 구별이랑 뭔 차이야 … 하나로 합치는 게 낫지 않나"):
 *   옛 ① 소리 구별(짝 하나씩)과 ③ 소리만 듣기(짝 섞기)를 '듣기' 한 칸으로 합쳤다. 칸 id 'sN.listen'.
 *   옛 id 'sN.distinguish'(지시서 이름 listen-pair)·'sN.listen-only' 는 읽을 때 새 id 로 옮긴다(normCellId · 저장소 m7 migrateCells).
 * 잠금 없음. 오늘 탭 추천·AI 코치가 catalog() 로 이 목록을 쓴다(서버 coach/catalog.json 은 _qa/coach-catalog.mjs 로 다시 만든다).
 *
 * 기존 내용 → 칸 대응표 (THEMES · GAMES · 듣기 소리 짝 단원)
 * | 단계   | 듣기(짝 판 + 섞어서 판)                      | 입 모양 보기                            | 말해 보기                                |
 * |--------|----------------------------------------------|-----------------------------------------|------------------------------------------|
 * | 1 소리 | 듣기1(L0 생활 소리·L1 길이) + 소리 숨은그림 | 해당 없음(생활 소리는 입 모양이 없음)   | 말하기1 크기·2 높낮이·3 박자 + 목소리 공  |
 * | 2 모음 | 듣기2(L2 ㅏ·ㅣ…)                            | 독화1 입 모양 비교(오·우, 우·유, 아·어) | 말하기4 모음 만들기                      |
 * | 3 자음 | 듣기3(L3 ㅅ·ㅈ…)                            | 독화1 입 모양 비교(바·마, 바·파, 사·자) | 자음 짝 낱말 읽기(speak-words.js, 3판)   |
 * | 4 낱말 | 듣기4(L4 낱말·L7 숫자) + 스무고개           | 독화2 낱말 고르기 + 놀이 독화 퀴즈      | 생활 낱말 읽기(speak-words.js, 3판)      |
 * | 5 문장 | 듣기5(L5 문장·질문) + 수수께끼·길 찾기      | 독화3 문장 읽기                         | 말하기5 문장 읽기                        |
 * | 6 대화 | 듣기6(L6 소음·전화 음질)                    | 해당 없음(대화 입 모양 연습 자료 없음)  | 내 상황 만들기 대화(내 차례 말하기)      |
 * 상황 대화(장소 대화·손님 응대)는 연습 탭 '상황 대화' 타일로 들어가고, 지도 칸으로는 세지 않는다(옛 6단계 ③ 칸).
 *
 * 통과: 문제 칸은 RULE 그대로(최근 20답 중 12답 이상 · 85% · 서로 다른 2일, 첫 시도만).
 *   듣기 칸은 그 단계의 짝 판과 섞어서 판 첫 시도 답을 모두 센다. 단 센 답 안에 '섞어서' 판 답이 하나 이상 있어야 통과(needMix,
 *   한 짝만 연습해 통과하는 것 막기). 1단계·6단계는 이 조건 없이 그 단계 듣기 판으로만 센다(지시서: 짝/섞기 구분이 없던 단계).
 *   판 칸(말하기·비교)은 칸마다 정한 판 수. 한 번 통과한 칸은 날짜와 함께 저장한다(30일이 지나 기록 창에서 빠져도 통과는 남는다).
 */
export const ROWS6 = [
  { n: 1, key: 'sound', name: '소리' }, { n: 2, key: 'vowel', name: '모음' }, { n: 3, key: 'cons', name: '자음' },
  { n: 4, key: 'word', name: '낱말' }, { n: 5, key: 'sent', name: '문장' }, { n: 6, key: 'talk', name: '대화' },
];
/** 칸(열). c: 화면 순서(타일·지도 열). q: 단계 화면 주소 값(#/practice/stages?c=q) — 말해 보기는 옛 ?c=4 그대로(옛 ?c=3 = 소리만 주소와 겹치지 않게) */
export const COLS6 = [
  { c: 1, q: 1, key: 'listen', mark: '①', name: '듣기', short: '듣기' },
  { c: 2, q: 2, key: 'lips', mark: '②', name: '입 모양 보기', short: '입 모양' },
  { c: 3, q: 4, key: 'speak', mark: '③', name: '말해 보기', short: '말해 보기' },
];
/** 단계 화면 주소 값(?c=) → { c, pick }. 옛 4칸 번호도 받는다: 1 소리 구별·3 소리만 → 듣기(3은 '섞어서' 고른 채), 2 입 모양, 4 말해 보기 */
export function colOfParam(v) {
  const k = String(v ?? '').trim();
  const c = { 1: 1, 2: 2, 3: 1, 4: 3, listen: 1, lips: 2, speak: 3 }[k];
  return c ? { c, pick: k === '3' ? 'mix' : '' } : null;
}
/** 칸(화면 순서 c) → 단계 화면 주소 값 */
export const colParam = (c) => COLS6[c - 1]?.q ?? c;
/** 옛 칸 id → 새 칸 id(CURR7). 'sN.distinguish'·'sN.listen-pair'·'sN.listen-only' → 'sN.listen'. 그 밖은 그대로 */
export const normCellId = (id) => String(id ?? '').replace(/^s([1-6])\.(?:distinguish|listen-pair|listen-only)$/, 's$1.listen');
const VOWEL_CMP = ['o-u', 'u-yu', 'a-eo'];
const CONS_CMP = ['ba-ma', 'ba-pa', 'sa-ja'];
const LS = (stage, needMix = true) => ({ from: 'listen', stage, needMix });
/** 칸 정의. status: 'open' | 'soon'(곧 열려요) | 'na'(해당 없음). src: 기록을 모으는 곳, extra: 같이 세는 놀이 */
const CELL_DEFS = {
  's1.listen': { src: [LS(1, false)], extra: ['hidden'], line: '생활 소리, 길고 짧은 소리 듣고 고르기' },
  's1.lips': { status: 'na' },
  's1.speak': { src: [{ from: 'speak', stages: [1, 2, 3] }], enough: 4, word: '판', href: '#/play/ball?lv=1', line: '목소리 크기·높낮이·박자 맞추기' },
  's2.listen': { src: [LS(2)], line: 'ㅏ·ㅣ 같은 모음 짝 듣고 고르기' },
  's2.lips': { src: [{ from: 'compare', ids: VOWEL_CMP }], enough: 3, word: '짝', href: `#/practice/lipread/compare?pair=${VOWEL_CMP[0]}`, line: '오·우, 아·어 입 모양 나란히 보기' },
  's2.speak': { src: [{ from: 'speak', stages: [4] }], enough: 2, word: '판', href: '#/practice/speak/vowel', line: 'ㅏ·ㅣ·ㅜ 모음 또렷하게 내기' },
  's3.listen': { src: [LS(3)], line: 'ㅅ·ㅈ 같은 비슷한 자음 듣고 고르기' },
  's3.lips': { src: [{ from: 'compare', ids: CONS_CMP }], enough: 3, word: '짝', href: `#/practice/lipread/compare?pair=${CONS_CMP[0]}`, line: '바·마, 사·자 입 모양 나란히 보기' },
  // 3·4단계 말해 보기(SPEAK34): 문장 읽기와 같은 녹음·채점 흐름으로 낱말 6개 한 판. 기록은 logRound({k:'speak', s:6|7, x:판 id})
  's3.speak': { src: [{ from: 'speak', stages: [6] }], enough: 3, word: '판', href: '#/practice/speak?w=3', line: '자음 짝이 든 낱말 소리 내어 읽기' },
  's4.listen': { src: [LS(4)], extra: ['twenty'], line: '손·산·선, 가격·시간 같은 낱말 듣고 고르기' },
  's4.lips': { src: [{ from: 'lips', stage: 2 }], extra: ['quiz'], href: '#/practice/lipread', line: '소리 없이 입만 보고 낱말 고르기' },
  's4.speak': { src: [{ from: 'speak', stages: [7] }], enough: 3, word: '판', href: '#/practice/speak?w=4', line: '생활 낱말 소리 내어 읽기' },
  's5.listen': { src: [LS(5)], extra: ['riddle', 'route'], line: '짧은 문장·질문 듣고 고르기' },
  's5.lips': { src: [{ from: 'lips', stage: 3 }], href: '#/practice/lipread/sentence', line: '입 모양으로 짧은 문장 읽기' },
  's5.speak': { src: [{ from: 'speak', stages: [5] }], enough: 6, word: '문장', href: '#/practice/speak', line: '문장 읽고 높낮이 선 보기' },
  's6.listen': { src: [LS(6, false)], line: '소음 속·전화 음질로 듣고 고르기' },
  's6.lips': { status: 'na' },
  's6.speak': { src: [{ from: 'talk', mine: true }], enough: 2, word: '번', href: '#/practice/my-situation', line: '내 상황 대화에서 내 차례 말하기' },
};
export const cellId = (n, c) => `s${n}.${COLS6[c - 1].key}`;
/** 6×3 지도(정의만). STAGES6[줄-1].cells[칸-1] */
export const STAGES6 = ROWS6.map((r) => ({
  ...r,
  cells: COLS6.map((col) => {
    const id = `s${r.n}.${col.key}`; const d = CELL_DEFS[id];
    return { id, n: r.n, c: col.c, col: col.key, mark: col.mark, name: col.name, short: col.short, row: r.name, status: d.status || 'open', line: d.line || '', kind: d.enough ? 'rounds' : 'answers', enough: d.enough || 0, word: d.word || '', src: d.src || [], extra: d.extra || [], href: d.href || '', needMix: !!d.src?.[0]?.needMix };
  }),
}));
const CELLS6 = STAGES6.flatMap((r) => r.cells);
const CELL_MAP = new Map(CELLS6.map((x) => [x.id, x]));
export const cellOf = (id) => CELL_MAP.get(normCellId(id)) || null; // 옛 id(sN.distinguish·sN.listen-only)도 새 듣기 칸으로

/** 오늘 탭 추천·AI 코치용 칸 목록(정의만, 기록 없이). 해당 없음 칸은 빼고, 곧 열려요는 status 로 알린다 */
export function catalog() {
  return CELLS6.filter((x) => x.status !== 'na').map((x) => ({
    id: x.id, stage: x.n, stageName: x.row, col: x.c, colKey: x.col, name: `${x.name}`, title: `${x.n}단계 ${x.row} · ${x.name}`,
    status: x.status, line: x.line, kind: x.kind, href: x.status === 'open' ? cellHref(x, { events: [] }) : '',
  }));
}

/* ───── 칸 기록 모으기 ───── */
const listenStageOfEvent = (e) => { const p = e.pid ? PAIRS.get(e.pid) : null; return p ? stageOfUnit(p.unit) : 0; };
// 듣기 칸 통과 집계는 소리만 첫 시도만 센다: LISTENHINT 의 '소리만 다시' 재시험 기록(retest:true, hint:1, of=첫 시도 시각)은 뺀다. 입 모양 힌트 단계 답은 기록되지 않는다
const isListenEv = (e) => (e.kind === 'listen' || e.kind === 'review') && e.pid && !e.retest && !e.of;
/** 칸 하나의 기록 { answers:[{t,ok,c}], rounds:[{t,n,ok,x}] } */
export function cellRecords(cell, { events = readEvents(), rounds = readRounds() } = {}) {
  const out = { answers: [], rounds: [] };
  for (const s of cell.src) {
    if (s.from === 'listen') {
      for (const e of events) {
        if (!isListenEv(e) || listenStageOfEvent(e) !== s.stage) continue;
        out.answers.push({ t: e.t, ok: !!e.ok, c: Math.max(2, e.n || 2), mx: !!e.mix }); // 짝 판·섞어서 판 모두(CURR7). mx: 섞어서 판의 답
      }
    } else if (s.from === 'lips') {
      for (const e of events) if (e.kind === 'lips' && (s.stage === 3) === !!e.sent) out.answers.push({ t: e.t, ok: !!e.ok, c: Math.max(2, e.opts?.length || 4) });
    } else if (s.from === 'compare') {
      for (const r of rounds) if (r.k === 'lips' && r.s === 1 && s.ids.includes(r.x)) out.rounds.push(r);
    } else if (s.from === 'speak') {
      const by = recordsOf('speak', { events, rounds });
      for (const n of s.stages) out.rounds.push(...(by[n]?.rounds || []));
    } else if (s.from === 'talk') {
      for (const r of rounds) if (r.k === 'talk' && (s.mine ? r.x === 'mine' : r.x !== 'mine' && s.stages.includes(r.s))) out.rounds.push(r);
    }
  }
  for (const g of cell.extra) for (const r of rounds) if (r.k === g) out.rounds.push(cell.kind === 'rounds' ? r : { ...r, n: r.n || 0 });
  return out;
}
/** 칸 하나의 통과 상태. 문제 칸은 stageStats(RULE 그대로), 판 칸은 칸마다 정한 판 수.
 *  듣기 칸(needMix): RULE 을 채워도 센 답 안에 '섞어서' 판 답이 없으면 통과 아님(stat.mixMissing) */
export function cellStat(cell, rec, now = Date.now()) {
  if (cell.status !== 'open') return null;
  const st = stageStats(cell.kind === 'rounds' ? { kind: 'rounds', enough: cell.enough, word: cell.word } : {}, rec, now);
  if (cell.needMix && st.kind === 'answers') { st.needMix = true; st.mixMissing = !st.mix; if (st.mixMissing) st.passed = false; }
  return st;
}

/* ───── 저장(통과한 칸·옛 기록 옮기기) ───── */
const passedStore = () => { migrateCells(); const v = readStore().cells; return v && typeof v === 'object' ? v : {}; };
/**
 * CURR7 저장소 이전(m7, 한 번만): 옛 두 듣기 칸의 통과를 새 듣기 칸으로 옮긴다. 통과 칸을 읽을 때마다 먼저 부른다.
 *  - 옛 소리만(sN.listen-only)이 통과였으면 듣기 통과(그 날짜 그대로).
 *  - 옛 소리 구별(sN.distinguish · 지시서 이름 sN.listen-pair)만 통과였으면 통과 아님. 기록(events)은 그대로라 진행은 다시 세어 남는다.
 *  - 6단계는 짝/섞기 구분이 없던 단계(옛 ③은 상황 대화)라 둘 중 하나라도 통과였으면 듣기 통과.
 * 옛 id 는 지운다. 돌려주는 값: 새로 통과로 옮긴 칸 id 목록
 */
export function migrateCells(opts = {}) {
  const v = readStore();
  if (v.m7 && !opts.force) return [];
  const old = v.cells && typeof v.cells === 'object' ? v.cells : {};
  const cells = {}; const moved = [];
  for (const [id, val] of Object.entries(old)) if (normCellId(id) === id) cells[id] = val;
  for (let n = 1; n <= 6; n += 1) {
    const only = old[`s${n}.listen-only`]; const pair = old[`s${n}.distinguish`] || old[`s${n}.listen-pair`];
    const from = only || (n === 6 ? pair : null);
    const id = `s${n}.listen`;
    if (from && !cells[id]) { cells[id] = { ...from, m7: 1 }; moved.push(id); }
  }
  v.cells = cells; v.m7 = 1; writeStore(v);
  return moved;
}
/** 저장된 통과 칸 { id: {t, by} } */
export const savedPasses = () => ({ ...passedStore() });
function savePasses(add) {
  const ids = Object.keys(add); if (!ids.length) return;
  const v = readStore(); v.cells = { ...(v.cells || {}), ...add }; writeStore(v);
}
/** 옛 단계 → 새 칸(옛 단계를 익혔으면 그 칸들을 통과로). 대응표는 위 주석 */
const LEGACY = {
  listen: { 1: ['s1.listen'], 2: ['s2.listen'], 3: ['s3.listen'], 4: ['s4.listen'], 5: ['s5.listen'], 6: ['s6.listen'] },
  lips: { 1: ['s2.lips', 's3.lips'], 2: ['s4.lips'], 3: ['s5.lips'] },
  speak: { 4: ['s2.speak'], 5: ['s5.speak'] },
  talk: { 1: ['s6.listen'], 2: ['s6.listen'], 3: ['s6.listen'] }, // 옛 6단계 ③(상황 대화) 통과 → m7 규칙대로 6단계 듣기
};
/**
 * 옛 사다리(유형별 단계)에서 익힌 단계를 새 칸 통과로 옮긴다. 기록(events·rounds)은 건드리지 않고 통과 칸만 더한다(지우지 않음).
 * 한 번만 돈다(저장소 m6). opts: ladderOf 와 같은 기록 주입(시험용). 돌려주는 값: 새로 통과로 옮긴 칸 id 목록
 */
export function migrateLegacy(opts = {}) {
  const v = readStore();
  if (v.m6 && !opts.force) return [];
  const now = opts.now ?? Date.now();
  const have = passedStore(); const add = {};
  for (const key of Object.keys(LEGACY)) {
    let lad = null; try { lad = ladderOf(key, { ...opts, listenRec: null }); } catch { lad = null; }
    if (!lad) continue;
    for (const s of lad.stages) if (s.state === 'passed') for (const id of LEGACY[key][s.n] || []) if (!have[id]) add[id] = { t: now, by: 'old' };
    if (key === 'speak' && [1, 2, 3].every((n) => lad.stages[n - 1]?.state === 'passed') && !have['s1.speak']) add['s1.speak'] = { t: now, by: 'old' };
  }
  savePasses(add);
  const w = readStore(); w.m6 = 1; writeStore(w);
  return Object.keys(add);
}

/* ───── 지도 계산 ───── */
/**
 * 지금 기록으로 6×3 지도를 계산한다.
 * 돌려주는 값: { rows:[{n,name,passed,cells:[{...칸, state, stat, rec}]}], cells, cur(지금 칸 id), curRow, learning, start }
 *  state: 'passed'(통과) | 'now'(지금) | 'open'(열림) | 'soon'(곧 열려요) | 'na'(해당 없음)
 * state 인자: { events, rounds, profile, now, passes } (없으면 저장소에서 읽는다)
 */
export function mapOf(state = {}) {
  const now = state.now ?? Date.now();
  const events = state.events ?? readEvents();
  const rounds = state.rounds ?? readRounds();
  const profile = state.profile ?? readProfile();
  const passes = state.passes ?? passedStore();
  const cells = CELLS6.map((x) => {
    if (x.status !== 'open') return { ...x, state: x.status, stat: null, rec: null, ever: 0 };
    const rec = cellRecords(x, { events, rounds });
    const stat = cellStat(x, rec, now);
    const passed = !!passes[x.id] || stat.passed;
    return { ...x, state: passed ? 'passed' : 'open', stat, rec, ever: stat.ever || 0, newPass: stat.passed && !passes[x.id] };
  });
  const open = cells.filter((x) => x.status === 'open');
  const learning = open.every((x) => !x.ever) && !Object.keys(passes).length;
  const start = startStageOf('listen', profile);
  const topPassed = Math.max(0, ...open.filter((x) => x.state === 'passed').map((x) => x.n));
  let cur = null;
  for (const x of open) {
    if (x.n < start || x.state === 'passed') continue;
    if (!x.ever && x.n < topPassed) continue; // 위 단계를 통과했으면 기록 없는 아래 칸은 건너뛴 것으로
    cur = x; break;
  }
  if (!cur) cur = open.find((x) => x.state !== 'passed') || null; // 시작 단계 위를 다 했으면 아래 남은 칸
  if (cur) cur.state = 'now';
  const rows = ROWS6.map((r) => ({ ...r, cells: cells.filter((x) => x.n === r.n) }));
  for (const r of rows) r.passed = r.cells.every((x) => x.status !== 'open' || x.state === 'passed');
  return { rows, cells, cur: cur?.id || null, curRow: cur?.n || 6, learning, start };
}
/**
 * 기록으로 통과 칸을 다시 센다(FIXA: 다른 기기에서 받은 기록·기기를 바꾼 뒤). 기록이 있는 날마다 그날 끝 기준으로 규칙(RULE)을 돌려
 * 한 번이라도 통과했던 칸을 그날 날짜로 저장한다(30일 창에서 빠진 옛 통과도 남게). 이미 저장된 칸은 건드리지 않는다.
 * 돌려주는 값: 새로 저장한 칸 id 목록. 서버에 남은 기록(최근 90일)보다 오래된 통과는 되살리지 못한다
 */
export function replayPasses({ events = readEvents(), rounds = readRounds(), now = Date.now() } = {}) {
  const have = passedStore(); const add = {};
  const ends = [...new Set([...events, ...rounds].filter((x) => Number.isFinite(x?.t) && x.t <= now).map((x) => Math.min(nextMidnight(x.t), now + 1)))].sort((a, b) => a - b);
  for (const end of ends) {
    const evs = events.filter((e) => e.t < end); const rs = rounds.filter((r) => r.t < end);
    for (const x of CELLS6) {
      if (x.status !== 'open' || have[x.id] || add[x.id]) continue;
      if (cellStat(x, cellRecords(x, { events: evs, rounds: rs }), end - 1)?.passed) add[x.id] = { t: end - 1, by: 'sync' };
    }
  }
  savePasses(add); return Object.keys(add);
}
/** 통과 칸·판 기록·고른 것 모두 지우기(계정 화면 '기록 지우기') */
export function clearCurr() { try { ls()?.removeItem(KEY); } catch { /* 저장소 없음 */ } }

/** 새로 통과한 칸을 날짜와 함께 저장(화면이 지도를 그릴 때 부른다) */
export function notePasses(map = mapOf(), now = Date.now()) {
  const add = {}; for (const x of map.cells) if (x.newPass) add[x.id] = { t: now, by: 'rule' };
  savePasses(add); return Object.keys(add);
}

/** 칸 시작 주소. 듣기 칸: pid(헷갈린 짝 등)가 그 단계 짝이면 그 짝 판, 아니면 섞어서 판(통과에 섞어서 1판이 필요하고, 계단 화면 기본과 같게) */
export function cellHref(cell, { pid = '' } = {}) {
  if (!cell || cell.status !== 'open') return '';
  const s = cell.src[0];
  if (s?.from === 'listen') {
    const want = pid ? PAIRS.get(pid) : null;
    if (want && stageOfUnit(want.unit) === s.stage) return `#/practice/listen?unit=${want.unit}&pair=${want.id}`;
    return `#/practice/listen?mix=${s.stage}`;
  }
  // 3단계 ④ 자음 말해 보기: 고른 짝(틀린 짝)이 3단계 자음 짝이면 그 짝 낱말 판으로
  if (cell.id === 's3.speak' && pid && PAIRS.get(pid)?.unit === 'L3') return `${cell.href}&pair=${pid}`;
  return cell.href;
}
/** 시작 단추 글: "듣기 시작" */
export const cellLabel = (cell) => (cell?.status === 'open' ? `${cell.name} 시작` : cell?.status === 'soon' ? '곧 열려요' : '');

/** 칸에서 나오는 말(칩 3개까지): 듣기는 짝의 낱말, 그 밖은 짧은 예 */
const CELL_WORDS = { 's1.speak': ['아—', '높게·낮게', '짧게·길게'], 's2.lips': ['오·우', '우·유', '아·어'], 's3.lips': ['바·마', '바·파', '사·자'], 's2.speak': ['아', '이', '우'], 's3.speak': ['사자', '주사', '치마'], 's4.speak': ['엄마', '김치', '약국'], 's4.lips': ['사과', '시계', '우유'], 's5.lips': ['안녕하세요', '천천히 말해 주세요'], 's5.speak': ['물 주세요', '어디예요?'], 's6.speak': ['내 상황', '내 차례'] };
export function cellWords(cell, max = 3) {
  const s = cell?.src?.[0];
  if (s?.from === 'listen') {
    const ps = STAGES.pairs.filter((p) => p.ready && stageOfUnit(p.unit) === s.stage);
    const seen = new Set(); const out = [];
    for (const p of ps) {
      const it = p.items?.[0]; const opts = (it?.options || p.set).slice(0, 2).join('·');
      if (!seen.has(opts)) { seen.add(opts); out.push(opts); }
      if (out.length >= max) break;
    }
    return out;
  }
  return (CELL_WORDS[cell?.id] || []).slice(0, max);
}

/** 통과까지 숫자: 문제 칸 {kind:'answers', n, needN, acc, needAcc, days, needDays, needMix, mixLeft}, 판 칸 {kind:'rounds', tries, enough, word} */
export function cellProgress(cell) {
  const st = cell?.stat; if (!st) return null;
  if (st.kind === 'rounds') return { kind: 'rounds', tries: Math.min(st.tries, cell.enough), enough: cell.enough, word: cell.word };
  return { kind: 'answers', n: Math.min(st.n, RULE.passN), needN: RULE.passN, acc: Math.round((st.acc || 0) * 100), needAcc: Math.round(RULE.passAcc * 100), days: Math.min(st.days, RULE.passDays), needDays: RULE.passDays, needMix: !!st.needMix, mixLeft: st.mixMissing ? 1 : 0 };
}

/** 받침 있으면 '으로', 없거나 ㄹ 받침이면 '로' (자모 낱자는 이름으로 읽는다: ㅈ 지읒 → 으로, ㄹ 리을·ㅏ 아 → 로) */
const JAMO_BATCHIM = new Set(['ㄱ', 'ㄴ', 'ㄷ', 'ㅁ', 'ㅂ', 'ㅅ', 'ㅇ', 'ㅈ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ', 'ㄲ', 'ㄸ', 'ㅃ', 'ㅆ', 'ㅉ']);
export function roParticle(w) {
  const ch = String(w || '').slice(-1); if (!ch) return '로';
  if (ch === 'ㄹ') return '로';
  if (JAMO_BATCHIM.has(ch)) return '으로';
  const code = ch.charCodeAt(0) - 0xac00;
  if (code < 0 || code > 11171) return '로';
  const jong = code % 28;
  return jong === 0 || jong === 8 ? '로' : '으로';
}
/** 자주 헷갈린 짝(그 단계 듣기 기록에서 틀린 답). 돌려주는 값: [{ heard:'ㅅ', as:'ㅈ', n:3, pid }] 많은 것부터 */
export function confusedOf(stage, { events = readEvents(), now = Date.now(), max = 3, pid = '' } = {}) {
  const since = now - RULE.recentDays * DAY;
  const m = new Map();
  for (const e of events) {
    if (!isListenEv(e) || e.ok || e.t < since || listenStageOfEvent(e) !== stage || (pid && e.pid !== pid)) continue;
    const a = Array.isArray(e.pair) ? e.pair[0] : e.item; const b = Array.isArray(e.pair) ? e.pair[1] : e.chosen;
    if (!a || !b) continue;
    const k = `${a}|${b}`; const cur = m.get(k) || { heard: a, as: b, n: 0, pid: e.pid };
    cur.n += 1; m.set(k, cur);
  }
  return [...m.values()].sort((x, y) => y.n - x.n).slice(0, max);
}
/** 그 단계에서 최근에 가장 많이 틀린 소리 짝 id(없으면 ''). 낱말 말하기 판 고르기(p5-speak ?w=3)도 쓴다 */
export const worstListenPair = (stage, { events = readEvents(), now = Date.now() } = {}) => worstPair(stage, events, now);
function worstPair(stage, events, now) {
  const since = now - RULE.recentDays * DAY; const cnt = new Map();
  for (const e of events) if (isListenEv(e) && !e.ok && e.t >= since && listenStageOfEvent(e) === stage) cnt.set(e.pid, (cnt.get(e.pid) || 0) + 1);
  let best = ''; let bn = 0; for (const [pid, n] of cnt) if (n > bn) { best = pid; bn = n; }
  return best;
}

/** 단계와 상관없이 최근 days 일에 가장 많이 틀린 짝 { pid, stage } (없으면 null). 같으면 최근에 틀린 것 */
export function worstPairAny(events = readEvents(), now = Date.now(), days = 7) {
  const since = now - days * DAY; const cnt = new Map();
  for (const e of events) {
    if (!isListenEv(e) || e.ok || e.t < since) continue;
    const c = cnt.get(e.pid) || { n: 0, t: 0 }; c.n += 1; c.t = Math.max(c.t, e.t); cnt.set(e.pid, c);
  }
  let best = null;
  for (const [pid, c] of cnt) if (!best || c.n > best.n || (c.n === best.n && c.t > best.t)) best = { pid, ...c };
  const stage = best ? listenStageOfEvent({ pid: best.pid }) : 0;
  return best && stage ? { pid: best.pid, stage } : null;
}

/**
 * 오늘 할 3개(규칙 기반). 틀린 짝이 있으면 그 짝 연습(듣기 칸의 그 짝 판)을 맨 앞에, 그다음 지금 칸, 그 단계의 듣기→입 모양→말해 보기 중 아직 안 통과한 칸, 다음 단계.
 * state: mapOf 와 같음(map 을 주면 그대로 쓴다). 돌려주는 값: [{ id, stage, col, title, name, href, label, why:'wrong'|'now'|'next', pid? }] 3개(칸이 모자라면 더 적게)
 */
export function todayPlan(state = {}) {
  const now = state.now ?? Date.now();
  const events = state.events ?? readEvents();
  const map = state.map ?? mapOf({ ...state, events, now });
  const curRow = map.curRow;
  // 틀린 짝: 지금 단계에서 먼저 찾고, 없으면 최근 7일 다른 단계에서(QADATA: 4단계가 기본인데 3단계에서 틀린 짝이 추천에 안 떴다)
  let bad = worstPair(curRow, events, now); let badRow = curRow;
  if (!bad) { const any = worstPairAny(events, now, 7); if (any) { bad = any.pid; badRow = any.stage; } }
  // 3단계 ④는 틀린 짝이 있으면 그 짝 낱말 판으로(주소만, why 는 그대로)
  const item = (x, why, pid = '') => ({ id: x.id, stage: x.n, col: x.c, title: `${x.n}단계 ${x.row} · ${x.name}`, name: `${x.name}`, href: cellHref(x, { pid: pid || (x.id === 's3.speak' && badRow === 3 ? bad : '') }), label: cellLabel(x), why, ...(pid ? { pid } : {}) });
  const out = []; const used = new Set();
  const push = (x, why, pid) => { if (!x || used.has(x.id) || x.status !== 'open' || out.length >= 3) return; used.add(x.id); out.push(item(x, why, pid)); };
  if (bad) push(map.cells.find((x) => x.n === badRow && x.c === 1), 'wrong', bad);
  if (map.cur) push(map.cells.find((x) => x.id === map.cur), 'now');
  for (const r of [curRow, curRow + 1, curRow + 2]) for (const x of map.cells.filter((y) => y.n === r)) if (x.state !== 'passed') push(x, 'next');
  for (const x of map.cells.filter((y) => y.n === curRow)) push(x, 'next'); // 다 통과했으면 지금 단계 복습
  return out;
}

/* ───── 듣기 단계 화면(stage-*): 과 번호 · 틀린 것만 · 통과까지 ───── */
/** 듣기 n단계의 과(소리 짝) 목록과 번호: [{ p, no:'3-1', label:'3-1 ㅂ·ㅍ' }] — 번호는 자료 순서 */
export function listenLessons(n) {
  return STAGES.pairs.filter((p) => p.ready && stageOfUnit(p.unit) === n).map((p, i) => ({ p, no: `${n}-${i + 1}`, label: p.set.slice(0, 3).join('·') }));
}
/**
 * 듣기 n단계 '틀린 것만' 문항: 최근 30일 그 단계에서 틀렸고 그 뒤로 다시 맞히지 않은 문항('소리만 다시'에서 맞힌 것도 맞힘으로 침)(짝 자료의 실제 문항만, 지어내지 않음).
 * 돌려주는 값: [{...문항, pid, chip}] (없으면 빈 목록)
 */
export function wrongItems(n, { events = readEvents(), now = Date.now(), max = 8 } = {}) {
  const since = now - RULE.recentDays * DAY; const last = new Map();
  for (const e of events) {
    // '소리만 다시'에서 맞힌 기록(retest·of)도 '다시 맞힘'으로 본다(통과 집계 isListenEv 는 그대로 첫 시도만)
    const retestOk = (e.kind === 'listen' || e.kind === 'review') && e.pid && (e.retest || e.of) && e.ok;
    if ((!isListenEv(e) && !retestOk) || e.t < since || listenStageOfEvent(e) !== n) continue;
    last.set(`${e.pid}|${e.item}`, { ok: !!e.ok, t: e.t, pid: e.pid, item: e.item });
  }
  const out = [];
  for (const x of [...last.values()].filter((v) => !v.ok).sort((a, b) => b.t - a.t)) {
    const p = PAIRS.get(x.pid); const it = p?.items?.find((i) => i.answer === x.item);
    if (it && out.length < max) out.push({ ...it, pid: p.id, chip: p.chip || '' });
  }
  return out;
}
/** 칸 하나의 통과까지 한 줄(실제 규칙 RULE 숫자로). cell: mapOf 의 칸 */
export function passLine(cell) {
  if (!cell || cell.status !== 'open') return '';
  const head = `${cell.n}단계 ${cell.name}`;
  if (cell.state === 'passed') { const ch = cell.name.slice(-1).charCodeAt(0) - 0xac00; return `${head}${ch >= 0 && ch < 11172 && ch % 28 ? '은' : '는'} 통과했어요`; } // 듣기는·보기는
  const st = cell.stat; if (!st) return '';
  const unit = { 판: '판', 짝: '짝', 문장: '문장' }[cell.word] || '번';
  if (st.kind === 'rounds') return `${head} 통과까지 ${Math.max(0, cell.enough - st.tries)}${unit} 더 남았어요`;
  const q = Math.max(0, RULE.passN - st.n); const d = Math.max(0, RULE.passDays - st.days); const m = st.mixMissing ? '섞어서 한 판' : '';
  if (q || d) return `${head} 통과까지 ${[q ? `${q}문제` : '', d ? `${d}일` : '', m].filter(Boolean).join('·')} 더 남았어요`;
  if (m && st.acc >= RULE.passAcc) return `${head} 통과까지 섞어서 한 판 남았어요`; // 숫자는 다 채웠고 섞어서 판만 없을 때(CURR7)
  return `맞힌 비율이 ${Math.round(RULE.passAcc * 100)}% 이상${m ? '이고 섞어서 한 판을 하면' : '이면'} ${head} 통과예요`;
}
