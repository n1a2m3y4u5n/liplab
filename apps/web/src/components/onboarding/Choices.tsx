import type { ReactNode } from 'react';
import { Check } from '@phosphor-icons/react';
import css from './Choices.module.css';

export type ChoiceItem<T extends string> = {
  value: T;
  label: string;
  /** 이름 뒤에 같은 크기로 잇는 한마디(작은 회색 둘째 줄로 내리지 않는다, 결정 0020) */
  hint?: string;
  /** 칸 왼쪽의 그림(평소 듣기 상황 그림, 듣는 길 그림). 색 네모에 넣지 않고 그대로 둔다 */
  art?: ReactNode;
};

type Props<T extends string> = {
  name: string;
  legend: string;
  choices: ChoiceItem<T>[];
  value: T | T[] | null;
  onChange: (v: T) => void;
  multiple?: boolean;
  /** 600px부터 2칸, 1024px부터 3칸까지 */
  columns?: 1 | 2 | 3;
  /** art 크기: 'icon'은 28px 그림, 'picture'는 상황 그림(가로 96px) */
  art?: 'icon' | 'picture';
  /** 'tile': PC(1024 이상)에서 그림을 위에, 글을 아래에 두는 큰 칸(듣는 길처럼 칸이 여럿일 때) */
  shape?: 'row' | 'tile';
};

/**
 * 첫 시작 화면들의 고르기 칸(결정 0020). 1.5px 선 칸 하나에 이름(굵게)과 한마디(같은 크기, 같은 잉크색, 보통 굵기)를 한 문단으로 쓴다.
 * 고르면 옅은 보라 면, 보라 테두리, 보라 원 체크(색·선·모양 셋으로 보인다). 아래에는 실제 radio/checkbox가 있다.
 */
export function Choices<T extends string>({ name, legend, choices, value, onChange, multiple, columns = 1, art = 'icon', shape = 'row' }: Props<T>) {
  const on = (v: T) => (Array.isArray(value) ? value.includes(v) : value === v);
  return (
    <fieldset className={css.set}>
      <legend className="visually-hidden">{legend}</legend>
      <div className={css.list} data-cols={columns} data-shape={shape}>
        {choices.map((c) => {
          const sel = on(c.value);
          return (
            <label key={c.value} className={`${css.item} sq`} data-on={sel || undefined} data-art={c.art ? art : undefined}>
              <input
                type={multiple ? 'checkbox' : 'radio'}
                name={name}
                value={c.value}
                checked={sel}
                onChange={() => onChange(c.value)}
                className="visually-hidden"
              />
              {c.art && <span className={css.art} aria-hidden>{c.art}</span>}
              <span className={css.text}>
                <b>{c.label}</b>
                {c.hint && <><span className="visually-hidden">,</span> {c.hint}</>}
              </span>
              <span className={css.mark} data-multi={multiple || undefined} aria-hidden>
                {sel && <Check size={16} weight="bold" />}
              </span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
