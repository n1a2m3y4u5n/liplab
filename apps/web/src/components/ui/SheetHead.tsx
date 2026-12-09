import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { CaretLeft } from '../icons/lite';
import css from './SheetHead.module.css';

type Props = {
  title: ReactNode;
  titleId?: string;
  /** 제목 바로 아래 한 줄(핵심 사실이나 현재 상태). 인터페이스 설명문은 넣지 않는다. */
  summary?: ReactNode;
  /** 세부 화면에서만 쓰는 상위 경로 링크 */
  back?: { to: string; label: string };
  /** 오른쪽 주요 동작 버튼 또는 상태 표시 */
  actions?: ReactNode;
  /** 제목 위 또는 옆에 붙는 간결한 메타 줄(예: 오늘 연습 시간) */
  meta?: ReactNode;
};

/**
 * v6 화면 머리 묶음:
 * 모든 시트 화면이 같은 왼쪽 기준선과 높낮이 비율로 시작한다.
 * h1(26~28px) + 핵심 한 줄 + 우측 동작.
 */
export function SheetHead({ title, titleId, summary, back, actions, meta }: Props) {
  return (
    <header className={css.head}>
      {back && (
        <Link to={back.to} className={css.back} viewTransition>
          <CaretLeft size={18} weight="bold" aria-hidden />
          <span>{back.label}</span>
        </Link>
      )}
      <div className={css.row}>
        <div className={css.left}>
          {meta && <p className={css.meta}>{meta}</p>}
          <h1 id={titleId} className={css.title}>{title}</h1>
          {summary && <p className={css.summary}>{summary}</p>}
        </div>
        {actions && <div className={css.actions}>{actions}</div>}
      </div>
    </header>
  );
}
