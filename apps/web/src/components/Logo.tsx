import { squirclePath } from '../lib/shape';
import css from './Logo.module.css';

const DOT = squirclePath(12, 12, 11, 11, 4.2, 48);

/** Wordmark "liplab": the i's tittle is a tiny DOKA squircle with eyes. */
export function Logo({ height = 24 }: { height?: number }) {
  return (
    <span className={css.logo} style={{ fontSize: height }} role="img" aria-label="LIPLAB">
      <span aria-hidden>l</span>
      <span className={css.i} aria-hidden>
        ı
        <svg viewBox="0 0 24 24" className={css.tittle}>
          <path d={DOT} fill="var(--doka-body)" />
          <circle cx="8.6" cy="11" r="2.1" fill="var(--doka-ink)" />
          <circle cx="15.8" cy="11" r="2.1" fill="var(--doka-ink)" />
        </svg>
      </span>
      <span aria-hidden>plab</span>
    </span>
  );
}
