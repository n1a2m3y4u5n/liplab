import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { CaretRight } from '../icons/lite';
import css from './Lines.module.css';

/**
 * 줄 목록(디자인 v5): 판·테두리 상자 없이 위아래 선만. 이름은 왼쪽, 실제 값은 오른쪽(잉크), 꺾쇠. 줄 전체를 누른다.
 * 모든 허브와 세부 화면의 목록은 이 부품 하나로 쓴다(사장님 2026-12-09 "화면 구조가 너무 뒤죽박죽", "구차한 디자인 요소").
 * 이름 아래 작은 회색 설명 줄은 두지 않는다(결정 0020).
 */
export function Lines({ title, id, children, className }: { title?: string; id: string; children: ReactNode; className?: string }) {
  return (
    <section className={className ? `${css.sec} ${className}` : css.sec} aria-labelledby={title ? id : undefined} aria-label={title ? undefined : id}>
      {title && <h2 id={id} className={css.h2}>{title}</h2>}
      <ul className={css.list}>{children}</ul>
    </section>
  );
}

export function Line({ to, title, meta, onClick }: { to?: string; title: ReactNode; meta?: ReactNode; onClick?: () => void }) {
  const body = (
    <>
      <span className={css.title}>{title}</span>
      {meta !== undefined && meta !== null && meta !== false && <span className={css.meta}><span className="visually-hidden">, </span>{meta}</span>}
      <CaretRight size={18} weight="bold" aria-hidden className={css.chev} />
    </>
  );
  return (
    <li>
      {to ? (
        <Link to={to} className={css.line} viewTransition onClick={onClick}>{body}</Link>
      ) : (
        <button type="button" className={css.line} onClick={onClick}>{body}</button>
      )}
    </li>
  );
}
