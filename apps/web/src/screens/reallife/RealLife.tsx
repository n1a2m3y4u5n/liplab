import { useId, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { AnimatePresence, m as motion } from 'motion/react';
import { ArrowLeft, Check, X } from '@phosphor-icons/react';
import { Badge } from '../../components/ui/Badge';
import { Button, ButtonLink } from '../../components/ui/Button';
import { Panel } from '../../components/ui/Panel';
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
 * 실생활 체크(v6 Framed Sheet 집중 흐름, 결정 0024):
 * LipsPractice와 동일한 스톤 바탕 8px 인셋 흰 시트, 상단 1px 구분선 헤더 + 진행 눈금,
 * 데스크톱 7:5(질문과 고르기 : 지난 기록 타임라인) 배치.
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
    : { initial: { opacity: 0, x: 24 }, animate: { opacity: 1, x: 0 }, exit: { opacity: 0, x: -18 }, transition: { duration: 0.28, ease: EASE_OUT } };

  return (
    <div className={css.shell}>
      <div className={css.sheet}>
        <header className={css.top}>
          {step > 0 && step < 3 ? (
            <button type="button" className={css.iconBtn} onClick={() => setStep((s) => s - 1)} aria-label="이전 단계">
              <ArrowLeft size={22} weight="bold" />
            </button>
          ) : (
            <Link to="/" className={css.iconBtn} aria-label="닫기">
              <X size={22} weight="bold" />
            </Link>
          )}
          <p className={css.topTitle}>
            실생활 체크
            {step < 3 && (
              <span className={css.stepName}>
                <span className="visually-hidden">, </span>
                {STEPS[step]}
              </span>
            )}
          </p>
          <ProgressTicks total={3} index={step} unit="단계" label="실생활 체크 단계" />
        </header>

        <div className={css.layout} data-done={step === 3 || undefined}>
          <main className={css.main}>
            <AnimatePresence mode="wait" initial={false}>
              {step === 0 && (
                <motion.section key="s0" className={css.step} {...slide}>
                  <div className={css.headBlock}>
                    <h1 className={css.h1}>어떤 상황을 적어 둘까요?</h1>
                    <p className={css.lead}>
                      <span className="num">{INTERVAL_DAYS}</span>일에 한 번, 앱 밖에서 어땠는지 1분만 적어요.
                    </p>
                  </div>

                  <Panel flush>
                    <fieldset className={css.pickSet}>
                      <legend className="visually-hidden">상황 고르기</legend>
                      {(Object.keys(SITUATIONS) as Situation[]).map((s) => {
                        const last = lastFor(entries, s);
                        const on = situation === s;
                        return (
                          <label key={s} className={css.pickRow} data-on={on || undefined}>
                            <input
                              type="radio"
                              name="situation"
                              value={s}
                              checked={on}
                              onChange={() => setSituation(s)}
                              className="visually-hidden"
                            />
                            <span className={css.pickName}>{SITUATIONS[s].label}</span>
                            {last && (
                              <span className={css.pickMeta}>
                                <span className="visually-hidden">, </span>
                                지난번 {fmt(last.at)}, {RATING_LABEL[last.rating]}
                              </span>
                            )}
                            <span className={css.radioMark} aria-hidden>
                              {on && <Check size={15} weight="bold" />}
                            </span>
                          </label>
                        );
                      })}
                    </fieldset>
                  </Panel>

                  <Button block size="lg" onClick={() => setStep(1)}>
                    ‘{label}’{ro(label)} 적기
                  </Button>
                </motion.section>
              )}

              {step === 1 && (
                <motion.section key="s1" className={css.step} {...slide}>
                  <div className={css.headBlock}>
                    <h1 className={css.h1}>
                      {isBaseline ? '요즘' : `지난 ${INTERVAL_DAYS}일`}, {SITUATIONS[situation].where}
                      <br />
                      말을 알아듣는 게 어땠어요?
                    </h1>
                    <p className={css.lead}>정답은 없어요. 떠오르는 대로 골라요.</p>
                  </div>

                  <Panel flush>
                    <fieldset className={css.scale}>
                      <legend className="visually-hidden">알아들은 정도</legend>
                      {([5, 4, 3, 2, 1] as Rating[]).map((r) => (
                        <label key={r} className={css.level} data-on={rating === r || undefined}>
                          <input
                            type="radio"
                            name="rating"
                            className="visually-hidden"
                            checked={rating === r}
                            onChange={() => setRating(r)}
                          />
                          <span className={css.meter} aria-hidden>
                            {[1, 2, 3, 4, 5].map((k) => <i key={k} data-on={k <= r || undefined} />)}
                          </span>
                          <span className={css.levelText}>{RATING_LABEL[r]}</span>
                          {prev?.rating === r && <Badge tone="neutral">지난번</Badge>}
                          <span className={css.radioMark} aria-hidden>
                            {rating === r && <Check size={15} weight="bold" />}
                          </span>
                        </label>
                      ))}
                    </fieldset>
                  </Panel>

                  <Button block size="lg" disabled={!rating} onClick={() => setStep(2)}>
                    {rating ? '이 느낌으로 적기' : '알아들은 정도를 골라 주세요'}
                  </Button>
                </motion.section>
              )}

              {step === 2 && (
                <motion.section key="s2" className={css.step} {...slide}>
                  <div className={css.headBlock}>
                    <h1 className={css.h1}>기억나는 장면이 있나요?</h1>
                    <p className={css.lead}>한 줄이면 충분해요. 적지 않아도 괜찮아요.</p>
                  </div>

                  <div className={css.noteWrap}>
                    <label htmlFor={noteId} className="visually-hidden">기억나는 장면</label>
                    <textarea
                      id={noteId}
                      className={css.note}
                      rows={4}
                      maxLength={200}
                      value={note}
                      onChange={(e) => setNote(e.target.value)}
                      placeholder="예: 점심 회의에서 옆자리 말은 들렸는데, 멀리 앉은 분 말은 놓쳤어요."
                    />
                    <p className={css.count} aria-live="polite">
                      <span className="num">{note.length}</span>/200
                    </p>
                  </div>

                  <Button block size="lg" onClick={save}>기록하기</Button>
                </motion.section>
              )}

              {step === 3 && (
                <motion.section key="s3" className={`${css.step} ${css.done}`} {...slide}>
                  <div className={css.doneText}>
                    <h1 className={css.h1}>적어 두었어요</h1>
                    <p className={css.lead}>
                      <span className="num">{INTERVAL_DAYS}</span>일 뒤 오늘 화면에서 다시 물어볼게요.
                    </p>
                    <p className={css.notice}>앱은 이 기록으로 효과를 판단하지 않아요.</p>
                    <ButtonLink to="/" variant="primary" size="lg" block>홈으로</ButtonLink>
                  </div>
                  <Panel title={`‘${label}’ 기록`} titleId="done-chart-h" tone="raised" className={css.donePanel}>
                    <Timeline entries={mine} title={label} />
                  </Panel>
                </motion.section>
              )}
            </AnimatePresence>
          </main>

          {step < 3 && (
            <aside className={css.aside} data-step={step} aria-label={`${label} 지난 기록`}>
              <Panel
                tone="raised"
                title={`‘${label}’ 지난 기록`}
                titleId="aside-h"
                meta={<><span className="num">{mine.length}</span>회</>}
                className={css.asidePanel}
              >
                <div className={css.asideBody}>
                  {mine.length ? (
                    <>
                      <Timeline entries={mine} title={label} />
                      <ul className={css.history} aria-label={`${label} 최근 기록`}>
                        {mine.slice(-4).reverse().map((e) => (
                          <li key={e.at}>
                            <span className={`${css.hDate} num`}>{fmt(e.at)}</span>
                            <span className={css.hVal}>{RATING_LABEL[e.rating]}</span>
                          </li>
                        ))}
                      </ul>
                    </>
                  ) : (
                    <div className={css.chartEmpty}>
                      <EmptyAxis />
                      <p>적을 때마다 점이 생기고, 이어지면 선이 돼요.</p>
                    </div>
                  )}
                </div>
              </Panel>
            </aside>
          )}
        </div>
      </div>
    </div>
  );
}

