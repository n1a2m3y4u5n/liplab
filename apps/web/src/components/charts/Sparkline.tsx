import { m as motion } from 'motion/react';
import { useCalm } from '../ui/useCalm';
import type { Band } from '../Doka';
import { BAND_VAR, EASE, useWidth } from './useWidth';
import css from './charts.module.css';

export type SparkPoint = { x: number; y: number | null; n?: number };

type Props = {
  points: SparkPoint[];
  /** x domain, e.g. weeks 0..7 */
  domain: [number, number];
  band: Band;
  height?: number;
  threshold?: number;
  /** tick labels under the x axis */
  xLabels?: { x: number; text: string }[];
  label: string;
  /** table use: no axis numbers, no end label (the row already shows the value) */
  bare?: boolean;
};

/**
 * Accuracy over time on a fixed 0–100% scale (never auto-zoomed: small changes stay small).
 * Point size = how many first attempts that week. The latest point carries the band colour.
 */
export function Sparkline({ points, domain, band, height = 72, threshold, xLabels, label, bare }: Props) {
  const [ref, w] = useWidth<HTMLDivElement>(260);
  const reduce = useCalm();
  const m = bare ? { l: 4, r: 8, t: 6, b: 6 } : { l: 26, r: 34, t: 8, b: xLabels ? 20 : 6 };
  const x = (v: number) => m.l + ((v - domain[0]) / Math.max(1, domain[1] - domain[0])) * (w - m.l - m.r);
  const y = (v: number) => m.t + (1 - v) * (height - m.t - m.b);
  const pts = points.filter((p) => p.y !== null) as { x: number; y: number; n?: number }[];
  const d = pts.map((p, i) => `${i ? 'L' : 'M'}${x(p.x).toFixed(1)} ${y(p.y).toFixed(1)}`).join('');
  const last = pts[pts.length - 1];
  const maxN = Math.max(1, ...pts.map((p) => p.n ?? 1));
  return (
    <div ref={ref} className={css.spark} style={{ height }}>
      <svg width={w} height={height} viewBox={`0 0 ${w} ${height}`} role="img" aria-label={label}>
        {[0, 0.5, 1].map((g) => (
          <g key={g}>
            <line className={css.grid} x1={m.l} x2={w - m.r} y1={y(g)} y2={y(g)} />
            {!bare && !(threshold !== undefined && g === 1) && <text className={css.axisText} x={m.l - 6} y={y(g) + 3.5} textAnchor="end">{g * 100}</text>}
          </g>
        ))}
        {threshold !== undefined && (
          <g>
            <line className={css.threshold} x1={m.l} x2={w - m.r} y1={y(threshold)} y2={y(threshold)} />
            {!bare && <text className={css.axisGate} x={m.l - 6} y={y(threshold) + 3.5} textAnchor="end">{Math.round(threshold * 100)}</text>}
          </g>
        )}
        {xLabels?.map((t) => (
          <g key={t.x}>
            <line className={css.axisTick} x1={x(t.x)} x2={x(t.x)} y1={height - m.b} y2={height - m.b + 4} />
            <text className={css.axisText} x={x(t.x)} y={height - 4} textAnchor="middle">{t.text}</text>
          </g>
        ))}
        {pts.length > 1 && (
          <motion.path
            d={d} fill="none" className={css.sparkLine}
            initial={reduce ? false : { pathLength: 0 }} animate={{ pathLength: 1 }}
            transition={{ duration: 0.6, ease: EASE }}
          />
        )}
        {pts.map((p, i) => {
          const isLast = p === last;
          const r = 1.8 + 2.2 * Math.sqrt((p.n ?? 1) / maxN);
          return (
            <circle
              key={i} cx={x(p.x)} cy={y(p.y)} r={isLast ? r + 1 : r}
              fill={isLast ? BAND_VAR[band] : 'var(--surface)'}
              stroke={isLast ? 'var(--surface)' : 'var(--ink-2)'} strokeWidth={isLast ? 1.5 : 1.2}
            />
          );
        })}
        {last && !bare && (
          <text className={css.sparkEnd} x={x(last.x) + 8} y={y(last.y) + 4}>{Math.round(last.y * 100)}%</text>
        )}
      </svg>
    </div>
  );
}
