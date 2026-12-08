import type { ReactNode } from 'react';
import { LazyMotion, MotionConfig } from 'motion/react';
import { useSettings } from '../../state/settings';

// Every component imports `m as motion` (a guard test keeps it so): the full `motion` component carries all
// animation code in the entry chunk. The features (layout and drag included) load as their own chunk right after
// the first paint; until then components sit at their initial state.
const loadFeatures = () => import('../../lib/motionFeatures').then((r) => r.default);

/**
 * For the lead to wrap the router in App.tsx: makes the in-app 움직임 적게 setting reach every
 * motion/react animation (useReducedMotion alone only sees the OS setting). CSS motion is already
 * covered by data-motion="reduced" in base.css.
 */
export function AppMotionConfig({ children }: { children: ReactNode }) {
  const reduced = useSettings((s) => s.motion === 'reduced');
  return (
    <LazyMotion features={loadFeatures}>
      <MotionConfig reducedMotion={reduced ? 'always' : 'user'}>{children}</MotionConfig>
    </LazyMotion>
  );
}
