import { useState } from 'react';
import { lipsKeyFor, lipsPhoto } from '../../lips/photos';
import css from './MouthPhoto.module.css';

/**
 * 입모양 한 장: 실사 얼굴 렌더(lips/photos.ts)에 그 글자를 붙여 보여 준다. 사진이 없는 소리(혀·이로 만드는 자음)나
 * 배포 빌드(사진 없음), 불러오기 실패 때는 같은 자리에 그 글자를 크게 쓴 옅은 보라 칸을 둔다. 만화 입 그림은 쓰지 않는다.
 * xl은 수업 화면의 주인공 사진(16:10). 사진이 늦게 오는 동안 칸은 --paper-2 바탕으로 비어 보이지 않는다.
 * 꾸밈 그림이라 읽기 도구에는 숨기고, 글자는 둘러싼 링크·제목이 말한다.
 */
export function MouthPhoto({ jamo, size = 'md', chip = true, className }: { jamo: string; size?: 'sm' | 'md' | 'lg' | 'xl'; chip?: boolean; className?: string }) {
  const key = lipsKeyFor(jamo);
  const src = key ? lipsPhoto(key) : null;
  const [failed, setFailed] = useState(false);
  const photo = !!src && !failed;
  return (
    <span className={className ? `${css.tile} ${className}` : css.tile} data-size={size} data-photo={photo || undefined} aria-hidden>
      {photo ? (
        <>
          <img src={src} alt="" onError={() => setFailed(true)} decoding="async" loading="lazy" />
          {chip && <b className={css.chip}>{jamo}</b>}
        </>
      ) : (
        <b className={css.big}>{jamo}</b>
      )}
    </span>
  );
}
