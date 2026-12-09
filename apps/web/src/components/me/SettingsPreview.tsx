import { ArrowClockwise, Check, Play, SpeakerHigh } from '@phosphor-icons/react';
import { Waveform } from '../Waveform';
import css from './SettingsPreview.module.css';

// a fixed envelope ("사") so the preview shows the real waveform style without playing anything
const ENV = [0.1, 0.18, 0.32, 0.5, 0.62, 0.7, 0.66, 0.6, 0.72, 0.9, 1, 0.94, 0.86, 0.78, 0.7, 0.62, 0.55, 0.48, 0.4, 0.33, 0.26, 0.2, 0.15, 0.1];

/**
 * 보기 설정 미리 보기: 연습 문항(Session)과 같은 모양을 작게. 왼쪽 정렬 질문, 보라 테 두른 둥근 재생 버튼, '눌러서 들어요',
 * 기계 생성 음성 표시, 소리 모양, 큰 글자 보기 칸. 크기는 rem이라 글자 크기를 바꾸면 이 그림도 함께 커진다.
 */
export function SettingsPreview() {
  return (
    <figure className={`${css.preview} sq`} aria-label="미리 보기: 연습 문항 모습">
      <figcaption className={css.cap}>연습 화면은 이렇게 보여요</figcaption>
      <div className={css.head}>
        <p className={css.ask}>잘 듣고 고르세요</p>
        <p className={css.prompt}>어느 소리였어요?</p>
      </div>
      <div className={css.stage} aria-hidden>
        <span className={css.play}><Play size={34} weight="fill" /></span>
        <span className={css.playCap}>눌러서 들어요</span>
        <span className={css.voice}><SpeakerHigh size={14} /> 기계 생성 음성, 여성 1</span>
        <div className={css.wave}><Waveform env={ENV} playback={null} band="high" height={40} label="소리 모양 예시" /></div>
      </div>
      <div className={css.opts} aria-hidden>
        <span className={`${css.opt} sq`} data-state="correct" data-key="1"><span className={css.syl}>사</span><Check size={20} weight="bold" /></span>
        <span className={`${css.opt} sq`} data-state="retry" data-key="2"><span className={css.syl}>자</span><ArrowClockwise size={18} weight="bold" /></span>
        <span className={`${css.opt} sq`} data-key="3"><span className={css.syl}>차</span></span>
      </div>
    </figure>
  );
}
