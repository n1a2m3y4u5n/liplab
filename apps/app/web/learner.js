// 학습자 모델(제품용 JS). 옛 앱 apps/web/src/listen/learner.ts 의 모델 부분을 그대로 옮겼다(docs/03-ml/learner-model.md, 모의 재확인 docs/03-eval/learner-model-recheck-2026-12-14.md).
// 이 기기의 연습 기록(learn-store 의 events)만 읽는다. 숙달('익숙해요') 규칙은 건드리지 않고, 다음에 무엇을 연습할지 '추천'만 낸다.
//   P(맞힘) = c + (1-c)·σ(효과의 합), c = 1/보기 수. 효과: 나 전체(g), 단계(f), 짝(p), 문항(i). 답마다 라플라스 한 걸음씩 갱신.
// 기능 플래그: localStorage 'liplab.flag.learner' = '0' 이면 끈다(기본 켬). 켜져도 사용자가 직접 고른 짝(pin)이 늘 우선이다.
import STAGES from './data/listen-stages.json' with { type: 'json' };

const DAY = 86_400_000;
const PI8 = Math.PI / 8;
const sigmoid = (x) => (x >= 0 ? 1 / (1 + Math.exp(-x)) : Math.exp(x) / (1 + Math.exp(x)));
export const LEVELS = {
  g: { sd: 1.0, drift: 0.002, mean: 0.8 },
  f: { sd: 0.7, drift: 0.01 },
  p: { sd: 0.5, drift: 0.01 },
  i: { sd: 0.4, drift: 0.004 },
};
export const BAND = { lo: 0.7, hi: 0.85, target: 0.78 };
const MAX_ANSWERS = 6000;
const FLAG_KEY = 'liplab.flag.learner';
const PIN_KEY = 'liplab.learner.pin';

const levelOf = (key) => { const i = key.indexOf(':'); return LEVELS[i < 0 ? key : key.slice(0, i)] ?? LEVELS.i; };
export const newLearner = () => ({ effects: new Map(), n: 0, last: 0 });
function look(l, key, at) {
  const lv = levelOf(key); const cap = lv.sd * lv.sd; const e = l.effects.get(key);
  if (!e) return { m: lv.mean ?? 0, v: cap, t: at, lv };
  const days = Math.max(0, at - e.t) / DAY;
  return { m: e.m, v: Math.min(cap, e.v + lv.drift * days), t: at, lv };
}
const pOf = (z, V, guess) => guess + (1 - guess) * sigmoid(z / Math.sqrt(1 + PI8 * V));

export function observe(l, o) {
  const es = []; let z = 0; let V = 0;
  for (const key of o.keys) {
    let e = l.effects.get(key);
    if (e) { if (o.at > e.t && e.lv.drift > 0) e.v = Math.min(e.lv.sd * e.lv.sd, e.v + (e.lv.drift * (o.at - e.t)) / DAY); }
    else { e = look(l, key, o.at); l.effects.set(key, e); }
    e.t = o.at; es.push(e); z += e.m; V += e.v;
  }
  const c = Math.min(0.95, Math.max(0, o.guess));
  const s = sigmoid(z);
  const p = Math.min(1 - 1e-6, Math.max(1e-6, c + (1 - c) * s));
  const dp = (1 - c) * s * (1 - s);
  const w = o.weight ?? 1;
  const g = (w * ((o.correct ? 1 : 0) - p) * dp) / (p * (1 - p));
  const info = (w * dp * dp) / (p * (1 - p));
  const k = 1 / (1 + info * V);
  for (const e of es) { e.m += e.v * g * k; e.v = Math.max(1e-4, e.v - e.v * e.v * info * k); }
  l.n += 1; l.last = Math.max(l.last, o.at);
}
export function predict(l, keys, guess, at = l.last) {
  let z = 0; let V = 0;
  for (const k of keys) { const e = look(l, k, at); z += e.m; V += e.v; }
  return pOf(z, V, Math.min(0.95, Math.max(0, guess)));
}

// ── 기록 읽기 ───────────────────────────────────────────────────────────
const stepOfPair = (p) => `${p.unit}:${p.step}`;
const PAIRS = new Map(STAGES.pairs.map((p) => [p.id, p]));
/** 짝 하나(없으면 undefined) */
export const pairById = (id) => PAIRS.get(id);
const keysFor = (pair, play) => ['g', `f:${stepOfPair(pair)}`, `p:${pair.id}`, `i:${play}`];

