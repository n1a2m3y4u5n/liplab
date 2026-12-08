import { useMemo, type ReactNode } from 'react';
import { m as motion } from 'motion/react';
import { ArrowRight } from '@phosphor-icons/react';
import { ButtonLink } from '../../../components/ui/Button';
import { Row, Rows } from '../../../components/ui/Row';
import { TickMeter } from '../../../components/ui/TickMeter';
import { enter, useCalm } from '../../../components/ui/useCalm';
import { josa, ro } from '../../../lib/josa';
import { STEPS, UNIT_NAME, type StepId, type UnitId } from '../../../listen/bank';
import type { Card } from '../../../listen/deck';
import type { Scored } from '../../../listen/log';
import { label } from '../../../listen/numbers';
import { usePractice, type SessionLog } from '../../../state/practice';
import { nextUnitStep, unitProgress, unitReport, UNIT_FAMILIAR, UNIT_STATE_LABEL, type NextUnitStep } from '../../../state/units';
import { stepCounts } from './audio';
import css from './UnitPractice.module.css';

export type Result = { card: Card; scored: Scored; hinted: boolean };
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

const STEP_TEXT = (unit: UnitId, s: NextUnitStep, here: StepId): { title: string; desc: string; to: string; cta: string } => {
  const def = (id: StepId) => STEPS[unit].find((x) => x.id === id)!;
  const to = (id: StepId, extra = '') => `/practice/listen/${unit}/practice?step=${id}${extra}`;
  switch (s.kind) {
    case 'slower':
      return { title: '천천히 한 번 더', desc: '이번엔 헷갈린 문제가 많았어요. 0.8× 빠르기로 같은 단계를 한 번 더 들어 봐요.', to: to(here, '&rate=0.8'), cta: '0.8×로 다시 연습' };
    case 'next':
      return { title: `다음 단계: ${def(s.step).label}`, desc: `${def(here).label}${josa(def(here).label, '은', '는')} 익숙해졌어요. ${def(s.step).lead}`, to: to(s.step), cta: '다음 단계 연습' };
    case 'review':
      return { title: '가끔 섞어서 다시', desc: '이 단원의 단계가 모두 익숙해졌어요. 며칠 뒤에 다시 들으면 더 오래 남아요.', to: to(s.step), cta: '한 번 더 연습' };
    default:
      return { title: '다른 날 한 번 더', desc: '‘익숙해요’는 다른 날에도 처음 듣고 맞힐 때 붙어요. 하루 쉬고 다시 들으면 더 오래 남아요.', to: to(here), cta: '지금 한 번 더' };
  }
};

