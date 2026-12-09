import { useMemo, type ReactNode } from 'react';
import { m as motion } from 'motion/react';
import { ArrowRight } from '@phosphor-icons/react';
import { ButtonLink } from '../../../components/ui/Button';
import { Panel } from '../../../components/ui/Panel';
import { enter, useCalm } from '../../../components/ui/useCalm';
import { josa, ro } from '../../../lib/josa';
import { isSynth, itemsFor, STEPS, UNIT_NAME, type StepId, type UnitId } from '../../../listen/bank';
import type { Card } from '../../../listen/deck';
import type { Scored } from '../../../listen/log';
import { label } from '../../../listen/numbers';
import { pickLabel } from '../../../listen/pick';
import { fmtSnr, SNR } from '../../../listen/snr';
import { usePractice, type SessionLog } from '../../../state/practice';
import { nextUnitStep, unitProgress, unitReport, UNIT_FAMILIAR, UNIT_STATE_LABEL, type NextUnitStep } from '../../../state/units';
import { stepCounts } from './audio';
import { stepName } from './UnitHome';
import css from './UnitPractice.module.css';

export type Result = { card: Card; scored: Scored; hinted: boolean; snr?: number };
type Pair = { said: string; heard: string; near: boolean; n: number };

/** What was heard as what: L4 word → word, L5 keyword → keyword, L7 number → number (first tries only). */
function confusions(results: Result[]): Pair[] {
  const out = new Map<string, Pair>();
  const add = (said: string, heard: string, near = false) => {
    const k = `${said}→${heard}`;
    const p = out.get(k) ?? { said, heard, near, n: 0 };
    p.n += 1;
    out.set(k, p);
  };
  for (const { card, scored } of results) {
    if (card.retest || scored.ok) continue;
    if (scored.kind === 'word' && card.choice.kind === 'word') add(card.choice.answer, scored.picked);
    if (scored.kind === 'pick' && card.choice.kind === 'pick') add(answerName(card.choice.options[card.choice.answer]!), answerName(card.choice.options[scored.picked]!));
    if (scored.kind === 'sentence') for (const s of scored.score.slots) if (!s.ok) add(s.word, s.heard);
    if (scored.kind === 'number' && card.item.kind === 'number') {
      const it = card.item;
      scored.score.groups.forEach((g, i) => {
        if (g.ok) return;
        const one = { groups: [it.groups[i]!] };
        add(label(one, [g.said]), g.heard === null ? '빈칸' : label(one, [g.heard]), g.near);
      });
    }
  }
  return [...out.values()].sort((a, b) => b.n - a.n).slice(0, 8);
}

/** A level as on the pad: the signed number in mono, the unit in text. */
const Db = ({ v }: { v: number }) => <><span className="mono">{v > 0 ? `+${v}` : v}</span> dB</>;
/** The number is speech minus noise (bigger = easier), so it is said that way, never as '소음 크기 +10 dB' (reads backwards). */
const Ahead = ({ v }: { v: number }) => (v <= 0 ? <>소음과 같은 크기</> : <>말소리가 <span className="mono">{v}</span> dB 큰 곳</>);

/** A pick answer as a short name for the 헷갈린 것 chips ('있었어요' reads oddly out of its question). */
const answerName = (k: string) => (k === '있음' ? '소리 있음' : k === '없음' ? '소리 없음' : pickLabel(k));

const CAPTION: Record<UnitId, string> = {
  L0: '들려준 소리 → 고른 답.',
  L1: '들려준 소리 → 고른 답.',
  L4: '들려준 낱말 → 고른 낱말.',
  L5: '들려준 핵심어 → 고른 핵심어.',
  L6: '들려준 핵심어 → 고른 핵심어.',
  L7: '들려준 수 → 들은 수. 테두리가 있는 것은 소리가 비슷한 수예요.',
};

/** L6: what made it harder this time, in plain words (the sentences are L5's; only the sound changed). */
const HARDER: Partial<Record<StepId, string>> = {
  phone: '전화처럼 300~3,400 Hz만 남기고, 큰 소리와 작은 소리의 차이를 줄였어요. 낮은 울림과 ‘스’ 같은 높은 소리가 빠져요.',
  pa: '신호음 뒤에, 넓은 곳의 방송 스피커처럼 울림을 더했어요. 앞 소리의 울림이 뒤 소리를 덮어요.',
};

