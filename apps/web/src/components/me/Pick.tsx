import type { ReactNode } from 'react';
import { Check } from '@phosphor-icons/react';
import css from './Pick.module.css';

type Row<T extends string> = { value: T; label: string; /** 오른쪽 값 한 줄(17px, ink-2). 작은 회색 설명 줄은 두지 않는다 */ meta?: ReactNode };

/**
 * 고르기 줄(결정 0020): 1.5px 선으로 나눈 17px 한 줄. 이름은 왼쪽, 값은 오른쪽, 고른 줄은 보라 글자와 보라 원 안의 체크.
 * 아래에는 진짜 라디오·체크박스가 있다(공용 ChoiceList와 같은 접근성, 설명 줄 없이).
 */
export function PickRows<T extends string>({ name, legend, options, value, onChange, multiple, columns = 1 }: {
  name: string; legend: string; options: Row<T>[]; value: T | T[] | null; onChange: (v: T) => void; multiple?: boolean; columns?: 1 | 2;
}) {
  const on = (v: T) => (Array.isArray(value) ? value.includes(v) : value === v);
  return (
    <fieldset className={css.set}>
      <legend className="visually-hidden">{legend}</legend>
      <div className={css.rows} data-cols={columns}>
        {options.map((o) => (
          <label key={o.value} className={css.row} data-on={on(o.value) || undefined}>
            <input type={multiple ? 'checkbox' : 'radio'} name={name} value={o.value} checked={on(o.value)} onChange={() => onChange(o.value)} className="visually-hidden" />
            <span className={css.name}>{o.label}</span>
            {o.meta !== undefined && o.meta !== null && <span className={css.meta}><span className="visually-hidden">, </span>{o.meta}</span>}
            <span className={css.mark} data-multi={multiple || undefined} aria-hidden>{on(o.value) && <Check size={16} weight="bold" />}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

type Tile<T extends string> = { value: T; /** 큰 재료(숫자·글자) */ big: ReactNode; /** 이름 한 줄 */ label: string; aria?: string };

/** 고르기 타일: 큰 숫자나 글자 하나와 이름 한 줄. 고른 타일은 보라 면에 흰 글자(장소 준비의 어려움 칸과 같은 모양). */
export function PickTiles<T extends string>({ name, legend, options, value, onChange }: {
  name: string; legend: string; options: Tile<T>[]; value: T | null; onChange: (v: T) => void;
}) {
  return (
    <fieldset className={css.set}>
      <legend className="visually-hidden">{legend}</legend>
      <div className={css.tiles} style={{ ['--n' as string]: options.length }}>
        {options.map((o) => (
          <label key={o.value} className={css.tile} data-on={value === o.value || undefined}>
            <input type="radio" name={name} value={o.value} checked={value === o.value} onChange={() => onChange(o.value)} className="visually-hidden" aria-label={o.aria} />
            <span className={css.big} aria-hidden={o.aria ? true : undefined}>{o.big}</span>
            <span className={css.tileName} aria-hidden={o.aria ? true : undefined}>{o.label}</span>
            {value === o.value && <Check size={18} weight="bold" aria-hidden className={css.tileCheck} />}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
