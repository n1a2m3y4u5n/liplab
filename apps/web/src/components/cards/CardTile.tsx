import { Link } from 'react-router';
import { ArrowDown, ArrowsOutSimple, ArrowUp, PushPin } from '@phosphor-icons/react';
import { cardActions, type RequestCard } from '../../state/cards';
import { TickMeter } from '../ui/ProgressTicks';
import { Highlight, SituationTag } from './meta';
import css from './CardTile.module.css';

type Props = {
  card: RequestCard;
  deck: string; // which deck show mode should swipe through
  size?: 'lg' | 'md';
  query?: string;
  showSituation?: boolean;
  flash?: boolean;
  /** 고치기 mode: reorder + edit controls instead of opening show mode */
  editing?: boolean;
  first?: boolean;
  last?: boolean;
  /** only one tile per card may carry the view-transition name (pinned cards also appear in their group) */
  morph?: boolean;
};

/**
 * One request card. Normal mode: the whole tile opens show mode (stretched link) and the pin is the
 * only other control. Editing mode: the tile becomes an edit link with move up/down beside it.
 * The sentence carries a view-transition name so it grows into show mode.
 */
export function CardTile({ card, deck, size = 'md', query = '', showSituation, flash, editing, first, last, morph = true }: Props) {
  return (
    <article className={`${css.tile} sq`} data-size={size} data-flash={flash || undefined} data-editing={editing || undefined}>
      <div className={css.body}>
        {(showSituation || card.custom || card.uses > 0) && (
          <span className={css.top}>
            {showSituation && <SituationTag situation={card.situation} />}
            {card.custom && <span className={css.meta}>내가 만든 카드</span>}
            {card.uses > 0 && (
              <span className={css.uses}>
                <TickMeter value={card.uses} total={10} size="sm" label={`지금까지 ${card.uses}번 보여 줬어요`} />
                <span className="mono" aria-hidden>{card.uses}회</span>
              </span>
            )}
          </span>
        )}
        <Link
          to={editing ? `/cards/${card.id}/edit` : `/cards/show/${card.id}?deck=${deck}`}
          className={css.hit}
          viewTransition
        >
          <span className={css.text} style={editing || !morph ? undefined : { viewTransitionName: `card-${card.id}` }}>
            <Highlight text={card.text} query={query} />
          </span>
          <span className="visually-hidden">{editing ? ', 고치기' : ', 크게 보여 주기'}</span>
        </Link>
        {card.note && <p className={css.note}><Highlight text={card.note} query={query} /></p>}
      </div>

      <div className={css.side}>
        {editing ? (
          <>
            <button type="button" className={css.icon} disabled={first} onClick={() => cardActions.move(card.id, -1)} aria-label={`위로: ${card.text}`}>
              <ArrowUp size={20} aria-hidden />
            </button>
            <button type="button" className={css.icon} disabled={last} onClick={() => cardActions.move(card.id, 1)} aria-label={`아래로: ${card.text}`}>
              <ArrowDown size={20} aria-hidden />
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              className={css.icon}
              aria-pressed={card.pinned}
              aria-label={card.pinned ? `고정 풀기: ${card.text}` : `맨 위에 고정: ${card.text}`}
              onClick={() => cardActions.togglePin(card.id)}
            >
              <PushPin size={20} weight={card.pinned ? 'fill' : 'regular'} aria-hidden />
            </button>
            {size === 'lg' && <span className={css.open} aria-hidden><ArrowsOutSimple size={18} weight="bold" /></span>}
          </>
        )}
      </div>
    </article>
  );
}
