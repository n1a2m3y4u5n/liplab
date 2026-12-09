import { Link } from 'react-router';
import { ArrowDown, ArrowUp, CornersOut, PushPin } from '@phosphor-icons/react';
import { Highlight } from '../../components/cards/meta';
import { cardActions, SITUATION_LABEL, type RequestCard } from '../../state/cards';
import css from './CardRow.module.css';

type Props = {
  card: RequestCard;
  deck: string; // 크게 보여 주기에서 넘겨 볼 묶음
  query?: string;
  showSituation?: boolean;
  flash?: boolean;
  /** 고치기 모드: 문장을 누르면 고치는 화면, 위·아래로 상황 안 순서를 바꾼다 */
  editing?: boolean;
  first?: boolean;
  last?: boolean;
  /** 화면 전환 이름은 카드마다 한 줄만 가질 수 있다 */
  morph?: boolean;
};

/**
 * 카드 한 장 = 한 줄(결정 0020). 문장은 17px 이상 굵게, 그 아래 작은 회색 줄은 없다. 오른쪽 값 하나(상황 이름이나
 * 보여 준 횟수, 같은 줄)와 이름 붙은 단추 둘('고정', '크게': 그림만 있던 단추가 무엇인지 몰랐다, 전문가 채점 2026-12-09).
 * 덧붙이는 말은 찾은 말이 거기 있을 때만 같은 크기로 잇는다. 고치기 모드: 문장을 누르면 고치는 화면, 오른쪽은 위로·아래로.
 */
export function CardRow({ card, deck, query = '', showSituation, flash, editing, first, last, morph = true }: Props) {
  const q = query.trim();
  const noteHit = !!q && !!card.note && card.note.includes(q) && !card.text.includes(q);
  const value = showSituation ? SITUATION_LABEL[card.situation] : card.uses > 0 ? `${card.uses}번` : card.custom ? '내 카드' : null;
  const valueSr = showSituation ? ' 카드' : card.uses > 0 ? ' 보여 줬어요' : card.custom ? ', 내가 만든 카드' : '';
  return (
    <div className={css.row} data-flash={flash || undefined} data-editing={editing || undefined}>
      <Link to={editing ? `/cards/${card.id}/edit` : `/cards/show/${card.id}?deck=${deck}`} className={css.hit} viewTransition>
        <span className={css.words}>
          <span className={css.text} style={editing || !morph ? undefined : { viewTransitionName: `card-${card.id}` }}>
            <Highlight text={card.text} query={q} />
          </span>
          {noteHit && <span className={css.note}> <Highlight text={card.note!} query={q} /></span>}
        </span>
        {value && <span className={css.value}>{value}<span className="visually-hidden">{valueSr}</span></span>}
        <span className="visually-hidden">{editing ? ', 고치기' : ', 크게 보여 주기'}</span>
      </Link>
      <div className={css.side}>
        {editing ? (
          <>
            <button type="button" className={css.icon} disabled={first} onClick={() => cardActions.move(card.id, -1)} aria-label={`위로: ${card.text}`}>
              <ArrowUp size={20} weight="bold" aria-hidden />
            </button>
            <button type="button" className={css.icon} disabled={last} onClick={() => cardActions.move(card.id, 1)} aria-label={`아래로: ${card.text}`}>
              <ArrowDown size={20} weight="bold" aria-hidden />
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
              <span className={css.word} aria-hidden>고정</span>
            </button>
            <span className={css.open} aria-hidden><CornersOut size={20} weight="bold" /><span className={css.word}>크게</span></span>
          </>
        )}
      </div>
    </div>
  );
}
