import { Bank, ChatsCircle, ForkKnife, Hospital, Phone, UsersThree, type Icon } from '@phosphor-icons/react';
import { SITUATION_LABEL, type Situation } from '../../state/cards';
import css from './meta.module.css';

/** v3: the 3D art (public/f3d) beside a situation's heading */
export const SITUATION_ART: Record<Situation, string> = {
  hospital: 'hospital', office: 'office', meeting: 'meeting', restaurant: 'restaurant', phone: 'phone', general: 'balloon',
};

export const SITUATION_ICON: Record<Situation, Icon> = {
  hospital: Hospital,
  office: Bank,
  meeting: UsersThree,
  restaurant: ForkKnife,
  phone: Phone,
  general: ChatsCircle,
};

/**
 * Where a card belongs: its situation icon + name, in ink. Situations are never colour-coded —
 * coral · saffron · iris mean sound frequency only (03-brand §3.1).
 */
export function SituationTag({ situation }: { situation: Situation }) {
  const Icon = SITUATION_ICON[situation];
  return (
    <span className={css.tag}>
      <Icon size={16} aria-hidden />
      {SITUATION_LABEL[situation]}
    </span>
  );
}

/** Highlight the matched part of a search, without changing the words. */
export function Highlight({ text, query }: { text: string; query: string }) {
  const q = query.trim();
  if (!q) return <>{text}</>;
  const i = text.indexOf(q);
  if (i < 0) return <>{text}</>;
  return (
    <>
      {text.slice(0, i)}
      <mark className={css.hit}>{text.slice(i, i + q.length)}</mark>
      {text.slice(i + q.length)}
    </>
  );
}
