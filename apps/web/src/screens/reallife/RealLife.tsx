import { useId, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { AnimatePresence, m as motion } from 'motion/react';
import { ArrowLeft, Check, X } from '@phosphor-icons/react';
import { PickRows } from '../../components/me/Pick';
import { Button, ButtonLink } from '../../components/ui/Button';
import { ProgressTicks } from '../../components/ui/ProgressTicks';
import { EASE_OUT, PRESS, useCalm } from '../../components/ui/useCalm';
import { useProfile } from '../../state/profile';
import {
  INTERVAL_DAYS, RATING_LABEL, SITUATIONS, lastFor, reallifeStore, suggestedSituation, useRealLife,
  type CheckIn, type Rating, type Situation,
} from '../../state/reallife';
import css from './RealLife.module.css';

const fmt = (iso: string) => new Date(iso).toLocaleDateString('ko-KR', { month: 'long', day: 'numeric' });
/** (으)로: no final consonant or a ㄹ final takes 로 */
const ro = (word: string) => {
  const c = word.trim().slice(-1).charCodeAt(0) - 0xac00;
  return c >= 0 && c < 11172 && c % 28 !== 0 && c % 28 !== 8 ? '으로' : '로';
};
const STEPS = ['상황', '느낌', '장면'];

/**
 * 실생활 체크(결정 0020): 한 화면에 할 일 하나(상황 → 느낌 → 장면 → 끝). 고르기는 17px 한 줄,
 * PC 오른쪽에는 이 기록이 이어질 그림(하늘 면). 그림 글자는 SVG 밖 HTML이라 어느 폭에서도 15px 이상.
 */
export function RealLife() {
  const calm = useCalm();
  const goals = useProfile((p) => p.goals);
  const entries = useRealLife((s) => s.entries);
  const [step, setStep] = useState(0);
  const [situation, setSituation] = useState<Situation>(() => lastFor(entries)?.situation ?? suggestedSituation(goals));
  const [rating, setRating] = useState<Rating | null>(null);
  const [note, setNote] = useState('');
  const noteId = useId();

  const prev = lastFor(entries, situation);
  const isBaseline = !prev;
  const mine = entries.filter((e) => e.situation === situation);
  const label = SITUATIONS[situation].label;

  const save = () => {
    if (!rating) return;
    const entry: CheckIn = { at: new Date().toISOString(), situation, rating, note: note.trim() || undefined };
    reallifeStore.set((s) => ({ entries: [...s.entries, entry] }));
    setStep(3);
  };

  const slide = calm
    ? { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 }, transition: { duration: 0.16 } }
    : { initial: { opacity: 0, x: 28 }, animate: { opacity: 1, x: 0 }, exit: { opacity: 0, x: -20 }, transition: { duration: 0.36, ease: EASE_OUT } };

  return (
    <div className={css.page}>
      <header className={css.top}>
        {step > 0 && step < 3 ? (
          <button type="button" className={css.iconBtn} onClick={() => setStep((s) => s - 1)} aria-label="이전 단계">
            <ArrowLeft size={24} weight="bold" />
          </button>
        ) : (
          <Link to="/" className={css.iconBtn} aria-label="닫기"><X size={24} weight="bold" /></Link>
        )}
        <p className={css.topTitle}>실생활 체크{step < 3 && <span className={css.stepName}><span className="visually-hidden">, </span>{STEPS[step]}</span>}</p>
        <ProgressTicks total={3} index={step} unit="단계" label="실생활 체크 단계" />
      </header>

      <div className={css.layout} data-done={step === 3 || undefined}>
        <main className={css.main}>
          <AnimatePresence mode="wait" initial={false}>
            {step === 0 && (
              <motion.section key="s0" className={css.step} {...slide}>
                <h1 className={css.h1}>어떤 상황을<br />적어 둘까요?</h1>
                <p className={css.lead}>
                  <span className="num">{INTERVAL_DAYS}</span>일에 한 번, 앱 밖에서 어땠는지 1분만 적어요. 적을 때마다 기록 그림에 점이 이어져요.
                </p>
                <PickRows<Situation>
                  name="situation"
                  legend="상황 고르기"
                  value={situation}
                  onChange={setSituation}
                  options={(Object.keys(SITUATIONS) as Situation[]).map((s) => {
                    const last = lastFor(entries, s);
                    return {
                      value: s,
                      label: SITUATIONS[s].label,
                      meta: last ? <>지난번 {fmt(last.at)}, {RATING_LABEL[last.rating]}</> : undefined,
                    };
                  })}
                />
                <Button block onClick={() => setStep(1)}>‘{label}’{ro(label)} 적기</Button>
              </motion.section>
            )}

            {step === 1 && (
              <motion.section key="s1" className={css.step} {...slide}>
                <h1 className={css.h1}>
                  {isBaseline ? '요즘' : `지난 ${INTERVAL_DAYS}일`}, {SITUATIONS[situation].where}<br />말을 알아듣는 게 어땠어요?
                </h1>
                <fieldset className={css.scale}>
                  <legend className="visually-hidden">알아들은 정도</legend>
                  {([5, 4, 3, 2, 1] as Rating[]).map((r) => (
                    <label key={r} className={css.level} data-on={rating === r || undefined}>
                      <input type="radio" name="rating" className="visually-hidden" checked={rating === r} onChange={() => setRating(r)} />
                      <span className={css.meter} aria-hidden>
                        {[1, 2, 3, 4, 5].map((k) => <i key={k} data-on={k <= r || undefined} />)}
                      </span>
                      <span className={css.levelText}>{RATING_LABEL[r]}</span>
                      {prev?.rating === r && <span className={css.prevTag}>지난번</span>}
                      <span className={css.levelCheck} aria-hidden>{rating === r && <Check size={16} weight="bold" />}</span>
                    </label>
                  ))}
                </fieldset>
                <p className={css.small}>정답은 없어요. 그날그날 다를 수 있으니 떠오르는 대로 골라 주세요.</p>
                <Button block disabled={!rating} onClick={() => setStep(2)}>{rating ? '이 느낌으로 적기' : '알아들은 정도를 골라 주세요'}</Button>
              </motion.section>
            )}

            {step === 2 && (
              <motion.section key="s2" className={css.step} {...slide}>
                <h1 className={css.h1}>기억나는 장면이 있나요?</h1>
                <p className={css.lead}>한 줄이면 충분해요. 적지 않아도 괜찮아요.</p>
                <label htmlFor={noteId} className="visually-hidden">기억나는 장면</label>
                <textarea
                  id={noteId}
                  className={css.note}
                  rows={3}
                  maxLength={200}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="예: 점심 회의에서 옆자리 말은 들렸는데, 멀리 앉은 분 말은 놓쳤어요."
                />
                <p className={css.count} aria-live="polite"><span className="num">{note.length}</span>/200</p>
                <Button block onClick={save}>기록하기</Button>
              </motion.section>
            )}

            {step === 3 && (
              <motion.section key="s3" className={`${css.step} ${css.done}`} {...slide}>
                <div className={css.doneText}>
                  <h1 className={css.h1}>적어 두었어요</h1>
                  <p className={css.lead}>
                    <span className="num">{INTERVAL_DAYS}</span>일 뒤 홈에서 다시 물어볼게요. 같은 상황으로 적으면 이 그림에 이어서 쌓여요.
                  </p>
                  <p className={css.notice}>
                    이 기록으로 앱이 효과를 판단하지 않아요. 연습 점수와 따로, 앱 밖에서 느낀 것을 적어 두는 곳이에요.
                  </p>
                  <ButtonLink to="/" block>홈으로</ButtonLink>
                </div>
                <div className={css.doneChart}><Timeline entries={mine} title={label} /></div>
              </motion.section>
            )}
          </AnimatePresence>
        </main>

        {/* wide screens: what this entry will sit next to, from the first step */}
        {step < 3 && (
          <aside className={css.aside} data-step={step} aria-label={`${label} 지난 기록`}>
            <h2 className={css.asideTitle}>‘{label}’ 지난 기록 <span className="num">{mine.length}</span>회</h2>
            {mine.length ? (
              <>
                <Timeline entries={mine} title={label} />
                <ul className={css.history} aria-label={`${label} 최근 기록`}>
                  {mine.slice(-4).reverse().map((e) => (
                    <li key={e.at}><span className={`${css.hDate} num`}>{fmt(e.at)}</span><span className={css.hVal}>{RATING_LABEL[e.rating]}</span></li>
                  ))}
                </ul>
              </>
            ) : (
              <div className={css.chartEmpty}>
                <EmptyAxis />
                <p>처음 적으면 여기에 점이 하나 생겨요. <span className="num">{INTERVAL_DAYS}</span>일마다 같은 상황을 적으면 점이 이어져 선이 돼요.</p>
              </div>
            )}
          </aside>
        )}
      </div>
    </div>
  );
}

