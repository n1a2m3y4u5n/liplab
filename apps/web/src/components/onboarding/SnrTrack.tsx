import { useEffect, useRef, useState } from 'react';
import type { DinTrial } from './checkStore';
import css from './SnrTrack.module.css';

const LO = -14;
const HI = 14;
const fmt = (v: number) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(Number.isInteger(v) ? 0 : 1)}`;

/**
 * The adaptive track of digits-in-noise: x = trial, y = speech-to-noise ratio (up = easier, more
 * speech). Filled dot = all three digits right, open = not. The dashed line is the relative SRT.
 */
export function SnrTrack({ trials, total, srt, dimmed }: { trials: DinTrial[]; total: number; srt?: number | null; dimmed?: boolean }) {
  const wrap = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(520);
  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.max(260, Math.round(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const h = 168;
  const m = { l: 34, r: 12, t: 12, b: 24 };
  const x = (i: number) => m.l + (i / Math.max(1, total - 1)) * (w - m.l - m.r);
  const y = (snr: number) => m.t + ((HI - Math.max(LO, Math.min(HI, snr))) / (HI - LO)) * (h - m.t - m.b);
  const step = trials.map((t, i) => `${i ? 'H' : 'M'}${x(i).toFixed(1)}${i ? '' : ` ${y(t.snr).toFixed(1)}`}${i ? `V${y(t.snr).toFixed(1)}` : ''}`).join('');

  return (
    <div ref={wrap} className={css.wrap} data-dim={dimmed || undefined}>
      <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} role="img" aria-label={`잡음 속 숫자 진행 그래프${srt != null ? `, 상대 SRT ${fmt(srt)} dB` : ''}`}>
        <g className={css.grid}>
          {[-12, -8, -4, 0, 4, 8, 12].map((v) => (
            <g key={v}>
              <line x1={m.l} x2={w - m.r} y1={y(v)} y2={y(v)} data-zero={v === 0 || undefined} />
              <text x={m.l - 6} y={y(v) + 4} textAnchor="end">{fmt(v)}</text>
            </g>
          ))}
          {Array.from({ length: total }, (_, i) => (
            <line key={i} x1={x(i)} x2={x(i)} y1={h - m.b} y2={h - m.b + (i % 5 === 4 ? 7 : 4)} data-tick />
          ))}
          <text x={x(total - 1)} y={h - 4} textAnchor="end">{total}회</text>
          <text x={m.l - 6} y={m.t - 1} textAnchor="end" className={css.unit}>dB</text>
        </g>
        {srt != null && (
          <g className={css.srt}>
            <line x1={m.l} x2={w - m.r} y1={y(srt)} y2={y(srt)} />
          </g>
        )}
        {trials.length > 0 && <path d={step} className={css.path} />}
        {trials.map((t, i) => (
          <circle key={i} cx={x(i)} cy={y(t.snr)} r="4.5" data-ok={t.ok || undefined} className={css.dot} />
        ))}
      </svg>
      <p className={css.legend}>
        <span><i data-k="ok" />맞힘</span>
        <span><i data-k="miss" />놓침</span>
        {srt != null && <span className={css.srtKey}><i data-k="srt" />상대 SRT <b className="mono">{fmt(srt)} dB</b></span>}
      </p>
    </div>
  );
}
