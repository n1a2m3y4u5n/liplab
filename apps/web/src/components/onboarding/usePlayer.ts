import { useCallback, useEffect, useRef, useState } from 'react';
import type { Playback } from '../../audio/engine';
import { guardedPlay } from './checkAudio';
import { comfortGainDb } from './checkStore';

/**
 * One sound at a time with its visible state. `play` resolves to the Playback once it has finished,
 * or to null when the AudioContext could not run (the caller opens the silence helper).
 */
export function usePlayer() {
  const [pb, setPb] = useState<Playback | null>(null);
  const [playing, setPlaying] = useState(false);
  const stopRef = useRef<() => void>(() => {});
  useEffect(() => () => stopRef.current(), []);

  const play = useCallback(async (buf: AudioBuffer, gainDb: number = comfortGainDb()) => {
    stopRef.current();
    const p = await guardedPlay(buf, gainDb);
    if (!p) return null;
    stopRef.current = p.stop;
    setPb(p);
    setPlaying(true);
    await p.done;
    setPlaying(false);
    return p;
  }, []);

  const stop = useCallback(() => {
    stopRef.current();
    setPlaying(false);
  }, []);

  return { pb, playing, play, stop };
}
