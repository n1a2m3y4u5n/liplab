import { useRef, type KeyboardEvent, type PointerEvent } from 'react';
import css from './LevelSlider.module.css';

type Props = { value: number; onChange: (db: number) => void; min?: number; max?: number; label: string };

/**
 * Playback level in dB, drawn as an instrument scale: a tick per dB, a labelled tick every 6 dB.
 * Fill and thumb move by transform only. Keyboard: ←→ 1 dB, PageUp/PageDown 6 dB, Home/End.
 */
export function LevelSlider({ value, onChange, min = -30, max = 0, label }: Props) {
  const track = useRef<HTMLDivElement>(null);
  const span = max - min;
  const p = (value - min) / span;
  const clamp = (v: number) => Math.max(min, Math.min(max, Math.round(v)));

  const fromPointer = (e: PointerEvent) => {
    const r = track.current!.getBoundingClientRect();
    onChange(clamp(min + ((e.clientX - r.left) / r.width) * span));
  };
  const onKey = (e: KeyboardEvent) => {
    const step = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, PageUp: 6, PageDown: -6 }[e.key];
    if (step !== undefined) { e.preventDefault(); onChange(clamp(value + step)); }
    if (e.key === 'Home') { e.preventDefault(); onChange(min); }
    if (e.key === 'End') { e.preventDefault(); onChange(max); }
  };

  const ticks = Array.from({ length: span + 1 }, (_, i) => min + i);
  return (
    <div className={css.slider}>
      <div
        ref={track}
        className={css.track}
        role="slider"
        tabIndex={0}
        aria-label={label}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={value}
        aria-valuetext={`${value} dB`}
        onKeyDown={onKey}
        onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); fromPointer(e); }}
        onPointerMove={(e) => { if (e.currentTarget.hasPointerCapture(e.pointerId)) fromPointer(e); }}
        style={{ ['--p' as string]: p.toFixed(4) }}
      >
        <span className={css.rail} aria-hidden />
        <span className={css.fill} aria-hidden />
        <span className={css.thumbRail} aria-hidden><span className={`${css.thumb} sq`} /></span>
      </div>
      <div className={css.scale} aria-hidden>
        {ticks.map((t) => (
          <i key={t} data-major={(t - min) % 6 === 0 || undefined} data-on={t <= value || undefined} style={{ left: `${((t - min) / span) * 100}%` }}>
            {(t - min) % 6 === 0 && <em className="mono">{t === 0 ? '0' : `−${Math.abs(t)}`}</em>}
          </i>
        ))}
      </div>
      <div className={css.ends} aria-hidden><span>작게</span><span>크게</span></div>
    </div>
  );
}
