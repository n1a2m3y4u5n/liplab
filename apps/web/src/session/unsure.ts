import type { SessionLog, Voice } from '../state/practice';

/**
 * '모르겠어요'(02-learning-design §4.4 '틀림/모르겠어요'): 소리를 듣고도 고르지 못했다는 답. 오답과 다르다.
 * - 헷갈린 짝이 아니다: 고른 소리가 없으니 짝 복습(FSRS)·'헷갈린 짝' 줄에 들어가지 않는다.
 * - 연습 기록(trials)에는 넣지 않는다. 서버 기록은 '고른 답이 보기 중 하나'여야 받는다(sync checkSession). 그래서
 *   세션 기록 곁에 이 기기에만 남는 목록으로 둔다(learnerId처럼 toWire가 보내지 않는다).
 * - 셈에는 넣는다(언어재활사 3차 채점 1번: 빠지면 확실할 때만 골라도 '익숙해요'가 붙고, 마침과 기록의 %가 달랐다).
 *   - 익숙해짐(state/practice `attemptsOf`): 첫 시도 하나로, 값은 보기 수 분의 1(찍었을 때의 기댓값). 8번 셈에도 든다.
 *   - 문항 수(state/practice `summarizeBy`): 분모에 든다. 마침·기록·나가 같은 숫자를 쓴다.
 *   - 잡음 추적(session/plan `snrTrack`, 연습 중 Session `choose`): 못 맞힘으로 넣어 다음 문항을 조금 쉽게 한다.
 * - 다음 문항 설계에 쓴다: 그 자리에서 소리만 다시 듣기를 2~3문항 뒤에 넣고, 학습자 모델(listen/learner coreObs)은
 *   이 답을 오답의 절반 무게로 읽어 그 문항을 조금 어렵게 본다(UNSURE_WEIGHT).
 */
/** `snr`: 그 문항을 들려준 잡음 크기(조용할 때는 없음), 연습 기록(trial)과 같다 */
export type UnsureLog = { at: number; answer: string; options: string[]; voice: Voice; contrast: string; snr?: number };
/**
 * 이 기기에만 남는 세션 곁 기록. `pausedAt`: 연습 중 '잠깐 쉬어 갈까요?'(session/pause)를 보고도 이어 한 때. 그 뒤의
 * 오답은 지친 탓일 수 있어 학습자 모델이 절반 무게로 읽는다(학습과학 3차 채점 8번, '모르겠어요'와 같은 방식).
 */
export type WithUnsure = SessionLog & { unsure?: UnsureLog[]; pausedAt?: number };

/** 한 연습의 '모르겠어요' 답(이 기기에만 있다, 서버에서 되살린 기록에는 없다) */
export const unsureOf = (s: SessionLog): UnsureLog[] => {
  const u = (s as WithUnsure).unsure;
  return Array.isArray(u) ? u.filter((x) => x && typeof x.answer === 'string' && Array.isArray(x.options)) : [];
};

/** 쉬어 가기 신호를 보고 이어 한 때(없으면 null) */
export const pausedAtOf = (s: SessionLog): number | null => {
  const p = (s as WithUnsure).pausedAt;
  return typeof p === 'number' && Number.isFinite(p) ? p : null;
};
