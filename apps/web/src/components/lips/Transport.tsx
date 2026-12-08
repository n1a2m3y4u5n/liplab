import { useLayoutEffect, useMemo, useRef } from 'react';
import { ArrowClockwise, CaretLeft, CaretRight, Pause, Play, Repeat } from '@phosphor-icons/react';
import type { Track } from '@liplab/avatar-motion';
import { Button } from '../ui/Button';
import { Segmented } from '../ui/Segmented';
import type { LipClock } from './clock';
import { stepSyllable } from './Stage';
import { trackFor } from './tracks';
import css from './Transport.module.css';

export type Speed = 1 | 0.5;

/**
 * Tracks for `words` at `speed`, kept on one clock. A new word starts from the beginning; a new speed keeps the place
 * (the same moment of the word, stretched), so slowing down mid-word does not jump.
 */
export function useClockTracks(clock: LipClock, words: string[], speed: number): Track[] {
  const key = words.join('|');
  const tracks = useMemo(() => key.split('|').map((w) => trackFor(w, speed)), [key, speed]);
  const dur = Math.max(...tracks.map((t) => t.duration));
  const prev = useRef<{ key: string; dur: number } | null>(null);
  useLayoutEffect(() => {
    const p = prev.current;
    const t = p && p.key === key ? clock.t * (dur / p.dur) : 0;
    clock.setDuration(dur);
    clock.seek(t);
    prev.current = { key, dur };
  }, [clock, key, dur]);
  return tracks;
}

export const SPEEDS = [
  { value: 1 as Speed, label: <>보통<small className={`${css.x} mono`}>1×</small></>, aria: '보통 빠르기 1배' },
  { value: 0.5 as Speed, label: <>천천히<small className={`${css.x} mono`}>0.5×</small></>, aria: '천천히 0.5배' },
];

type Props = {
  clock: LipClock;
  playing: boolean;
  looping: boolean;
  /** the track the syllable steps follow (the first one in a comparison) */
  track: Track;
  speed: Speed;
  onSpeed: (s: Speed) => void;
  /** called when the learner starts playback (lesson counts as seen) */
  onPlay?: () => void;
  /** syllable stepping and loop (viewer); a comparison has play + speed only */
  full?: boolean;
  playLabel?: string;
};

/** Play / pause, syllable steps, loop and speed for one clock. Play is a secondary button: the screen's one primary is elsewhere. */
export function Transport({ clock, playing, looping, track, speed, onSpeed, onPlay, full = true, playLabel = '보기' }: Props) {
  const atEnd = !playing && clock.t >= clock.duration - 1e-3;
  return (
    <div className={css.transport} data-full={full || undefined}>
      <div className={css.main}>
        <Button
          variant="secondary"
          size="lg"
          className={css.play}
          icon={playing ? <Pause size={20} weight="fill" aria-hidden /> : atEnd ? <ArrowClockwise size={20} weight="bold" aria-hidden /> : <Play size={20} weight="fill" aria-hidden />}
          onClick={() => {
            if (!playing) onPlay?.();
            clock.toggle();
          }}
        >
          {playing ? '멈추기' : atEnd ? '다시 보기' : playLabel}
        </Button>
        <Segmented label="빠르기" value={speed} options={SPEEDS} onChange={onSpeed} />
      </div>
      {full && (
        <div className={css.more}>
          <Button variant="quiet" size="md" icon={<CaretLeft size={18} weight="bold" aria-hidden />} onClick={() => stepSyllable(clock, track, -1)}>
            앞 음절
          </Button>
          <Button variant="quiet" size="md" className={css.next} icon={<CaretRight size={18} weight="bold" aria-hidden />} onClick={() => stepSyllable(clock, track, 1)}>
            다음 음절
          </Button>
          <Button
            variant="quiet"
            size="md"
            icon={<Repeat size={18} weight="bold" aria-hidden />}
            aria-pressed={looping}
            onClick={() => {
              clock.setLoop(!looping);
              if (!looping && !clock.playing) {
                onPlay?.();
                clock.play();
              }
            }}
          >
            {looping ? '반복 켬' : '반복'}
          </Button>
        </div>
      )}
    </div>
  );
}
