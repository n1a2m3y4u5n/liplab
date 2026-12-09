import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { CaretRight } from '../icons/lite';
import css from './Row.module.css';

type RowsProps = {
  children: ReactNode;
  /** accessible name for the list when there is no visible heading */
  label?: string;
  /** false = no panel around the list (rows sit on the page with hairlines only) */
  framed?: boolean;
  className?: string;
};

/** A list of `Row`s: one panel, hairlines between rows. */
export function Rows({ children, label, framed = true, className }: RowsProps) {
  return (
    <ul className={`${css.rows} ${className ?? ''}`} data-framed={framed || undefined} aria-label={label}>
      {children}
    </ul>
  );
}

type RowProps = {
  title: ReactNode;
  description?: ReactNode;
  /** a Phosphor icon, or a 3D image (v3), in a 40px tile */
  icon?: ReactNode;
  /** the tile's meaning colour (Apple Settings); neutral grey when absent */
  tone?: 'blue' | 'green' | 'orange' | 'purple' | 'red' | 'sky' | 'peach' | 'mint' | 'lemon' | 'lavender';
  /**
   * The row's real value: a short measured text ("글자 100%", "3.2KB") or a small data graphic
   * (`TickMeter`). Moves under the description when the row is narrow.
   */
  value?: ReactNode;
  /** makes the whole row a link and adds the chevron */
  to?: string;
  /** controls after the row (e.g. a delete button); kept outside the link */
  trailing?: ReactNode;
  /** a short value ("81%") stays at the right even when the row is narrow */
  inline?: boolean;
};

/** The one list row (critique 2026-12-09 §4): icon · title · description · value · chevron. */
export function Row({ title, description, icon, tone, value, to, trailing, inline }: RowProps) {
  const body = (
    <>
      {icon && <span className={css.icon} data-tone={tone} aria-hidden>{icon}</span>}
      <span className={css.text}>
        <b className={css.title}>{title}</b>
        {description && <span className={css.desc}>{description}</span>}
      </span>
      {value !== undefined && value !== null && value !== false && <span className={css.value}>{value}</span>}
      {to && <CaretRight size={18} weight="bold" aria-hidden className={css.chev} />}
    </>
  );
  return (
    <li className={css.li}>
      {to ? (
        <Link to={to} className={css.row} data-link data-noicon={!icon || undefined} data-inline={inline || undefined} viewTransition>{body}</Link>
      ) : (
        <div className={css.row} data-noicon={!icon || undefined} data-inline={inline || undefined}>{body}</div>
      )}
      {trailing && <span className={css.trailing}>{trailing}</span>}
    </li>
  );
}
