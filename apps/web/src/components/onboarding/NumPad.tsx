import { m as motion } from 'motion/react';
import { useCalm } from '../ui/useCalm';
import { Backspace, Check } from '@phosphor-icons/react';
import css from './NumPad.module.css';

type Props = {
  onDigit: (d: string) => void;
  onBack: () => void;
  onSubmit: () => void;
  canSubmit: boolean;
  disabled?: boolean;
};

const press = { type: 'spring', stiffness: 520, damping: 38 } as const;

/** Phone-style keypad, big keys (64px+). Keyboard digits/Backspace/Enter are handled by the screen. */
export function NumPad({ onDigit, onBack, onSubmit, canSubmit, disabled }: Props) {
  const reduce = useCalm();
  const tap = reduce ? undefined : { scale: 0.95 };
  return (
    <div className={css.pad} role="group" aria-label="숫자 입력">
      {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
        <motion.button key={d} type="button" className={`${css.key} sq num`} onClick={() => onDigit(d)} disabled={disabled} whileTap={tap} transition={press}>
          {d}
        </motion.button>
      ))}
      <motion.button type="button" className={`${css.key} sq`} data-kind="fn" onClick={onBack} disabled={disabled} whileTap={tap} transition={press} aria-label="하나 지우기">
        <Backspace size={28} aria-hidden />
      </motion.button>
      <motion.button type="button" className={`${css.key} sq num`} onClick={() => onDigit('0')} disabled={disabled} whileTap={tap} transition={press}>
        0
      </motion.button>
      <motion.button type="button" className={`${css.key} sq`} data-kind="ok" onClick={onSubmit} disabled={disabled || !canSubmit} whileTap={tap} transition={press} aria-label="입력 확인">
        <Check size={28} weight="bold" aria-hidden />
      </motion.button>
    </div>
  );
}