/** L6 소음: each first try at its level, joined as a staircase. Filled = right, hollow = missed. */
function SnrPath({ steps }: { steps: { snr: number; ok: boolean }[] }) {
  const W = 320, H = 96, l = 34, r = 8, t = 8, b = 8;
  const x = (i: number) => l + (steps.length < 2 ? 0 : (i / (steps.length - 1)) * (W - l - r));
  const y = (db: number) => t + ((SNR.ceil - db) / (SNR.ceil - SNR.floor)) * (H - t - b);
  const d = steps.map((p, i) => `${i ? `H${x(i).toFixed(1)}V` : `M${x(i).toFixed(1)} `}${y(p.snr).toFixed(1)}`).join('');
  return (
    <svg className={css.snrPath} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`말소리와 소음의 차이 변화: ${steps.map((p) => `${fmtSnr(p.snr)} ${p.ok ? '맞힘' : '놓침'}`).join(', ')}`}>
      {[SNR.ceil, SNR.start, 5, SNR.floor].map((db) => (
        <g key={db}>
          <line x1={l} x2={W - r} y1={y(db)} y2={y(db)} className={css.snrGrid} />
          <text x={l - 6} y={y(db) + 4} textAnchor="end" className={css.snrTick}>{db === 0 ? '0' : `+${db}`}</text>
        </g>
      ))}
      <path d={d} className={css.snrLine} />
      {steps.map((p, i) => <circle key={i} cx={x(i)} cy={y(p.snr)} r={4.5} className={css.snrDot} data-ok={p.ok || undefined} />)}
    </svg>
  );
}

/** L0 있음·없음: first tries by how quiet the sound was (20 / 30 dB under the others), and the quiet windows. */
function quietRows(results: Result[]) {
  const rows = new Map<string, { label: string; n: number; ok: number }>();
  for (const { card, scored } of results) {
    const it = card.item;
    if (card.retest || it.kind !== 'pick' || it.step !== 'detect' || it.src.kind !== 'synth') continue;
    const spec = it.src.spec;
    const label = spec.type === 'sound' ? `${-(spec.gainDb ?? 0)} dB 작게` : '소리 없음';
    const r = rows.get(label) ?? { label, n: 0, ok: 0 };
    r.n += 1;
    r.ok += scored.ok ? 1 : 0;
    rows.set(label, r);
  }
  return [...rows.values()].sort((a, b) => a.label.localeCompare(b.label));
}

const STEP_TEXT = (unit: UnitId, s: NextUnitStep, here: StepId): { title: string; desc: string; to: string; cta: string } => {
  const def = (id: StepId) => STEPS[unit].find((x) => x.id === id)!;
  const to = (id: StepId, extra = '') => `/practice/listen/${unit}/practice?step=${id}${extra}`;
  switch (s.kind) {
    case 'slower':
      if (itemsFor(unit, here).every(isSynth)) return { title: '한 번 더', desc: '이번엔 헷갈린 문제가 많았어요. 답한 뒤에 보여 준 소리 모양을 떠올리며 같은 단계를 한 번 더 들어 봐요.', to: to(here), cta: '다시 연습' };
      return { title: '천천히 한 번 더', desc: '이번엔 헷갈린 문제가 많았어요. 0.8× 빠르기로 같은 단계를 한 번 더 들어 봐요.', to: to(here, '&rate=0.8'), cta: '0.8×로 다시 연습' };
    case 'next':
      return { title: `다음 단계: ${stepName(def(s.step))}`, desc: `${stepName(def(here))}${josa(stepName(def(here)), '은', '는')} 익숙해졌어요. ${def(s.step).lead}`, to: to(s.step), cta: '다음 단계 연습' };
    case 'review':
      return { title: '가끔 섞어서 다시', desc: '이 수업의 연습이 모두 익숙해졌어요. 며칠 뒤에 다시 들으면 더 오래 남아요.', to: to(s.step), cta: '한 번 더 연습' };
    default:
      return { title: '다른 날 한 번 더', desc: '‘익숙해요’는 다른 날에도 처음 듣고 맞힐 때 붙어요. 하루 쉬고 다시 들으면 더 오래 남아요.', to: to(here), cta: '지금 한 번 더' };
  }
};

