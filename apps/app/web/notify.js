// 똑똑한 연습 알림 실행부 (작업 NOTI) — 계산은 notify-plan.js(순수), 여기는 저장소·권한·예약·누르면 이동.
// - 켜기/끄기는 스위치 하나. 켜면 OS 권한을 묻는다(안드로이드 13+ POST_NOTIFICATIONS). 거절되면 '설정에서 켤 수 있어요'.
// - 앱(안드로이드): Local Notifications 로 '다음 1건 + 오랜만 복귀(3·7·14일째)'만 예약하고, 앱을 열거나 연습할 때마다 다시 계산한다.
// - 웹: 지원하는 브라우저에서 탭이 열려 있는 동안만 보낼 수 있다(닫혀 있으면 못 보냄 → 설정에 '앱에서 잘 와요').
// - 서버가 필요 없다. 연습 기록은 이 기기의 learn-store 저장소(liplab.r5.learn.v1)에서 읽는다.
import { plan, reconcile, ID_BASE, DAY, POOL } from './notify-plan.js';
import { notifications, isNativeApp } from './native/native.js';
import { eyesFirst, todayPair, severeStep, startHref } from './learner.js';
import { LISTEN_STEPS } from './data.js';
import { applyLearning } from './learn-store.js';
import { isExhibit } from './exhibit.js';

const KEY = 'liplab.noti.v1';
const LEARN = 'liplab.r5.learn.v1';
const IDS = [ID_BASE, ID_BASE + 1, ID_BASE + 2, ID_BASE + 3];
const KIND_OF = new Map(POOL.map((m) => [m.id, m.kind]));

/* ───────── 저장 ───────── */
const blank = () => ({ v: 1, on: false, planned: [], history: [], ask: null, stepSeen: '', pendingStep: '' });
let mem = null;
function load() {
  if (mem) return mem;
  try { const raw = JSON.parse(localStorage.getItem(KEY) || 'null'); if (raw && raw.v === 1) { mem = { ...blank(), ...raw }; return mem; } } catch { /* 저장소 막힘 */ }
  mem = blank();
  return mem;
}
function save() { try { localStorage.setItem(KEY, JSON.stringify(mem)); } catch { /* 못 적어도 계속 */ } }

function learnRaw() {
  try { const r = JSON.parse(localStorage.getItem(LEARN) || 'null'); if (r && Array.isArray(r.events)) return { events: r.events, sessions: r.sessions || [] }; } catch { /* 처음 */ }
  return { events: [], sessions: [] };
}

/* ───────── 지원·권한 ───────── */
export const supportKind = () => (isNativeApp() ? 'native' : (typeof Notification !== 'undefined' ? 'web' : 'none'));
/** 'granted' | 'denied' | 'prompt' | 'unsupported' */
export async function permission() {
  const k = supportKind();
  if (k === 'native') return notifications.permission();
  if (k === 'web') return Notification.permission === 'default' ? 'prompt' : Notification.permission;
  return 'unsupported';
}
async function requestPermission() {
  const k = supportKind();
  if (k === 'native') return notifications.request();
  if (k === 'web') { try { const p = await Notification.requestPermission(); return p === 'default' ? 'prompt' : p; } catch { return 'prompt'; } }
  return 'unsupported';
}
/** 스위치 모양: 켜 놨고 OS 권한도 있을 때만 켜짐 */
export async function status() {
  const perm = await permission();
  const st = load();
  return { on: st.on && perm === 'granted', wanted: st.on, perm, kind: supportKind() };
}

/* ───────── 계산 재료 ───────── */
const nameOf = (s) => String(s ?? '').trim();
/** 어제·오늘 사이에 틀린 낱말 짝(복습에서 다시 맞힌 것은 뺀다). 없으면 '' */
function recentMiss(events, now) {
  const fixed = new Map();
  for (const e of events) if (e.kind === 'review' && e.ok) fixed.set(e.item, e.t);
  for (let i = events.length - 1; i >= 0; i--) {
    const e = events[i];
    if (now - e.t > 2 * DAY) break;
    if ((e.kind !== 'listen' && e.kind !== 'review') || e.ok || !e.chosen || !e.item) continue;
    if (!/^[가-힣]{1,4}$/.test(e.item) || !/^[가-힣]{1,4}$/.test(e.chosen)) continue;
    if ((fixed.get(e.item) ?? 0) > e.t) continue;
    return `${nameOf(e.item)}·${nameOf(e.chosen)}`;
  }
  return '';
}
function currentStepTitle() {
  try { applyLearning(); } catch { /* 계산이 틀려도 알림은 계속 */ }
  return LISTEN_STEPS.find((s) => s.state === 'now')?.title || '';
}
function contextOf(st, events, now) {
  const step = currentStepTitle();
  if (step) {
    if (!st.stepSeen) st.stepSeen = step;
    else if (st.stepSeen !== step) { st.pendingStep = step; st.stepSeen = step; }
  }
  let eyes = false; let severe = false; let severeLink;
  try { eyes = eyesFirst(); const sev = severeStep(); severe = !!sev; if (sev) severeLink = startHref(); } catch { /* 학습자 모델이 없으면 일반 문구 */ }
  return { reviewPair: recentMiss(events, now), reviewLink: '#/practice/review?go=1', step: st.pendingStep || '', eyes, severe, severeLink };
}

