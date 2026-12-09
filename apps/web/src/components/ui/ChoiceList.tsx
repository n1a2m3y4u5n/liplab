import type { ReactNode } from 'react';
import { Check } from '@phosphor-icons/react';
import css from './ChoiceList.module.css';

export type Choice<T extends string> = {
  value: T;
  label: string;
  hint?: string;
  art?: ReactNode;
  /** a measured count shown in mono after the label (e.g. cards in a situation) */
  count?: number;
};

type Props<T extends string> = {
  name: string;
  legend: string;
  choices: Choice<T>[];
  value: T | T[] | null;
  onChange: (v: T) => void;
  multiple?: boolean;
  /** list: big rows (default). grid: compact tiles. chips: one scrolling line of pills (filters). */
  layout?: 'list' | 'grid' | 'chips';
  /** list/grid columns from 600px up (grid uses 2 below that when 3 is asked) */
  columns?: 1 | 2 | 3;
  /** show the legend as a visible label instead of hiding it */
  showLegend?: boolean;
  /**
   * v4 (decision 0015): `lines` = big-text rows split by hairlines, a violet check on the chosen one (no grey pills,
   * no empty circles). list/grid only; chips ignore it. Default `cells` keeps the older filled cells.
   */
  look?: 'cells' | 'lines';
};

/**
 * The one "pick one / pick many" control (critique 2026-12-09 §4). Selected = iris tint + 2px action
 * ring + a check: colour, line and shape together. Real radio/checkbox inputs underneath for a11y.
 * For 2–4 short values use `Segmented`; for on/off use `Toggle`.
 */
export function ChoiceList<T extends string>({ name, legend, choices, value, onChange, multiple, layout = 'list', columns = 1, showLegend, look = 'cells' }: Props<T>) {
  const selected = (v: T) => (Array.isArray(value) ? value.includes(v) : value === v);
  return (
    <fieldset className={css.set}>
      <legend className={showLegend ? css.legend : 'visually-hidden'}>{legend}</legend>
      <div className={css.list} data-layout={layout} data-cols={columns} data-look={look}>
        {choices.map((c) => {
          const on = selected(c.value);
          return (
            <label key={c.value} className={`${css.item} sq`} data-on={on || undefined}>
              <input
                type={multiple ? 'checkbox' : 'radio'}
                name={name}
                value={c.value}
                checked={on}
                onChange={() => onChange(c.value)}
                className="visually-hidden"
              />
              {layout === 'chips' ? (
                <>
                  {on ? <Check size={16} weight="bold" aria-hidden className={css.chipCheck} /> : c.art && <span className={css.chipArt} aria-hidden>{c.art}</span>}
                  <span className={css.chipLabel}>{c.label}</span>
                  {c.count !== undefined && <span className={`${css.count} mono`}>{c.count}</span>}
                </>
              ) : (
                <>
                  {c.art && <span className={css.art} aria-hidden>{c.art}</span>}
                  <span className={css.text}>
                    <b>{c.label}{c.count !== undefined && <span className={`${css.count} mono`}> {c.count}</span>}</b>
                    {c.hint && <small>{c.hint}</small>}
                  </span>
                  <span className={css.mark} data-multi={multiple || undefined} aria-hidden>{on && <Check size={layout === 'grid' ? 14 : 16} weight="bold" />}</span>
                </>
              )}
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
