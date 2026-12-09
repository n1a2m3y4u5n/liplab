import { Check } from '@phosphor-icons/react';
import css from './Chips.module.css';

export type Chip<T extends string> = { value: T; label: string; count?: number; disabled?: boolean };

type Props<T extends string> = {
  name: string;
  legend: string;
  showLegend?: boolean;
  options: Chip<T>[];
  value: T | T[] | null;
  onChange: (v: T) => void;
  multiple?: boolean;
};

/**
 * 대화 화면들의 고르기 알약(결정 0017): 줄바꿈으로 모두 보이고(가로 넘침·잘림 없음), 높이 44px, 고른 것은 단색 보라와 체크.
 * 아래에는 진짜 radio/checkbox가 있다.
 */
export function Chips<T extends string>({ name, legend, showLegend, options, value, onChange, multiple }: Props<T>) {
  const on = (v: T) => (Array.isArray(value) ? value.includes(v) : value === v);
  return (
    <fieldset className={css.set}>
      <legend className={showLegend ? css.legend : 'visually-hidden'}>{legend}</legend>
      <div className={css.list}>
        {options.map((o) => {
          const picked = on(o.value);
          return (
            <label key={o.value} className={css.chip} data-on={picked || undefined} data-off={o.disabled || undefined}>
              <input
                type={multiple ? 'checkbox' : 'radio'}
                name={name}
                value={o.value}
                checked={picked}
                disabled={o.disabled}
                onChange={() => onChange(o.value)}
                className="visually-hidden"
              />
              {picked && <Check size={16} weight="bold" aria-hidden />}
              <span>{o.label}</span>
              {o.count !== undefined && <span className={`${css.count} num`}>{o.count}</span>}
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
