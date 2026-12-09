import { Link } from 'react-router';
import { ArrowDown, ArrowUp, CornersOut, PushPin } from '@phosphor-icons/react';
import { Highlight, SituationTag } from '../../components/cards/meta';
import { cardActions, type RequestCard } from '../../state/cards';
import css from './CardRow.module.css';

type Props = {
  card: RequestCard;
  deck: string; // which deck show mode swipes through
  query?: string;
  showSituation?: boolean;
  flash?: boolean;
  /** 고치기 mode: the sentence opens the editor and up/down move it within its situation */
  editing?: boolean;
  first?: boolean;
  last?: boolean;
  /** only one row per card may carry the view-transition name */
  morph?: boolean;
};

/**
 * One request card as a hairline row (v4: rows, not stacked shadow tiles). Normal mode: the sentence opens show mode
 * and the pin is the only other control. 고치기 mode: the sentence opens the editor, with move up/down beside it.
 */
export function CardRow({ card, deck, query = '', showSituation, flash, editing, first, last, morph = true }: Props) {
  const meta = showSituation || card.custom || card.uses > 0;
  return (
    <div className={css.row} data-flash={flash || undefined} data-editing={editing || undefined}>
      <Link to={editing ? `/cards/${card.id}/edit` : `/cards/show/${card.id}?deck=${deck}`} className={css.hit} viewTransition>
        <span className={css.text} style={editing || !morph ? undefined : { viewTransitionName: `card-${card.id}` }}>
          <Highlight text={card.text} query={query} />
        </span>
        {card.note && <span className={css.note}><Highlight text={card.note} query={query} /></span>}
        {meta && (
          <span className={css.meta}>
            {showSituation && <SituationTag situation={card.situation} />}
            {card.custom && <span>내가 만든 카드</span>}
            {card.uses > 0 && <span className="mono">{card.uses}번 보여 줬어요</span>}
          </span>
        )}
        <span className="visually-hidden">{editing ? ', 고치기' : ', 크게 보여 주기'}</span>
      </Link>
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
            <span className={css.open} aria-hidden><CornersOut size={20} weight="bold" /></span>
          </>
        )}
      </div>
    </div>
  );
}