function readEvents() {
  try {
    const raw = JSON.parse(localStorage.getItem('liplab.r5.learn.v1') || 'null');
    return Array.isArray(raw?.events) ? raw.events : [];
  } catch { return []; }
}
/** 이 기기의 듣기 기록(pid=짝 id, n=보기 수가 붙은 것)으로 학습자 모델을 만든다. 같은 기록 → 같은 모델 */
export function fitFromLog(events = readEvents()) {
  const l = newLearner();
  const xs = events.filter((e) => (e.kind === 'listen' || e.kind === 'review') && e.pid && PAIRS.has(e.pid)).slice(-MAX_ANSWERS);
  for (const e of xs.sort((a, b) => a.t - b.t)) {
    const pair = PAIRS.get(e.pid);
    observe(l, { at: e.t, keys: keysFor(pair, e.play || e.item), correct: !!e.ok, guess: 1 / Math.max(2, e.n || 2), weight: e.retest ? 0.5 : 1 });
  }
  return { l, n: xs.length };
}

/** 짝 하나의 예상 첫 시도 정답률(문항 평균) */
export function pairP(l, pair) {
  if (!pair.items.length) return NaN;
  const ps = pair.items.map((it) => predict(l, keysFor(pair, it.play), 1 / Math.max(2, it.options.length)));
  return ps.reduce((a, b) => a + b, 0) / ps.length;
}
const bandFit = (p) => { const out = p < BAND.lo ? BAND.lo - p : p > BAND.hi ? p - BAND.hi : 0; return -Math.abs(p - BAND.target) - out; };

// ── 켜고 끄기 · 사용자가 고른 것이 우선 ─────────────────────────────────────
export const learnerEnabled = () => { try { return localStorage.getItem(FLAG_KEY) !== '0'; } catch { return true; } };
export function setLearnerEnabled(on) { try { localStorage.setItem(FLAG_KEY, on ? '1' : '0'); } catch { /* 저장 못 해도 계속 */ } }
/** 사용자가 목록에서 직접 고른 짝. 24시간 동안 추천보다 앞선다 */
export function pinPair(id) { try { localStorage.setItem(PIN_KEY, JSON.stringify({ id, at: Date.now() })); } catch { /* 계속 */ } }
export function pinnedPair() {
  try { const p = JSON.parse(localStorage.getItem(PIN_KEY) || 'null'); return p && Date.now() - p.at < DAY && PAIRS.get(p.id)?.ready ? p.id : null; } catch { return null; }
}

// ── 고도 난청 시작 경로(data/listen-stages.json 의 paths·tiers) ─────────────
// 청력 정보가 고도면 첫 과제를 모음 짝이 아니라 큰 차이 짝(소리 있음/없음 → 길이·횟수 → 음절 수 → 높낮이)부터 연다.
// 근거와 모의 결과: docs/03-eval/learner-model-recheck-2026-12-14.md 6절.
const SEVERE = STAGES.paths?.severe ?? null;
const TIER = STAGES.tiers?.severe ?? null;
const PTA_HZ = [500, 1000, 2000, 4000];
/** 처음 만나는 화면·내 듣기 정보가 쓰는 저장소(screens/dc1-extra.js 와 같은 키). 화면 모듈을 불러오지 않으려고 직접 읽는다 */
function readProfile() {
  try { const v = JSON.parse(localStorage.getItem('liplab.dc1.v1') || '{}'); return v && typeof v === 'object' ? v : {}; } catch { return {}; }
}
/** 청력 검사표에서 좋은 쪽 귀의 0.5·1·2·4 kHz 평균(dB). 네 칸이 다 없으면 null */
export function betterEarPta(a) {
  if (!a || typeof a !== 'object') return null;
  const ear = (e) => { const xs = PTA_HZ.map((hz) => e?.[hz]).filter((x) => x !== null && x !== '' && Number.isFinite(Number(x))).map(Number); return xs.length === PTA_HZ.length ? xs.reduce((x, y) => x + y, 0) / xs.length : null; };
  const v = [ear(a.right), ear(a.left)].filter((x) => x !== null);
  return v.length ? Math.min(...v) : null;
}
/**
 * 청력 정보로 본 시작: 'severe' 또는 null. 자기 입력(정도 질문·청력 검사표)으로 먼저 정하고, 소리 체크 결과가 있으면 그것을 따른다.
 * 둘이 어긋나면(자기 입력은 고도인데 소리 체크는 더 위) 소리 체크보다 한 칸 낮게 시작한다(전략 02 3절).
 */
