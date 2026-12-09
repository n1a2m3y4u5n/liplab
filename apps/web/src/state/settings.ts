import { createStore } from './store';

/** Display & comfort settings, applied as data-* attributes on <html> (tokens react to them). */
export type Settings = {
  /** 예전 저장분 호환용. 다크 모드가 없어서(2026-12-09) 적용하지 않는다. 설정 화면의 고르기 항목은 걷는다. */
  theme: 'system' | 'light' | 'dark';
  textScale: 1 | 1.125 | 1.25 | 1.5;
  motion: 'system' | 'reduced';
  contrast: 'normal' | 'high';
  haptics: boolean;
  bigButtons: boolean;
  /** 간단하게 보기: only what's essential, bigger (data-simple="on"; Home/Session reduce data visuals). */
  simple: boolean;
};

export const settingsStore = createStore<Settings>('liplab.settings.v1', {
  theme: 'system',
  textScale: 1,
  motion: 'system',
  contrast: 'normal',
  haptics: true,
  bigButtons: false,
  simple: false,
});
export const useSettings = settingsStore.use;

export function applySettings(s: Settings) {
  const el = document.documentElement;
  delete el.dataset.theme; // 밝은 화면 하나만(다크 모드 없음)
  if (s.motion === 'reduced') el.dataset.motion = 'reduced';
  else delete el.dataset.motion;
  if (s.contrast === 'high') el.dataset.contrast = 'high';
  else delete el.dataset.contrast;
  el.dataset.haptics = s.haptics ? 'on' : 'off';
  el.style.fontSize = `${s.textScale * 100}%`;
  if (s.bigButtons) el.dataset.big = 'on';
  else delete el.dataset.big;
  if (s.simple) el.dataset.simple = 'on';
  else delete el.dataset.simple;
}

applySettings(settingsStore.get());
settingsStore.subscribe(() => applySettings(settingsStore.get()));
