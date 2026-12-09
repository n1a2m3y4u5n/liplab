import type { HTMLAttributes, ReactNode } from 'react';
import css from './Panel.module.css';

export type PanelTone = 'surface' | 'raised' | 'accent';

type Props = {
  tone?: PanelTone;
  title?: ReactNode;
  titleId?: string;
  meta?: ReactNode;
  action?: ReactNode;
  flush?: boolean;
  children: ReactNode;
} & Omit<HTMLAttributes<HTMLElement>, 'title'>;

/**
 * v6 공용 패널: 그림자 없이 1px 테두리(--border)와 톤 단계(--surface / --raised)로 구분한다.
 * 제목 줄이 있으면 1px 내부 선(--rule)으로 머리와 본문을 나눈다.
 */
export function Panel({
  tone = 'surface',
  title,
  titleId,
  meta,
  action,
  flush = false,
  className,
  children,
  ...rest
}: Props) {
  const hasHead = Boolean(title || meta || action);
  const Tag = title ? 'section' : 'div';
  return (
    <Tag
      className={className ? `${css.panel} ${className}` : css.panel}
      data-tone={tone}
      data-flush={flush || undefined}
      aria-labelledby={title && titleId ? titleId : undefined}
      {...rest}
    >
      {hasHead && (
        <div className={css.head}>
          <div className={css.headLeft}>
            {title && <h2 id={titleId} className={css.title}>{title}</h2>}
            {meta && <span className={css.meta}>{meta}</span>}
          </div>
          {action && <div className={css.action}>{action}</div>}
        </div>
      )}
      <div className={css.body}>{children}</div>
    </Tag>
  );
}
