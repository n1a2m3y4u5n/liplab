import { useMemo } from 'react';
import { m as motion, type Transition } from 'motion/react';
import { useCalm } from './ui/useCalm';
import { arcPath } from '../lib/shape';

export type DokaState = 'idle' | 'listening' | 'watching' | 'correct' | 'retry' | 'resting' | 'cheer';
export type Band = 'low' | 'mid' | 'high';

type Props = {
  state?: DokaState;
  size?: number;
  /** colour of the sound arcs while listening: the frequency band of what is playing */
  band?: Band;
  title?: string;
  className?: string;
};

const BAND_VAR: Record<Band, string> = { low: 'var(--coral)', mid: 'var(--saffron)', high: 'var(--iris)' };

/**
 * DOKA v3 (2026-12-09, '말랑 모찌'): a soft, bottom-heavy mochi rendered in 3D (three.js, matte soft-touch material,
 * studio light). The renders live in public/doka/*.webp, one per expression, all framed in the same square so a state
 * change never jumps; the render source is _tools/design-v3/doka3d-variants/v1. The motion here is the body's: a hop on
 * a right answer, a tilt on a miss; sound arcs show while DOKA listens. Nothing loops at rest (calm screens, and the
 * smoke test waits for every animation to finish).
 */
const FILE: Record<DokaState, string> = {
  idle: 'idle',
  listening: 'listening',
  watching: 'watching',
  correct: 'happy',
  retry: 'oops',
  resting: 'resting',
  cheer: 'cheer',
};
const src = (f: string) => `/doka/${f}.webp`;

// warm every expression once, so the first switch (listening → happy) shows no empty frame
let warmed = false;
function warm() {
  if (warmed || typeof Image === 'undefined') return;
  warmed = true;
  for (const f of [...Object.values(FILE), 'front-idle']) {
    const im = new Image();
    im.decoding = 'async';
    im.src = src(f);
  }
}

const bodySpring: Transition = { type: 'spring', stiffness: 260, damping: 18 };

export function Doka({ state = 'idle', size = 96, band = 'high', title, className }: Props) {
  const reduce = useCalm();
  warm();
  // the three-quarter pose reads poorly when small: idle turns to face the viewer at 64px and below
  const file = state === 'idle' && size <= 64 ? 'front-idle' : FILE[state];
  const arcs = useMemo(() => [84, 98, 112].map((r, i) => ({ d: arcPath(100, 112, r, -48 + i * 2, -6 - i * 2), i })), []);

  const pose = {
    idle: { rotate: 0, y: 0, scaleY: 1 },
    listening: { rotate: 3, y: 0, scaleY: 1 },
    watching: { rotate: -2, y: 0, scaleY: 1 },
    correct: { rotate: 0, y: [0, -0.12 * size, 0], scaleY: [1, 1.04, 0.97, 1] },
    retry: { rotate: -3, y: 0, scaleY: 1 },
    resting: { rotate: 0, y: 0, scaleY: 1 },
    cheer: { rotate: [0, -4, 4, 0], y: [0, -0.06 * size, 0], scaleY: 1 },
  }[state];
  const transition: Transition =
    state === 'correct' || state === 'cheer' ? { duration: 0.55, ease: [0.22, 1, 0.36, 1] }
    : bodySpring;

  return (
    <span
      className={className}
      role={title ? 'img' : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
      style={{ position: 'relative', display: 'inline-block', width: size, height: size, flex: 'none' }}
    >
      {/* sound arcs beside the head: DOKA sees sound */}
      <svg viewBox="0 0 200 200" width="100%" height="100%" style={{ position: 'absolute', inset: 0, overflow: 'visible' }} aria-hidden>
        {arcs.map(({ d, i }) => (
          <motion.path
            key={i}
            d={d}
            fill="none"
            stroke={BAND_VAR[band]}
            strokeWidth={7}
            strokeLinecap="round"
            initial={false}
            animate={
              state === 'listening'
                ? reduce
                  ? { opacity: 0.9 - i * 0.25, pathLength: 1 }
                  : { opacity: [0, 0.95 - i * 0.22, 0], pathLength: 1 }
                : { opacity: 0, pathLength: 0.4 }
            }
            transition={state === 'listening' && !reduce ? { duration: 1.4, repeat: Infinity, delay: i * 0.18, ease: 'easeOut' } : { duration: 0.2 }}
          />
        ))}
      </svg>
      <motion.img
        key={file}
        src={src(file)}
        alt=""
        width={size}
        height={size}
        draggable={false}
        decoding="async"
        style={{ position: 'relative', display: 'block', width: '100%', height: '100%', originX: 0.5, originY: 0.92, userSelect: 'none' }}
        initial={reduce ? false : { opacity: 0.6 }}
        animate={reduce ? { opacity: 1, rotate: pose.rotate as number | number[] } : { opacity: 1, ...pose }}
        transition={{ ...transition, opacity: { duration: 0.12 } }}
      />
    </span>
  );
}
