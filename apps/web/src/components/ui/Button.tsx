import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { Link, type LinkProps } from 'react-router';
import css from './Button.module.css';

/**
 * v6 공용 버튼:
 * - `primary`   짙은 먹색(--primary). 화면당 하나의 주 동작.
 * - `accent`    옵틱 틸(--accent). 데이터·특수 강조가 필요할 때만 제한 사용.
 * - `secondary` 흰 바탕 + 1px --control 테두리. 보조 동작.
 * - `quiet`     테두리 없는 텍스트 버튼. 취소·닫기·이동.
 * - `ink`       primary와 같은 먹색(기존 세션 호환).
 */
export type ButtonVariant = 'primary' | 'accent' | 'secondary' | 'quiet' | 'ink';
export type ButtonSize = 'md' | 'lg';

type Common = { variant?: ButtonVariant; size?: ButtonSize; icon?: ReactNode; iconEnd?: ReactNode; block?: boolean; children: ReactNode };

export const Button = forwardRef<HTMLButtonElement, Common & ButtonHTMLAttributes<HTMLButtonElement>>(
  function Button({ variant = 'primary', size = 'lg', icon, iconEnd, block, children, className, type = 'button', ...rest }, ref) {
    return (
      <button ref={ref} type={type} className={`${css.btn} ${className ?? ''}`} data-variant={variant} data-size={size} data-block={block || undefined} {...rest}>
        {icon}
        <span>{children}</span>
        {iconEnd}
      </button>
    );
  },
);

export function ButtonLink({ variant = 'primary', size = 'lg', icon, iconEnd, block, children, className, ...rest }: Common & LinkProps) {
  return (
    <Link className={`${css.btn} ${className ?? ''}`} data-variant={variant} data-size={size} data-block={block || undefined} {...rest}>
      {icon}
      <span>{children}</span>
      {iconEnd}
    </Link>
  );
}
