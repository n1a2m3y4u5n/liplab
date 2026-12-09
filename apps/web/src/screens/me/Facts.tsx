import { Fragment, type ReactNode } from 'react';
import m from './me.module.css';

export type Fact = { t: ReactNode; d: ReactNode; key?: string };

/**
 * 한 줄 표(결정 0020 §4): 왼쪽 굵은 이름, 오른쪽 짧은 값(ink) 한 줄씩. '굵은 이름 + 이어지는 회색 문단' 대신 쓴다.
 * numbered면 이름 앞에 옅은 보라 원 숫자(이렇게 돼요 같은 순서).
 */
export function Facts({ items, numbered, className, label }: { items: Fact[]; numbered?: boolean; className?: string; label?: string }) {
  return (
    <dl className={`${m.facts} ${className ?? ''}`} aria-label={label}>
      {items.map((x, i) => (
        <Fragment key={x.key ?? (typeof x.t === 'string' ? x.t : i)}>
          <dt>{numbered && <span className={m.factNo} aria-hidden>{i + 1}</span>}{x.t}</dt>
          <dd>{x.d}</dd>
        </Fragment>
      ))}
    </dl>
  );
}
