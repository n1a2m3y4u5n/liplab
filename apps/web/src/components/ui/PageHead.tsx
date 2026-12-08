import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { CaretLeft } from '@phosphor-icons/react';
import css from './PageHead.module.css';

type Props = {
  title: ReactNode;
  /** one or two short sentences under the title */
  lead?: ReactNode;
  back?: { to: string; label: string };
  /** buttons/links that act on the whole screen, right of the title */
  actions?: ReactNode;
  /** a mono identifier before the title (e.g. "L3") — an id, not a label */
  code?: string;
  /** a measured line under the lead: real counts in mono ("카드 24장 · 고정 4장") */
  ledger?: ReactNode;
  id?: string;
};

/**
 * The one screen header (critique 2026-12-09 §4). Tab screens (no `back`) get the large title;
 * screens under a tab (with `back`) get one step smaller. Position, spacing and sizes are the same
 * in every area, so the title never jumps between tabs.
 */
export function PageHead({ title, lead, back, actions, code, ledger, id }: Props) {
  return (
    <header className={css.head} data-level={back ? 'sub' : 'tab'}>
      {back && (
        <Link to={back.to} className={css.back} viewTransition>
          <CaretLeft size={20} weight="bold" aria-hidden />
          {back.label}
        </Link>
      )}
      <div className={css.row}>
        <h1 id={id} className={css.title}>
          {code && <span className={`${css.code} mono`}>{code}</span>}
          {title}
        </h1>
        {actions && <div className={css.actions}>{actions}</div>}
      </div>
      {lead && <p className={css.lead}>{lead}</p>}
      {ledger && <p className={css.ledger}>{ledger}</p>}
    </header>
  );
}
