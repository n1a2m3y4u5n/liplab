import type { ReactNode } from 'react';
import css from './Badge.module.css';

export type BadgeTone = 'neutral' | 'accent' | 'positive' | 'warning' | 'danger';

/**
 * v6 상태 배지: 옅은 틴트 + 같은 계열 짙은 잉크(4.5:1 이상), 글자 15px 하한 준수.
 * 제목 위 장식 배지(eyebrow)로는 쓰지 않고, 목록 행·상태 표시 옆에만 둔다.
 */
export function Badge({ tone = 'neutral', children, className }: { tone?: BadgeTone; children: ReactNode; className?: string }) {
  return (
    <span className={className ? `${css.badge} ${className}` : css.badge} data-tone={tone}>
      {children}
    </span>
  );
}
