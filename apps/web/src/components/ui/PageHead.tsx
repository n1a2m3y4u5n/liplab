import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { CaretLeft } from '@phosphor-icons/react';
import css from './PageHead.module.css';

type Props = {
  title: ReactNode;
  lead?: ReactNode;
  back?: { to: string; label: string };
  actions?: ReactNode;
  id?: string;
};

/** Sub-page header: one back link in the same place every time, a title, an optional short lead. */
export function PageHead({ title, lead, back, actions, id }: Props) {
  return (
    <header className={css.head}>
      {back && (
        <Link to={back.to} className={css.back} viewTransition>
          <CaretLeft size={20} weight="bold" aria-hidden />
          {back.label}
        </Link>
      )}
      <div className={css.row}>
        <h1 id={id} className={css.title}>{title}</h1>
        {actions && <div className={css.actions}>{actions}</div>}
      </div>
      {lead && <p className={css.lead}>{lead}</p>}
    </header>
  );
}