const W = 400, H = 200, PL = 30, PR = 14, PT = 14, PB = 40;
const yOf = (r: number) => PT + ((5 - r) / 4) * (H - PT - PB);
const pctX = (x: number) => `${(x / W) * 100}%`;

function YLabels({ h }: { h: number }) {
  return (
    <>
      {[1, 2, 3, 4, 5].map((r) => (
        <span key={r} className={css.yLabel} style={{ top: `${(yOf(r) / h) * 100}%`, left: pctX(PL) }} aria-hidden>{r}</span>
      ))}
    </>
  );
}

function EmptyAxis() {
  const h = H - 24;
  return (
    <div className={css.plot}>
      <svg viewBox={`0 0 ${W} ${h}`} aria-hidden className={css.emptySvg}>
        {[1, 2, 3, 4, 5].map((r) => (
          <line key={r} x1={PL} x2={W - PR} y1={yOf(r)} y2={yOf(r)} stroke="var(--rule)" strokeWidth={1.5} strokeDasharray="3 4" />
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
            <line key={r} x1={PL} x2={W - PR} y1={yOf(r)} y2={yOf(r)} stroke="var(--rule)" strokeWidth={1.5} />
          ))}
          {Array.from({ length: 57 }, (_, i) => {
            const x = PL + (i / 56) * (W - PL - PR);
            return <line key={i} x1={x} x2={x} y1={H - PB + 6} y2={H - PB + (i % 14 === 0 ? 14 : 10)} stroke="var(--tick)" strokeWidth={i % 14 === 0 ? 1.5 : 1} />;
          })}
          {pts.length > 1 && (
            <motion.path
              d={path}
              fill="none"
              stroke="var(--accent)"
              strokeWidth={2.5}
              strokeLinejoin="round"
              initial={calm ? false : { pathLength: 0 }}
              animate={{ pathLength: 1 }}
              transition={{ duration: 0.7, ease: EASE_OUT }}
            />
          )}
          {pts.map((p, i) => {
            const newest = i === pts.length - 1;
            return (
              <motion.circle
                key={p.e.at}
                cx={p.x}
                cy={p.y}
                r={newest ? 8 : 5.5}
                fill={newest ? 'var(--accent)' : 'var(--surface)'}
                stroke={newest ? 'none' : 'var(--accent)'}
                strokeWidth={2}
                initial={calm ? false : { scale: 0 }}
                animate={{ scale: 1 }}
                transition={{ ...PRESS, delay: newest ? 0.5 : 0.08 * i }}
                style={{ transformOrigin: `${p.x}px ${p.y}px` }}
              />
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
