import { useId } from 'react';
import css from './Logo.module.css';

/** Wordmark "liplab": the i's tittle is 말랑이 (DOKA), the round mochi, drawn small: a lit lavender ball with eyes. */
export function Logo({ height = 24 }: { height?: number }) {
  const id = useId();
  return (
    <span className={css.logo} style={{ fontSize: height }} role="img" aria-label="립랩">
      <span aria-hidden>l</span>
      <span className={css.i} aria-hidden>
        ı
        <svg viewBox="0 0 24 24" className={css.tittle}>
          <defs>
            <radialGradient id={`${id}b`} cx="38%" cy="30%" r="75%">
              <stop offset="0" stopColor="#c9bbff" />
              <stop offset="0.55" stopColor="#9277ff" />
              <stop offset="1" stopColor="#6a4cf0" />
            </radialGradient>
          </defs>
          <ellipse cx="12" cy="13" rx="11" ry="10.2" fill={`url(#${id}b)`} />
          <ellipse cx="8.4" cy="7.6" rx="3.4" ry="2" fill="#ffffff" opacity="0.45" transform="rotate(-24 8.4 7.6)" />
          <ellipse cx="8.6" cy="13" rx="1.6" ry="2" fill="#1e1640" />
          <ellipse cx="15.4" cy="13" rx="1.6" ry="2" fill="#1e1640" />
          <circle cx="9.1" cy="12.3" r="0.55" fill="#ffffff" />
          <circle cx="15.9" cy="12.3" r="0.55" fill="#ffffff" />
        </svg>
      </span>
      <span aria-hidden>plab</span>
    </span>
  );
}
