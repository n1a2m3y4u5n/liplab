import { useId } from 'react';
import { radioKeys, rovingTab } from './radioKeys';
import css from './EffortScale.module.css';

/** 힘듦 척도의 양 끝 낱말(같이 쓰는 이름, 2026-12-09). 마침·장소·노트가 모두 이 둘을 쓴다 */
export const EFFORT_ENDS = ['편해요', '힘들어요'] as const;
const STEPS = [1, 2, 3, 4, 5] as const;

/** 읽기 프로그램에 읽히는 칸 이름: 숫자가 먼저(‘2’), 양 끝에만 낱말을 붙인다 */
const stepName = (k: number) => (k === 1 ? `1, ${EFFORT_ENDS[0]}` : k === 5 ? `5, ${EFFORT_ENDS[1]}` : String(k));

type Props = {
  value: number | null;
  onChange: (v: number) => void;
  /** 묶음 이름: 보이는 질문(h2·label)의 id. 없으면 label을 쓴다 */
  labelledBy?: string;
  label?: string;
  /** 'tile'은 색 면 판(회색·하늘) 위, 'page'는 흰 바탕 위 — 안 고른 칸 테두리만 다르다 */
  on?: 'tile' | 'page';
};

/**
 * 힘듦 척도(전문가 3차 채점 2026-12-09, 사용성 4번: 마침·장소·노트가 네 모양이던 것을 하나로).
 * 숫자 1~5 칸 다섯, 그 아래 양 끝 '편해요'·'힘들어요'를 늘 보인다. 칸 안에는 숫자만(휴대폰에서도 꺾이지 않게).
 * radiogroup: 화살표로 옮기며 고르고, 탭으로는 고른 칸(없으면 첫 칸) 하나에만 닿는다.
 * 고른 칸은 옅은 보라 면 + 보라 안쪽 선(꽉 찬 보라는 화면의 주 단추에만, 결정 0020 7항).
 */
export function EffortScale({ value, onChange, labelledBy, label, on = 'tile' }: Props) {
  const id = useId();
  return (
    <div className={css.scale} data-on={on}>
      <div
        className={css.steps}
        role="radiogroup"
        aria-labelledby={labelledBy}
        aria-label={labelledBy ? undefined : label}
        aria-describedby={`${id}-ends`}
        onKeyDown={radioKeys}
      >
        {STEPS.map((k, i) => (
          <button
            key={k}
            type="button"
            role="radio"
            aria-checked={value === k}
            aria-label={stepName(k)}
            tabIndex={rovingTab(value === k, i, value !== null)}
            className={css.step}
            onClick={() => onChange(k)}
          >
            <b className="num" aria-hidden>{k}</b>
          </button>
        ))}
      </div>
      <p className={css.ends} id={`${id}-ends`}>
        <span><span className="visually-hidden">1은 </span>{EFFORT_ENDS[0]}</span>
        <span><span className="visually-hidden">5는 </span>{EFFORT_ENDS[1]}</span>
      </p>
    </div>
  );
}

/** 고른 값을 글로: '힘듦 4/5'(눈), '힘듦 5단계 중 4'(읽기 프로그램). 노트 줄·기록 칸이 같이 쓴다 */
export function EffortValue({ v, className }: { v: number; className?: string }) {
  return (
    <span className={`${css.value} ${className ?? ''}`}>
      <span aria-hidden>힘듦 <b className="num">{v}</b>/5</span>
      <span className="visually-hidden">힘듦 5단계 중 {v}</span>
    </span>
  );
}
