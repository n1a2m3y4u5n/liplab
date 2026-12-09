import { m as motion } from 'motion/react';
import { useCalm } from '../ui/useCalm';
import { fmtDot } from '../../lib/dates';
import type { SnrPoint, Week } from '../../state/records';
import { EASE, useWidth } from './useWidth';
import css from './charts.module.css';

type Props = {
  points: (SnrPoint & { idx: number })[];
  weeks: Week[];
  /** the engine's current estimate (dB), null until enough noisy items */
  threshold: number | null;
  height?: number;
};

const signed = (db: number) => `${db > 0 ? '+' : db < 0 ? '−' : ''}${Math.abs(Math.round(db))}`;

/**
 * Practice in noise: each session is a short vertical stroke from the level it started at (hollow) to where the
 * staircase left it (filled). Up = speech much louder than the noise (easier); the 0 dB line is speech = noise.
 */
export function SnrTrend({ points, weeks, threshold, height = 176 }: Props) {
  const [ref, w] = useWidth<HTMLDivElement>(360, 240);
  const reduce = useCalm();
  const days = weeks.length * 7;
  const m = { l: 36, r: 12, t: 18, b: 24 };
  const all = points.flatMap((p) => [p.from, p.to, p.low]).concat(threshold ?? []);
  const top = Math.max(20, Math.ceil((Math.max(...all, 15) + 2) / 5) * 5);
  const bot = Math.min(-5, Math.floor((Math.min(...all, 0) - 2) / 5) * 5);
  const x = (idx: number) => m.l + ((idx + 0.5) / days) * (w - m.l - m.r);
  const y = (db: number) => m.t + ((top - db) / (top - bot)) * (height - m.t - m.b);
  const grid: number[] = [];
  for (let v = bot; v <= top; v += 5) grid.push(v);
  const labelEvery = weeks.length > 4 ? 2 : 1;
  return (
    <div ref={ref} className={css.effort}>
      <svg width={w} height={height} viewBox={`0 0 ${w} ${height}`} role="img"
        aria-label={`잡음 속 연습 ${points.length}번. ${threshold === null ? '추정 문턱은 아직 없어요.' : `추정 문턱 ${signed(threshold)} dB.`} ${points.map((p) => `${signed(p.from)}에서 ${signed(p.to)} dB`).join(', ')}`}>
        {grid.map((v) => (
          <g key={v}>
            <line className={v === 0 ? css.gridStrong : css.grid} x1={m.l} x2={w - m.r} y1={y(v)} y2={y(v)} />
            <text className={css.axisText} x={m.l - 8} y={y(v) + 3.5} textAnchor="end">{signed(v)}</text>
          </g>
        ))}
        <text className={css.axisWord} x={m.l} y={m.t - 6}>dB · 위로 갈수록 말소리가 커요</text>
        {weeks.map((wk) => (
          <g key={wk.w}>
            <line className={css.axisTick} x1={x(wk.w * 7) - (x(1) - x(0)) / 2} x2={x(wk.w * 7) - (x(1) - x(0)) / 2} y1={height - m.b} y2={height - m.b + 4} />
            {wk.w % labelEvery === 0 && <text className={css.axisText} x={x(wk.w * 7) - (x(1) - x(0)) / 2} y={height - 6}>{fmtDot(wk.start)}</text>}
          </g>
        ))}
        {threshold !== null && (
          <g>
            <line className={css.threshold} x1={m.l} x2={w - m.r} y1={y(threshold)} y2={y(threshold)} />
            <text className={css.snrGate} x={m.l + 6} y={y(threshold) - 6} textAnchor="start">추정 문턱 {signed(threshold)} dB</text>
          </g>
        )}
        {points.map((p, i) => (
          <motion.g key={p.id} initial={reduce ? false : { opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.1 + i * 0.05, duration: 0.3, ease: EASE }}>
            <line className={css.snrStroke} x1={x(p.idx)} x2={x(p.idx)} y1={y(p.from)} y2={y(p.to)} />
            <circle className={css.effortDot} cx={x(p.idx)} cy={y(p.from)} r="3" />
            <circle className={css.snrEnd} cx={x(p.idx)} cy={y(p.to)} r="4" />
          </motion.g>
        ))}
      </svg>
    </div>
  );
}
