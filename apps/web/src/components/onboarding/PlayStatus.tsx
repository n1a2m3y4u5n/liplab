import { SpeakerHigh, SpeakerNone } from '@phosphor-icons/react';
import css from './PlayStatus.module.css';

/** The words that go with every sound: "재생 중" while it plays (and what it is), quiet text otherwise. */
export function PlayStatus({ playing, what, idle = '멈춤' }: { playing: boolean; what?: string; idle?: string }) {
  return (
    <span className={css.status} data-on={playing || undefined} role="status" aria-live="polite">
      {playing ? <SpeakerHigh size={16} weight="bold" aria-hidden /> : <SpeakerNone size={16} aria-hidden />}
      <span>{playing ? '재생 중' : idle}</span>
      {playing && what && <em>{what}</em>}
    </span>
  );
}
