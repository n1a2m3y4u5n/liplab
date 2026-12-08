import { useEffect, useRef } from 'react';
import { level, type Playback } from '../../audio/engine';
import { activeRange } from './checkAudio';
import css from './SpectralWave.module.css';

export type SpecBar = { h: number; band: 'low' | 'mid' | 'high' };

/**
 * Envelope bars coloured by where each slice's energy sits: zero-crossing rate is a cheap, honest
 * estimate of the dominant frequency (vowels low/mid, ㅅ·ㅎ hiss high). Same thresholds as the sound
 * map: < 900 Hz coral, < 3.5 kHz saffron, above iris.
 */
export function spectralBars(buf: AudioBuffer, bins = 56): SpecBar[] {
  const d = buf.getChannelData(0);
  const [a, b] = activeRange(buf);
  const win = Math.max(1, Math.floor(buf.sampleRate * 0.01));
  const frames: { e: number; f: number }[] = [];
  for (let i = a; i + win <= b; i += win) {
    let s = 0;
    let z = 0;
    for (let j = i; j < i + win; j++) {
      s += d[j] * d[j];
      if (j > i && (d[j] >= 0) !== (d[j - 1] >= 0)) z++;
    }
    frames.push({ e: Math.sqrt(s / win), f: (z / 2) * (buf.sampleRate / win) });
  }
  const peak = Math.max(...frames.map((x) => x.e), 1e-6);
  const out: SpecBar[] = [];
  for (let k = 0; k < bins; k++) {
    const s0 = Math.floor((k / bins) * frames.length);
    const s1 = Math.max(s0 + 1, Math.floor(((k + 1) / bins) * frames.length));
    const seg = frames.slice(s0, s1);
    const e = Math.max(...seg.map((x) => x.e), 0);
    const w = seg.reduce((s, x) => s + x.e, 0) || 1;
    const f = seg.reduce((s, x) => s + x.f * x.e, 0) / w;
    out.push({ h: Math.pow(e / peak, 0.7), band: f < 900 ? 'low' : f < 3500 ? 'mid' : 'high' });
  }
  return out;
}

type Props = { bars: SpecBar[] | null; playback: Playback | null; height?: number; label?: string   /** draw only what has been heard so far: nothing ahead of the playhead (used where seeing the shape would give the answer) */
  trace?: boolean;
};

export function SpectralWave({ bars, playback, height = 96, label, trace }: Props) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el || !playback) return;
    const spans = Array.from(el.children) as HTMLElement[];
    const ctx = playback.analyser.context;
    el.dataset.live = '1';
    let raf = 0;
    const tick = () => {
      const p = Math.max(0, Math.min(1, (ctx.currentTime - playback.startedAt) / playback.duration));
      const idx = Math.floor(p * spans.length);
      const lv = level(playback.analyser);
      spans.forEach((s, i) => {
        s.dataset.on = i < idx ? '1' : i === idx ? 'head' : '';
        s.style.setProperty('--boost', i === idx ? String(1 + lv * 0.45) : '1');
      });
      if (p < 1) raf = requestAnimationFrame(tick);
      else {
        delete el.dataset.live;
        spans.forEach((s) => { s.dataset.on = ''; s.style.setProperty('--boost', '1'); });
      }
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      delete el.dataset.live;
      spans.forEach((s) => { s.dataset.on = ''; s.style.setProperty('--boost', '1'); });
    };
  }, [playback]);

  const list = bars ?? Array.from({ length: 56 }, () => ({ h: 0.06, band: 'mid' as const }));
  return (
    <div ref={ref} className={css.wave} data-empty={!bars || undefined} data-trace={trace || undefined} style={{ height }} role="img" aria-label={label ?? '소리의 모양'}>
      {list.map((b, i) => (
        <span key={i} data-band={b.band} style={{ ['--h' as string]: Math.max(0.05, b.h).toFixed(3) }} />
      ))}
    </div>
  );
}
