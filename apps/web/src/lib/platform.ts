/**
 * Platform adapter: the only place that knows whether we run in a browser or inside the Capacitor shell.
 * Screens call these functions, never Capacitor plugins or browser-only APIs directly (05-architecture §9).
 * Native plugins are imported lazily so the web bundle doesn't carry them.
 */
import { Capacitor } from '@capacitor/core';

export const isNative = Capacitor.isNativePlatform();
export const platform = Capacitor.getPlatform() as 'web' | 'ios' | 'android';

/** API base: same-origin `/api` on the web (dev proxy / reverse proxy); absolute URL only via env for native builds. */
export const API_BASE: string = (import.meta.env.VITE_API_BASE as string | undefined) ?? '/api';

export type HapticKind = 'tap' | 'success' | 'retry';

function hapticsOff() {
  return typeof document !== 'undefined' && document.documentElement.dataset.haptics === 'off';
}

/** A tiny physical cue paired with every visual sound/answer event. Silent no-op when unsupported or turned off. */
export function haptic(kind: HapticKind): void {
  if (hapticsOff()) return;
  if (isNative) {
    void import('@capacitor/haptics').then(({ Haptics, ImpactStyle, NotificationType }) => {
      if (kind === 'tap') return Haptics.impact({ style: ImpactStyle.Light });
      if (kind === 'success') return Haptics.notification({ type: NotificationType.Success });
      return Haptics.impact({ style: ImpactStyle.Medium });
    }).catch(() => undefined);
    return;
  }
  const nav = navigator as Navigator & { vibrate?: (p: number | number[]) => boolean };
  nav.vibrate?.(kind === 'success' ? [12, 40, 18] : kind === 'retry' ? [30] : 8);
}

type Sentinel = { release: () => Promise<void> };
type WakeNav = Navigator & { wakeLock?: { request: (t: 'screen') => Promise<Sentinel> } };

/**
 * Keep the screen on (card show mode, long listening). Returns a release function.
 * Native: KeepAwake plugin. Web: Screen Wake Lock API when available; otherwise resolves to a no-op.
 */
export async function keepAwake(): Promise<() => Promise<void>> {
  if (isNative) {
    try {
      const { KeepAwake } = await import('@capacitor-community/keep-awake');
      await KeepAwake.keepAwake();
      return () => KeepAwake.allowSleep();
    } catch {
      return async () => undefined;
    }
  }
  const nav = navigator as WakeNav;
  if (!nav.wakeLock) return async () => undefined;
  try {
    const s = await nav.wakeLock.request('screen');
    return () => s.release();
  } catch {
    return async () => undefined;
  }
}

export const canKeepAwake = isNative || (typeof navigator !== 'undefined' && 'wakeLock' in navigator);
