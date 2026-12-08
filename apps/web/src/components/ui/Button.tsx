import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { Link, type LinkProps } from 'react-router';
import css from './Button.module.css';

/**
 * The only filled/outlined button in the app (critique 2026-12-09 §4).
 *
 * - `primary`   iris (`--action`). The one forward action of a screen: never two on one screen.
 * - `secondary` quiet fill + hairline. Every other action, including the confirm step of an
 *               irreversible action ("지우기") — deliberately calm, the words carry the weight.
 * - `quiet`     outline only. Cancel / close / "그대로 두기".
 * - `ink`       RESERVED. Ink fills are not a button style. The single documented exception is the
 *               "다음" after a wrong answer inside the session's '다시' sheet (Session.tsx), where an
 *               iris button would read as "you got it". Do not use it anywhere else.
 */
export type ButtonVariant = 'primary' | 'secondary' | 'quiet' | 'ink';
export type ButtonSize = 'md' | 'lg';

type Common = { variant?: ButtonVariant; size?: ButtonSize; icon?: ReactNode; block?: boolean; children: ReactNode };

export const Button = forwardRef<HTMLButtonElement, Common & ButtonHTMLAttributes<HTMLButtonElement>>(
  function Button({ variant = 'primary', size = 'lg', icon, block, children, className, type = 'button', ...rest }, ref) {
    return (
      <button ref={ref} type={type} className={`${css.btn} sq ${className ?? ''}`} data-variant={variant} data-size={size} data-block={block || undefined} {...rest}>
        {icon}
        <span>{children}</span>
      </button>
    );
  },
);

export function ButtonLink({ variant = 'primary', size = 'lg', icon, block, children, className, ...rest }: Common & LinkProps) {
  return (
    <Link className={`${css.btn} sq ${className ?? ''}`} data-variant={variant} data-size={size} data-block={block || undefined} {...rest}>
      {icon}
      <span>{children}</span>
    </Link>
  );
}
