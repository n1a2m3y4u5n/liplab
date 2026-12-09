import type { ReactNode } from 'react';
import { m as motion } from 'motion/react';
import { ArrowClockwise, Play, SpeakerHigh, SpeakerSlash } from '@phosphor-icons/react';
import { Waveform } from '../../../components/Waveform';
import { PRESS, useCalm } from '../../../components/ui/useCalm';
import { SNR } from '../../../listen/snr';
import type { Voice } from '../../../state/practice';
import { VOICE_NAME, type ClipState, type Playing, type UnitClip } from './audio';
import css from './Pad.module.css';

/** the frequency band a sound sits in (as the waveform colours it) */
type Band = 'low' | 'mid' | 'high';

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
  /** the stretch to mark on the waveform (keyword / number), as fractions of the clip */
  mark?: { from: number; to: number } | null;
  label: string;
  /** keep the sound's shape hidden (counting, length, 있음·없음 would be read off it): the bars show time only */
  conceal?: boolean;
  /** what made the sound, when it isn't a plain recorded voice ('기계로 만든 소리', '…, 전화 음질') */
  source?: string;
  /** offer 보통/천천히 (not for sounds made on the device: slowing them changes their pitch) */
  rated?: boolean;
  /** L6 소음: the speech-to-noise gap now (dB); drawn as five noise steps so the moving level is seen, not hidden */
  snr?: number | null;
  /** answered: '다음'이 주 행동이라 다시 듣기는 흰 원 + 보라 테두리(꽉 찬 보라 단추는 하나) */
  answered?: boolean;
  children?: ReactNode;
};

const FLAT = Array.from({ length: 48 }, () => 0.14);

/** 1 (quietest noise) … 5 (noise as loud as the speech) */
const noiseStep = (snr: number) => Math.max(1, Math.min(5, Math.round(((SNR.ceil - snr) / (SNR.ceil - SNR.floor)) * 4) + 1));

/**
 * 듣기 단원의 소리 무대(결정 0020, 듣기 연습 Session과 같은 결): 하늘색 면 안에 큰 둥근 재생 단추, 그 아래 소리 모양,
 * 빠르기, 누구 목소리인지. 마스코트 없음.
 */
export function Pad({ clip, state, playing, band, plays, onPlay, rate, setRate, voice, mark, label, conceal, source, rated = true, snr = null, answered, children }: Props) {
  const calm = useCalm();
  const part = playing?.part;
  const span = clip && part ? { start: -part.from, len: clip.dur, total: part.to - part.from } : null;
  const broken = state === 'failed' || state === 'none';
  const cap = !clip ? '준비 중' : plays === 0 ? '소리 듣기' : '다시 듣기';
  const step = snr === null ? null : noiseStep(snr);
  return (
    <div className={css.pad} data-playing={playing ? '' : undefined} data-answered={answered || undefined} data-tone={band ? undefined : 'ink'}>
      {broken ? (
        <p className={css.honest}>
          <SpeakerSlash size={20} aria-hidden />
          <span><b>이 문제는 소리를 불러오지 못했어요.</b> 건너뛰고 다음 문제로 가요. 기록에는 남지 않아요.</span>
        </p>
      ) : (
        <div className={css.playSpot}>
          <motion.button
            type="button"
            className={css.play}
            onClick={onPlay}
            disabled={!clip}
            whileTap={calm ? undefined : { scale: 0.95 }}
            transition={PRESS}
            aria-keyshortcuts="Space"
          >
            {plays === 0 ? <Play size={52} weight="fill" aria-hidden /> : <ArrowClockwise size={48} weight="bold" aria-hidden />}
            <span className="visually-hidden">{cap}</span>
          </motion.button>
          <span className={css.playCap} aria-hidden>{cap}</span>
        </div>
      )}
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
          height={72}
          label={conceal ? '소리 모양은 답한 뒤에 보여 줘요' : label}
        />
      </div>
      {!broken && rated && (
        <div className={css.rate} role="radiogroup" aria-label="빠르기">
          {/* 천천히를 먼저(듣기 연습·독화와 같은 순서) */}
          {([0.8, 1] as const).map((r) => (
            <button key={r} type="button" role="radio" aria-checked={rate === r} onClick={() => setRate(r)}>
              {r === 1 ? '보통' : '천천히'}
            </button>
          ))}
        </div>
      )}
      {children}
      {step !== null && (
        <p className={css.noise}>
          <span className={css.noiseDots} role="img" aria-label={`소음 단계 5단계 중 ${step}`}>
            {[1, 2, 3, 4, 5].map((i) => <i key={i} data-on={i <= step || undefined} />)}
          </span>
          <span>소음 {step}단계, 두 번 연달아 맞히면 소음이 커져요</span>
        </p>
      )}
      <p className={css.voice}>
        <SpeakerHigh size={16} aria-hidden />
        {source ?? <>기계 생성 음성, {VOICE_NAME[clip?.voice ?? voice]}</>}
      </p>
    </div>
  );
}