export function Done({ unit, step, log, results, close, topic, mode }: {
  unit: UnitId; step: StepId; log: SessionLog | null; results: Result[]; close: ReactNode; topic: string; mode: 'choose' | 'type';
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
      <div className={css.page}>
        <header className={css.top}>{close}</header>
        <main className={css.done}>
          <h1 className={css.h1}>기록할 답이 없어요</h1>
          <ButtonLink to={`/practice/listen/${unit}`} variant="secondary">단원으로 돌아가기</ButtonLink>
        </main>
      </div>
    );
  }
  const next = STEP_TEXT(unit, nextUnitStep(unit, step, report, progress), step);
  const p = progress.find((x) => x.step === step)!;
  const parts = unit === 'L5' ? '핵심어' : unit === 'L7' ? '숫자 묶음' : null;
  const nears = pairs.filter((x) => x.near).reduce((n, x) => n + x.n, 0);
  const helped = results.filter((r) => r.hinted && !r.card.retest).length;
  const level = { new: 0, practising: 1, familiar: 3 }[p.state] + (p.state === 'practising' && (p.recentAcc ?? 0) >= UNIT_FAMILIAR.recentAcc ? 1 : 0);

  return (
    <div className={css.page}>
      <header className={css.top}>{close}</header>
      <main className={css.done}>
        <motion.div className={css.doneHead} {...enter(0, calm)}>
          <span className={css.code}><span className="mono">{unit}</span> · {UNIT_NAME[unit]} · {def.label}{topic ? ` · ${topic}` : ''}{mode === 'type' && unit === 'L7' ? ' · 숫자판' : ''}</span>
          <h1 className={css.h1}>연습을 마쳤어요</h1>
        </motion.div>

        <motion.section className={`${css.score} sq`} aria-label="이번 결과" {...enter(1, calm)}>
          <p className={css.scoreBig}>
            <span className="mono">{report.firstOk}</span><i>/</i><span className="mono">{report.firsts}</span>
          </p>
          <div className={css.scoreText}>
            <TickMeter value={report.firstOk} total={Math.max(1, report.firsts)} label={`처음 들은 ${report.firsts}문제 중 ${report.firstOk}개 맞혔어요`} />
            <p>처음 들은 {report.firsts}문제 중 {report.firstOk}개를 맞혔어요.</p>
            {parts && report.parts.total > report.firsts && (
              <p className={css.small}>
                {parts} <span className="mono">{report.parts.total}</span>개 중 <span className="mono">{report.parts.hit}</span>개를 들었어요.
                {nears > 0 && <> 놓친 것 중 <span className="mono">{nears}</span>개는 소리가 비슷한 수였어요.</>}
              </p>
            )}
            {helped > 0 && <p className={css.small}>숫자 부분을 따로 들은 {helped}문제는 ‘도움 받음’으로 기록했어요.</p>}
          </div>
        </motion.section>

        <motion.div {...enter(2, calm)}>
          <Rows label="이번 연습 자세히">
            {pairs.length > 0 && (
              <Row
                title="헷갈린 것"
                description={
                  <>
                    <span className={css.sets}>
                      {pairs.map((c) => (
                        <span key={c.said + c.heard} className={css.pairChip} data-near={c.near || undefined}>
                          <span aria-hidden className={css.pairInner}>{c.said}<ArrowRight size={12} weight="bold" />{c.heard}{c.n > 1 && <b className="mono"> ×{c.n}</b>}</span>
                          <span className="visually-hidden">‘{c.said}’{josa(c.said, '을', '를')} ‘{c.heard}’{ro(c.heard)} {c.n}번 들었어요{c.near ? ', 비슷한 소리' : ''}</span>
                        </span>
                      ))}
                    </span>
                    {unit === 'L7' ? '들려준 수 → 들은 수. 테두리가 있는 것은 소리가 비슷한 수예요.' : unit === 'L5' ? '들려준 핵심어 → 고른 핵심어.' : '들려준 낱말 → 고른 낱말.'}
                  </>
                }
              />
            )}
            {report.retests > 0 && (
              <Row title="다시 나온 문제" description="틀린 문제를 다른 목소리로 한 번 더 들었어요." value={<span className="mono">{report.retestOk}/{report.retests}</span>} />
            )}
            <Row
              title={`이 단계 · ${def.label}`}
              description={`들은 문제 ${p.seen}/${p.total} · 연습 ${p.sessions}번`}
              value={<span className={css.state}><TickMeter value={level} total={3} size="sm" label={`진행: ${UNIT_STATE_LABEL[p.state]}`} />{UNIT_STATE_LABEL[p.state]}</span>}
            />
          </Rows>
        </motion.div>

        <motion.section className={`${css.nextStep} sq`} aria-labelledby="next-h" {...enter(3, calm)}>
          <div>
            <h2 id="next-h">{next.title}</h2>
            <p>{next.desc}</p>
          </div>
          <div className={css.nextActions}>
            <ButtonLink to={next.to} variant="primary" size="lg" icon={<ArrowRight size={20} weight="bold" aria-hidden />}>{next.cta}</ButtonLink>
            <ButtonLink to={`/practice/listen/${unit}`} variant="secondary" size="lg">단원으로 돌아가기</ButtonLink>
          </div>
        </motion.section>
      </main>
    </div>
  );
}
