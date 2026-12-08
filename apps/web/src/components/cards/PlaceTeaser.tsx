import { Link } from 'react-router';
import { Armchair, ArrowRight } from '@phosphor-icons/react';
import css from './PlaceTeaser.module.css';

/** Entry to 자리 고르기: a quiet surface block under the inverse together card (that one stays the only inverse). */
export function PlaceTeaser() {
  return (
    <Link to="/cards/place" className={`${css.teaser} sq`} viewTransition>
      <span className={css.icon} aria-hidden><Armchair size={24} /></span>
      <span className={css.head}>
        <b>자리 고르기</b>
        <small>식당·회의·창구에 가기 전 준비, 휴대폰으로 자리 소음 비교</small>
      </span>
      <ArrowRight size={20} weight="bold" aria-hidden className={css.arrow} />
    </Link>
  );
}
