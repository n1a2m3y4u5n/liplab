import { useEffect, useState } from 'react';
import type { Playback } from '../../audio/engine';
import type { SpecBar } from './SpectralWave';

/** The frequency band under the playhead, sampled ~8×/s: DOKA's listening arcs take this colour. */
export function usePlayheadBand(playback: Playback | null, bars: SpecBar[] | null): SpecBar['band'] {
  const [band, setBand] = useState<SpecBar['band']>('mid');
  useEffect(() => {
    if (!playback || !bars?.length) return;
    const ctx = playback.analyser.context;
    const id = window.setInterval(() => {
      const p = (ctx.currentTime - playback.startedAt) / playback.duration;
      if (p < 0 || p > 1) return;
      const b = bars[Math.min(bars.length - 1, Math.floor(p * bars.length))];
      if (b.h > 0.2) setBand(b.band);
    }, 120);
    return () => window.clearInterval(id);
  }, [playback, bars]);
  return band;
}
