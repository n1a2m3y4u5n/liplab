import { useId, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { ArrowLeft, ChatsCircle, Phone, Presentation, SpeakerHigh, Storefront, X } from '@phosphor-icons/react';
import { Button } from '../../components/ui/Button';
import { ChoiceList } from '../../components/ui/ChoiceList';
import { useProfile } from '../../state/profile';
import {
  INTERVAL_DAYS, RATING_LABEL, SITUATIONS, lastFor, reallifeStore, suggestedSituation, useRealLife,
  type CheckIn, type Rating, type Situation,
} from '../../state/reallife';
import css from './RealLife.module.css';

const ICON: Record<Situation, React.ReactNode> = {
  family: <ChatsCircle size={26} />,
  phone: <Phone size={26} />,
  meeting: <Presentation size={26} />,
  noise: <SpeakerHigh size={26} />,
  public: <Storefront size={26} />,
};

const fmt = (iso: string) => new Date(iso).toLocaleDateString('ko-KR', { month: 'long', day: 'numeric' });

export function RealLife() {
  const reduce = useReducedMotion();
  const nav = useNavigate();
  const goals = useProfile((p) => p.goals);
  const entries = useRealLife((s) => s.entries);
  const [step, setStep] = useState(0);
  const [situation, setSituation] = useState<Situation>(() => lastFor(entries)?.situation ?? suggestedSituation(goals));
  const [rating, setRating] = useState<Rating | null>(null);
  const [note, setNote] = useState('');
  const noteId = useId();

  const prev = lastFor(entries, situation);
  const isBaseline = !prev;

  const save = () => {
    if (!rating) return;
    const entry: CheckIn = { at: new Date().toISOString(), situation, rating, note: note.trim() || undefined };
    reallifeStore.set((s) => ({ entries: [...s.entries, entry] }));
    setStep(3);
  };

  const slide = reduce
    ? { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 }, transition: { duration: 0.16 } }
    : { initial: { opacity: 0, x: 28 }, animate: { opacity: 1, x: 0 }, exit: { opacity: 0, x: -20 }, transition: { duration: 0.36, ease: [0.22, 1, 0.36, 1] as const } };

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
        <p className={css.topTitle}>실생활 체크</p>
        <ol className={css.ticks} aria-label={`3단계 중 ${Math.min(step + 1, 3)}단계`}>
          {[0, 1, 2].map((i) => <li key={i} data-on={i <= step || undefined} />)}
        </ol>
      </header>

      <main className={css.main}>
        <AnimatePresence mode="wait" initial={false}>
          {step === 0 && (
            <motion.section key="s0" className={css.step} {...slide}>
              <h1 className={css.h1}>어떤 상황을<br />적어 둘까요?</h1>
              <p className={css.lead}>
                {INTERVAL_DAYS}일에 한 번, 앱 밖에서 어땠는지 1분만 적어 두는 기록이에요. 나중에 내 느낌이 어떻게 달라졌는지 나란히 볼 수 있어요.
              </p>
              <ChoiceList<Situation>
                name="situation"
                legend="상황 고르기"
                value={situation}
                onChange={setSituation}
                columns={2}
                choices={(Object.keys(SITUATIONS) as Situation[]).map((s) => {
                  const last = lastFor(entries, s);
                  return {
                    value: s,
                    label: SITUATIONS[s].label,
                    hint: last ? `지난번 ${fmt(last.at)} · ${RATING_LABEL[last.rating]}` : undefined,
                    art: <span className={css.art}>{ICON[s]}</span>,
                  };
                })}
              />
              <Button block onClick={() => setStep(1)}>다음</Button>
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
                  <label key={r} className={`${css.level} sq`} data-on={rating === r || undefined}>
                    <input type="radio" name="rating" className="visually-hidden" checked={rating === r} onChange={() => setRating(r)} />
                    <span className={css.meter} aria-hidden>
                      {[1, 2, 3, 4, 5].map((k) => <i key={k} data-on={k <= r || undefined} />)}
                    </span>
                    <span className={css.levelText}>{RATING_LABEL[r]}</span>
                    {prev?.rating === r && <span className={css.prevTag}>지난번</span>}
                  </label>
                ))}
              </fieldset>
              <p className={css.small}>정답은 없어요. 그날그날 다를 수 있으니 떠오르는 대로 골라 주세요.</p>
              <Button block disabled={!rating} onClick={() => setStep(2)}>다음</Button>
            </motion.section>
          )}

          {step === 2 && (
            <motion.section key="s2" className={css.step} {...slide}>
              <h1 className={css.h1}>기억나는 장면이 있나요?</h1>
              <p className={css.lead}>한 줄이면 충분해요. 적지 않아도 괜찮아요.</p>
              <label htmlFor={noteId} className="visually-hidden">기억나는 장면</label>
              <textarea
                id={noteId}
                className={`${css.note} sq`}
                rows={3}
                maxLength={200}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="예: 점심 회의에서 옆자리 말은 들렸는데, 멀리 앉은 분 말은 놓쳤어요."
              />
              <p className={`${css.small} mono`} aria-live="polite">{note.length}/200</p>
              <Button block onClick={save}>기록하기</Button>
            </motion.section>
          )}

          {step === 3 && (
            <motion.section key="s3" className={css.step} {...slide}>
              <h1 className={css.h1}>적어 두었어요</h1>
              <Timeline entries={entries.filter((e) => e.situation === situation)} title={SITUATIONS[situation].label} />
              <p className={css.lead}>
                {INTERVAL_DAYS}일 뒤 홈에서 다시 물어볼게요. 같은 상황으로 적으면 위 그림에 이어서 쌓여요.
              </p>
              <p className={css.notice}>
                이 기록으로 앱이 효과를 판단하지 않아요. 연습 점수와 따로, 앱 밖에서 느낀 것을 적어 두는 곳이에요.
              </p>
              <Button block variant="ink" onClick={() => nav('/')}>홈으로</Button>
            </motion.section>
          )}
        </AnimatePresence>
      </main>
    </div>
  );
}

