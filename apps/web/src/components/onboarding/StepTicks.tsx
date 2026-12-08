import { AnimatePresence, m as motion } from 'motion/react';
import { useCalm } from '../ui/useCalm';
import css from './StepTicks.module.css';

export type Tick = { id: string; group: number };

const EASE = [0.22, 1, 0.36, 1] as const;

/**
 * A ruler of questions: one tick per question, a wider gap between topic groups, the current tick
 * stands tall. Ticks are layout-animated, so a branch that adds or removes a question slides the ruler
 * instead of jumping. The counter digits roll.
 */
export function StepTicks({ ticks, index, label }: { ticks: Tick[]; index: number; label: string }) {
  const reduce = useCalm();
  const n = String(Math.min(index + 1, ticks.length)).padStart(2, '0');
  return (
    <div className={css.wrap}>
      <div
        className={css.ticks}
        role="progressbar"
        aria-label={label}
        aria-valuemin={1}
        aria-valuemax={ticks.length}
        aria-valuenow={index + 1}
        aria-valuetext={`${ticks.length}개 중 ${index + 1}번째 질문`}
      >
        {ticks.map((t, i) => (
          <motion.i
            key={t.id}
            layout={!reduce}
            transition={{ duration: 0.36, ease: EASE }}
            data-s={i < index ? 'done' : i === index ? 'now' : 'next'}
            data-gap={i > 0 && ticks[i - 1].group !== t.group ? '' : undefined}
          >
            {/* layout animation owns the slot's transform; the bar inside owns its own scale */}
            <b />
          </motion.i>
        ))}
      </div>
      <span className={`${css.count} mono`} aria-hidden>
        <span className={css.roll}>
          <AnimatePresence initial={false} mode="popLayout">
            <motion.span
              key={n}
              initial={reduce ? { opacity: 0 } : { y: '70%', opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={reduce ? { opacity: 0 } : { y: '-70%', opacity: 0 }}
              transition={{ duration: 0.28, ease: EASE }}
            >
              {n}
            </motion.span>
          </AnimatePresence>
        </span>
        <i>/</i>
        {String(ticks.length).padStart(2, '0')}
      </span>
    </div>
  );
}