const W = 400, H = 200, PL = 30, PR = 14, PT = 14, PB = 40;
const yOf = (r: number) => PT + ((5 - r) / 4) * (H - PT - PB);
const pctX = (x: number) => `${(x / W) * 100}%`;

/** 1–5 눈금 글자: SVG 밖 HTML(그림이 작아져도 15px 그대로). 그림 상자 높이 h에 맞춘 위치 */
function YLabels({ h }: { h: number }) {
  return (
    <>
      {[1, 2, 3, 4, 5].map((r) => (
        <span key={r} className={css.yLabel} style={{ top: `${(yOf(r) / h) * 100}%`, left: pctX(PL) }} aria-hidden>{r}</span>
      ))}
    </>
  );
}

/** The empty frame: the same 1–5 scale and day ticks the chart will use, with nothing plotted. */
function EmptyAxis() {
  const h = H - 24;
  return (
    <div className={css.plot}>
      <svg viewBox={`0 0 ${W} ${h}`} aria-hidden className={css.emptySvg}>
        {[1, 2, 3, 4, 5].map((r) => (
          <line key={r} x1={PL} x2={W - PR} y1={yOf(r)} y2={yOf(r)} stroke="var(--paper-3)" strokeWidth={1.5} strokeDasharray="2 4" />
        ))}
        {Array.from({ length: 57 }, (_, i) => {
          const x = PL + (i / 56) * (W - PL - PR);
          return <line key={i} x1={x} x2={x} y1={H - PB + 6} y2={H - PB + (i % 14 === 0 ? 14 : 10)} stroke="var(--tick)" strokeWidth={i % 14 === 0 ? 1.5 : 1} />;
        })}
      </svg>
      <YLabels h={h} />
    </div>
  );
}

