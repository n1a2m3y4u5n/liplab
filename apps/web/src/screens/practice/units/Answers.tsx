import { Fragment, useCallback, useEffect, useMemo, useState } from 'react';
import { m as motion } from 'motion/react';
import { ArrowClockwise, Backspace, Check } from '@phosphor-icons/react';
import { BAND_VAR } from '../../../components/charts/useWidth';
import { Button } from '../../../components/ui/Button';
import { PRESS, useCalm } from '../../../components/ui/useCalm';
import type { NumberGroup, NumberItem } from '../../../listen/bank';
import { bandOfJamo, diffs, syllables } from '../../../listen/hangul';
import { segments, type SentenceOption } from '../../../listen/keywords';
import { digitsOf, parseEntry, show, slotLength, type NumberOption } from '../../../listen/numbers';
import { PICK, type PickOption } from '../../../listen/pick';
import css from './Answers.module.css';

export type TileState = 'idle' | 'correct' | 'retry' | 'reveal' | 'dim';

/** idle before an answer; then the pick (right or ↺), the answer revealed, the rest dimmed */
export function tileState(answered: boolean, isPicked: boolean, isAnswer: boolean, ok: boolean): TileState {
  if (!answered) return 'idle';
  if (isPicked && isAnswer) return 'correct';
  if (isPicked) return 'retry';
  if (isAnswer) return ok ? 'dim' : 'reveal';
  return 'dim';
}

function Marks({ state }: { state: TileState }) {
  if (state === 'correct') return <><Check className={css.mark} size={24} weight="bold" aria-hidden /><span className="visually-hidden">, 맞았어요</span></>;
  if (state === 'retry') return <><ArrowClockwise className={css.mark} size={22} weight="bold" aria-hidden /><span className="visually-hidden">, 고른 답</span></>;
  if (state === 'reveal') return <><span className={css.tag} aria-hidden>정답</span><span className="visually-hidden">, 정답</span></>;
  return null;
}

// ---- L4: words -------------------------------------------------------------------------------------------------------

/** A word with the syllables where it differs from the answer underlined in that sound's band colour. */
function Word({ word, answer, show: on }: { word: string; answer: string; show: boolean }) {
  const syl = syllables(word);
  const d = on && word !== answer ? diffs(answer, word) ?? [] : [];
  const at = new Map(d.map((x) => [x.at, x.b || x.a]));
  return (
    <span className={css.word}>
      {syl.map((s, i) => {
        const j = at.get(i);
        const band = j ? bandOfJamo(j) : null;
        return <span key={i} data-diff={j ? '' : undefined} style={band ? { ['--u' as string]: BAND_VAR[band] } : undefined}>{s}</span>;
      })}
    </span>
  );
}

export function WordGrid({ options, answer, picked, disabled, onPick }: {
  options: string[]; answer: string; picked: string | null; disabled: boolean; onPick: (w: string) => void;
}) {
  const calm = useCalm();
  const ok = picked === answer;
  return (
    <div className={css.grid} data-n={options.length} data-kind="word">
      {options.map((opt, i) => {
        const state = tileState(picked !== null, picked === opt, opt === answer, ok);
        return (
          <motion.button
            key={opt}
            type="button"
            className={`${css.tile} sq`}
            data-state={state}
            data-testanswer={import.meta.env.DEV && opt === answer ? '1' : undefined}
            disabled={disabled || picked !== null}
            onClick={() => onPick(opt)}
            whileTap={calm || picked !== null ? undefined : { scale: 0.96 }}
            transition={PRESS}
            data-key={i + 1}
            aria-keyshortcuts={String(i + 1)}
          >
            <Word word={opt} answer={answer} show={picked !== null && state !== 'dim'} />
            <Marks state={state} />
          </motion.button>
        );
      })}
    </div>
  );
}

// ---- L0, L1: labelled picks ------------------------------------------------------------------------------------------

/** Beats as dots, a pitch ending as a line that rises or falls, short and long as bars: drawn in ink, never colour. */
export function Glyph({ g }: { g: NonNullable<PickOption['glyph']> }) {
  if ('dots' in g) return <span className={css.dots} aria-hidden>{Array.from({ length: g.dots }, (_, i) => <i key={i} />)}</span>;
  if ('bar' in g) return <span className={css.bar} data-long={g.bar === 'long' || undefined} aria-hidden><i /></span>;
  return (
    <svg className={css.arrow} viewBox="0 0 48 20" aria-hidden>
      <path d={g.arrow === 'up' ? 'M2 14 C 16 14, 26 15, 34 12 S 42 5, 46 3' : 'M2 6 C 16 6, 26 5, 34 8 S 42 15, 46 17'} />
    </svg>
  );
}

