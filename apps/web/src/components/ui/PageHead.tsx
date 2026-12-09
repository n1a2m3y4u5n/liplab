import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { CaretLeft } from '../icons/lite';
import css from './PageHead.module.css';

type Props = {
  title: ReactNode;
  /** one short sentence under the title */
  lead?: ReactNode;
  back?: { to: string; label: string };
  /** something that acts on the whole screen, right of the title (keep it quiet: the screen's one main button goes in the content) */
  actions?: ReactNode;
  /** a measured line under the lead: real counts ("카드 24장, 고정 4장") */
  ledger?: ReactNode;
  id?: string;
};

/**
 * 세부 화면 머리 하나(결정 0017 §3): 뒤로가기 줄(44px) → 8px → 화면 제목(--t-page) → 8px → 설명 한 줄(--t-sub) → 28px → 내용.
 * 맨 위는 --detail-top. 어느 영역에서 열어도 제목의 왼쪽 끝과 윗선이 같다. 연습 쪽 SubHead도 같은 수치를 쓴다.
 */
export function PageHead({ title, lead, back, actions, ledger, id }: Props) {
  return (
    <header className={css.head}>
      {back && (
        <Link to={back.to} className={css.back} viewTransition>
          <CaretLeft size={18} weight="bold" aria-hidden />
          {back.label}
        </Link>
      )}
      <div className={css.row}>
        <h1 id={id} className={css.title}>{title}</h1>
        {actions && <div className={css.actions}>{actions}</div>}
      </div>
      {lead && <p className={css.lead}>{lead}</p>}
      {ledger && <p className={css.ledger}>{ledger}</p>}
    </header>
  );
}
