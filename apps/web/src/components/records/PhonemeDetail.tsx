import { AnimatePresence, m as motion } from 'motion/react';
import { useCalm } from '../ui/useCalm';
import { ArrowRight, Check, X } from '@phosphor-icons/react';
import { PHONEMES, BAND_LABEL, bandOf } from '../../data/phonemes';
import { fmtDot } from '../../lib/dates';
import { LADDER } from '../../session/plan';
import { MASTERY_RULE, VOICES, VOICE_LABEL, VOICE_SHORT, confusionsWith, stepOf } from '../../state/records';
import { Sparkline } from '../charts/Sparkline';
import { TalkerDots } from '../charts/TickBar';
import { BAND_VAR, EASE, pct } from '../charts/useWidth';
import { ButtonLink } from '../ui/Button';
import type { Records } from './useRecords';
import css from './records.module.css';

export const TALKERS = VOICES.map((v) => ({ id: v, short: VOICE_SHORT[v], label: VOICE_LABEL[v] }));
const STATE_LABEL = { familiar: '익숙해요', practicing: '연습 중', new: '아직 안 들었어요' } as const;
const byId = (id: string) => PHONEMES.find((p) => p.id === id);

type Props = { id: string | null; rec: Records; onClose?: () => void; onPick?: (id: string) => void };

