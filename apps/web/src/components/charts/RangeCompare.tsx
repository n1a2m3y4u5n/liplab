import { m as motion } from 'motion/react';
import { useCalm } from '../ui/useCalm';
import { wilson } from '../../lib/stats';
import { EASE, useWidth } from './useWidth';
import css from './charts.module.css';

export type RangeRow = { id: string; label: string; sub: string; k: number; n: number; tone: 'ink' | 'quiet' };

/**
 * Two proportions on one 0–100% ruler, each with its 95% range (Wilson).
 * Small samples get visibly wide ranges, so nobody reads a difference that isn't there.
 */
export function RangeCompare({ rows }: { rows: RangeRow[] }) {
  const [ref, w] = useWidth<HTMLDivElement>(320, 200);
  const reduce = useCalm();
  const rowH = 46;
  const m = { l: 4, r: 4, t: 6, b: 22 };
  const h = m.t + rows.length * rowH + m.b;
  const x = (v: number) => m.l + v * (w - m.l - m.r);
  return (
    <div className={css.range}>
      <ul className={css.rangeLabels}>
        {rows.map((r) => {
          const p = r.n ? r.k / r.n : 0;
          return (
            <li key={r.id} style={{ height: rowH }}>
              <span><b>{r.label}</b><small>{r.sub}</small></span>
              <span className={`${css.rangeVal} mono`}>{Math.round(p * 100)}%<small>{r.k}/{r.n}</small></span>
            </li>
          );
        })}
      </ul>
      <div ref={ref} className={css.rangePlot}>
        <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} role="img"
          aria-label={rows.map((r) => { const [lo, hi] = wilson(r.k, r.n); return `${r.label} ${Math.round((r.k / Math.max(1, r.n)) * 100)}%, 95% 범위 ${Math.round(lo * 100)}~${Math.round(hi * 100)}%, ${r.n}문항`; }).join('. ')}>
          {Array.from({ length: 11 }, (_, i) => i / 10).map((v) => (
            <line key={v} className={v % 0.5 === 0 ? css.axisTickMajor : css.axisTick} x1={x(v)} x2={x(v)} y1={h - m.b} y2={h - m.b + (v % 0.5 === 0 ? 6 : 3)} />
          ))}
          <line className={css.baseline} x1={x(0)} x2={x(1)} y1={h - m.b} y2={h - m.b} />
          {[0, 0.5, 1].map((v) => <text key={v} className={css.axisText} x={x(v)} y={h - 4} textAnchor={v === 0 ? 'start' : v === 1 ? 'end' : 'middle'}>{v * 100}%</text>)}
          {rows.map((r, i) => {
            const [lo, hi] = wilson(r.k, r.n);
            const p = r.n ? r.k / r.n : 0;
            const cy = m.t + i * rowH + rowH / 2;
            return (
              <g key={r.id} data-tone={r.tone} className={css.rangeRow}>
                <line className={css.grid} x1={x(0)} x2={x(1)} y1={cy} y2={cy} />
                <motion.rect
                  x={x(lo)} y={cy - 6} width={Math.max(2, x(hi) - x(lo))} height="12" rx="6" className={css.rangeBand}
                  initial={reduce ? false : { scaleX: 0, opacity: 0 }} animate={{ scaleX: 1, opacity: 1 }}
                  style={{ transformOrigin: `${x(p)}px ${cy}px`, transformBox: 'view-box' }}
                  transition={{ delay: 0.15 + i * 0.12, duration: 0.5, ease: EASE }}
                />
                <line className={css.rangeCap} x1={x(lo)} x2={x(lo)} y1={cy - 6} y2={cy + 6} />
                <line className={css.rangeCap} x1={x(hi)} x2={x(hi)} y1={cy - 6} y2={cy + 6} />
                <circle cx={x(p)} cy={cy} r="5" className={css.rangeDot} />
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}
