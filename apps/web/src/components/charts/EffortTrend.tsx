import { motion } from 'motion/react';
import { useCalm } from '../ui/useCalm';
import { fmtDot, type Session, type Week } from '../../data/history';
import { EASE, useWidth } from './useWidth';
import css from './charts.module.css';

type Props = {
  sessions: Session[];
  weeks: Week[];
  /** context lines (e.g. mapping change) — drawn, never claimed as causes */
  markers?: { idx: number; label: string }[];
  /** session where the app shortened practice after two hard ratings */
  adjustedAt?: number | null;
  height?: number;
};

/** 힘듦 1–5 per session as dots, with a 3-session running mean. Skipped ratings are tiny floor ticks. */
export function EffortTrend({ sessions, weeks, markers = [], adjustedAt, height = 168 }: Props) {
  const [ref, w] = useWidth<HTMLDivElement>(360, 240);
  const reduce = useCalm();
  const days = weeks.length * 7;
  const m = { l: 34, r: 10, t: 22, b: 24 };
  const x = (idx: number) => m.l + ((idx + 0.5) / days) * (w - m.l - m.r);
  const y = (e: number) => m.t + ((5 - e) / 4) * (height - m.t - m.b);
  const rated = sessions.filter((s) => s.effort !== null);
  const mean = rated.map((s, i) => {
    const win = rated.slice(Math.max(0, i - 2), i + 1);
    return { idx: s.idx, v: win.reduce((a, b) => a + (b.effort ?? 0), 0) / win.length };
  });
  const d = mean.map((p, i) => `${i ? 'L' : 'M'}${x(p.idx).toFixed(1)} ${y(p.v).toFixed(1)}`).join('');
  const adj = sessions.find((s) => s.idx === adjustedAt);
  return (
    <div ref={ref} className={css.effort}>
      <svg width={w} height={height} viewBox={`0 0 ${w} ${height}`} role="img"
        aria-label={`세션별 힘듦 평정 ${rated.length}회. 최근 3회 평균 ${mean[mean.length - 1]?.v.toFixed(1) ?? '-'}.`}>
        {[1, 2, 3, 4, 5].map((e) => (
          <g key={e}>
            <line className={e === 4 ? css.gridStrong : css.grid} x1={m.l} x2={w - m.r} y1={y(e)} y2={y(e)} />
            <text className={css.axisText} x={m.l - 8} y={y(e) + 3.5} textAnchor="end">{e}</text>
          </g>
        ))}
        <text className={css.axisWord} x={m.l} y={m.t - 9}>힘듦</text>
        {weeks.map((wk) => (
          <g key={wk.w}>
            <line className={css.axisTick} x1={x(wk.w * 7) - (x(1) - x(0)) / 2} x2={x(wk.w * 7) - (x(1) - x(0)) / 2} y1={height - m.b} y2={height - m.b + 4} />
            {wk.w % 2 === 0 && <text className={css.axisText} x={x(wk.w * 7) - (x(1) - x(0)) / 2} y={height - 6}>{fmtDot(wk.start)}</text>}
          </g>
        ))}
        {markers.map((mk) => (
          <g key={mk.label} className={css.marker}>
            <line x1={x(mk.idx)} x2={x(mk.idx)} y1={m.t - 14} y2={height - m.b} />
            <text className={css.markerText} x={x(mk.idx) + 5} y={m.t - 9}>{fmtDot(new Date(weeks[0].start.getFullYear(), weeks[0].start.getMonth(), weeks[0].start.getDate() + mk.idx))} {mk.label}</text>
          </g>
        ))}
        <motion.path
          d={d} fill="none" className={css.effortLine}
          initial={reduce ? false : { pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 0.9, ease: EASE }}
        />
        {sessions.map((s) =>
          s.effort === null ? (
            <line key={s.idx} x1={x(s.idx)} x2={x(s.idx)} y1={height - m.b - 4} y2={height - m.b} className={css.skipTick} />
          ) : (
            <circle key={s.idx} cx={x(s.idx)} cy={y(s.effort)} r={s.effort >= 4 ? 4.5 : 3.5} className={s.effort >= 4 ? css.effortHigh : css.effortDot} />
          ),
        )}
        {adj && (
          <g className={css.annot}>
            <rect x={x(adj.idx) - 7} y={y(adj.effort ?? 3) - 7} width="14" height="14" rx="5" />
            <text x={x(adj.idx)} y={y(adj.effort ?? 3) + 22} textAnchor={x(adj.idx) > w - 70 ? 'end' : 'middle'}>{adj.minutes}분으로 줄임</text>
          </g>
        )}
      </svg>
    </div>
  );
}