/* ───────── 예약 ───────── */
let busy = Promise.resolve();
/** 지난 예약을 기록으로 옮기고 다음 알림을 다시 계산해 예약한다. 켜져 있지 않으면 예약을 지운다. 돌려주는 값: 예약한 목록 */
export function recalc({ now = Date.now() } = {}) {
  busy = busy.then(() => recalcNow(now)).catch(() => []);
  return busy;
}
async function recalcNow(now) {
  const st = load();
  if (isExhibit() || !st.on || (await permission()) !== 'granted') {
    if (supportKind() === 'native') await notifications.cancelAll(IDS);
    st.planned = []; save();
    return [];
  }
  Object.assign(st, reconcile(st, now));
  // 보낸 알림 중 '새 단계'가 있었으면 다음엔 같은 소식을 되풀이하지 않는다
  if (st.pendingStep && st.history.some((h) => KIND_OF.get(h.key) === 'step' && h.at > (st.stepAskedAt || 0))) { st.pendingStep = ''; st.stepAskedAt = now; }
  const { events, sessions } = learnRaw();
  const items = plan({ now, events, sessions, history: st.history, context: contextOf(st, events, now) });
  st.planned = items.map(({ id, at, key, kind, title, body, link }) => ({ id, at, key, kind, title, body, link }));
  save();
  if (supportKind() === 'native') await notifications.schedule(st.planned);
  return st.planned;
}

/** 알림을 눌러 앱이 열렸을 때: 그 알림을 '본 것'으로 적고 연결된 화면으로 간다 */
export function handleTap(extra = {}) {
  const st = load();
  const p = st.planned.find((x) => x.key === extra.key) || { at: extra.at, key: extra.key };
  if (p.at) {
    st.planned = st.planned.filter((x) => x !== p);
    st.history = [...st.history, { at: p.at, key: p.key, opened: true }].slice(-30);
    save();
  }
  if (extra.link && /^#\//.test(extra.link)) { try { location.hash = extra.link; } catch { /* 무시 */ } }
  recalc();
}

/* ───────── 켜기·끄기 ───────── */
/** 스위치를 켤 때. {ok, reason: 'denied'|'unsupported'|'prompt'} */
export async function enable() {
  const perm = await requestPermission();
  if (perm !== 'granted') return { ok: false, reason: perm };
  const st = load(); st.on = true; save();
  await recalc();
  return { ok: true };
}
export async function disable() {
  const st = load(); st.on = false; st.planned = []; save();
  if (supportKind() === 'native') await notifications.cancelAll(IDS);
  return { ok: true };
}
export const openOsSettings = () => notifications.openSettings();

/* ───────── 처음 연습을 마친 직후 한 번 묻는 카드 ───────── */
export const ASK_AGAIN_DAYS = 7;
/** 지금 카드를 보여 줄지: 지원하고, 아직 안 켰고, OS 가 거절한 것이 아니고, 처음이거나 거절한 지 7일이 지났을 때 */
export async function shouldAsk(now = Date.now()) {
  if (isExhibit()) return false;
  const st = load();
  if (st.on) return false;
  const perm = await permission();
  if (perm !== 'prompt') return false;
  return !st.ask || (st.ask.result !== 'granted' && now - st.ask.at >= ASK_AGAIN_DAYS * DAY);
}
export function markAsked(result, now = Date.now()) { const st = load(); st.ask = { at: now, result }; save(); }

/* ───────── 웹: 탭이 열려 있는 동안 ───────── */
let timer = 0;
function webCheck() {
  try {
    const st = load();
    if (!st.on || Notification.permission !== 'granted') return;
    const now = Date.now();
    const due = st.planned.find((p) => p.at <= now && now - p.at < 6 * 3600_000 && !p.shown);
    if (!due) return;
    due.shown = true; save();
    const n = new Notification(due.title, { body: due.body, tag: `liplab-${due.key}` });
    n.onclick = () => { try { window.focus(); handleTap({ key: due.key, at: due.at, link: due.link }); n.close(); } catch { /* 무시 */ } };
  } catch { /* 알림이 안 떠도 앱은 그대로 */ }
}

/* ───────── 시작 ───────── */
export function startNotify() {
  if (typeof window === 'undefined' || timer) return;
  timer = window.setInterval(() => { if (supportKind() === 'web') webCheck(); }, 30000);
  if (supportKind() === 'native') notifications.onTap(handleTap);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') recalc(); });
  window.addEventListener('liplab:practiced', () => { recalc(); });
  window.setTimeout(() => recalc(), 2500);
}

/* ───────── 개발용: 시각을 1분 뒤로 당겨 알림 한 건을 바로 확인 ───────── */
export async function devSoon(minutes = 1) {
  const st = load();
  if (!st.on || (await permission()) !== 'granted') return { ok: false, reason: 'off' };
  await recalc();
  const first = load().planned[0];
  if (!first) return { ok: false, reason: 'none' };
  const item = { ...first, at: Date.now() + minutes * 60_000 };
  st.planned = [item, ...st.planned.slice(1)]; save();
  if (supportKind() === 'native') await notifications.schedule(st.planned);
  return { ok: true, at: item.at, title: item.title, body: item.body, link: item.link };
}
/** 개발용 점검 값 */
export function debugState() { const st = load(); return JSON.parse(JSON.stringify(st)); }
if (typeof window !== 'undefined') window.LiplabNotify = { status, enable, disable, recalc, devSoon, debugState, shouldAsk };
