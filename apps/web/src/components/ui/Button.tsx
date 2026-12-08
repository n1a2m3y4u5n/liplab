import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { Link, type LinkProps } from 'react-router';
import css from './Button.module.css';

type Variant = 'primary' | 'secondary' | 'quiet' | 'ink';
type Size = 'md' | 'lg';

type Common = { variant?: Variant; size?: Size; icon?: ReactNode; block?: boolean; children: ReactNode };

export const Button = forwardRef<HTMLButtonElement, Common & ButtonHTMLAttributes<HTMLButtonElement>>(
  function Button({ variant = 'primary', size = 'lg', icon, block, children, className, ...rest }, ref) {
    return (
      <button ref={ref} type="button" className={`${css.btn} sq ${className ?? ''}`} data-variant={variant} data-size={size} data-block={block || undefined} {...rest}>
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
