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
const keysFor = (pair, play) => ['g', `f:${stepOfPair(pair)}`, `p:${pair.id}`, `i:${play}`];

function readEvents() {
  try {
    const raw = JSON.parse(localStorage.getItem('liplab.learn.v1') || 'null');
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

/**
 * 다음에 하면 좋을 짝. 사용자가 고른 짝(pin) → 모델 추천(예상 정답률이 목표 78% 띠에 가장 가까운 짝, 기록이 5답 미만이면 쉬운 단계부터)
 * → 끄면 null(화면은 예전 방식). exclude: 이미 충분히 익숙한 짝(최근 8답 정답률 85% 이상).
 */
export function recommend({ events = readEvents() } = {}) {
  const pin = pinnedPair();
  if (pin) return { id: pin, why: 'pin' };
  if (!learnerEnabled()) return null;
  const { l, n } = fitFromLog(events);
  const ready = STAGES.pairs.filter((p) => p.ready);
  if (n < 5) { const first = ready.find((p) => p.unit === 'L2') || ready[0]; return first ? { id: first.id, why: 'start' } : null; }
  const recent = new Map();
  for (const e of events.filter((x) => x.pid)) { const a = recent.get(e.pid) || []; a.push(e.ok ? 1 : 0); recent.set(e.pid, a.slice(-8)); }
  const familiar = (id) => { const a = recent.get(id) || []; return a.length >= 8 && a.reduce((x, y) => x + y, 0) / a.length >= 0.85; };
  const cands = ready.filter((p) => !familiar(p.id)).map((p) => ({ p, P: pairP(l, p) })).filter((x) => Number.isFinite(x.P));
  if (!cands.length) return null;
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

const hrefOf = (id) => { const p = PAIRS.get(id); return p ? `#/practice/listen?unit=${p.unit}&pair=${p.id}` : '#/practice/listen'; };
/** 오늘 화면 '연습 시작' 단추가 갈 곳: 추천 짝이 있으면 그 짝, 없으면 예전 길 */
export function startHref() {
  const r = learnerEnabled() ? recommend() : pinnedPair() ? { id: pinnedPair() } : null;
  return r ? hrefOf(r.id) : '#/practice/listen';
}
