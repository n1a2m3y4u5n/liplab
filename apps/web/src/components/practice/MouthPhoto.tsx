import css from './MouthPhoto.module.css';

/**
 * 입모양 작은 칸: 그 글자를 크게 쓴 옅은 보라 칸. 입모양 그림은 실사 3D 얼굴(components/lips/Mover, 독화 수업의 JamoFace)만
 * 쓴다. 두상 캡처 사진(사장님 2026-12-09 "모델을 캡처해놓은 것들이 너무 ㅈ구려")과 만화 입 그림은 쓰지 않는다.
 * 꾸밈 칸이라 읽기 도구에는 숨기고, 글자는 둘러싼 링크·제목이 말한다.
 */
export function MouthPhoto({ jamo, size = 'md', className }: { jamo: string; size?: 'sm' | 'md' | 'lg' | 'xl'; chip?: boolean; className?: string }) {
  return (
    <span className={className ? `${css.tile} ${className}` : css.tile} data-size={size} aria-hidden>
      <b className={css.big}>{jamo}</b>
    </span>
  );
}