export function PickGrid({ options, answer, picked, disabled, onPick }: {
  options: string[]; answer: number; picked: number | null; disabled: boolean; onPick: (i: number) => void;
}) {
  const calm = useCalm();
  const ok = picked === answer;
  const long = options.some((k) => (PICK[k]?.label.length ?? 0) > 4);
  return (
    <div className={css.grid} data-n={options.length} data-kind="pick" data-long={long || undefined}>
      {options.map((k, i) => {
        const o = PICK[k] ?? { key: k, label: k };
        const state = tileState(picked !== null, picked === i, i === answer, ok);
        return (
          <motion.button
            key={k}
            type="button"
            className={`${css.tile} ${css.pick} sq`}
            data-state={state}
            data-band={o.band}
            data-testanswer={import.meta.env.DEV && i === answer ? '1' : undefined}
            disabled={disabled || picked !== null}
            onClick={() => onPick(i)}
            whileTap={calm || picked !== null ? undefined : { scale: 0.96 }}
            transition={PRESS}
            data-key={i + 1}
            aria-keyshortcuts={String(i + 1)}
          >
            <span className={css.pickBody}>
              {o.glyph && <Glyph g={o.glyph} />}
              <span className={css.pickLabel}>{o.label}</span>
              {o.sub && <span className={css.pickSub}>{o.sub}</span>}
            </span>
            <Marks state={state} />
          </motion.button>
        );
      })}
    </div>
  );
}

// ---- L5: sentences ---------------------------------------------------------------------------------------------------

/** After an answer: the line with its keywords marked, ✓ where they match what was said and ↺ where they don't. */
function Line({ o, said, reveal }: { o: SentenceOption; said: string[]; reveal: boolean }) {
  if (!reveal) return <span className={css.lineText}>{o.text}</span>;
  return (
    <span className={css.lineText}>
      {segments(o.text, o.heard).map((x, i) =>
        x.key === null ? <Fragment key={i}>{x.text}</Fragment> : <mark key={i} className={css.key} data-ok={said[x.key] === o.heard[x.key] ? '' : undefined}>{x.text}</mark>,
      )}
    </span>
  );
}

export function SentenceList({ options, answer, picked, disabled, onPick, question }: {
  options: SentenceOption[]; answer: number; picked: number | null; disabled: boolean; onPick: (i: number) => void; question: boolean;
}) {
  const calm = useCalm();
  const said = options[answer]!.heard;
  const ok = picked === answer;
  return (
    <ol className={css.lines} data-kind={question ? 'reply' : 'sentence'}>
      {options.map((o, i) => {
        const state = tileState(picked !== null, picked === i, i === answer, ok);
        return (
          <li key={o.text}>
            <motion.button
              type="button"
              className={`${css.line} sq`}
              data-state={state}
              data-testanswer={import.meta.env.DEV && i === answer ? '1' : undefined}
              disabled={disabled || picked !== null}
              onClick={() => onPick(i)}
              whileTap={calm || picked !== null ? undefined : { scale: 0.98 }}
              transition={PRESS}
              aria-keyshortcuts={String(i + 1)}
            >
              <span className={`${css.lineKey} mono`} aria-hidden>{i + 1}</span>
              <Line o={o} said={said} reveal={!question && picked !== null && state !== 'dim' && state !== 'idle'} />
              <Marks state={state} />
            </motion.button>
          </li>
        );
      })}
    </ol>
  );
}

// ---- L7: numbers -----------------------------------------------------------------------------------------------------

/** Digits in mono, words in sans: '6시 50분' → [6]시 [50]분. A group that differs from the answer can be marked. */
export function NumberText({ item, values, marked, size }: { item: Pick<NumberItem, 'groups'>; values: number[]; marked?: (i: number) => boolean; size?: 'sm' }) {
  const phone = item.groups.every((g) => g.sys === 'digits');
  return (
    <span className={css.num} data-size={size}>
      {item.groups.map((g, i) => {
        const s = phone ? digitsOf(values[i]!, g.len) : show(g, values[i]!);
        if (!s) return null;
        return (
          <Fragment key={i}>
            {i > 0 && (phone ? <span className={css.numSep}>-</span> : ' ')}
            <span className={css.numGroup} data-marked={marked?.(i) ? '' : undefined}>
              {!phone && g.before}
              {/\d/.test(s)
                ? s.split(/(\d[\d,]*)/).map((p, k) => (/^\d/.test(p) ? <span key={k} className="mono">{p}</span> : p ? <span key={k} className={css.numWord}>{p}</span> : null))
                : s /* a day name is the answer itself, at full size */}
              {!phone && g.after}
            </span>
          </Fragment>
        );
      })}
    </span>
  );
}

