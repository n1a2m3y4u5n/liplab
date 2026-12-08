import { useEffect, useRef } from 'react';
import css from './LiveWave.module.css';

const BARS = 56;

type Props = {
  analyser: AnalyserNode | null;
  recording: boolean;
  onLevel?: (level: number) => void;
  label?: string;
};

/**
 * Live microphone waveform. Each bar is ~60 ms of real loudness (RMS); while recording, each bar
 * takes the colour of where that moment's energy sits (spectral centroid: coral low → saffron mid → iris high).
 * Idle-but-listening bars stay grey. ~16 updates/s: alive, not jittery.
 */
export function LiveWave({ analyser, recording, onLevel, label = '지금 마이크로 들어오는 소리' }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const rec = useRef(recording);
  rec.current = recording;
  const level = useRef(onLevel);
  level.current = onLevel;

  useEffect(() => {
    const el = ref.current;
    if (!el || !analyser) return;
    const bars = Array.from(el.children) as HTMLElement[];
    const time = new Uint8Array(analyser.fftSize);
    const freq = new Uint8Array(analyser.frequencyBinCount);
    const hzPerBin = analyser.context.sampleRate / analyser.fftSize;
    const hist: { h: number; b: string }[] = Array.from({ length: BARS }, () => ({ h: 0, b: '' }));
    let raf = 0;
    let last = 0;
    const tick = (t: number) => {
      raf = requestAnimationFrame(tick);
      if (t - last < 60) return;
      last = t;
      analyser.getByteTimeDomainData(time);
      let s = 0;
      for (const v of time) { const x = (v - 128) / 128; s += x * x; }
      const rms = Math.min(1, Math.sqrt(s / time.length) * 5);
      analyser.getByteFrequencyData(freq);
      let num = 0;
      let den = 0;
      for (let i = 2; i < freq.length; i++) { num += i * hzPerBin * freq[i]; den += freq[i]; }
      const centroid = den ? num / den : 0;
      const band = !rec.current || rms < 0.04 ? '' : centroid < 900 ? 'low' : centroid < 3500 ? 'mid' : 'high';
      hist.shift();
      hist.push({ h: rms, b: band });
      for (let i = 0; i < BARS; i++) {
        bars[i].style.setProperty('--h', Math.max(0.05, hist[i].h).toFixed(3));
        bars[i].dataset.b = hist[i].b;
      }
      level.current?.(rms);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [analyser]);

  return (
    <div ref={ref} className={css.wave} data-live={!!analyser || undefined} data-rec={recording || undefined} role="img" aria-label={label}>
      {Array.from({ length: BARS }, (_, i) => <span key={i} />)}
    </div>
  );
}
