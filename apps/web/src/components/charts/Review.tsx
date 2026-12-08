import { motion } from 'motion/react';
import { useCalm } from '../ui/useCalm';
import { addDays, daysBetween, fmtWd, type ReviewCard } from '../../data/history';
import { BAND_VAR, EASE, useWidth } from './useWidth';
import css from './charts.module.css';

/** Cards due per day for the next two weeks: one tick per card, the daily cap as a dashed gate. */
export function DueForecast({ cards, today, cap, days = 14 }: { cards: ReviewCard[]; today: Date; cap: number; days?: number }) {
  const reduce = useCalm();
  const counts = Array.from({ length: days }, (_, i) => {
    const day = addDays(today, i);
    return cards.filter((c) => (i === 0 ? daysBetween(c.due, today) >= 0 : daysBetween(c.due, day) === 0)).length;
  });
  const scale = Math.max(cap, ...counts);
  return (
    <div className={css.forecast} style={{ ['--cap' as string]: `${(cap / scale) * 100}%` }}>
      <ol aria-label={`앞으로 ${days}일 복습 예정: ${counts.map((n, i) => `${i === 0 ? '오늘' : `${i}일 뒤`} ${n}장`).join(', ')}`}>
        {counts.map((n, i) => {
          const day = addDays(today, i);
          return (
            <li key={i} data-today={i === 0 || undefined} data-weekend={day.getDay() % 6 === 0 || undefined}>
              <span className={css.forecastCol} aria-hidden>
                {i === days - 1 && <span className={`${css.forecastCapLabel} mono`}>상한 {cap}</span>}
                {Array.from({ length: n }, (_, k) => (
                  <motion.i key={k} style={{ bottom: `${(k / scale) * 100}%`, height: `calc(${100 / scale}% - 2px)` }}
                    initial={reduce ? false : { opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.08 + i * 0.03 + k * 0.012, duration: 0.2 }} />
                ))}
              </span>
              <span className={`${css.forecastN} mono`}>{n || ''}</span>
              <span className={css.forecastDay}>{i === 0 ? '오늘' : fmtWd(day)}</span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

/**
 * One card's spacing on a shared time axis (past 6 weeks → next 5 weeks).
 * Arcs span each gap between reviews, so growing intervals are visible as growing arcs.
 */
export function IntervalTrack({ card, today, from = -42, to = 35 }: { card: ReviewCard; today: Date; from?: number; to?: number }) {
  const [ref, w] = useWidth<HTMLDivElement>(260, 160);
  const reduce = useCalm();
  const h = 40;
  const base = h - 9;
  const x = (d: number) => ((d - from) / (to - from)) * (w - 8) + 4;
  const pts = card.reviews.map((r) => ({ d: daysBetween(today, r.date), again: r.again }));
  const due = daysBetween(today, card.due);
  const all = [...pts.map((p) => p.d), due];
  const col = card.band ? BAND_VAR[card.band] : 'var(--ink-2)';
  const arc = (a: number, b: number) => {
    const x1 = x(a);
    const x2 = x(b);
    const lift = Math.min(base - 4, 5 + Math.log2(1 + (b - a)) * 4.5);
    return `M${x1.toFixed(1)} ${base}C${x1.toFixed(1)} ${base - lift} ${x2.toFixed(1)} ${base - lift} ${x2.toFixed(1)} ${base}`;
  };
  return (
    <div ref={ref} className={css.track}>
      <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden>
        {[-28, -14, 14, 28].map((t) => <line key={t} className={css.axisTick} x1={x(t)} x2={x(t)} y1={base} y2={base + 3} />)}
        <line className={css.baseline} x1={x(from)} x2={x(to)} y1={base} y2={base} />
        <line className={css.todayRule} x1={x(0)} x2={x(0)} y1={2} y2={h} />
        {all.slice(0, -1).map((a, i) => {
          const b = all[i + 1];
          const future = i === all.length - 2;
          return (
            <motion.path key={i} d={arc(a, b)} fill="none" className={future ? css.arcNext : css.arc}
              style={future ? undefined : { stroke: col }}
              initial={reduce ? false : { pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ delay: 0.1 + i * 0.07, duration: 0.4, ease: EASE }} />
          );
        })}
        {pts.map((p, i) => p.again
          ? <circle key={i} cx={x(p.d)} cy={base} r="3.2" className={css.revAgain} />
          : <circle key={i} cx={x(p.d)} cy={base} r="2.6" className={css.rev} />)}
        <rect x={x(due) - 3.5} y={base - 3.5} width="7" height="7" rx="1.5" transform={`rotate(45 ${x(due)} ${base})`} className={due <= 0 ? css.dueNow : css.due} />
      </svg>
    </div>
  );
}
