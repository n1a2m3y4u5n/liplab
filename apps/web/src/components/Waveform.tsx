import { useEffect, useRef } from 'react';
import type { Aligned } from '../audio/align';
import { level, type Playback } from '../audio/engine';
import css from './Waveform.module.css';

type Props = {
  env: number[] | null;
  playback: Playback | null;
  band?: 'low' | 'mid' | 'high';
  height?: number;
  label?: string;
  /** noise-only bar heights on the same scale as `env`: drawn as a hatched floor the speech rises out of */
  noise?: number[] | null;
  /** `env` covers this window of the clip (compare view, aligned at the vowel onset), so playback lights the right bars */
  span?: Aligned['span'] | null;
  /** 'here they differ': a tinted stretch with a bracket, as fractions of the width; stronger while `markOn` */
  mark?: { from: number; to: number } | null;
  markOn?: boolean;
  /** no live-level breathing on the playhead: the bars show time only (a sound whose shape is not shown yet) */
  steady?: boolean;
};

/**
 * Bars are the sound's real envelope. While playing, bars light up in time with the audio
 * and the playhead bar breathes with the live level. No decoration: the motion is the sound.
 */
export function Waveform({ env, playback, band = 'high', height = 72, label, noise, span, mark, markOn, steady }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const spanRef = useRef(span);
  spanRef.current = span;

  useEffect(() => {
    const el = ref.current;
    if (!el || !playback) return;
    const bars = Array.from(el.querySelectorAll<HTMLElement>(':scope > span'));
    const ctx = playback.analyser.context;
    let raf = 0;
    const tick = () => {
      const t = (ctx.currentTime - playback.startedAt) / playback.duration;
      const p = Math.max(0, Math.min(1, t));
      const w = spanRef.current;
      const idx = w ? Math.floor(((p * w.total - w.start) / w.len) * bars.length) : Math.floor(p * bars.length);
      const lv = steady ? 0 : level(playback.analyser);
      bars.forEach((b, i) => {
        b.dataset.on = i < idx ? '1' : i === idx ? 'head' : '';
        if (i === idx && !steady) b.style.setProperty('--boost', String(1 + lv * 0.5));
        else b.style.removeProperty('--boost');
      });
      if (p < 1) raf = requestAnimationFrame(tick);
      else bars.forEach((b) => { b.dataset.on = '1'; b.style.removeProperty('--boost'); });
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playback, steady]);

  const bars = env ?? Array.from({ length: 40 }, () => 0.08);
  const floor = env && noise && noise.length === bars.length ? noise : null;
  // the floor is a polygon through each bar's centre: top edge left to right, bottom edge back
  const poly = floor && floor.map((v, i) => [((i + 0.5) / floor.length) * 100, Math.min(1, v) * 50] as const);
  const clip = poly && `polygon(0% 50%, ${poly.map(([x, h]) => `${x.toFixed(2)}% ${(50 - h).toFixed(2)}%`).join(', ')}, 100% 50%, ${[...poly].reverse().map(([x, h]) => `${x.toFixed(2)}% ${(50 + h).toFixed(2)}%`).join(', ')})`;
  return (
    <div className={css.wave} data-band={band} data-empty={!env || undefined} style={{ height }} role="img" aria-label={label ?? '소리의 모양'}>
      <div ref={ref} className={css.track} data-floor={floor ? '' : undefined} style={{ ['--n' as string]: bars.length }}>
        {clip && <div className={css.floor} style={{ clipPath: clip }} aria-hidden />}
        {env && mark && <div className={css.mark} data-on={markOn || undefined} style={{ left: `${(mark.from * 100).toFixed(2)}%`, width: `${((mark.to - mark.from) * 100).toFixed(2)}%` }} aria-hidden />}
        {bars.map((v, i) => {
          const h = Math.max(0.06, v);
          // with a floor, each bar's middle (the noise it contains) is muted; only the speech above it takes the colour
          const x = floor ? Math.max(0, (h - Math.min(h, floor[i]!)) / (2 * h)) * 100 : 0;
          return <span key={i} style={{ ['--h' as string]: h.toFixed(3), ...(floor ? { ['--x' as string]: `${x.toFixed(1)}%` } : {}) }} />;
        })}
      </div>
    </div>
  );
}
