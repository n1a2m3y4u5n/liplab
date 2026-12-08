import { useId, type KeyboardEvent, type ReactNode } from 'react';
import { m as motion } from 'motion/react';
import { useCalm } from './useCalm';
import css from './Segmented.module.css';

export type Segment<T extends string | number> = { value: T; label: ReactNode; icon?: ReactNode; aria?: string };

type Props<T extends string | number> = {
  label: string;
  value: T;
  options: Segment<T>[];
  onChange: (v: T) => void;
  size?: 'md' | 'lg';
};

/** Radiogroup with a sliding thumb. Arrow keys move the choice (roving tabindex). */
export function Segmented<T extends string | number>({ label, value, options, onChange, size = 'md' }: Props<T>) {
  const id = useId();
  const calm = useCalm();
  const idx = options.findIndex((o) => o.value === value);
  const onKey = (e: KeyboardEvent) => {
    const d = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
    if (!d) return;
    e.preventDefault();
    const next = options[(idx + d + options.length) % options.length];
    onChange(next.value);
    const el = (e.currentTarget as HTMLElement).querySelector<HTMLButtonElement>(`[data-v="${String(next.value)}"]`);
    el?.focus();
  };
  return (
    <div className={css.seg} role="radiogroup" aria-label={label} data-size={size} onKeyDown={onKey} style={{ ['--n' as string]: options.length }}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button
            key={String(o.value)}
            type="button"
            role="radio"
            aria-checked={on}
            aria-label={o.aria}
            tabIndex={on ? 0 : -1}
            data-v={String(o.value)}
            className={css.opt}
            onClick={() => onChange(o.value)}
          >
            {on && (
              <motion.span
                layoutId={`seg-${id}`}
                className={css.thumb}
                transition={calm ? { duration: 0 } : { type: 'spring', stiffness: 520, damping: 38 }}
              />
            )}
            <span className={css.inner}>{o.icon}{o.label}</span>
          </button>
        );
      })}
    </div>
  );
}
