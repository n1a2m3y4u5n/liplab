import type { ReactNode } from 'react';
import { MotionConfig } from 'motion/react';
import { useSettings } from '../../state/settings';

/**
 * For the lead to wrap the router in App.tsx: makes the in-app 움직임 적게 setting reach every
 * motion/react animation (useReducedMotion alone only sees the OS setting). CSS motion is already
 * covered by data-motion="reduced" in base.css.
 */
export function AppMotionConfig({ children }: { children: ReactNode }) {
  const reduced = useSettings((s) => s.motion === 'reduced');
  return <MotionConfig reducedMotion={reduced ? 'always' : 'user'}>{children}</MotionConfig>;
}
