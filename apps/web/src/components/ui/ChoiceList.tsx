import type { ReactNode } from 'react';
import { Check } from '@phosphor-icons/react';
import css from './ChoiceList.module.css';

export type Choice<T extends string> = { value: T; label: string; hint?: string; art?: ReactNode };

type Props<T extends string> = {
  name: string;
  legend: string;
  choices: Choice<T>[];
  value: T | T[] | null;
  onChange: (v: T) => void;
  multiple?: boolean;
  columns?: 1 | 2;
};

/** Big, labelled single/multi choice (onboarding, settings). Real radio/checkbox inputs for a11y. */
export function ChoiceList<T extends string>({ name, legend, choices, value, onChange, multiple, columns = 1 }: Props<T>) {
  const selected = (v: T) => (Array.isArray(value) ? value.includes(v) : value === v);
  return (
    <fieldset className={css.set}>
      <legend className="visually-hidden">{legend}</legend>
      <div className={css.list} data-cols={columns}>
        {choices.map((c) => (
          <label key={c.value} className={`${css.item} sq`} data-on={selected(c.value) || undefined}>
            <input
              type={multiple ? 'checkbox' : 'radio'}
              name={name}
              value={c.value}
              checked={selected(c.value)}
              onChange={() => onChange(c.value)}
              className="visually-hidden"
            />
            {c.art && <span className={css.art} aria-hidden>{c.art}</span>}
            <span className={css.text}>
              <b>{c.label}</b>
              {c.hint && <small>{c.hint}</small>}
            </span>
            <span className={css.mark} data-multi={multiple || undefined} aria-hidden>{selected(c.value) && <Check size={16} weight="bold" />}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
