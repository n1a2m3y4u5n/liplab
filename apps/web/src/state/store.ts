import { useSyncExternalStore } from 'react';

/**
 * Tiny persisted store (localStorage) until the API exists. Same shape the API will return.
 * `persist`: only these keys are read from and written to storage; the rest lives in memory for this tab only
 * (e.g. a link code the server shows once).
 */
export function createStore<T extends object>(key: string, initial: T, opts: { persist?: readonly (keyof T)[] } = {}) {
  const pick = (s: Partial<T>): Partial<T> =>
    opts.persist ? (Object.fromEntries(opts.persist.filter((k) => k in s).map((k) => [k, s[k]])) as Partial<T>) : s;
  let state: T = initial;
  try {
    const raw = localStorage.getItem(key);
    if (raw) state = { ...initial, ...pick(JSON.parse(raw)) };
  } catch {
    /* private mode etc. */
  }
  const subs = new Set<() => void>();
  const get = () => state;
  const set = (patch: Partial<T> | ((s: T) => Partial<T>)) => {
    const p = typeof patch === 'function' ? patch(state) : patch;
    state = { ...state, ...p };
    try {
      localStorage.setItem(key, JSON.stringify(pick(state)));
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
