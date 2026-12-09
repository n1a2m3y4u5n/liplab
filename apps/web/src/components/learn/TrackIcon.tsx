import { ChatsCircle, Ear, Microphone } from '../icons/lite';
import type { TrackId } from '../../learn/core';
import css from './TrackIcon.module.css';

/** 입술(가벼운 아이콘 묶음에 입 모양이 없어 직접 그린다) */
function Lips({ size }: { size: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="currentColor" aria-hidden>
      <path d="M2 12c2.5-3.2 5-4.6 7-4.6 1.2 0 2.2.6 3 1.2.8-.6 1.8-1.2 3-1.2 2 0 4.5 1.4 7 4.6-2.8 3.4-6 5.2-10 5.2S4.8 15.4 2 12zm4 .2c1.8.9 3.8 1.3 6 1.3s4.2-.4 6-1.3c-1.8-.5-3.8-.7-6-.7s-4.2.2-6 .7z" />
    </svg>
  );
}

/**
 * 학습 종류의 표지(결정 0018): 둥근 네모 칸 하나에 그림 하나. 색은 종류를 가르는 데만 쓴다
 * (듣기 하늘, 독화 보라, 말하기 민트, 상황 대화 복숭아). 글자 없이 쓰지 않는다: 늘 이름과 함께 놓는다.
 */
export function TrackIcon({ id, size = 40 }: { id: TrackId; size?: number }) {
  const g = Math.round(size * 0.55);
  return (
    <span className={css.icon} data-track={id} style={{ width: size, height: size, borderRadius: Math.round(size * 0.32) }} aria-hidden>
      {id === 'listen' ? <Ear size={g} weight="fill" /> : id === 'speak' ? <Microphone size={g} weight="fill" /> : id === 'talk' ? <ChatsCircle size={g} weight="fill" /> : <Lips size={g} />}
    </span>
  );
}
