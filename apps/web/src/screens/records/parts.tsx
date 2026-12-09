import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { CaretLeft } from '../../components/icons/lite';
import css from './Records.module.css';

/**
 * 기록 화면 머리(결정 0020 §3): 뒤로 한 줄 → 굵은 제목(2rem, PC 2.5rem) → 필요할 때만 17px 진한 글 한 줄.
 * 제목 아래 작은 회색 설명은 두지 않는다.
 */
export function Head({ back, title, line, id }: { back: { to: string; label: string }; title: string; line?: ReactNode; id?: string }) {
  return (
    <header className={css.head}>
      <Link to={back.to} className={css.back} viewTransition>
        <CaretLeft size={18} weight="bold" aria-hidden />
        {back.label}
      </Link>
      <h1 id={id} className={css.title}>{title}</h1>
      {line && <p className={css.line}>{line}</p>}
    </header>
  );
}

/**
 * 기록 제목에서 자모 묶음을 뺀 수업 이름: '센소리 ㅂ·ㅍ, ㄷ·ㅌ 구별'(예전 기록) → '거센소리 구별'. 자모는 옆에 따로 쓴다.
 * 예전 이름 '센소리'는 학습 탭 이름 '거센소리'로 맞춘다(전문가 채점: 화면마다 이름이 달랐다).
 */
export const lessonName = (title: string, focus: string) =>
  title.replace(/(^|[^거])센소리/g, '$1거센소리').replace(/\s*[ㄱ-ㅣ](?:\s*·\s*[ㄱ-ㅣ])+/g, '').replace(/\s*,\s*/g, ' ').replace(/\s+·\s+/g, ', ').replace(/\s{2,}/g, ' ').trim()
  || letters(focus);

/** 'ㅂ·ㅍ·ㄷ·ㅌ' → 'ㅂ ㅍ ㄷ ㅌ' (가운뎃점 없이 띄어 쓴다) */
export const letters = (focus: string) => focus.split(/\s*[·,]\s*/).filter(Boolean).join(' ');