/** What the log knows about one sound: weekly first-try accuracy, voices, mix-ups, how far from 익숙해요, where it's practised. */
export function PhonemeDetail({ id, rec, onClose, onPick }: Props) {
  const reduce = useCalm();
  return (
    <div className={css.detail} aria-live="polite">
      <AnimatePresence mode="wait" initial={false}>
        {id ? <Selected key={id} id={id} rec={rec} onClose={onClose} onPick={onPick} reduce={reduce} /> : <Overview key="none" rec={rec} onPick={onPick} reduce={reduce} />}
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

function Selected({ id, rec, onClose, onPick, reduce }: { id: string; rec: Records; onClose?: () => void; onPick?: (id: string) => void; reduce: boolean }) {
  const p = byId(id)!;
  const st = rec.stats[id];
  const state = st?.state ?? 'new';
  const band = bandOf(p.hz);
  const series = rec.weekly[id] ?? [];
  const weeks = rec.cal.weeks.length;
  const conf = confusionsWith(rec.confusions, id);
  const confMax = Math.max(1, ...conf.map((c) => c.n));
  const si = stepOf(id);
  const step = si >= 0 ? LADDER[si]! : null;
  const xLabels = weeks > 1 ? [{ x: 0, text: fmtDot(rec.cal.start) }, { x: weeks - 1, text: '이번 주' }] : undefined;
  const checks = st
    ? [
        { ok: st.est >= MASTERY_RULE.threshold, text: `최근 정답 ${pct(MASTERY_RULE.threshold)}% 이상`, now: `${pct(st.est)}%` },
        { ok: st.n >= MASTERY_RULE.minItems, text: `${MASTERY_RULE.minItems}번 이상`, now: `${st.n}번` },
        { ok: st.talkers.length >= MASTERY_RULE.minTalkers, text: `목소리 ${MASTERY_RULE.minTalkers}명 이상`, now: `${st.talkers.length}명` },
      ]
    : [];
  return (
    <motion.section className={css.sel} aria-labelledby={`pd-${id}`} {...swap(reduce)}>
      <header className={css.selHead}>
        <span className={css.selGlyph} style={{ ['--c' as string]: BAND_VAR[band] }} data-state={state}>{p.label}</span>
        <div className={css.selTitle}>
          <h2 id={`pd-${id}`}>{p.label} <span>{BAND_LABEL[band]}</span></h2>
          <p><span className="mono">{p.hz.toLocaleString()} Hz</span> 부근 · {STATE_LABEL[state]}{st?.familiarAt ? <> · <span className="mono">{fmtDot(new Date(st.familiarAt))}</span>부터</> : null}</p>
        </div>
        {onClose && <button type="button" className={css.close} onClick={onClose} aria-label="선택 해제"><X size={18} weight="bold" /></button>}
      </header>

      <dl className={css.selStats}>
        <div><dt>최근 정답</dt><dd className="mono">{st ? `${pct(st.est)}%` : '—'}</dd></div>
        <div><dt>첫 시도</dt><dd className="mono">{st?.n ?? 0}<small>번</small></dd></div>
        <div><dt>목소리</dt><dd><TalkerDots heard={st?.talkers.map((t) => t.voice) ?? []} all={TALKERS} /></dd></div>
      </dl>

      {!st ? (
        <p className={css.few}>
          아직 듣지 않은 소리예요. {step ? <>연습 길 <b>{si + 1}단계 {step.title}</b>에서 들어요.</> : '지금 연습 길에는 아직 없는 소리예요. 소리 자료가 생기면 열려요.'}
        </p>
      ) : (
        <>
          <div className={css.selBlock}>
            <h3>주별 첫 시도 정답</h3>
            {series.length >= 2
              ? <Sparkline points={series.map((s) => ({ x: s.w, y: s.acc, n: s.n }))} domain={[0, Math.max(1, weeks - 1)]} band={band} threshold={MASTERY_RULE.threshold} height={92} xLabels={xLabels} label={`${p.label} 주별 첫 시도 정답: ${series.map((s) => `${pct(s.acc)}%(${s.n}번)`).join(', ')}`} />
              : <p className={css.few}>{series.length ? `이번 기간에 ${series[0]!.n}번 들었어요(${pct(series[0]!.acc)}%).` : '최근 몇 주에는 듣지 않았어요.'} 두 주 이상 쌓이면 흐름이 선으로 보여요.</p>}
          </div>

          {state === 'practicing' && (
            <div className={css.selBlock}>
              <h3>익숙해지려면</h3>
              <ul className={css.checks}>
                {checks.map((c) => (
                  <li key={c.text} data-ok={c.ok || undefined}>
                    <span className={css.checkMark} aria-hidden>{c.ok && <Check size={12} weight="bold" />}</span>
                    {c.text}<span className="mono">{c.now}</span>
                    <span className="visually-hidden">{c.ok ? ', 됐어요' : ', 아직'}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {st.talkers.length > 0 && (
            <div className={css.selBlock}>
              <h3>목소리별</h3>
              <ul className={css.conf}>
                {st.talkers.map((t) => (
                  <li key={t.voice} className={css.confRow}>
                    <b>{VOICE_LABEL[t.voice]}</b>
                    <span className={css.confBar} aria-hidden><i style={{ width: `${(t.k / t.n) * 100}%` }} /></span>
                    <span className="mono">{t.k}/{t.n}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {conf.length > 0 && (
            <div className={css.selBlock}>
              <h3>바꿔 들은 소리</h3>
              <ul className={css.conf}>
                {conf.map((c) => (
                  <li key={`${c.pos}${c.jamo}`}>
                    <button type="button" onClick={() => c.id && onPick?.(c.id)} className={css.confBtn} disabled={!onPick || !c.id || c.id === id}>
                      <b>{c.jamo}<small>{c.pos}</small></b>
                      <span className={css.confBar} aria-hidden><i style={{ width: `${(c.n / confMax) * 100}%`, background: c.id ? BAND_VAR[bandOf(byId(c.id)!.hz)] : undefined }} /></span>
                      <span className="mono">{c.n}번</span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}

      {step && (
        <ButtonLink to={`/practice#step-${step.id}`} variant="secondary" size="md" block icon={null}>
          연습 길 {si + 1}단계 · {step.title} <ArrowRight size={16} weight="bold" aria-hidden />
        </ButtonLink>
      )}
    </motion.section>
  );
}

function Overview({ rec, onPick, reduce }: { rec: Records; onPick?: (id: string) => void; reduce: boolean }) {
  const top = rec.confusions.slice(0, 6);
  const max = Math.max(1, ...top.map((c) => c.n));
  const listened = rec.totals.listenSessions > 0;
  return (
    <motion.section className={css.over} aria-labelledby="pd-over" {...swap(reduce)}>
      <h2 id="pd-over">자주 바꿔 들은 짝</h2>
      {top.length ? (
        <>
          <p className={css.overSub}>첫 시도에서 서로 바꿔 들은 횟수예요. 소리를 누르면 자세히 보여요.</p>
          <ol className={css.pairs}>
            {top.map((c) => (
              <li key={c.key}>
                <button type="button" className={css.pairBtn} onClick={() => c.ids[0] && onPick?.(c.ids[0])} disabled={!onPick || !c.ids[0]}>
                  <span className={css.pair}>
                    <b style={{ ['--c' as string]: c.ids[0] ? BAND_VAR[bandOf(byId(c.ids[0])!.hz)] : 'var(--ink-3)' }}>{c.a}</b>
                    <i>↔</i>
                    <b style={{ ['--c' as string]: c.ids[1] ? BAND_VAR[bandOf(byId(c.ids[1])!.hz)] : 'var(--ink-3)' }}>{c.b}</b>
                    <small>{c.pos}</small>
                  </span>
                  <span className={css.confBar} aria-hidden><i style={{ width: `${(c.n / max) * 100}%` }} /></span>
                  <span className="mono">{c.n}</span>
                </button>
              </li>
            ))}
          </ol>
        </>
      ) : (
        <div className={css.overEmpty}>
          <span className={css.emptyRule} aria-hidden>{Array.from({ length: 12 }, (_, i) => <i key={i} />)}</span>
          <p>{listened
            ? '첫 시도에서 서로 바꿔 들은 짝이 아직 없어요. 헷갈린 짝이 생기면 많이 헷갈린 순서로 여기에 모여요.'
            : '듣기 연습을 마치면 첫 시도에서 서로 바꿔 들은 소리 짝(예: 첫소리 두 개)이 여기에 모여요.'}</p>
          <p>지도의 소리를 누르면 그 소리의 기록을 볼 수 있어요.</p>
        </div>
      )}
      {top.length > 0 && <p className={css.overNote}>모두 <span className="mono">{rec.confusions.length}</span>쌍. 앞 소리를 뒤 소리로 들은 쪽이 더 많아요.</p>}
    </motion.section>
  );
}
