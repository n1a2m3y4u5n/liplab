import type { Segment } from './plan';

/**
 * 쉬어 가기 신호(학습과학 3차 채점 8번). 청각장애인에게 듣기는 노력이 많이 드는 일이라, 지친 채 계속하면 오답이 쌓이고
 * 학습자 모델이 실력을 낮게 읽는다. 최근 `recent`문항의 첫 시도 정답률이 그 앞 문항들보다 `drop` 넘게 떨어지고,
 * 답하는 시간(가운데 값)도 `slower`배 넘게 길어지면 한 번 묻는다. 가볍게 시작·마무리는 쉬운 문항이라 견주지 않는다.
 * '모르겠어요'는 맞히지 못한 첫 시도로 센다(포기가 잦아지는 것도 지친 신호). 소리만 다시 듣기는 세지 않는다.
 */
export const PAUSE = { recent: 8, minBefore: 8, drop: 0.15, slower: 1.3 } as const;

export type PauseAnswer = { firstTry: boolean; retest: boolean; ms: number; seg: Segment };
export type PauseSignal = { before: number; recent: number; msBefore: number; msRecent: number };

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
};

/** 지친 신호가 보이면 그 숫자를, 아니면 null */
export function pauseSignal(answers: readonly PauseAnswer[]): PauseSignal | null {
  const xs = answers.filter((a) => !a.retest && (a.seg === 'core' || a.seg === 'review'));
  if (xs.length < PAUSE.recent + PAUSE.minBefore) return null;
  const recent = xs.slice(-PAUSE.recent);
  const earlier = xs.slice(0, -PAUSE.recent);
  const rate = (ys: readonly PauseAnswer[]) => ys.filter((a) => a.firstTry).length / ys.length;
  const s: PauseSignal = { before: rate(earlier), recent: rate(recent), msBefore: median(earlier.map((a) => a.ms)), msRecent: median(recent.map((a) => a.ms)) };
  return s.before - s.recent > PAUSE.drop && s.msBefore > 0 && s.msRecent > s.msBefore * PAUSE.slower ? s : null;
}