export function NumberGrid({ item, options, answer, picked, disabled, onPick }: {
  item: NumberItem; options: NumberOption[]; answer: number; picked: number | null; disabled: boolean; onPick: (i: number) => void;
}) {
  const calm = useCalm();
  const ok = picked === answer;
  const said = options[answer]!.values;
  const long = options.some((o) => o.label.length > 9);
  return (
    <div className={css.grid} data-n={options.length} data-kind="number" data-long={long || undefined}>
      {options.map((o, i) => {
        const state = tileState(picked !== null, picked === i, i === answer, ok);
        return (
          <motion.button
            key={o.label}
            type="button"
            className={`${css.tile} sq`}
            data-state={state}
            data-testanswer={import.meta.env.DEV && i === answer ? '1' : undefined}
            disabled={disabled || picked !== null}
            onClick={() => onPick(i)}
            whileTap={calm || picked !== null ? undefined : { scale: 0.96 }}
            transition={PRESS}
            data-key={i + 1}
            aria-keyshortcuts={String(i + 1)}
            aria-label={o.label}
          >
            <NumberText item={item} values={o.values} marked={state === 'retry' ? (g) => o.values[g] !== said[g] : undefined} />
            <Marks state={state} />
          </motion.button>
        );
      })}
    </div>
  );
}

// ---- L7: typing on a keypad -------------------------------------------------------------------------------------------

const DAY_NAMES = ['월', '화', '수', '목', '금', '토', '일'];
const slotName = (g: NumberGroup, i: number, n: number) =>
  g.sys === 'won' ? '금액' : g.sys === 'digits' ? ['앞자리', '가운데', '끝자리'][i] ?? `${i + 1}번째` : g.half ? '분' : n > 1 && g.after?.includes('부터') ? '시작' : n > 1 && g.after?.includes('까지') ? '끝' : g.unit ?? '수';

/**
 * Type the number: one slot per group (시 | 분, 층 | 번, the three parts of a phone number), a 3×4 keypad, and the
 * days as seven buttons. Keyboard digits work too. 확인 submits once every slot that needs a value has one.
 */
