import type { ReactNode } from 'react';
import { Check } from '@phosphor-icons/react';
import css from './Toggle.module.css';

type Props = {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: ReactNode;
  hint?: ReactNode;
  icon?: ReactNode;
  disabled?: boolean;
  /** extra content under the row (e.g. a live demo); stays outside the switch's accessible name */
  children?: ReactNode;
};

/**
 * A whole-row switch, the one on/off control. State is shown three ways (knob position, check
 * glyph, 켬/끔 word), never by colour alone (03-brand §7).
 */
export function Toggle({ checked, onChange, label, hint, icon, disabled, children }: Props) {
  return (
    <div className={css.wrap}>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        className={css.row}
        onClick={() => onChange(!checked)}
      >
        {icon && <span className={css.icon} aria-hidden>{icon}</span>}
        <span className={css.text}>
          <b>{label}</b>
          {hint && <small>{hint}</small>}
        </span>
        <span className={css.state} aria-hidden>{checked ? '켬' : '끔'}</span>
        <Track checked={checked} />
      </button>
      {children}
    </div>
  );
}

function Track({ checked }: { checked: boolean }) {
  return (
    <span className={css.track} data-on={checked || undefined} aria-hidden>
      <span className={css.knob}>{checked && <Check size={14} weight="bold" />}</span>
    </span>
  );
}

/**
 * The same switch without the row, for places where the row itself is something else
 * (e.g. an editable line). Needs its own accessible name.
 */
export function Switch({ checked, onChange, label, disabled }: { checked: boolean; onChange: (next: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <button type="button" role="switch" aria-checked={checked} aria-label={label} disabled={disabled} className={css.bare} onClick={() => onChange(!checked)}>
      <Track checked={checked} />
    </button>
  );
}
