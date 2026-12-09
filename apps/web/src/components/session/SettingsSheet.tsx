import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { AnimatePresence, m as motion } from 'motion/react';
import { GearSix, X } from '@phosphor-icons/react';
import { EASE_OUT, useCalm } from '../ui/useCalm';
import css from './session.module.css';

/** The gear at the right of an in-practice header. Opens the settings sheet; says whether it is open. */
export function GearButton({ open, onOpen }: { open: boolean; onOpen: () => void }) {
  return (
    <button type="button" className={css.gear} onClick={onOpen} aria-label="연습 설정" aria-haspopup="dialog" aria-expanded={open}>
      <GearSix size={24} weight="bold" aria-hidden />
    </button>
  );
}

/**
 * 연습 설정 시트(결정 0017, 연습 중 화면): 연습은 들어오자마자 기본값으로 시작하고, 고칠 것은 머리의 톱니에서 연다.
 * 휴대폰은 아래에서 올라오는 시트, 600px부터는 머리 아래 오른쪽에 떠 있는 판. 모달 <dialog>라 뒤는 누를 수 없고 포커스가
 * 안에 머문다. Esc·바깥·닫기로 닫히고, 닫히면 연 버튼으로 포커스가 돌아간다. 움직임 적게: 페이드만.
 */
export function SettingsSheet({ open, onClose, title = '연습 설정', children }: { open: boolean; onClose: () => void; title?: string; children: ReactNode }) {
  const calm = useCalm();
  const id = useId();
  const ref = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  // mounted while open and while the closing animation runs
  const [shown, setShown] = useState(open);
  // from 600px the panel hangs just under the gear that opened it, its right edge on the gear's
  const [at, setAt] = useState<{ top: number; right: number } | null>(null);
  useEffect(() => {
    if (open) {
      const el = document.activeElement as HTMLElement | null;
      opener.current = el;
      const r = el?.getBoundingClientRect();
      setAt(r && r.width ? { top: Math.round(r.bottom + 8), right: Math.max(16, Math.round(document.documentElement.clientWidth - r.right)) } : null);
      setShown(true);
    }
  }, [open]);
  useLayoutEffect(() => {
    const d = ref.current;
    if (shown && d && !d.open) d.showModal();
  }, [shown]);
  const wide = typeof matchMedia === 'function' && matchMedia('(min-width: 600px)').matches;
  const panel = calm
    ? { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 }, transition: { duration: 0.16 } }
    : wide
      ? { initial: { opacity: 0, y: -8, scale: 0.98 }, animate: { opacity: 1, y: 0, scale: 1 }, exit: { opacity: 0, y: -6, scale: 0.98, transition: { duration: 0.16 } }, transition: { duration: 0.26, ease: EASE_OUT } }
      : { initial: { y: '100%' }, animate: { y: 0 }, exit: { y: '100%', transition: { duration: 0.22, ease: EASE_OUT } }, transition: { duration: 0.34, ease: EASE_OUT } };
  if (!shown) return null;
  return (
    <dialog
      ref={ref}
      className={css.dialog}
      aria-labelledby={id}
      onCancel={(e) => {
        e.preventDefault(); // Esc: close through the animation
        onClose();
      }}
    >
      <AnimatePresence
        onExitComplete={() => {
          ref.current?.close();
          setShown(false);
          opener.current?.focus?.({ preventScroll: true });
        }}
      >
        {open && (
          <>
            <motion.div key="veil" className={css.veil} onClick={onClose} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }} aria-hidden />
            <motion.div
              key="panel"
              className={css.panel}
              style={at ? ({ '--sheet-top': `${at.top}px`, '--sheet-right': `${at.right}px` } as CSSProperties) : undefined}
              {...panel}
            >
              <div className={css.panelHead}>
                <h2 id={id}>{title}</h2>
                <button type="button" className={css.closeBtn} onClick={onClose} aria-label="설정 닫기">
                  <X size={22} weight="bold" aria-hidden />
                </button>
              </div>
              <div className={css.panelBody}>{children}</div>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </dialog>
  );
}

/** One setting in the sheet: a short name and the control. */
export function SheetField({ label, note, children }: { label: string; note?: ReactNode; children: ReactNode }) {
  return (
    <div className={css.field}>
      <span className={css.fieldLabel}>{label}</span>
      {children}
      {note && <p className={css.fieldNote}>{note}</p>}
    </div>
  );
}

/** How the practice runs, as hairline rows at the bottom of the sheet (the judgement behind it, said once). */
export function SheetRules({ rules }: { rules: string[] }) {
  return (
    <div className={css.rulesWrap}>
      <h3 className={css.rulesTitle}>이렇게 돌아가요</h3>
      <ul className={css.rules}>
        {rules.map((r) => <li key={r}>{r}</li>)}
      </ul>
    </div>
  );
}

/**
 * '+1' explained (critique 2026-12-09): when the deck grows because a missed item was put back at the end, one short
 * line under the header says so for a few seconds. Laid over the page (no layout shift); read out by the ruler itself.
 */
export function AddedNote({ total, text }: { total: number; text: string }) {
  const calm = useCalm();
  const prev = useRef(total);
  const [n, setN] = useState(0);
  useEffect(() => {
    const d = total - prev.current;
    prev.current = total;
    if (d <= 0) return;
    setN(d);
    const t = window.setTimeout(() => setN(0), 2600);
    return () => window.clearTimeout(t);
  }, [total]);
  return (
    <AnimatePresence>
      {n > 0 && (
        <motion.p
          key="added"
          className={css.added}
          aria-hidden
          initial={calm ? { opacity: 0 } : { opacity: 0, y: -4 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.24, ease: EASE_OUT }}
        >
          <b>+{n}</b> {text}
        </motion.p>
      )}
    </AnimatePresence>
  );
}
