import { lazy, Suspense } from 'react';
import { Navigate } from 'react-router';
import { Logo } from '../components/Logo';
import { useRecommend } from '../learn/core';
import { useProfile } from '../state/profile';
import css from './Home.module.css';

/**
 * 오늘 (결정 0019): 시안 A '무대'(screens/today/Today.tsx). 무대는 학습 종류 넷의 실제 재료(소리 모양·3D 얼굴·목소리 선·
 * 병원 첫 말)와 듣기 단원 자료를 읽어서 첫 묶음 밖에서 불러온다(크기 예산). 불러오는 동안 같은 자리에 제목과 빈 무대를 둔다.
 */
const Today = lazy(async () => ({ default: (await import('./today/Today')).Today }));

function Waiting() {
  const rec = useRecommend();
  const name = useProfile((p) => p.label);
  const title = rec.recommended === 'listen' ? rec.plan.step.title : rec.next?.lead ?? rec.next?.title ?? rec.level.title;
  return (
    <div className={`${css.page} hub`} aria-busy>
      <div className={css.bar}><Logo height={24} /></div>
      <div className={css.top}>
        <p className={css.hello}>{name ? `${name}님, ` : ''}오늘은</p>
        <p className={css.title}>{title}</p>
      </div>
      <div className={css.stage} />
    </div>
  );
}

export function Home() {
  const onboarded = useProfile((p) => p.onboarded);
  if (!onboarded) return <Navigate to="/welcome" replace />;
  return (
    <Suspense fallback={<Waiting />}>
      <Today />
    </Suspense>
  );
}
