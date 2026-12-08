import { Link } from 'react-router';
import { ArrowRight, LinkSimple } from '@phosphor-icons/react';
import { useTogether } from './useTogether';
import css from './TogetherTeaser.module.css';

/** Entry to "나와 대화하는 법": shows the real first lines, not a promo. */
export function TogetherTeaser() {
  const t = useTogether();
  const lines = t.lines.filter((l) => l.on);
  return (
    <Link to="/cards/together" className={`${css.teaser} sq`} viewTransition>
      <span className={css.head}>
        <b>나와 대화하는 법</b>
        <small><LinkSimple size={16} aria-hidden /> 링크로 보내는 함께 카드 · {lines.length}가지 부탁</small>
      </span>
      <ol className={css.lines}>
        {lines.slice(0, 3).map((l, i) => (
          <li key={l.id}><span className="mono" aria-hidden>{String(i + 1).padStart(2, '0')}</span>{l.text}</li>
        ))}
      </ol>
      <span className={css.foot}>
        고치고 보내기 <ArrowRight size={18} weight="bold" aria-hidden />
      </span>
    </Link>
  );
}
