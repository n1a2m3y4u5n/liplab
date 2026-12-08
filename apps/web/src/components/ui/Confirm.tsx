import type { ReactNode } from 'react';
import { Button } from './Button';
import css from './Confirm.module.css';

type Props = {
  /** what will happen, in plain words; the irreversible part in <b> */
  children: ReactNode;
  confirmLabel: string;
  cancelLabel?: string;
  onConfirm: () => void;
  onCancel: () => void;
  /** accessible name of the group */
  label: string;
  /** an extra action before confirm (e.g. "먼저 내려받기") */
  extra?: ReactNode;
};

/**
 * The confirm step of an irreversible action. Calm on purpose: no red, no ink slab. The cancel
 * button gets focus, so Enter never deletes by accident.
 */
export function Confirm({ children, confirmLabel, cancelLabel = '그대로 두기', onConfirm, onCancel, label, extra }: Props) {
  return (
    <div className={`${css.box} sq`} role="group" aria-label={label}>
      <div className={css.text}>{children}</div>
      <div className={css.row}>
        {extra}
        <Button variant="secondary" size="md" onClick={onConfirm}>{confirmLabel}</Button>
        <Button variant="quiet" size="md" onClick={onCancel} autoFocus>{cancelLabel}</Button>
      </div>
    </div>
  );
}