/** Rating over time for one situation: ticks for days, dots for entries, the newest one in brand colour. */
function Timeline({ entries, title }: { entries: CheckIn[]; title: string }) {
  const reduce = useReducedMotion();
  const W = 400, H = 200, PL = 30, PR = 14, PT = 14, PB = 40;
  const pts = useMemo(() => {
    if (!entries.length) return [];
    const t0 = new Date(entries[0].at).getTime();
    const t1 = Math.max(new Date(entries[entries.length - 1].at).getTime(), t0 + INTERVAL_DAYS * 864e5 * 4);
    return entries.map((e) => ({
      e,
      x: PL + ((new Date(e.at).getTime() - t0) / (t1 - t0)) * (W - PL - PR),
      y: PT + ((5 - e.rating) / 4) * (H - PT - PB),
    }));
  }, [entries]);
  const path = pts.map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join('');
  return (
    <figure className={`${css.chart} sq`}>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${title}: ${entries.map((e) => `${fmt(e.at)} ${RATING_LABEL[e.rating]}`).join(', ')}`}>
        {[1, 2, 3, 4, 5].map((r) => {
          const y = PT + ((5 - r) / 4) * (H - PT - PB);
          return (
            <g key={r}>
              <line x1={PL} x2={W - PR} y1={y} y2={y} stroke="var(--hairline)" />
              <text x={PL - 10} y={y + 5} textAnchor="end" className={css.axis}>{r}</text>
            </g>
          );
        })}
        {Array.from({ length: 57 }, (_, i) => {
          const x = PL + (i / 56) * (W - PL - PR);
          return <line key={i} x1={x} x2={x} y1={H - PB + 6} y2={H - PB + (i % 14 === 0 ? 14 : 10)} stroke="var(--tick)" strokeWidth={i % 14 === 0 ? 1.5 : 1} />;
        })}
        {pts.length > 1 && (
          <motion.path d={path} fill="none" stroke="var(--ink-3)" strokeWidth={2} strokeLinejoin="round"
            initial={reduce ? false : { pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1] }} />
        )}
        {pts.map((p, i) => {
          const last = i === pts.length - 1;
          return (
            <g key={p.e.at}>
              <motion.circle cx={p.x} cy={p.y} r={last ? 9 : 6} fill={last ? 'var(--action)' : 'var(--surface)'} stroke={last ? 'none' : 'var(--ink-2)'} strokeWidth={2}
                initial={reduce ? false : { scale: 0 }} animate={{ scale: 1 }} transition={{ delay: last ? 0.7 : 0.1 * i, type: 'spring', stiffness: 520, damping: 38 }}
                style={{ transformOrigin: `${p.x}px ${p.y}px` }} />
              {(i === 0 || last) && (
                <text x={p.x} y={H - 8} textAnchor={i === 0 ? 'start' : 'end'} className={css.axis}>
                  {i === 0 ? `처음 ${fmt(p.e.at)}` : pts.length > 1 ? `지금 ${fmt(p.e.at)}` : ''}
                </text>
              )}
            </g>
          );
        })}
      </svg>
      <figcaption className={css.caption}>
        <span>{title}</span>
        <span className={css.scaleNote}>1 거의 못 알아들음 · 5 거의 다 알아들음</span>
      </figcaption>
      {entries.some((e) => e.note) && (
        <ul className={css.notes}>
          {entries.filter((e) => e.note).slice(-3).reverse().map((e) => (
            <li key={e.at}><span className={`${css.noteDate} num`}>{fmt(e.at)}</span>{e.note}</li>
          ))}
        </ul>
      )}
    </figure>
  );
}
