import { useSyncExternalStore } from 'react';

/** Tiny persisted store (localStorage) until the API exists. Same shape the API will return. */
export function createStore<T extends object>(key: string, initial: T) {
  let state: T = initial;
  try {
    const raw = localStorage.getItem(key);
    if (raw) state = { ...initial, ...JSON.parse(raw) };
  } catch {
    /* private mode etc. */
  }
  const subs = new Set<() => void>();
  const get = () => state;
  const set = (patch: Partial<T> | ((s: T) => Partial<T>)) => {
    const p = typeof patch === 'function' ? patch(state) : patch;
    state = { ...state, ...p };
    try {
      localStorage.setItem(key, JSON.stringify(state));
    } catch {
      /* ignore */
    }
    subs.forEach((f) => f());
  };
  const subscribe = (f: () => void) => {
    subs.add(f);
    return () => {
      subs.delete(f);
    };
  };
  const use = <S,>(sel: (s: T) => S): S => useSyncExternalStore(subscribe, () => sel(state), () => sel(initial));
  return { get, set, subscribe, use };
}
