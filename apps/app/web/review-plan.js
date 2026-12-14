// 자동 리뷰 요청 조건 — 순수 함수 (작업 NOTI, 시험: review-plan.test.mjs)
// 어느 정도 쓴 사용자에게만, 방금 연습을 잘 마친 순간에, 조건을 모두 채웠을 때 한 번.
// 구글 정책: 별점을 유도하거나 '좋았나요?'로 미리 걸러 내지 않는다. 표시 여부는 구글이 정한다(안 뜰 수도 있다).
// 웹은 같은 조건에서 작은 카드('립랩이 도움이 됐나요? 의견 남기기' → 문의 폼)만 보인다. 별점 묻기가 아니다.
import { practiceDays, DAY } from './notify-plan.js';

export const RULE = {
  days: 5, // 서로 다른 날 연습
  sessions: 15, // 연습 회차(마친 것)
  minCount: 5, // '잘 마침'으로 볼 최소 문제 수
  minAccuracy: 0.85, // 방금 회차 정답률
  quietErrorDays: 3, // 최근 오류·실패 없는 기간
  firstRunDays: 3, // 첫 실행 뒤
  gapDays: 90, // 사용자 한 명에게 이만큼 간격
  maxTotal: 3, // 총 횟수
};

/**
 * 지금 요청해도 되는지. 돌려주는 값 {ok, reason} — reason 은 못 하는 첫 이유('days'|'sessions'|'result'|'error'|'new'|'gap'|'max').
 * input: {now, events, sessions, finished:{count, wrong}, state:{firstRun, lastError, shown:[ms]}}
 */
export function decide({ now, events = [], sessions = [], finished, state = {} }) {
  const shown = state.shown || [];
  if (shown.length >= RULE.maxTotal) return { ok: false, reason: 'max' };
  if (shown.length && now - shown[shown.length - 1] < RULE.gapDays * DAY) return { ok: false, reason: 'gap' };
  if (!state.firstRun || now - state.firstRun < RULE.firstRunDays * DAY) return { ok: false, reason: 'new' };
  if (practiceDays(events, sessions).length < RULE.days) return { ok: false, reason: 'days' };
  if (sessions.length < RULE.sessions) return { ok: false, reason: 'sessions' };
  if (!finished || finished.count < RULE.minCount || (finished.count - finished.wrong) / finished.count < RULE.minAccuracy) return { ok: false, reason: 'result' };
  if (state.lastError && now - state.lastError < RULE.quietErrorDays * DAY) return { ok: false, reason: 'error' };
  return { ok: true, reason: '' };
}
