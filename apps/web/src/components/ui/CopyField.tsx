import { useEffect, useRef, useState } from 'react';
import { Check, Copy } from '@phosphor-icons/react';
import css from './CopyField.module.css';

type Props = {
  value: string;
  label: string;
  display?: { dim: string; strong: string };
  /** primary (default) when copying is the screen's forward action; secondary otherwise */
  tone?: 'primary' | 'secondary';
  /** button word, default '링크 복사' */
  copyLabel?: string;
};

async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  }
}

/** A link you can read (origin quiet, the part that matters strong) and copy in one press. */
export function CopyField({ value, label, display, tone = 'primary', copyLabel = '링크 복사' }: Props) {
  const [state, setState] = useState<'idle' | 'done' | 'fail'>('idle');
  const t = useRef(0);
  useEffect(() => () => window.clearTimeout(t.current), []);
  const onCopy = async () => {
    const ok = await copyText(value);
    setState(ok ? 'done' : 'fail');
    window.clearTimeout(t.current);
    t.current = window.setTimeout(() => setState('idle'), 2400);
  };
  return (
    <div className={`${css.field} sq`}>
      <span className="visually-hidden">{label}</span>
      <output className={`${css.value} mono`} title={value}>
        {display ? (<><span className={css.dim}>{display.dim}</span>{display.strong}</>) : value}
      </output>
      <button type="button" className={`${css.btn} sq`} data-state={state} data-tone={tone} onClick={onCopy}>
        {state === 'done' ? <Check size={18} weight="bold" aria-hidden /> : <Copy size={18} aria-hidden />}
        <span>{state === 'done' ? '복사했어요' : state === 'fail' ? '길게 눌러 복사' : copyLabel}</span>
      </button>
      <span className="visually-hidden" aria-live="polite">{state === 'done' ? `${label}을(를) 복사했어요` : ''}</span>
    </div>
  );
}
