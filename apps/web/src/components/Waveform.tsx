import { useEffect, useRef } from 'react';
import { level, type Playback } from '../audio/engine';
import css from './Waveform.module.css';

type Props = {
  env: number[] | null;
  playback: Playback | null;
  band?: 'low' | 'mid' | 'high';
  height?: number;
  label?: string;
};

/**
 * Bars are the sound's real envelope. While playing, bars light up in time with the audio
 * and the playhead bar breathes with the live level. No decoration: the motion is the sound.
 */
export function Waveform({ env, playback, band = 'high', height = 72, label }: Props) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el || !playback) return;
    const bars = Array.from(el.children) as HTMLElement[];
    const ctx = playback.analyser.context;
    let raf = 0;
    const tick = () => {
      const t = (ctx.currentTime - playback.startedAt) / playback.duration;
      const p = Math.max(0, Math.min(1, t));
      const idx = Math.floor(p * bars.length);
      const lv = level(playback.analyser);
      bars.forEach((b, i) => {
        b.dataset.on = i < idx ? '1' : i === idx ? 'head' : '';
        if (i === idx) b.style.setProperty('--boost', String(1 + lv * 0.5));
        else b.style.removeProperty('--boost');
      });
      if (p < 1) raf = requestAnimationFrame(tick);
      else bars.forEach((b) => { b.dataset.on = '1'; b.style.removeProperty('--boost'); });
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playback]);

  const bars = env ?? Array.from({ length: 40 }, () => 0.08);
  return (
    <div
      ref={ref}
      className={css.wave}
      data-band={band}
      data-empty={!env || undefined}
      style={{ height }}
      role="img"
      aria-label={label ?? '소리의 모양'}
    >
      {bars.map((v, i) => (
        <span key={i} style={{ ['--h' as string]: Math.max(0.06, v).toFixed(3) }} />
      ))}
    </div>
  );
}
