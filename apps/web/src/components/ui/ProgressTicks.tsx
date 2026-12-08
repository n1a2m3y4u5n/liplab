import { AnimatePresence, motion } from 'motion/react';
import { EASE_OUT, useCalm } from './useCalm';
import css from './ProgressTicks.module.css';

type ProgressProps = {
  total: number;
  /** 0-based position of the current item. `total` (or more) = all done. */
  index: number;
  /** accessible name, e.g. "진행", "실생활 체크 단계" */
  label: string;
  /** the unit one tick stands for: 문항 · 단계 · 문장 · 장 */
  unit?: string;
  /** non-linear progress (e.g. recorded sentences); default: every tick before `index` */
  isDone?: (i: number) => boolean;
  /** group id per tick: a wider gap where the group changes (topic sections) */
  groups?: number[];
  /** a small hole in the tick (e.g. a question that comes back) */
  marked?: (i: number) => boolean;
  /** mono "03/12" after the ruler (default on) */
  counter?: boolean;
  /** fill: ticks share the width (a session bar). compact: narrow ticks at their own size (a header). */
  fit?: 'fill' | 'compact';
  /** stable ids per tick; with them, inserting a tick slides the ruler instead of jumping */
  keys?: string[];
};

/**
 * The tick motif as progress (critique 2026-12-09 §4): one tick = one unit (question, step, card).
 * done = ink, now = iris and tall, next = hairline. The counter digits roll; calm mode just fades.
 */
export function ProgressTicks({ total, index, label, unit = '문항', isDone, groups, marked, counter = true, fit = 'fill', keys }: ProgressProps) {
  const calm = useCalm();
  const now = Math.min(index + 1, total);
  const n = String(now).padStart(2, '0');
  const done = isDone ?? ((i: number) => i < index);
  return (
    <div className={css.wrap} data-fit={fit}>
      <div
        className={css.ticks}
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={now}
        aria-valuetext={index >= total ? `${total}${unit} 모두 마쳤어요` : `${total}${unit} 중 ${now}번째`}
      >
        {Array.from({ length: total }, (_, i) => (
          <motion.i
            key={keys?.[i] ?? i}
            layout={keys && !calm ? 'position' : false}
            transition={{ duration: 0.36, ease: EASE_OUT }}
            data-s={i === index ? 'now' : done(i) ? 'done' : 'next'}
            data-gap={groups && i > 0 && groups[i - 1] !== groups[i] ? '' : undefined}
            data-mark={marked?.(i) || undefined}
          >
            <b />
          </motion.i>
        ))}
      </div>
      {counter && (
        <span className={`${css.count} mono`} aria-hidden>
          <span className={css.roll}>
            <AnimatePresence initial={false} mode="popLayout">
              <motion.span
                key={n}
                initial={calm ? { opacity: 0 } : { y: '70%', opacity: 0 }}
                animate={{ y: 0, opacity: 1 }}
                exit={calm ? { opacity: 0 } : { y: '-70%', opacity: 0 }}
                transition={{ duration: 0.28, ease: EASE_OUT }}
              >
                {n}
              </motion.span>
            </AnimatePresence>
          </span>
          <i>/</i>
          {String(total).padStart(2, '0')}
        </span>
      )}
    </div>
  );
}

type MeterProps = {
  value: number;
  total: number;
  /** accessible text, e.g. "문장 20개 중 8개 녹음" */
  label: string;
  /** mono "8/20" after the ticks */
  showCount?: boolean;
  size?: 'sm' | 'md';
};

/**
 * The tick motif as a measured count (not a progress bar with a "current"): recorded sentences,
 * homework done this week, times a card was shown. Filled ticks = the count, in ink.
 */
export function TickMeter({ value, total, label, showCount, size = 'md' }: MeterProps) {
  const filled = Math.max(0, Math.min(value, total));
  return (
    <span className={css.meter} data-size={size} role="img" aria-label={label}>
      <span className={css.meterTicks} aria-hidden>
        {Array.from({ length: total }, (_, i) => <i key={i} data-on={i < filled || undefined} />)}
      </span>
      {showCount && <span className={`${css.meterCount} mono`} aria-hidden>{value}<i>/</i>{total}</span>}
    </span>
  );
}
