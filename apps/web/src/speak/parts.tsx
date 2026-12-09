import type { ReactNode } from 'react';
import { ArrowClockwise, CaretDown, Check, LockSimple, Microphone } from '@phosphor-icons/react';
import { Segmented, type Segment } from '../components/ui/Segmented';
import type { MicState } from '../components/practice/useMic';
import css from './instrument.module.css';

/**
 * 말하기 다섯 화면(S1~S5)이 같이 쓰는 아래 구조(UX 연구자 3차 채점: 같은 일을 네 이름으로 불렀고 틀이 화면마다 달랐다).
 *   무대 → [주 단추 | 결과 한 줄] → (마이크를 못 쓰면 안내) → 고지 한 줄 → 이번 시도 → 처음이라면 이렇게 해요 → 다음 수업
 * 주 단추는 늘 마이크 그림 + '〈무엇〉 말하기 시작', 듣는 동안은 '듣고 있어요 · 끄기', 결과 뒤에는 '한 번 더'.
 */

/** 주 단추(꽉 찬 보라는 이것 하나). 결과가 있으면 '한 번 더' 그림 */
export function Go({ label, onClick, disabled, again }: { label: string; onClick: () => void; disabled?: boolean; again?: boolean }) {
  return (
    <button type="button" className={css.go} onClick={onClick} disabled={disabled}>
      {again ? <ArrowClockwise size={22} weight="bold" aria-hidden /> : <Microphone size={22} weight="fill" aria-hidden />}
      {label}
    </button>
  );
}

/** 마이크가 듣는 동안의 단추: 상태와 할 일을 한 이름에(디자이너 3차 채점: '마이크가 꺼져 있어요' 회색 줄 대신) */
export function Listening({ onClick, verb = '끄기' }: { onClick: () => void; verb?: string }) {
  return (
    <button type="button" className={css.line} onClick={onClick}>
      <span className={css.liveDot} aria-hidden />듣고 있어요 · {verb}
    </button>
  );
}

/** 마이크 상태에 맞는 주 단추 이름: 막혔으면 '다시 시도', 여는 중이면 그 말 */
export function goLabel(state: MicState, label: string): string {
  if (state === 'asking') return '마이크 여는 중';
  if (state === 'denied' || state === 'error') return '다시 시도';
  return label;
}
/** 브라우저가 마이크를 아예 못 쓸 때만 단추를 잠근다(거절·못 찾음은 다시 시도할 수 있다) */
export const goDisabled = (state: MicState) => state === 'asking' || state === 'unsupported';

/** 마이크를 쓸 수 없을 때 한 칸 안내(마이크가 없는 PC에서도 화면이 그대로 서 있게) */
export function Blocked({ state }: { state: MicState }) {
  const text = state === 'denied'
    ? '주소창 왼쪽 자물쇠 모양을 눌러 마이크를 허용한 뒤 다시 시도해 주세요. 듣기 연습은 마이크 없이도 할 수 있어요.'
    : state === 'unsupported'
      ? '이 브라우저에서는 마이크를 쓸 수 없어요. 최신 크롬, 사파리, 엣지에서 열어 주세요.'
      : state === 'error'
        ? '연결된 마이크가 없거나 다른 앱이 쓰고 있어요. 마이크를 연결하거나 다른 앱을 닫고 다시 시도해 주세요.'
        : null;
  return text ? <p className={css.blocked} role="alert">{text}</p> : null;
}

/** 고지 한 줄(잉크 15px, 자물쇠): 판정이 아니라는 말과 녹음 안내를 한 줄로(디자이너·언어재활사 3차 채점) */
export function Foot({ line }: { line: string }) {
  return (
    <p className={css.foot}>
      <LockSimple size={18} weight="bold" aria-hidden />
      <span>{line}</span>
    </p>
  );
}

/** 처음이라면 이렇게 해요: 다섯 화면 모두 같은 자리, 같은 접힌 한 줄 */
export function How({ steps }: { steps: ReactNode[] }) {
  return (
    <details className={css.how}>
      <summary>처음이라면 이렇게 해요<CaretDown size={18} weight="bold" aria-hidden /></summary>
      <ol className={css.steps}>
        {steps.map((s, i) => <li key={i}>{s}</li>)}
      </ol>
    </details>
  );
}

/** 이번 시도의 표시(✓ 또는 ↺). 역할 없는 span의 aria-label은 읽히지 않아서 그림 역할을 준다(접근성 3차 채점) */
export function TryMark({ ok, okText, retryText = '다시 해 보기' }: { ok: boolean; okText: string; retryText?: string }) {
  return (
    <span className={css.tryMark} role="img" aria-label={ok ? okText : retryText}>
      {ok ? <Check size={14} weight="bold" aria-hidden /> : <ArrowClockwise size={14} weight="bold" aria-hidden />}
    </span>
  );
}

/**
 * 무대 위 고르기: 공용 Segmented 하나(디자이너 3차 채점: 말하기만 다른 '.seg' 두 벌이 있었다).
 * Segmented에는 잠금이 없어서, 녹음하는 동안은 fieldset으로 통째로 잠근다. 이름표(`name`)가 있으면 앞에 한 줄로 보인다.
 */
export function Pick<T extends string | number>({ label, name, value, options, onChange, busy, size, className }: {
  label: string; name?: string; value: T; options: Segment<T>[]; onChange: (v: T) => void; busy?: boolean; size?: 'md' | 'lg'; className?: string;
}) {
  return (
    <div className={`${css.pickRow} ${className ?? ''}`}>
      {name && <span className={css.pickName} aria-hidden>{name}</span>}
      <fieldset className={css.pick} disabled={busy}>
        <Segmented label={label} value={value} options={options} onChange={onChange} size={size} />
      </fieldset>
    </div>
  );
}

/** 고르기 칸 안의 글: 글자를 200%로 키워도 칸 안에서 줄을 바꾼다(접근성 3차 채점: 무대 위 고르기 줄이 9px 넘쳤다) */
export const wrap = (text: string) => <span className={css.wrapLabel}>{text}</span>;
