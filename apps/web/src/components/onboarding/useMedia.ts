import { useSyncExternalStore } from 'react';

/** True while the media query matches. Used where hiding with CSS isn't enough (e.g. two SVGs sharing pattern ids). */
export function useMedia(query: string): boolean {
  return useSyncExternalStore(
    (cb) => {
      const mq = window.matchMedia(query);
      mq.addEventListener('change', cb);
      return () => mq.removeEventListener('change', cb);
    },
    () => window.matchMedia(query).matches,
    () => false,
  );
}
