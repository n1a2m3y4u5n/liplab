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
    for (const e of events) if (e.kind === 'speak' && !e.sk) slot(5).rounds.push({ t: e.t, n: 1, ok: 1 }); // sk: 박자·모음(3·4단계)은 판 기록으로 센다
  }
  for (const r of rounds) {
    if (r.k === key) slot(r.s).rounds.push(r);
    else if (key === 'speak' && r.k === 'ball' && r.s <= 2) slot(r.s).rounds.push(r); // 목소리 공 1·2단계 = 말하기 1·2단계
  }
  return by;
}

/** 한 단계의 최근 기록 요약 */
export function stageStats(st, rec = { answers: [], rounds: [] }, now = Date.now()) {
  const since = now - RULE.recentDays * DAY;
  const dayOf = (t) => Math.floor(t / DAY);
  if (kindOf(st) === 'rounds') {
    const xs = rec.rounds.filter((r) => r.t >= since);
    const distinct = new Set(xs.map((r) => r.x || r.t)).size;
    const tries = st.word === '짝' ? distinct : xs.length;
    return { kind: 'rounds', tries, ever: rec.rounds.length, passed: tries >= st.enough, hard: false, ticks: [] };
  }
  // 문제 기록: 답 단위(듣기·입 모양) + 판 단위(놀이)를 최근 것부터 창(20답)만큼
  const items = [
    ...rec.answers.filter((a) => a.t >= since).map((a) => ({ t: a.t, n: 1, ok: a.ok ? 1 : 0, c: a.c, one: true })),
    ...rec.rounds.filter((r) => r.t >= since && r.n > 0).map((r) => ({ t: r.t, n: r.n, ok: r.ok, c: 4 })),
  ].sort((a, b) => b.t - a.t);
  let n = 0; let ok = 0; let cSum = 0; const days = new Set(); const ticks = [];
  for (const it of items) {
    if (n >= RULE.window) break;
    n += it.n; ok += it.ok; cSum += it.c * it.n; days.add(dayOf(it.t));
    if (it.one && ticks.length < RULE.ticks) ticks.push(it.ok === 1);
  }
  const acc = n ? ok / n : 0;
  const chance = n ? 1 / (cSum / n) : 0.25;
  const ever = rec.answers.length + rec.rounds.reduce((a, r) => a + (r.n || 0), 0);
  return {
    kind: 'answers', n, ok, acc, days: days.size, ever, ticks: ticks.reverse(),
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
  if (key === 'talk') return place ? `#/practice/situation?place=${encodeURIComponent(place)}&len=${st.len}&v=${variant}${st.noise ? '&noise=1' : ''}` : '#/practice/situation';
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
