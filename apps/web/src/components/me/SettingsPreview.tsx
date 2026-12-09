import { ArrowClockwise, Check, Play } from '@phosphor-icons/react';
import { Waveform } from '../Waveform';
import css from './SettingsPreview.module.css';

// a fixed envelope ("사") so the preview shows the real waveform style without playing anything
const ENV = [0.1, 0.18, 0.32, 0.5, 0.62, 0.7, 0.66, 0.6, 0.72, 0.9, 1, 0.94, 0.86, 0.78, 0.7, 0.62, 0.55, 0.48, 0.4, 0.33, 0.26, 0.2, 0.15, 0.1];

/** A miniature of the v4 practice question (round play button, one question, three answers) built from the real
 *  tokens, so every display setting shows here at once. */
export function SettingsPreview() {
  return (
    <figure className={`${css.preview} sq`} aria-label="설정 미리 보기: 연습 문항 모습">
      <figcaption className={css.cap}>연습 화면은 이렇게 보여요</figcaption>
      <div className={css.head}>
        <p className={css.ask}>잘 듣고 고르세요</p>
        <p className={css.prompt}>어느 소리였어요?</p>
      </div>
      <span className={css.play} aria-hidden><Play size={30} weight="fill" /></span>
      <div className={css.wave}><Waveform env={ENV} playback={null} band="high" height={36} label="소리 모양 예시" /></div>
      <div className={css.opts} aria-hidden>
        <span className={`${css.opt} sq`} data-state="correct">사<Check size={18} weight="bold" /></span>
        <span className={`${css.opt} sq`} data-state="retry">자<ArrowClockwise size={16} weight="bold" /></span>
        <span className={`${css.opt} sq`}>차</span>
      </div>
      <p className={css.body}>‘사’를 들었어요. 첫소리 ㅅ이에요.</p>
    </figure>
  );
}
