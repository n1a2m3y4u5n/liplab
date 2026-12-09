import { createStore } from './store';

/**
 * 말하기 단원의 판정 기록(이 기기에만, 녹음은 남기지 않는다). 학습과학 3차 채점: 말하기 진도가 '열어 보기'만으로
 * 오르면 숫자를 믿지 않게 된다. 그래서 단원마다 '알맞게 해낸 날'만 적는다. 다른 날 두 번이면 '익숙해요'.
 * 키는 단원 id('S1'…'S5', 'mirror'). 값은 해낸 시각들(오래된 것부터).
 */
type SpeakDone = { at: Record<string, number[]> };
export const speakDoneStore = createStore<SpeakDone>('liplab.speakDone.v1', { at: {} });
export const useSpeakDone = () => speakDoneStore.use((s) => s.at);

/** 판정이 '알맞게'일 때 부른다(같은 날 여러 번은 한 번으로 센다) */
export function markSpeakPass(unit: string, at = Date.now()) {
  const day = new Date(at).toDateString();
  const prev = speakDoneStore.get().at[unit] ?? [];
  if (prev.some((t) => new Date(t).toDateString() === day)) return;
  speakDoneStore.set((s) => ({ at: { ...s.at, [unit]: [...prev, at].slice(-10) } }));
}

/** 서로 다른 날 해낸 횟수 */
export const passDays = (done: Record<string, number[]>, unit: string) => (done[unit] ?? []).length;
/** 다른 날 두 번 해내면 익숙해요 */
export const SPEAK_FAMILIAR_DAYS = 2;