export function hearingTier(p = readProfile()) {
  if (!TIER || !SEVERE) return null;
  const pta = p.hcConsent === false ? null : betterEarPta(p.audiogram);
  const self = TIER.selfAnswers.includes(p.lv1) || (pta !== null && pta >= TIER.ptaDb);
  const point = Number.isInteger(p.startPoint) ? p.startPoint : null;
  if (point === null) return self ? 'severe' : null;
  return TIER.startPoints.includes(Math.max(0, self ? point - 1 : point)) ? 'severe' : null;
}
const firstTries = (events, ids) => events.filter((e) => (e.kind === 'listen' || e.kind === 'review') && ids.has(e.pid) && !e.retest);
/** 경로에서 지금 할 짝(아직 '됐다'가 아닌 첫 짝). 경로를 다 마쳤거나 고도가 아니면 null */
export function severeStep({ events = readEvents(), profile = readProfile() } = {}) {
  if (hearingTier(profile) !== 'severe') return null;
  const { answers, acc } = SEVERE.familiar;
  const ids = SEVERE.pairs.filter((id) => PAIRS.get(id)?.ready);
  const done = (id) => { const xs = firstTries(events, new Set([id])).slice(-answers); return xs.length >= answers && xs.filter((e) => e.ok).length / xs.length >= acc; };
  const i = ids.findIndex((id) => !done(id));
  return i < 0 ? null : { id: ids[i], index: i, total: ids.length, title: SEVERE.title, pair: PAIRS.get(ids[i]), card: SEVERE.cards?.[ids[i]] ?? null };
}
/** 이 짝을 들을 때 소리 모양을 따라 진동도 함께 할지(고도 경로의 짝, 청력 정보가 고도일 때) */
export function vibrateFor(pairId, profile = readProfile()) {
  return !!SEVERE?.vibrate && SEVERE.pairs.includes(pairId) && hearingTier(profile) === 'severe';
}
/**
 * 오늘 화면이 입 모양 보기·대화 카드를 먼저 권할지. 소리 체크가 '눈으로 먼저'였거나(체크 전이면 정도 질문이 '거의 들리지 않음'),
 * 고도 경로의 최근 16답이 60% 미만이면 true. 듣기는 계속 열려 있고, 권하는 순서만 바뀐다.
 */
export function eyesFirst({ events = readEvents(), profile = readProfile() } = {}) {
  if (!TIER || !SEVERE) return false;
  if (profile.startPoint === 0) return true;
  if (!Number.isInteger(profile.startPoint) && TIER.eyesFirstAnswers.includes(profile.lv1)) return true;
  if (hearingTier(profile) !== 'severe') return false;
  const { answers, acc } = SEVERE.eyesFirst;
  const xs = firstTries(events, new Set(SEVERE.pairs)).slice(-answers);
  return xs.length >= answers && xs.filter((e) => e.ok).length / xs.length < acc;
}

/** 소리 체크 시작점(0 눈으로 먼저·1 소리 알아차리기·2 소리 구별·3 낱말·문장·4 실생활) → 처음 권하는 짝. 건너뛰면 기본 3 */
export const DEFAULT_POINT = 3;
export const START_PAIR = { 0: 'L0-0', 1: 'L0-0', 2: 'L2-0', 3: 'L4-0', 4: 'L7-0' }; // 4(실생활)도 4단계(낱말과 숫자)에서 시작: 알아차리기·구별을 건너뛰지 않게 시작 단계는 4단계까지(curriculum.js START_STAGE)
/**
 * 다음에 하면 좋을 짝. 사용자가 고른 짝(pin) → 고도 경로(청력 정보가 고도면, 경로를 마칠 때까지) → 모델 추천(예상 정답률이 목표 78% 띠에 가장 가까운 짝, 기록이 5답 미만이면 쉬운 단계부터)
 * → 끄면 null(화면은 예전 방식). exclude: 이미 충분히 익숙한 짝(최근 8답 정답률 85% 이상).
 */
