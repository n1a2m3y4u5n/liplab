import { useEffect, useMemo, useState } from 'react';
import { m as motion, type Transition } from 'motion/react';
import { useCalm } from './ui/useCalm';
import { arcPath, squirclePath } from '../lib/shape';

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

// Construction (200 grid): body squircle centre (100,104), a=74, b=68, n=4.2.
// Eyes Ø15 at 30% width apart, 42% down the body, shifted +3 right (quarter-turn look).
const BODY = squirclePath(100, 104, 74, 68, 4.2);
const EYE_Y = 98;
const EYE_L = 80;
const EYE_R = 126;

const bodySpring: Transition = { type: 'spring', stiffness: 260, damping: 18 };

function useBlink(enabled: boolean) {
  const [closed, setClosed] = useState(false);
  useEffect(() => {
    if (!enabled) return;
    let t: number;
    const loop = () => {
      // ~17 blinks/min at rest, jittered (avatar-brand-inventory 4장)
      t = window.setTimeout(() => {
        setClosed(true);
        window.setTimeout(() => setClosed(false), 130);
        loop();
      }, 2200 + Math.random() * 3200);
    };
    loop();
    return () => window.clearTimeout(t);
  }, [enabled]);
  return closed;
}

export function Doka({ state = 'idle', size = 96, band = 'high', title, className }: Props) {
  const reduce = useCalm();
  const blinkClosed = useBlink(!reduce && (state === 'idle' || state === 'listening' || state === 'watching'));
  const arcs = useMemo(
    () => [86, 100, 114].map((r, i) => ({ d: arcPath(100, 104, r, -28 + i * 2, 28 - i * 2), i })),
    [],
  );

  const pose = {
    idle: { rotate: 0, y: 0, scaleY: 1 },
    listening: { rotate: 6, y: 0, scaleY: 1 },
    watching: { rotate: -4, y: 0, scaleY: 1 },
    correct: { rotate: 0, y: [0, -14, 0], scaleY: [1, 1.04, 0.97, 1] },
    retry: { rotate: -9, y: 2, scaleY: 1 },
    resting: { rotate: 0, y: 3, scaleY: 0.985 },
    cheer: { rotate: [0, -4, 4, 0], y: [0, -6, 0], scaleY: 1 },
  }[state];

  const eyesClosed = blinkClosed || state === 'resting';
  const happyEyes = state === 'cheer' || state === 'correct';

  return (
    <svg
      viewBox="0 0 200 200"
      width={size}
      height={size}
      className={className}
      role={title ? 'img' : 'presentation'}
      aria-hidden={title ? undefined : true}
      style={{ overflow: 'visible' }}
    >
      {title && <title>{title}</title>}

      {/* sound arcs: DOKA sees sound */}
      <g aria-hidden>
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
            transition={
              state === 'listening' && !reduce
                ? { duration: 1.4, repeat: Infinity, delay: i * 0.18, ease: 'easeOut' }
                : { duration: 0.2 }
            }
          />
        ))}
      </g>

      <motion.g
        style={{ originX: '100px', originY: '178px' }}
        initial={false}
        animate={reduce ? { rotate: pose.rotate as number | number[] } : pose}
        transition={state === 'correct' || state === 'cheer' ? { duration: 0.55, ease: [0.22, 1, 0.36, 1] } : bodySpring}
      >
        {/* feet */}
        <rect x="68" y="160" width="22" height="18" rx="8" fill="var(--doka-shade)" />
        <rect x="112" y="160" width="22" height="18" rx="8" fill="var(--doka-shade)" />
        {/* body: shade rim + main face, lifted 5px so the bottom edge reads as thickness */}
        <path d={BODY} fill="var(--doka-shade)" />
        <path d={BODY} fill="var(--doka-body)" transform="translate(0 -5)" />
        {/* single highlight */}
        <path d="M50 66c4-10 12-17 22-20" fill="none" stroke="#fff" strokeOpacity="0.38" strokeWidth="7" strokeLinecap="round" />

        {/* eyes */}
        <g fill="var(--doka-ink)">
          {happyEyes ? (
            <g fill="none" stroke="var(--doka-ink)" strokeWidth="5.5" strokeLinecap="round">
              <path d={`M${EYE_L - 8} ${EYE_Y + 2}q8 -10 16 0`} />
              <path d={`M${EYE_R - 8} ${EYE_Y + 2}q8 -10 16 0`} />
            </g>
          ) : eyesClosed ? (
            <g fill="none" stroke="var(--doka-ink)" strokeWidth="5" strokeLinecap="round">
              <path d={`M${EYE_L - 7} ${EYE_Y}q7 6 14 0`} />
              <path d={`M${EYE_R - 7} ${EYE_Y}q7 6 14 0`} />
            </g>
          ) : (
            <motion.g
              initial={false}
              animate={{ x: state === 'listening' ? 4 : state === 'watching' ? -3 : 0, y: state === 'retry' ? 2 : 0 }}
              transition={{ type: 'spring', stiffness: 400, damping: 30 }}
            >
              <circle cx={EYE_L} cy={EYE_Y} r="7.5" />
              <circle cx={EYE_R} cy={EYE_Y} r="7.5" />
              <circle cx={EYE_L + 2.6} cy={EYE_Y - 2.6} r="2.1" fill="#fff" />
              <circle cx={EYE_R + 2.6} cy={EYE_Y - 2.6} r="2.1" fill="#fff" />
            </motion.g>
          )}
        </g>

        {/* mouth layer (separate from body pose) */}
        <g fill="var(--doka-ink)" stroke="var(--doka-ink)" strokeLinecap="round" strokeLinejoin="round">
          {state === 'listening' && <ellipse cx="104" cy="121" rx="5" ry="5.5" stroke="none" />}
          {state === 'watching' && <path d="M96 120h15" fill="none" strokeWidth="5" />}
          {(state === 'idle' || state === 'resting') && <path d="M93 117q10 10 21 0" fill="none" strokeWidth="5.5" />}
          {(state === 'correct' || state === 'cheer') && (
            <path d="M90 114h28q-2 16 -14 16t-14 -16z" strokeWidth="2" />
          )}
          {state === 'retry' && <path d="M94 121q5 -5 10 0t10 0" fill="none" strokeWidth="5" />}
        </g>
      </motion.g>
    </svg>
  );
}
