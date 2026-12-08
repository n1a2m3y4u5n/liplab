import type { ReactNode } from 'react';
import { m as motion } from 'motion/react';
import { ArrowClockwise, Play, SpeakerHigh, SpeakerSlash } from '@phosphor-icons/react';
import { Doka, type Band, type DokaState } from '../../../components/Doka';
import { Waveform } from '../../../components/Waveform';
import { PRESS, useCalm } from '../../../components/ui/useCalm';
import type { Voice } from '../../../state/practice';
import { VOICE_NAME, type ClipState, type Playing, type UnitClip } from './audio';
import css from './Pad.module.css';

export type Rate = 1 | 0.8;

type Props = {
  clip: UnitClip | null;
  state: ClipState;
  playing: Playing | null;
  /** the frequency band of the sound that tells the options apart; null = a whole sentence, drawn in ink */
  band: Band | null;
  plays: number;
  onPlay: () => void;
  rate: Rate;
  setRate: (r: Rate) => void;
  voice: Voice;
  doka: DokaState;
  /** the stretch to mark on the waveform (keyword / number), as fractions of the clip */
  mark?: { from: number; to: number } | null;
  label: string;
  /** keep the sound's shape hidden (counting, length, 있음·없음 would be read off it): the bars show time only */
  conceal?: boolean;
  /** what made the sound, when it isn't a plain recorded voice ('기계로 만든 소리', '… · 전화 음질') */
  source?: string;
  /** offer 보통/천천히 (not for sounds made on the device: slowing them changes their pitch) */
  rated?: boolean;
  children?: ReactNode;
};

const FLAT = Array.from({ length: 48 }, () => 0.14);

/** The sound pad: Doka over the card, the clip's real shape, one play button, the rate, and whose voice this is. */
export function Pad({ clip, state, playing, band, plays, onPlay, rate, setRate, voice, doka, mark, label, conceal, source, rated = true, children }: Props) {
  const calm = useCalm();
  const part = playing?.part;
  const span = clip && part ? { start: -part.from, len: clip.dur, total: part.to - part.from } : null;
  const broken = state === 'failed' || state === 'none';
  return (
    <div className={`${css.pad} sq`} data-playing={playing ? '' : undefined} data-tone={band ? undefined : 'ink'}>
      <div className={css.dokaSpot}><Doka state={doka} size={64} band={band ?? 'mid'} /></div>
      <div className={css.waveWrap}>
        <Waveform
          env={plays === 0 ? null : conceal ? FLAT : clip?.env ?? null}
          playback={playing?.pb ?? null}
          span={span}
          mark={conceal ? null : mark ?? null}
          markOn={!!part}
          noise={conceal ? null : clip?.floor ?? null}
          steady={conceal}
          band={band ?? 'mid'}
          height={84}
          label={conceal ? '소리 모양은 답한 뒤에 보여 줘요' : label}
        />
      </div>
      {broken ? (
        <p className={css.honest}>
          <SpeakerSlash size={20} aria-hidden />
          <span><b>이 문제는 소리를 불러오지 못했어요.</b> 건너뛰고 다음 문제로 가요. 기록에는 남지 않아요.</span>
        </p>
      ) : (
        <div className={css.controls}>
          <motion.button
            type="button"
            className={`${css.play} sq`}
            onClick={onPlay}
            disabled={!clip}
            whileTap={calm ? undefined : { scale: 0.94 }}
            transition={PRESS}
            aria-keyshortcuts="Space"
          >
            {plays === 0 ? <Play size={28} weight="fill" aria-hidden /> : <ArrowClockwise size={26} weight="bold" aria-hidden />}
            <span>{!clip ? '준비 중' : plays === 0 ? '소리 듣기' : '다시 듣기'}</span>
          </motion.button>
          {rated && <div className={css.rate} role="radiogroup" aria-label="빠르기">
            {([1, 0.8] as const).map((r) => (
              <button key={r} type="button" role="radio" aria-checked={rate === r} onClick={() => setRate(r)}>
                {r === 1 ? '보통' : '천천히'}
                <small className="mono">{r === 1 ? '1×' : '0.8×'}</small>
              </button>
            ))}
          </div>}
        </div>
      )}
      {children}
      <p className={css.voice}>
        <SpeakerHigh size={16} aria-hidden />
        {source ?? <>기계 생성 음성 · {VOICE_NAME[clip?.voice ?? voice]}</>}
      </p>
    </div>
  );
}
