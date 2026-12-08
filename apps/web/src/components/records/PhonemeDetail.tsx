import { Link } from 'react-router';
import { AnimatePresence, motion } from 'motion/react';
import { useCalm } from '../ui/useCalm';
import { ArrowRight, X } from '@phosphor-icons/react';
import { PHONEMES, BAND_LABEL, bandOf } from '../../data/phonemes';
import { mastery } from '../../data/mock';
import { CONFUSIONS, PHONEME_SERIES, TOP_CONFUSIONS, VOICES, VOICE_LABEL, WEEKS, phonemeTalkers, practiceFor } from '../../data/history';
import { Sparkline } from '../charts/Sparkline';
import { TalkerDots } from '../charts/TickBar';
import { BAND_VAR, EASE } from '../charts/useWidth';
import css from './records.module.css';

export const TALKERS = VOICES.map((v) => ({ id: v, short: VOICE_LABEL[v].replace('여성 ', '여').replace('남성 ', '남'), label: VOICE_LABEL[v] }));
const STATE_LABEL = { familiar: '익숙해요', practicing: '연습 중', new: '아직' } as const;
const byId = (id: string) => PHONEMES.find((p) => p.id === id);
const X_LABELS = [{ x: 0, text: '8주 전' }, { x: 4, text: '4주 전' }, { x: WEEKS - 1, text: '이번 주' }];

/** What the map knows about one sound: 8-week accuracy, voices heard, what it got mixed up with, where to practise it. */
export function PhonemeDetail({ id, onClose, onPick }: { id: string | null; onClose?: () => void; onPick?: (id: string) => void }) {
  const reduce = useCalm();
  return (
    <div className={css.detail} aria-live="polite">
      <AnimatePresence mode="wait" initial={false}>
        {id ? <Selected key={id} id={id} onClose={onClose} onPick={onPick} reduce={!!reduce} /> : <Overview key="none" onPick={onPick} reduce={!!reduce} />}
      </AnimatePresence>
    </div>
  );
}

const swap = (reduce: boolean) => ({
  initial: reduce ? { opacity: 0 } : { opacity: 0, y: 8 },
  animate: { opacity: 1, y: 0 },
  exit: reduce ? { opacity: 0 } : { opacity: 0, y: -4 },
  transition: { duration: 0.24, ease: EASE },
});

function Selected({ id, onClose, onPick, reduce }: { id: string; onClose?: () => void; onPick?: (id: string) => void; reduce: boolean }) {
  const p = byId(id)!;
  const m = mastery[id] ?? { state: 'new' as const, acc: 0, trials: 0 };
  const band = bandOf(p.hz);
  const series = PHONEME_SERIES[id] ?? [];
  const conf = CONFUSIONS[id] ?? [];
  const confMax = Math.max(1, ...conf.map((c) => c.n));
  const unit = practiceFor(id);
  const few = m.state === 'new' || series.filter((s) => s.acc !== null).length < 2;
  return (
    <motion.section className={css.sel} aria-labelledby={`pd-${id}`} {...swap(reduce)}>
      <header className={css.selHead}>
        <span className={css.selGlyph} style={{ ['--c' as string]: BAND_VAR[band] }} data-state={m.state}>{p.label}</span>
        <div className={css.selTitle}>
          <h2 id={`pd-${id}`}>{p.label} <span>{BAND_LABEL[band]}</span></h2>
          <p className="mono">{p.hz.toLocaleString()} Hz 부근 · {STATE_LABEL[m.state]}</p>
        </div>
        {onClose && <button type="button" className={css.close} onClick={onClose} aria-label="선택 해제"><X size={18} weight="bold" /></button>}
      </header>

      <dl className={css.selStats}>
        <div><dt>첫 시도 정답</dt><dd className="mono">{m.trials && m.state !== 'new' ? `${Math.round(m.acc * 100)}%` : '—'}</dd></div>
        <div><dt>들은 횟수</dt><dd className="mono">{m.trials}</dd></div>
        <div><dt>목소리</dt><dd><TalkerDots heard={phonemeTalkers(id)} all={TALKERS} /></dd></div>
      </dl>

      <div className={css.selBlock}>
        <h3>8주 동안</h3>
        {few
          ? <p className={css.few}>기록이 아직 적어요({m.trials}회). 몇 번 더 들으면 흐름이 보여요.</p>
          : <Sparkline points={series.map((s) => ({ x: s.w, y: s.acc, n: s.n }))} domain={[0, WEEKS - 1]} band={band} threshold={0.85} height={92} xLabels={X_LABELS} label={`${p.label} 첫 시도 정답 주별 변화`} />}
      </div>

      {conf.length > 0 && (
        <div className={css.selBlock}>
          <h3>헷갈린 소리</h3>
          <ul className={css.conf}>
            {conf.map((c) => {
              const q = byId(c.with)!;
              return (
                <li key={c.with}>
                  <button type="button" onClick={() => onPick?.(c.with)} className={css.confBtn} disabled={!onPick}>
                    <b>{q.label}</b>
                    <span className={css.confBar} aria-hidden><i style={{ width: `${(c.n / confMax) * 100}%`, background: BAND_VAR[bandOf(q.hz)] }} /></span>
                    <span className="mono">{c.n}번</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {unit && (
        <Link to={`/practice/listen/${unit.unit}?c=${encodeURIComponent(unit.id)}`} className={css.practice} viewTransition>
          <span><small>연습하기</small><b>{unit.set.join(' / ')} {unit.where ?? ''}</b></span>
          <ArrowRight size={18} weight="bold" aria-hidden />
        </Link>
      )}
    </motion.section>
  );
}

function Overview({ onPick, reduce }: { onPick?: (id: string) => void; reduce: boolean }) {
  const max = Math.max(...TOP_CONFUSIONS.map((c) => c.n));
  return (
    <motion.section className={css.over} aria-labelledby="pd-over" {...swap(reduce)}>
      <h2 id="pd-over">자주 헷갈린 짝</h2>
      <p className={css.overSub}>첫 시도에서 서로 바꿔 들은 횟수예요. 소리를 누르면 자세히 보여요.</p>
      <ol className={css.pairs}>
        {TOP_CONFUSIONS.slice(0, 6).map((c) => {
          const a = byId(c.a)!;
          const b = byId(c.b)!;
          return (
            <li key={`${c.a}-${c.b}`}>
              <button type="button" className={css.pairBtn} onClick={() => onPick?.(c.a)} disabled={!onPick}>
                <span className={css.pair}><b style={{ ['--c' as string]: BAND_VAR[bandOf(a.hz)] }}>{a.label}</b><i>↔</i><b style={{ ['--c' as string]: BAND_VAR[bandOf(b.hz)] }}>{b.label}</b></span>
                <span className={css.confBar} aria-hidden><i style={{ width: `${(c.n / max) * 100}%` }} /></span>
                <span className="mono">{c.n}</span>
              </button>
            </li>
          );
        })}
      </ol>
    </motion.section>
  );
}
