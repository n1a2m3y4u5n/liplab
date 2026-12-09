/**
 * 마스코트 자리(2026-12-09 사용자 지시로 3D 말랑이 그림을 걷어 냄). 부르는 곳이 많아 형식만 남기고 아무것도 그리지 않는다.
 * 소리 높낮이 색(Band)은 듣기 화면들이 함께 쓴다.
 */
export type DokaState = 'idle' | 'listening' | 'watching' | 'correct' | 'retry' | 'resting' | 'cheer';
export type Band = 'low' | 'mid' | 'high';

type Props = {
  state?: DokaState;
  size?: number;
  band?: Band;
  title?: string;
  className?: string;
};

export function Doka(_props: Props) {
  return null;
}