/** Rating over time for one situation: ticks for days, dots for entries, the newest one in brand colour. */
function Timeline({ entries, title }: { entries: CheckIn[]; title: string }) {
  const calm = useCalm();
  const pts = useMemo(() => {
    if (!entries.length) return [];
    const t0 = new Date(entries[0].at).getTime();
    const t1 = Math.max(new Date(entries[entries.length - 1].at).getTime(), t0 + INTERVAL_DAYS * 864e5 * 4);
    return entries.map((e) => ({
      e,
      x: PL + ((new Date(e.at).getTime() - t0) / (t1 - t0)) * (W - PL - PR),
      y: yOf(e.rating),
    }));
  }, [entries]);
  const path = pts.map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join('');
  const first = pts[0];
  const last = pts.length > 1 ? pts[pts.length - 1] : undefined;
  return (
    <figure className={css.chart}>
      <div className={css.plot}>
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${title}: ${entries.map((e) => `${fmt(e.at)} ${RATING_LABEL[e.rating]}`).join(', ')}`}>
          {[1, 2, 3, 4, 5].map((r) => (
            <line key={r} x1={PL} x2={W - PR} y1={yOf(r)} y2={yOf(r)} stroke="var(--paper-3)" strokeWidth={1.5} />
          ))}
          {Array.from({ length: 57 }, (_, i) => {
            const x = PL + (i / 56) * (W - PL - PR);
            return <line key={i} x1={x} x2={x} y1={H - PB + 6} y2={H - PB + (i % 14 === 0 ? 14 : 10)} stroke="var(--tick)" strokeWidth={i % 14 === 0 ? 1.5 : 1} />;
          })}
          {pts.length > 1 && (
            <motion.path d={path} fill="none" stroke="var(--ink-2)" strokeWidth={2} strokeLinejoin="round"
              initial={calm ? false : { pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 0.9, ease: EASE_OUT }} />
          )}
          {pts.map((p, i) => {
            const newest = i === pts.length - 1;
            return (
              <motion.circle key={p.e.at} cx={p.x} cy={p.y} r={newest ? 9 : 6} fill={newest ? 'var(--action)' : 'var(--surface)'} stroke={newest ? 'none' : 'var(--ink-2)'} strokeWidth={2}
                initial={calm ? false : { scale: 0 }} animate={{ scale: 1 }} transition={{ ...PRESS, delay: newest ? 0.7 : 0.1 * i }}
                style={{ transformOrigin: `${p.x}px ${p.y}px` }} />
            );
          })}
        </svg>
        <YLabels h={H} />
        {first && <span className={css.xLabel} style={{ left: pctX(first.x) }} aria-hidden>처음 {fmt(first.e.at)}</span>}
        {last && last.x - first!.x > 150 && <span className={css.xLabel} data-end style={{ left: pctX(last.x) }} aria-hidden>지금 {fmt(last.e.at)}</span>}
      </div>
      <figcaption className={css.caption}>
        <b>{title}</b> <span className="num">1</span> 거의 못 알아들음, <span className="num">5</span> 거의 다 알아들음
      </figcaption>
      {entries.some((e) => e.note) && (
        <ul className={css.notes}>
          {entries.filter((e) => e.note).slice(-3).reverse().map((e) => (
            <li key={e.at}><b className="num">{fmt(e.at)}</b> {e.note}</li>
          ))}
        </ul>
      )}
    </figure>
  );
}