export function Keypad({ item, disabled, onSubmit }: { item: NumberItem; disabled: boolean; onSubmit: (heard: (number | null)[]) => void }) {
  const calm = useCalm();
  const gs = item.groups;
  const [text, setText] = useState<string[]>(() => gs.map(() => ''));
  const [below, setBelow] = useState<boolean[]>(() => gs.map(() => false));
  const [active, setActive] = useState(() => Math.max(0, gs.findIndex((g) => g.sys !== 'day')));
  const values = useMemo(() => gs.map((g, i) => (g.sys === 'day' ? (text[i] ? +text[i]! : null) : parseEntry(g, text[i]!, below[i]))), [gs, text, below]);
  const complete = values.every((v) => v !== null);
  const g = gs[active]!;

  // pure: one or more digits into the active slot; a full slot moves on to the next one that takes digits
  const type = useCallback(
    (ds: string) => {
      if (disabled || g.sys === 'day') return;
      const max = slotLength(g);
      let cur = text[active]!;
      for (const d of ds) if (cur.length < max) cur = (cur === '0' && g.sys !== 'digits' ? '' : cur) + d;
      if (cur === text[active]) return;
      setText(text.map((t, k) => (k === active ? cur : t)));
      if (cur.length >= max) {
        const nx = gs.findIndex((x, k) => k > active && x.sys !== 'day');
        if (nx >= 0) setActive(nx);
      }
    },
    [active, disabled, g, gs, text],
  );
  const erase = useCallback(() => {
    if (disabled) return;
    setText((t) => {
      if (!t[active] && active > 0) {
        const prev = [...gs.keys()].reverse().find((k) => k < active && gs[k]!.sys !== 'day');
        if (prev !== undefined) setActive(prev);
        return t;
      }
      const out = [...t];
      out[active] = out[active]!.slice(0, -1);
      return out;
    });
  }, [active, disabled, gs]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || disabled) return;
      if (/^\d$/.test(e.key)) {
        e.preventDefault();
        type(e.key);
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        erase();
      } else if (e.key === 'Enter' && complete) {
        e.preventDefault();
        onSubmit(values);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [type, erase, complete, values, onSubmit, disabled]);

  const extra = g.sys === 'won' ? '000' : g.unit === '층' ? 'below' : null;
  const days = gs.map((x, i) => [x, i] as const).filter(([x]) => x.sys === 'day');
  const phone = gs.every((x) => x.sys === 'digits');

  return (
    <div className={css.keypad} data-disabled={disabled || undefined}>
      {gs.some((x) => x.sys !== 'day') && (
        <div className={css.slots} role="group" aria-label="입력한 숫자">
          {gs.map((x, i) => {
            if (x.sys === 'day') return null;
            const name = slotName(x, i, gs.length);
            const shown = text[i]!;
            const len = slotLength(x);
            return (
              <Fragment key={i}>
                {phone && i > 0 && <span className={css.slotSep} aria-hidden>-</span>}
                {!phone && x.before && <span className={css.slotWord}>{x.before.trim()}</span>}
                <button
                  type="button"
                  className={css.slot}
                  data-active={active === i || undefined}
                  data-empty={!shown || undefined}
                  style={{ ['--len' as string]: Math.min(len, 6) }}
                  onClick={() => setActive(i)}
                  disabled={disabled}
                  aria-label={`${name} 칸${shown ? `, ${below[i] ? '지하 ' : ''}${shown}` : ', 비어 있어요'}`}
                  aria-pressed={active === i}
                >
                  {below[i] && <small>지하</small>}
                  <span className="mono">{x.sys === 'won' && shown ? (+shown).toLocaleString('ko-KR') : shown || (x.half ? '00' : '·'.repeat(Math.min(len, 3)))}</span>
                </button>
                {!phone && (x.sys === 'won' ? <span className={css.slotWord}>원</span> : x.unit && <span className={css.slotWord}>{x.unit}{x.after && x.after !== ',' ? x.after : ''}</span>)}
              </Fragment>
            );
          })}
        </div>
      )}
      {gs.some((x) => x.half) && <p className={css.keyNote}>‘반’이면 <span className="mono">30</span>, 정각이면 분 칸을 비워 두세요.</p>}

      {days.map(([x, i]) => (
        <div key={i} className={css.days} role="radiogroup" aria-label={days.length > 1 ? `${slotName(x, i, gs.length)} 요일` : '요일'}>
          {days.length > 1 && <span className={css.daysLabel}>{x.after?.includes('가서') ? '가는 날' : x.after?.includes('와요') ? '오는 날' : `${i + 1}번째`}</span>}
          {DAY_NAMES.map((d, k) => (
            <button
              key={d}
              type="button"
              role="radio"
              aria-checked={text[i] === String(k + 1)}
              className={css.day}
              disabled={disabled}
              onClick={() => setText((t) => t.map((v, j) => (j === i ? String(k + 1) : v)))}
            >
              {d}
            </button>
          ))}
        </div>
      ))}

      {g.sys !== 'day' && (
        <div className={css.keys} aria-label="숫자판">
          {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
            <motion.button key={d} type="button" className={`${css.keyBtn} mono`} onClick={() => type(d)} disabled={disabled} whileTap={calm ? undefined : { scale: 0.94 }} transition={PRESS}>{d}</motion.button>
          ))}
          {extra === '000' ? (
            <motion.button type="button" className={`${css.keyBtn} mono`} onClick={() => type('000')} disabled={disabled} whileTap={calm ? undefined : { scale: 0.94 }} transition={PRESS} aria-label="0 세 개">000</motion.button>
          ) : extra === 'below' ? (
            <button type="button" className={css.keyBtn} data-on={below[active] || undefined} aria-pressed={below[active]} onClick={() => setBelow((b) => b.map((v, j) => (j === active ? !v : v)))} disabled={disabled}>지하</button>
          ) : (
            <span aria-hidden />
          )}
          <motion.button type="button" className={`${css.keyBtn} mono`} onClick={() => type('0')} disabled={disabled} whileTap={calm ? undefined : { scale: 0.94 }} transition={PRESS}>0</motion.button>
          <button type="button" className={css.keyBtn} onClick={erase} disabled={disabled} aria-label="지우기"><Backspace size={24} aria-hidden /></button>
        </div>
      )}

      <Button variant="primary" size="lg" className={css.submit} disabled={disabled || !complete} onClick={() => onSubmit(values)} icon={<Check size={20} weight="bold" aria-hidden />}>
        확인
      </Button>
    </div>
  );
}
