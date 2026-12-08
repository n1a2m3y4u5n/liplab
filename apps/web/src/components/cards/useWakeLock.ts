import { useEffect, useState } from 'react';

type WakeSentinel = { released: boolean; release: () => Promise<void>; addEventListener: (t: 'release', f: () => void) => void };
type WakeNav = Navigator & { wakeLock?: { request: (t: 'screen') => Promise<WakeSentinel> } };

export type WakeState = 'on' | 'off' | 'unsupported';

/** Keep the screen awake while a card is shown. Re-acquires after the tab comes back (the browser drops it). */
export function useWakeLock(active: boolean): WakeState {
  const supported = typeof navigator !== 'undefined' && 'wakeLock' in navigator;
  const [state, setState] = useState<WakeState>(supported ? 'off' : 'unsupported');
  useEffect(() => {
    if (!active || !supported) return;
    let sentinel: WakeSentinel | null = null;
    let alive = true;
    const acquire = async () => {
      try {
        sentinel = await (navigator as WakeNav).wakeLock!.request('screen');
        if (!alive) { sentinel.release(); return; }
        setState('on');
        sentinel.addEventListener('release', () => alive && setState('off'));
      } catch {
        setState('off');
      }
    };
    const onVis = () => { if (document.visibilityState === 'visible' && (!sentinel || sentinel.released)) acquire(); };
    acquire();
    document.addEventListener('visibilitychange', onVis);
    return () => {
      alive = false;
      document.removeEventListener('visibilitychange', onVis);
      sentinel?.release().catch(() => {});
    };
  }, [active, supported]);
  return state;
}
