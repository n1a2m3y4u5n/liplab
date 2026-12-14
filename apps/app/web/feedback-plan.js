// 피드백(의견) 규칙 — 순수 함수 (시험: feedback-plan.test.mjs)
// 문의 = 답이 필요한 1:1, 피드백 = 답 없이 보내는 의견. 베타 동안 피드백을 앞쪽 화면에 둔다.
// 연습 중에는 절대 묻지 않는다. 연습이 끝난 화면(Done)에서만, 첫 3번은 매번, 그다음은 하루 한 번.

/** 베타 동안만 오늘 탭에 의견 칸을 보인다. 정식 출시 때 false 로 바꾼다 */
export const BETA_FEEDBACK = true;
export const FIRST_EVERY_TIME = 3;

export const MOODS = [
  { id: 1, label: '어려웠어요' },
  { id: 2, label: '적당해요' },
  { id: 3, label: '쉬웠어요' },
];
export const MAX_BODY = 1000;

export const REPORT_REASONS = [
  { id: 'sound', label: '소리가 이상해요' },
  { id: 'wrong_answer', label: '정답이 틀린 것 같아요' },
  { id: 'picture', label: '그림이 이상해요' },
  { id: 'other', label: '그 밖에' },
];

/** 기기 시간 기준 날짜 글자('2026-12-14') */
export function dayKey(ms) {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/**
 * 연습을 마친 화면에서 '이번 연습 어땠어요?'를 보일지.
 * doneCount: 이번 것까지 센 마친 연습 횟수(1부터). lastAsked: 마지막으로 보인 날('' 이면 없음)
 */
export function askAfterPractice({ doneCount, lastAsked = '', now }) {
  if (!(doneCount >= 1)) return false;
  if (doneCount <= FIRST_EVERY_TIME) return true;
  return lastAsked !== dayKey(now);
}

/** 문제 하나의 알림용 번호. 같은 문제는 늘 같은 글자가 되게(종류:짝:정답) */
export function questionId(kind, answer, pid = '') {
  return [kind, pid, answer].filter((x) => x !== '' && x != null).join(':').slice(0, 120);
}

/** 글을 서버에 보낼 모양으로 다듬기. 빈 글이면 '' */
export function cleanBody(text) {
  return String(text ?? '').trim().slice(0, MAX_BODY);
}
