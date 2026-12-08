import { useReducedMotion } from 'motion/react';
import { useSettings } from '../../state/settings';

/** True when motion should be calm: OS "reduce motion" OR the in-app 움직임 적게 setting. */
export function useCalm(): boolean {
  const os = useReducedMotion();
  const app = useSettings((s) => s.motion === 'reduced');
  return !!os || app;
}

export const EASE_OUT = [0.22, 1, 0.36, 1] as const;
export const PRESS = { type: 'spring', stiffness: 520, damping: 38 } as const;

/** Staggered entrance used across cards/me screens (same curve as Home). */
export const enter = (i: number, calm = false) =>
  calm
    ? { initial: { opacity: 0 }, animate: { opacity: 1 }, transition: { duration: 0.2 } }
    : { initial: { opacity: 0, y: 10 }, animate: { opacity: 1, y: 0 }, transition: { delay: 0.04 * i, duration: 0.5, ease: EASE_OUT } };
