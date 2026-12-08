import { m as motion } from 'motion/react';
import { useCalm } from '../ui/useCalm';
import { fmtDot, fmtWd } from '../../lib/dates';
import type { Day, Week } from '../../state/records';
import { EASE, useWidth } from './useWidth';
import css from './charts.module.css';

const MAX_MIN = 15;
const SR_STATE = { done: '', rest: '쉼', before: '시작 전', future: '아직' } as const;

/**
 * This week: each day is a stack of one-minute ticks, like a level gauge, up to the daily goal line.
 * Rest days are a short dash (rest is fine); days before the first session and days ahead are a dotted floor.
 */
export function WeekTicks({ days, todayIdx, weeklyGoal, dailyGoal }: { days: Day[]; todayIdx: number; weeklyGoal: number; dailyGoal: number }) {
  const reduce = useCalm();
  const goal = Math.min(MAX_MIN, dailyGoal);
  return (
    <div className={css.weekTicks}>
      <div className={css.weekScale} aria-hidden>
        {[15, 10, 5].map((m) => <span key={m} className="mono" data-goal={m === goal || undefined} style={{ bottom: `${(m / MAX_MIN) * 100}%` }}>{m}</span>)}
        <span className="mono" data-unit style={{ bottom: '100%' }}>분</span>
      </div>
      <ol className={css.weekCols} aria-label={`이번 주 연습 시간, 하루 목표 ${dailyGoal}분, 주 ${weeklyGoal}일`}>
        {days.map((d, i) => {
          const n = Math.min(MAX_MIN, d.min ?? 0);
          return (
            <li key={d.idx} data-state={d.state} data-today={d.idx === todayIdx || undefined}>
              <span className={css.weekStack} aria-hidden>
                {[5, 10, 15].map((g) => <em key={g} data-goal={g === goal || undefined} style={{ bottom: `${(g / MAX_MIN) * 100}%` }} />)}
                {Array.from({ length: n }, (_, k) => (
                  <motion.i
                    key={k}
                    initial={reduce ? false : { opacity: 0, scaleX: 0.2 }}
                    animate={{ opacity: 1, scaleX: 1 }}
                    transition={{ delay: 0.05 + i * 0.04 + k * 0.018, duration: 0.28, ease: EASE }}
                    style={{ bottom: `${(k / MAX_MIN) * 100}%` }}
                  />
                ))}
                {d.state === 'rest' && <b className={css.restDash} />}
              </span>
              <span className={`${css.weekMin} mono`} aria-hidden>{d.min ? d.min : d.state === 'rest' ? '쉼' : ''}</span>
              <span className={css.weekDay} aria-hidden>{fmtWd(d.date)}</span>
              <span className="visually-hidden">{fmtDot(d.date)} {fmtWd(d.date)}요일 {d.min ? `${d.min}분 연습` : SR_STATE[d.state]}{d.idx === todayIdx ? ', 오늘' : ''}</span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

type Marker = { idx: number; label: string };

/**
 * Up to eight weeks, one hairline-thin bar per day (height = minutes). Weeks are spaced apart, each with its
 * count of practised days against the weekly goal. Life events (device, mapping) are drawn as context, not causes.
 */
export function WeeksStrip({ weeks, todayIdx, goal, markers = [] }: { weeks: Week[]; todayIdx: number; goal: number; markers?: Marker[] }) {
  const [ref, w] = useWidth<HTMLDivElement>(560, 260);
  const reduce = useCalm();
  const h = 132;
  const m = { l: 22, r: 4, t: 22, b: 40 };
  const narrow = w < 420;
  const weekGap = narrow ? 6 : 10;
  const inner = w - m.l - m.r - weekGap * (weeks.length - 1);
  const slot = inner / (weeks.length * 7);
  const barW = Math.max(2, Math.min(9, slot * 0.58));
  const xOf = (idx: number) => m.l + Math.floor(idx / 7) * (weekGap + 7 * slot) + (idx % 7) * slot + slot / 2;
  const y = (min: number) => m.t + (1 - Math.min(MAX_MIN, min) / MAX_MIN) * (h - m.t - m.b);
  const base = y(0);
  return (
    <div ref={ref} className={css.strip}>
      <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} role="img" aria-label={`지난 ${weeks.length}주 연습 시간. ${weeks.map((wk) => `${fmtDot(wk.start)} 주 ${wk.practiced}일 ${wk.minutes}분`).join(', ')}`}>
        {[5, 10, 15].map((g) => (
          <g key={g}>
            <line className={css.grid} x1={m.l} x2={w - m.r} y1={y(g)} y2={y(g)} />
            <text className={css.axisText} x={m.l - 5} y={y(g) + 3.5} textAnchor="end">{g}</text>
          </g>
        ))}
        <text className={css.axisText} x={m.l - 5} y={m.t - 10} textAnchor="end">분</text>
        {markers.map((mk) => (
          <g key={`${mk.idx}${mk.label}`} className={css.marker}>
            <line x1={xOf(mk.idx)} x2={xOf(mk.idx)} y1={m.t - 12} y2={base} />
            <text x={xOf(mk.idx) + 4} y={m.t - 4}>{mk.label}</text>
          </g>
        ))}
        {weeks.map((wk) => {
          const x0 = xOf(wk.w * 7) - slot / 2;
          const x1 = xOf(wk.w * 7 + 6) + slot / 2;
          return (
            <g key={wk.w}>
              <line className={css.baseline} x1={x0} x2={x1} y1={base} y2={base} />
              {(!narrow || wk.w % 2 === 0) && <text className={css.axisText} x={x0} y={base + 15}>{fmtDot(wk.start)}</text>}
              <g aria-hidden>
                {Array.from({ length: Math.max(goal, wk.practiced) }, (_, k) => (
                  <rect key={k} x={x0 + k * 7} y={base + 23} width="5" height="5" rx="1.5" className={k < wk.practiced ? css.goalOn : css.goalOff} />
                ))}
              </g>
              {wk.days.map((d) => {
                const cx = xOf(d.idx);
                if (d.min === null) return <circle key={d.idx} cx={cx} cy={base} r="1" className={d.state === 'future' ? css.futureDot : css.beforeDot} />;
                if (!d.min) return <line key={d.idx} x1={cx - barW / 2} x2={cx + barW / 2} y1={base - 2} y2={base - 2} className={css.restLine} />;
                return (
                  <motion.rect
                    key={d.idx}
                    x={cx - barW / 2} width={barW} rx={Math.min(2, barW / 2)}
                    y={y(d.min)} height={base - y(d.min)}
                    className={d.idx === todayIdx ? css.barToday : css.bar}
                    initial={reduce ? false : { scaleY: 0 }} animate={{ scaleY: 1 }}
                    style={{ transformOrigin: `${cx}px ${base}px`, transformBox: 'view-box' }}
                    transition={{ delay: 0.1 + d.idx * 0.008, duration: 0.42, ease: EASE }}
                  />
                );
              })}
            </g>
          );
        })}
        <line className={css.todayLine} x1={xOf(todayIdx)} x2={xOf(todayIdx)} y1={base + 2} y2={base + 6} />
      </svg>
    </div>
  );
}
