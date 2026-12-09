import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { CaretLeft } from '../icons/lite';
import css from './sub.module.css';

type Props = {
  back: { to: string; label: string };
  title: ReactNode;
  /** one short sentence under the title */
  lead?: ReactNode;
  /** a quiet small line under the lead (privacy note). Not for 개발·검수 문구: those go to a footnote (결정 0017) */
  tag?: ReactNode;
  /** something that acts on the whole screen, right of the title */
  aside?: ReactNode;
  id?: string;
};

/**
 * 세부 화면 틀(결정 0017)의 머리: 뒤로가기 줄(44px) → 8px → 화면 제목(--t-page/800) → 8px → 설명 한 줄(--t-sub) → 28px → 내용.
 * 개발 코드(L1, S2)나 가운뎃점 메타는 넣지 않는다. 본문 폭·왼쪽 시작점은 sub.module.css의 .page/.inner가 정한다.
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
