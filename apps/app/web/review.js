// 자동 리뷰 요청 실행부 (작업 NOTI) — 조건은 review-plan.js(순수). 안드로이드는 구글 플레이 인앱 리뷰, 웹은 작은 카드(문의 폼).
import { decide } from './review-plan.js';
import { review as nativeReview, isNativeApp } from './native/native.js';
import { isExhibit } from './exhibit.js';

const KEY = 'liplab.rv.v1';
const LEARN = 'liplab.r5.learn.v1';
let mem = null;
function load() {
  if (mem) return mem;
  try { const raw = JSON.parse(localStorage.getItem(KEY) || 'null'); if (raw && raw.v === 1) { mem = { firstRun: 0, lastError: 0, shown: [], ...raw }; return mem; } } catch { /* 저장소 막힘 */ }
  mem = { v: 1, firstRun: 0, lastError: 0, shown: [] };
  return mem;
}
function save() { try { localStorage.setItem(KEY, JSON.stringify(mem)); } catch { /* 못 적어도 계속 */ } }
function learnRaw() {
  try { const r = JSON.parse(localStorage.getItem(LEARN) || 'null'); if (r && Array.isArray(r.events)) return { events: r.events, sessions: r.sessions || [] }; } catch { /* 처음 */ }
  return { events: [], sessions: [] };
}

/** 앱을 처음 연 때를 적고, 처리 못 한 오류가 나면 그 시각을 적는다(최근 오류가 있으면 리뷰를 묻지 않는다) */
export function initReview() {
  if (typeof window === 'undefined') return;
  const st = load();
  if (!st.firstRun) { st.firstRun = Date.now(); save(); }
  window.addEventListener('error', noteError);
  window.addEventListener('unhandledrejection', noteError);
}
export function noteError() { const st = load(); st.lastError = Date.now(); save(); }

export const reviewKind = () => (isNativeApp() ? 'native' : 'web');
export const reviewState = () => JSON.parse(JSON.stringify(load()));

/** 방금 마친 회차({count, wrong})로 지금 물어도 되는지 */
export function canAsk(finished, now = Date.now()) {
  if (isExhibit()) return { ok: false, reason: 'exhibit' };
  const { events, sessions } = learnRaw();
  return decide({ now, events, sessions, finished, state: load() });
}
export function markShown(now = Date.now()) { const st = load(); st.shown = [...st.shown, now].slice(-5); save(); }

/** 안드로이드: 구글 인앱 리뷰 창 요청(뜰지는 구글이 정한다). 요청했으면 횟수에 센다 */
export async function requestNative() {
  if (!nativeReview.available()) return { ok: false, reason: 'unsupported' };
  const r = await nativeReview.request();
  if (r.ok) markShown();
  return r;
}
/** 개발용: 조건과 상관없이 바로 요청(앱) 또는 카드(웹)를 띄워 보기 */
export async function devNow() { return reviewKind() === 'native' ? requestNative() : { ok: true, card: true }; }
if (typeof window !== 'undefined') window.LiplabReview = { canAsk, reviewState, devNow, requestNative };
