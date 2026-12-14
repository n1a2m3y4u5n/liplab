// 피드백이 이 기기에 적어 두는 것: 마친 연습 횟수, 마지막으로 묻은 날, 본 답변 표시. 글 내용은 적지 않는다.
import { dayKey } from './feedback-plan.js';

const KEY = 'liplab.fb.v1';
let mem = null;
const load = () => {
  if (mem) return mem;
  try { const r = JSON.parse(localStorage.getItem(KEY) || 'null'); if (r && r.v === 1) { mem = { done: 0, lastAsked: '', lastToken: 0, seen: {}, ...r }; return mem; } } catch { /* 저장소 막힘 */ }
  mem = { v: 1, done: 0, lastAsked: '', lastToken: 0, seen: {} };
  return mem;
};
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(mem)); } catch { /* 못 적어도 계속 */ } };

/** 연습을 마친 화면을 한 번 보였다고 세고, 이번까지의 횟수를 돌려준다. token(회차 시각)이 같으면 다시 세지 않는다 */
export function countDone(token) {
  const st = load();
  if (token && st.lastToken !== token) { st.done += 1; st.lastToken = token; save(); }
  return st.done;
}
export const lastAsked = () => load().lastAsked;
export function markAsked(now = Date.now()) { const st = load(); st.lastAsked = dayKey(now); save(); }

/** 내 문의: 답이 왔는데 아직 열어 보지 않은 것이 있는지 (id → 본 때의 updatedAt) */
export const hasNewAnswer = (tickets = []) => { const seen = load().seen; return tickets.some((t) => t.status === 'answered' && seen[t.id] !== t.updatedAt); };
export function markAnswersSeen(tickets = []) {
  const st = load();
  tickets.forEach((t) => { if (t.status === 'answered') st.seen[t.id] = t.updatedAt; });
  save();
}
