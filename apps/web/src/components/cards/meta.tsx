import { Bank, ChatsCircle, ForkKnife, Hospital, Phone, UsersThree, type Icon } from '@phosphor-icons/react';
import type { Situation, Tone } from '../../state/cards';
import css from './meta.module.css';

export const SITUATION_ICON: Record<Situation, Icon> = {
  hospital: Hospital,
  office: Bank,
  meeting: UsersThree,
  restaurant: ForkKnife,
  phone: Phone,
  general: ChatsCircle,
};

/** The card's colour band, drawn as a short tick (never a side stripe). */
export function ToneMark({ tone, size = 'md' }: { tone: Tone; size?: 'md' | 'lg' }) {
  return <i className={css.mark} data-tone={tone} data-size={size} aria-hidden />;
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