export function Done({ unit, step, log, results, close, topic, mode, snr }: {
  unit: UnitId; step: StepId; log: SessionLog | null; results: Result[]; close: ReactNode; topic: string; mode: 'choose' | 'type';
  snr?: { start: number; end: number } | null;
}) {
  const calm = useCalm();
  const sessions = usePractice((s) => s.sessions);
  const counts = useMemo(() => stepCounts(unit), [unit]);
  const progress = useMemo(() => unitProgress(sessions, unit, Object.fromEntries(STEPS[unit].map((s) => [s.id, counts[s.id].ready]))), [sessions, unit, counts]);
  const report = useMemo(() => (log ? unitReport(log) : null), [log]);
  const pairs = useMemo(() => confusions(results), [results]);
  const def = STEPS[unit].find((s) => s.id === step)!;
  if (!log || !report) {
    return (
      <div className={css.shell}>
        <div className={css.sheet}>
          <header className={css.top}>{close}</header>
          <main className={css.done}>
            <h1 className={css.h1}>기록할 답이 없어요</h1>
            <ButtonLink to={`/practice/listen/${unit}`} variant="secondary">수업으로 돌아가기</ButtonLink>
          </main>
        </div>
      </div>
    );
  }
  const next = STEP_TEXT(unit, nextUnitStep(unit, step, report, progress), step);
  const p = progress.find((x) => x.step === step)!;
  const parts = unit === 'L5' || unit === 'L6' ? '핵심어' : unit === 'L7' ? '숫자 묶음' : null;
  const made = itemsFor(unit, step).every(isSynth);
  const path = results.flatMap((r) => (r.snr !== undefined && !r.card.retest ? [{ snr: r.snr, ok: r.scored.ok }] : []));
  const hardest = path.length ? Math.min(...path.filter((p) => p.ok).map((p) => p.snr), SNR.ceil) : null;
  const nextStart = snr ? Math.min(SNR.ceil, Math.max(SNR.floor, snr.end + SNR.ease)) : null;
  const quiet = unit === 'L0' && step === 'detect' ? quietRows(results) : [];
  const nears = pairs.filter((x) => x.near).reduce((n, x) => n + x.n, 0);
  const helped = results.filter((r) => r.hinted && !r.card.retest).length;
  const level = { new: 0, practising: 1, familiar: 3 }[p.state] + (p.state === 'practising' && (p.recentAcc ?? 0) >= UNIT_FAMILIAR.recentAcc ? 1 : 0);

  const minutes = Math.max(1, Math.round((log.endedAt - log.startedAt) / 60_000));
  const named = [UNIT_NAME[unit], stepName(def), topic, mode === 'type' && unit === 'L7' ? '숫자판' : ''].filter(Boolean).join(', ');

  return (
    <div className={css.shell}>
      <div className={css.sheet}>
        <header className={css.top}>{close}</header>
        <main className={css.done}>
          <motion.h1 className={css.h1} {...enter(0, calm)}>연습을 마쳤어요</motion.h1>

          <div className={css.doneGrid}>
            <motion.div className={css.doneLead} {...enter(1, calm)}>
              <section className={css.score} aria-label="이번 결과">
                <p className={css.scoreHead}><b>{named}</b><span><span className="num">{minutes}</span>분</span></p>
                <p className={css.scoreBig}>
                  <span className="mono">{report.firstOk}</span><i>/</i><span className="mono">{report.firsts}</span>
                </p>
                <span className={css.scoreBar} role="img" aria-label={`처음 들은 ${report.firsts}문제 중 ${report.firstOk}개 맞혔어요`}>
                  <i style={{ width: `${(report.firstOk / Math.max(1, report.firsts)) * 100}%` }} />
                </span>
                <p className={css.scoreText}>처음 들은 {report.firsts}문제 중 {report.firstOk}개를 맞혔어요.</p>
              </section>
              {parts && report.parts.total > report.firsts && (
                <p className={css.say}>
                  {parts} <span className="mono">{report.parts.total}</span>개 중 <span className="mono">{report.parts.hit}</span>개를 들었어요.
                  {nears > 0 && <> 놓친 것 중 <span className="mono">{nears}</span>개는 소리가 비슷한 수였어요.</>}
                </p>
              )}
              {helped > 0 && <p className={css.say}>숫자 부분을 따로 들은 {helped}문제는 ‘도움 받음’으로 기록했어요.</p>}
              {snr && path.length > 0 && (
                <p className={css.say}>
                  <Ahead v={snr.start} />에서 시작해 <Ahead v={snr.end} />에서 마쳤어요. 다음 연습은 <Ahead v={nextStart!} />에서 시작해요.
                </p>
              )}
            </motion.div>

            <motion.div className={css.doneSide} {...enter(2, calm)}>
              <Panel flush aria-label="이번 연습 자세히">
                <ul className={css.detailList}>
                  {pairs.length > 0 && (
                    <li>
                      <p className={css.dPara}><b className={css.dTitle}>헷갈린 것</b> {CAPTION[unit]}</p>
                      <span className={css.sets}>
                        {pairs.map((c) => (
                          <span key={c.said + c.heard} className={css.pairChip} data-near={c.near || undefined}>
                            <span aria-hidden className={css.pairInner}>{c.said}<ArrowRight size={14} weight="bold" />{c.heard}{c.n > 1 && <b className="mono"> ×{c.n}</b>}</span>
                            <span className="visually-hidden">‘{c.said}’{josa(c.said, '을', '를')} ‘{c.heard}’{ro(c.heard)} {c.n}번 들었어요{c.near ? ', 비슷한 소리' : ''}</span>
                          </span>
                        ))}
                      </span>
                    </li>
                  )}
                  {snr && path.length > 0 && (
                    <li>
                      <p className={css.dPara}>
                        <b className={css.dTitle}>무엇이 어렵게 했나요</b> 여러 사람이 떠드는 소리 속에서 들었어요. 숫자는 말소리가 소음보다 몇 dB 큰지예요. 작을수록 어려워요.
                        {hardest !== null && hardest < SNR.ceil && <> 맞힌 것 가운데 가장 어려웠던 곳은 <Db v={hardest} />예요.</>}
                      </p>
                      <SnrPath steps={path} />
                    </li>
                  )}
                  {HARDER[step] && unit === 'L6' && (
                    <li>
                      <p className={css.dPara}><b className={css.dTitle}>무엇이 어렵게 했나요</b> {HARDER[step]}</p>
                    </li>
                  )}
                  {quiet.length > 0 && (
                    <li>
                      <p className={css.dPara}><b className={css.dTitle}>작게 들려준 소리</b> 처음 들은 문제 가운데 맞게 고른 수예요. 크기는 기기 볼륨에 따라 달라서, 청력검사가 아니에요.</p>
                      <span className={css.quiet}>
                        {quiet.map((q) => (
                          <span key={q.label}><b>{q.label}</b> <span className="mono">{q.ok}/{q.n}</span></span>
                        ))}
                      </span>
                    </li>
                  )}
                  {report.retests > 0 && (
                    <li className={css.dRow}>
                      <p className={css.dPara}><b className={css.dTitle}>다시 나온 문제</b> {made ? '틀린 문제를 한 번 더 들었어요.' : '틀린 문제를 다른 목소리로 한 번 더 들었어요.'}</p>
                      <span className={`${css.dValue} mono`}>{report.retestOk}/{report.retests}</span>
                    </li>
                  )}
                  <li className={css.dRow}>
                    <p className={css.dPara}><b className={css.dTitle}>이 단계: {stepName(def)}</b> 들은 문제 {p.seen}/{p.total}, 연습 {p.sessions}번</p>
                    <span className={css.state} data-s={p.state} aria-label={`진행: ${UNIT_STATE_LABEL[p.state]}, 3칸 중 ${level}칸`}>
                      <span className={css.stateDots} aria-hidden>{[1, 2, 3].map((i) => <i key={i} data-on={i <= level || undefined} />)}</span>
                      {UNIT_STATE_LABEL[p.state]}
                    </span>
                  </li>
                </ul>
              </Panel>

              <Panel tone="accent" title={next.title} titleId="next-h">
                <p className={css.nextDesc}>{next.desc}</p>
                <div className={css.nextActions}>
                  <ButtonLink to={next.to} variant="primary" size="lg" iconEnd={<ArrowRight size={18} weight="bold" aria-hidden />} viewTransition>
                    {next.cta}
                  </ButtonLink>
                  <ButtonLink to={`/practice/listen/${unit}`} variant="secondary" size="lg" viewTransition>
                    수업으로 돌아가기
                  </ButtonLink>
                </div>
              </Panel>
            </motion.div>
          </div>
        </main>
      </div>
    </div>
  );
}
