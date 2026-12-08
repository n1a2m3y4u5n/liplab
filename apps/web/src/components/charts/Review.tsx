import { m as motion } from 'motion/react';
import { useCalm } from '../ui/useCalm';
import { addDays, daysBetween, fmtWd } from '../../lib/dates';
import { EASE, useWidth } from './useWidth';
import css from './charts.module.css';

/**
 * Pairs coming due per day (index 0 = today, including anything already overdue), one tick per pair.
 * No daily cap is drawn: the session mixes in a share of what's due and the rest simply waits.
 */
export function DueForecast({ counts, today }: { counts: number[]; today: Date }) {
  const reduce = useCalm();
  const scale = Math.max(4, ...counts);
  const empty = counts.every((n) => n === 0);
  const said = counts.map((n, i) => (n ? `${i === 0 ? '오늘' : `${i}일 뒤`} ${n}개` : null)).filter(Boolean);
  return (
    <div className={`${css.forecast} ${empty ? css.forecastEmpty : ''}`} style={{ ['--days' as string]: counts.length }}>
      <ol aria-label={`앞으로 ${counts.length}일 복습할 짝: ${said.length ? said.join(', ') : '없음'}`}>
        {counts.map((n, i) => {
          const day = addDays(today, i);
          return (
            <li key={i} data-today={i === 0 || undefined} data-weekend={day.getDay() % 6 === 0 || undefined}>
              <span className={css.forecastCol} aria-hidden>
                {Array.from({ length: n }, (_, k) => (
                  <motion.i key={k} style={{ bottom: `${(k / scale) * 100}%`, height: `calc(${100 / scale}% - 2px)` }}
                    initial={reduce ? false : { opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.08 + i * 0.03 + k * 0.012, duration: 0.2 }} />
                ))}
              </span>
              <span className={`${css.forecastN} mono`} aria-hidden>{n || ''}</span>
              <span className={css.forecastDay} aria-hidden>{i === 0 ? '오늘' : fmtWd(day)}</span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

export const TRACK_FROM = -28;
export const TRACK_TO = 28;

/**
 * One pair on a shared day axis (4 weeks back → 4 weeks ahead): the last miss, the last review, and the arc to the
 * next due day. A longer arc = the pair is remembered for longer. Days, not minutes: a pair still being learned
 * sits on today.
 */
export function IntervalTrack({ lastReview, lastMiss, due, now, color }: { lastReview: number | null; lastMiss: number; due: number; now: number; color: string }) {
  const [ref, w] = useWidth<HTMLDivElement>(260, 160);
  const reduce = useCalm();
  const h = 40;
  const base = h - 9;
  const today = new Date(now);
  const clamp = (d: number) => Math.max(TRACK_FROM, Math.min(TRACK_TO, d));
  const x = (d: number) => ((clamp(d) - TRACK_FROM) / (TRACK_TO - TRACK_FROM)) * (w - 8) + 4;
  const dayOf = (t: number) => daysBetween(today, new Date(t));
  const r = lastReview === null ? null : dayOf(lastReview);
  const m = dayOf(lastMiss);
  const d = Math.max(0, dayOf(due));
  const arc = (a: number, b: number) => {
    const x1 = x(a);
    const x2 = x(b);
    const lift = Math.min(base - 4, 5 + Math.log2(1 + Math.abs(b - a)) * 4.5);
    return `M${x1.toFixed(1)} ${base}C${x1.toFixed(1)} ${base - lift} ${x2.toFixed(1)} ${base - lift} ${x2.toFixed(1)} ${base}`;
  };
  return (
    <div ref={ref} className={css.track}>
      <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden>
        {[-21, -14, -7, 7, 14, 21].map((t) => <line key={t} className={css.axisTick} x1={x(t)} x2={x(t)} y1={base} y2={base + 3} />)}
        <line className={css.baseline} x1={x(TRACK_FROM)} x2={x(TRACK_TO)} y1={base} y2={base} />
        <line className={css.todayRule} x1={x(0)} x2={x(0)} y1={2} y2={h} style={{ stroke: 'var(--ink-3)' }} />
        {r !== null && r < 0 && (
          <motion.path d={arc(r, 0)} className={css.arc} style={{ stroke: color }}
            initial={reduce ? false : { pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ delay: 0.1, duration: 0.4, ease: EASE }} />
        )}
        {d > 0 && (
          <motion.path d={arc(r !== null && r < 0 ? 0 : r ?? 0, d)} className={css.arcNext}
            initial={reduce ? false : { pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ delay: 0.2, duration: 0.45, ease: EASE }} />
        )}
        {m !== r && <circle cx={x(m)} cy={base} r="3.2" className={css.revAgain} />}
        {r !== null && <circle cx={x(r)} cy={base} r="2.8" className={r === m ? css.revAgain : css.rev} />}
        <rect x={x(d) - 3.5} y={base - 3.5} width="7" height="7" rx="1.5" transform={`rotate(45 ${x(d)} ${base})`} className={d <= 0 ? css.dueNow : css.due} />
      </svg>
    </div>
  );
}
