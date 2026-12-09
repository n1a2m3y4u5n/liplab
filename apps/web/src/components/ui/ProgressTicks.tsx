import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, m as motion } from 'motion/react';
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
  /** mono "3/12" after the ruler (default on) */
  counter?: boolean;
  /** fill: ticks share the width (a session bar). compact: narrow ticks at their own size (a header). */
  fit?: 'fill' | 'compact';
  /** stable ids per tick; with them, inserting a tick slides the ruler instead of jumping */
  keys?: string[];
  /** read out (and shown as '+n' for 1.2 s) when ticks are added, e.g. a retest put at the end */
  addedText?: (n: number) => string;
  /** false: no bare '+n' pill (the screen shows what the added tick means in its own words). Default true */
  addedPill?: boolean;
};

/**
 * The tick motif as progress (critique 2026-12-09 §4): one tick = one unit (question, step, card).
 * done = ink, now = iris and tall, next = hairline. The counter digits roll; calm mode just fades.
 */
export function ProgressTicks({ total, index, label, unit = '문항', isDone, groups, marked, counter = true, fit = 'fill', keys, addedText, addedPill = true }: ProgressProps) {
  const calm = useCalm();
  // a growing total is announced, never silent (critique r2 P2: 24 → 25 with no word)
  const prevTotal = useRef(total);
  const [added, setAdded] = useState(0);
  useEffect(() => {
    const d = total - prevTotal.current;
    prevTotal.current = total;
    if (d <= 0) return;
    setAdded(d);
    const t = setTimeout(() => setAdded(0), 1200);
    return () => clearTimeout(t);
  }, [total]);
  const say = addedText ?? ((k: number) => `${unit} ${k}개가 뒤에 붙었어요`);
  const now = Math.min(index + 1, total);
  // '1/24', never '01/24' (critique 2026-12-09: zero padding reads as a code)
  const n = String(now);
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
          {total}
        </span>
      )}
      {added > 0 && addedPill && <span className={css.added} aria-hidden>+{added}</span>}
      <span className="visually-hidden" aria-live="polite">{added > 0 ? say(added) : ''}</span>
    </div>
  );
}

// The measured-count twin lives in its own module so screens that only count (Home, cards) don't load the
// animated ruler. Re-exported here for existing imports.
export { TickMeter } from './TickMeter';