export const UNIT_STAGE = { L0: 1, L1: 1, L2: 2, L3: 3, L4: 4, L7: 4, L5: 5, L6: 6 }; // 짝 묶음(unit) → 연습 탭 단계(curriculum.js 와 같은 표)
export function recommend({ events = readEvents(), profile = readProfile(), stage = 0 } = {}) {
  const pin = pinnedPair();
  if (pin) return { id: pin, why: 'pin' };
  const sev = severeStep({ events, profile });
  if (sev) return { id: sev.id, why: 'severe' };
  if (!learnerEnabled()) return null;
  const { l, n } = fitFromLog(events);
  // stage: 단계를 사다리(curriculum.js)가 이미 정했으면 그 단계 안에서만 짝을 고른다
  const ready = STAGES.pairs.filter((p) => p.ready && (!stage || UNIT_STAGE[p.unit] === stage));
  if (stage && !ready.length) return null;
  if (n < 5) { // 기록이 아직 적으면 소리 체크가 찾은 시작점(건너뛰었으면 기본 '낱말·문장')에서 시작한다
    const point = Number.isInteger(profile.startPoint) && START_PAIR[profile.startPoint] ? profile.startPoint : DEFAULT_POINT;
    const first = ready.find((p) => p.id === START_PAIR[point]) || ready.find((p) => p.unit === 'L2') || ready.find((p) => !pairDone(p.id, events)) || ready[0];
    return first ? { id: first.id, why: 'start' } : null;
  }
  const recent = new Map();
  for (const e of events.filter((x) => x.pid)) { const a = recent.get(e.pid) || []; a.push(e.ok ? 1 : 0); recent.set(e.pid, a.slice(-8)); }
  const familiar = (id) => { const a = recent.get(id) || []; return a.length >= 8 && a.reduce((x, y) => x + y, 0) / a.length >= 0.85; };
  const cands = ready.filter((p) => !familiar(p.id)).map((p) => ({ p, P: pairP(l, p) })).filter((x) => Number.isFinite(x.P));
  if (!cands.length) return stage ? { id: ready[0].id, why: 'model' } : null;
  cands.sort((a, b) => bandFit(b.P) - bandFit(a.P));
  return { id: cands[0].p.id, why: 'model', p: cands[0].P };
}
/** 복습 순서: 예상 정답률이 낮은 문항부터(같으면 원래 순서) */
export function reviewOrder(items, pairId) {
  const pair = PAIRS.get(pairId);
  if (!learnerEnabled() || !pair) return items;
  const { l } = fitFromLog();
  return items.map((it, i) => ({ it, i, P: predict(l, keysFor(pair, it.play ?? it.answer), 1 / Math.max(2, it.options.length)) }))
    .sort((a, b) => a.P - b.P || a.i - b.i).map((x) => x.it);
}

/** 오늘 탭·완료 화면·알림이 쓰는 '다음 짝': 연습 탭 사다리(curriculum.js ladderOf)와 같은 답.
 *  사다리 모듈을 쓸 수 없으면(시험 등) 모델 추천 그대로. curriculum.js 는 이 파일을 가져오므로 부를 때만 읽는다 */
let ladderFn = null;
export function useLadder(fn) { ladderFn = fn; }
function nextPair(opts = {}) {
  if (ladderFn) { try { const lad = ladderFn(opts); if (lad?.pair) return { id: lad.pair.id, why: lad.pairWhy || 'model' }; } catch { /* 모델 추천으로 */ } }
  return recommend(opts);
}
const hrefOf = (id) => { const p = PAIRS.get(id); return p ? `#/practice/listen?unit=${p.unit}&pair=${p.id}` : '#/practice/listen'; };
/** 오늘 화면 '연습 시작' 단추가 갈 곳: 추천 짝이 있으면 그 짝, 없으면 예전 길 */
export function startHref() {
  const r = nextPair();
  return r ? hrefOf(r.id) : '#/practice/listen';
}

/** 오늘 화면에 보일 짝: 고도 경로의 짝 → 추천 짝(없으면 null). card 는 고도 경로의 안내 글 */
export function todayPair(opts = {}) {
  const sev = severeStep(opts);
  if (sev) return { pair: sev.pair, card: sev.card ?? null, why: 'severe' };
  const r = nextPair(opts);
  const pair = r ? PAIRS.get(r.id) : null;
  return pair ? { pair, card: null, why: r.why } : null;
}
/** 이 짝을 '익숙해요'로 칠 만큼 풀었는지(고도 경로와 같은 규칙: 첫 시도 8답 85% 이상) */
export function pairDone(id, events = readEvents()) {
  const { answers, acc } = SEVERE?.familiar ?? { answers: 8, acc: 0.85 };
  const xs = firstTries(events, new Set([id])).slice(-answers);
  return xs.length >= answers && xs.filter((e) => e.ok).length / xs.length >= acc;
}
