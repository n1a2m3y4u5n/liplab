import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { CaretLeft } from '../icons/lite';
import css from './sub.module.css';

type Props = {
  back: { to: string; label: string };
  title: ReactNode;
  /** one or two short sentences under the title */
  lead?: ReactNode;
  /** a quiet pill under the lead ('참고용이에요', '미리보기, 언어재활사 검수 전') */
  tag?: ReactNode;
  /** something that acts on the whole screen, right of the title */
  aside?: ReactNode;
  id?: string;
};

/**
 * 연습 하위 화면(v4)의 머리: 뒤로 가기, 큰 제목(휴대폰 30px, PC 36px), 한 줄 설명. 개발 코드(L1, S2)나 가운뎃점 메타는
 * 넣지 않는다. 연습 탭 첫 화면(PracticeHome)과 같은 글자 크기라 탭을 오가도 제목이 튀지 않는다.
 */
export function SubHead({ back, title, lead, tag, aside, id }: Props) {
  return (
    <header className={css.head}>
      <Link to={back.to} className={css.back} viewTransition>
        <CaretLeft size={18} weight="bold" aria-hidden />
        {back.label}
      </Link>
      <div className={css.headRow}>
        <h1 id={id} className={css.title}>{title}</h1>
        {aside}
      </div>
      {lead && <p className={css.lead}>{lead}</p>}
      {tag && <p className={css.tag}>{tag}</p>}
    </header>
  );
}
