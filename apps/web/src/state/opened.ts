import { createStore } from './store';

/**
 * 열어 본 수업(결정 0018). 말하기와 상황 대화는 녹음·답을 남기지 않아서 진도 기록이 없다. 그래서 어떤 수업을
 * 한 번이라도 열어 봤는지만 이 기기에 적어 학습 탭에서 '해 봤어요'로 보인다. 키는 'speak:S1', 'talk:hospital'.
 */
type Opened = { at: Record<string, number> };
export const openedStore = createStore<Opened>('liplab.opened.v1', { at: {} });
export const useOpened = () => openedStore.use((s) => s.at);
export function markOpened(key: string, at = Date.now()) {
  if (openedStore.get().at[key]) return;
  openedStore.set((s) => ({ at: { ...s.at, [key]: at } }));
}
