import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { AnimatePresence, m as motion } from 'motion/react';
import { ArrowRight, CaretDown, CaretLeft, CaretRight, Check } from '@phosphor-icons/react';
import { PhonemeRuler } from '../../components/charts/PhonemeRuler';
import { TickBar, TickScale } from '../../components/charts/TickBar';
import { BAND_VAR, pct } from '../../components/charts/useWidth';
import { PairPlay } from '../../components/practice/PairPlay';
import { Badge } from '../../components/ui/Badge';
import { ButtonLink } from '../../components/ui/Button';
import { Panel } from '../../components/ui/Panel';
import { SheetHead } from '../../components/ui/SheetHead';
import { useCalm } from '../../components/ui/useCalm';
import { contrastsOf, unitById, UNITS, type ContrastUnit } from '../../data/curriculum';
import { PHONEMES, bandOf } from '../../data/phonemes';
import { LADDER_LEVEL, LISTEN_LEVELS } from '../../learn/core';
import { pairMastery, type PairStat } from '../../learn/pairs';
import { fmtDay } from '../../lib/dates';
import { LADDER, todayPlan, type Step } from '../../session/plan';
import { usePractice } from '../../state/practice';
import { useProfile } from '../../state/profile';
import { MASTERY_RULE, VOICES, contrastRecord, coveringSteps, type ContrastRecord } from '../../state/records';
import { RuleLine, UnitLead, VOICE_LINE } from './units/UnitHome';
import css from './UnitDetail.module.css';

type RowState = 'soon' | 'new' | 'practicing' | 'familiar';
const STATE_LABEL: Record<RowState, string> = { soon: '준비 중', new: '아직', practicing: '연습 중', familiar: '익숙해요' };
const BANDS = ['low', 'mid', 'high'] as const;
const BAND_NAME = { low: '낮은 소리', mid: '중간', high: '높은 소리' } as const;

type Item = { x: ContrastUnit; steps: number[]; rec: ContrastRecord | null; state: RowState };

const stepName = (step: Step) => {
  const level = LISTEN_LEVELS[LADDER_LEVEL[step.id] ?? -1];
  return level ? `${level.title} · ${step.title}` : step.title;
};

const keyOf = (a: string, b: string) => (a < b ? `${a}/${b}` : `${b}/${a}`);

function rowState(x: ContrastUnit, steps: number[], rec: ContrastRecord | null, pairs: Map<string, PairStat>): RowState {
  if (!steps.length) return 'soon';
  if (!rec?.n) return 'new';
  const keys = x.examples.flatMap((a, i) => x.examples.slice(i + 1).map((b) => keyOf(a, b)));
  return keys.length > 0 && keys.every((k) => pairs.get(k)?.state === 'familiar') ? 'familiar' : 'practicing';
}

function Row({ it, highlight, tagged }: { it: Item; highlight: boolean; tagged: boolean }) {
  const { x, rec, state } = it;
  const reduce = useCalm();
  const ref = useRef<HTMLLIElement>(null);
  const [open, setOpen] = useState(false);
  const metaId = useId();
  useEffect(() => {
    if (highlight) ref.current?.scrollIntoView({ block: 'center', behavior: reduce ? 'auto' : 'smooth' });
  }, [highlight, reduce]);
  const label = `${x.set.join(' 대 ')}${x.where ? `, ${x.where}` : ''}`;
  const acc = rec?.n ? rec.k / rec.n : 0;
  const voices = rec?.voices.length ?? 0;
  return (
    <li ref={ref} className={css.row} data-s={state} data-hl={highlight || undefined}>
      <span className={css.rowName}>
        <span className={css.set} style={{ ['--c' as string]: BAND_VAR[x.band] }}>
          {x.set.map((g, k) => <span key={g}>{k > 0 && <i>/</i>}{g}</span>)}
        </span>
        {tagged && x.where && <Badge tone="neutral">{x.where}</Badge>}
        {state === 'familiar' && <Check size={16} weight="bold" className={css.done} aria-hidden />}
        <span className="visually-hidden">, {STATE_LABEL[state]}</span>
      </span>
      <span className={css.bar}>
        <TickBar
          value={acc}
          band={x.band}
          mastered={state === 'familiar'}
          empty={!rec?.n}
          threshold={MASTERY_RULE.threshold}
          label={rec?.n ? `${label} 처음에 바로 맞힘 ${pct(acc)}퍼센트, ${rec.n}번 중 ${rec.k}번` : `${label} 아직 듣지 않았어요`}
        />
      </span>
      <span className={`${css.val} num`} data-empty={!rec?.n || undefined}>{rec?.n ? <>{pct(acc)}<small>%</small></> : '—'}</span>
      <span className={css.play}><PairPlay sounds={x.examples} /></span>
      <button type="button" className={css.more} aria-expanded={open} aria-controls={metaId} aria-label={`${label} 자세히`} onClick={() => setOpen((v) => !v)}>
        <CaretDown size={16} weight="bold" aria-hidden className={css.caret} data-open={open || undefined} />
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            id={metaId}
            className={css.metaWrap}
            initial={reduce ? { opacity: 0 } : { height: 0, opacity: 0 }}
            animate={reduce ? { opacity: 1 } : { height: 'auto', opacity: 1 }}
            exit={reduce ? { opacity: 0 } : { height: 0, opacity: 0 }}
            transition={{ duration: reduce ? 0.14 : 0.22, ease: [0.22, 1, 0.36, 1] }}
          >
            <p className={css.meta}>
              <b>{STATE_LABEL[state]}</b>{rec?.lastAt && <> · 마지막 <span className="num">{fmtDay(new Date(rec.lastAt))}</span></>}.{' '}
              {rec?.n
                ? <>처음에 바로 맞힘 <span className="num">{rec.k}/{rec.n}</span>번, 목소리 {VOICES.length}명 중 <span className="num">{voices}</span>명, <span className="num">{rec.days}</span>일 들었어요.</>
                : '아직 듣지 않았어요.'}
            </p>
          </motion.div>
        )}
      </AnimatePresence>
    </li>
  );
}

function LeadMore({ soon }: { soon: string[] }) {
  const t = pct(MASTERY_RULE.threshold);
  return (
    <div className={css.leadMore}>
      {soon.length > 0 && (
        <Panel title="곧 열려요" titleId="soon-h" meta={<>녹음 만드는 중 · 짝 <span className="num">{soon.length}</span>개</>}>
          <ul className={css.soonChips}>{soon.map((n) => <li key={n}>{n}</li>)}</ul>
        </Panel>
      )}
      <RuleLine value={<>짝마다 처음에 바로 <span className="num">{t}</span>%</>}>
        짝마다 최근에 처음 들었을 때 <b className="num">{t}%</b> 이상 바로 맞히고, 처음 듣는 문제를 <b className="num">{MASTERY_RULE.minItems}</b>번 이상
        기계 목소리 <b className="num">{MASTERY_RULE.minTalkers}</b>명 이상으로 들으면 붙어요. 다시 들은 문제는 최근 5번 중 4번을
        맞혀야 해요. 학습 탭과 오늘 화면의 ‘익숙한 짝’과 같은 기준이에요.
      </RuleLine>
    </div>
  );
}

export function UnitDetail() {
  const { unit: id = 'L3' } = useParams();
  const [q] = useSearchParams();
  const sessions = usePractice((s) => s.sessions);
  const profile = useProfile((p) => p);
  const u = unitById(id) ?? UNITS[3]!;
  const xs = contrastsOf(u.id);
  const hl = q.get('c');
  const items: Item[] = useMemo(() => {
    const pairs = pairMastery(sessions);
    return xs.map((x) => {
      const steps = coveringSteps(x.examples);
      const rec = steps.length ? contrastRecord(sessions, x.examples) : null;
      return { x, steps, rec, state: rowState(x, steps, rec, pairs) };
    });
  }, [xs, sessions]);
  const sounds = useMemo(() => {
    const ids = new Set(xs.flatMap((x) => x.phonemes));
    return PHONEMES.filter((p) => ids.has(p.id));
  }, [xs]);
  const count = (s: RowState) => items.filter((it) => it.state === s).length;
  const live = items.length - count('soon');
  const soon = items.filter((it) => it.state === 'soon');
  const pairsIn = (b: (typeof BANDS)[number]) => xs.filter((x) => x.band === b).length;
  const plan = todayPlan(profile, sessions);
  const idx = UNITS.findIndex((x) => x.id === u.id);
  const acc = (it: Item) => (it.rec?.n ? it.rec.k / it.rec.n : 1);
  const hardest = (list: Item[]) => list.filter((it) => it.state !== 'familiar').sort((a, b) => acc(a) - acc(b))[0];

  const heardHere = items.filter((it) => it.steps.length);
  const todayHere = heardHere.some((it) => it.steps.includes(plan.stepIndex));
  const target = todayHere ? plan.stepIndex : (hardest(heardHere) ?? heardHere[0])?.steps[0] ?? plan.stepIndex;
  const step = LADDER[target]!;
  const inStep = items.filter((it) => it.steps.includes(target));
  const next = hardest(inStep);
  const goTo = target === plan.stepIndex ? '/session/today' : `/session/today?step=${step.id}`;
  const groups = LADDER.map((s, i) => ({ step: s, rows: items.filter((it) => it.state !== 'soon' && it.steps[0] === i) })).filter((g) => g.rows.length);
  const moreRight = live === 0 || live <= 5;

  const stage = (
    <Panel tone="raised" title={`${u.title} 소리의 자리`} titleId="unit-stage-h" meta={<>소리 <span className="num">{sounds.length}</span>개</>}>
      <div className={css.stageBody}>
        {sounds.length > 0 && (
          <div className={css.ruler}>
            <PhonemeRuler items={sounds} label={`${u.title} 소리 ${sounds.map((p) => p.label).join(', ')}의 높낮이 위치`} />
          </div>
        )}
        <ul className={css.bands} aria-label={`${u.title} 짝의 높낮이: 낮은 소리 ${pairsIn('low')}개, 중간 ${pairsIn('mid')}개, 높은 소리 ${pairsIn('high')}개`}>
          {BANDS.map((b) => {
            const ls = sounds.filter((p) => bandOf(p.hz) === b);
            return (
              <li key={b} style={{ ['--c' as string]: BAND_VAR[b] }} data-empty={!ls.length || undefined}>
                <span className={css.bandName}>{BAND_NAME[b]}</span>
                <span className={css.bandGlyphs} aria-hidden>{ls.length ? ls.map((p) => <b key={p.id}>{p.label}</b>) : '—'}</span>
                <span className={css.bandPairs}>짝 <b className="num">{pairsIn(b)}</b>개</span>
              </li>
            );
          })}
        </ul>
      </div>
    </Panel>
  );

  const summaryMeta = (
    [['familiar', '익숙해요'], ['practicing', '연습 중'], ['new', '아직']] as const
  )
    .filter(([k]) => count(k) > 0)
    .map(([k, t]) => `${t} ${count(k)}`)
    .join(', ');

  return (
    <div className={css.page}>
      <SheetHead
        back={{ to: '/practice?track=listen', label: '듣기' }}
        title={u.title}
        summary={u.summary}
        actions={
          live > 0 ? (
            <ButtonLink
              to={profile.onboarded ? goTo : '/welcome'}
              variant="primary"
              size="lg"
              iconEnd={<ArrowRight size={18} weight="bold" aria-hidden />}
              viewTransition
            >
              {profile.onboarded ? `${step.title} 시작` : '내 시작점 3분 만들기'}
            </ButtonLink>
          ) : undefined
        }
      />

      <div className={css.split}>
        <div className={css.leadCol}>
          {live > 0 ? (
            <>
              {stage}
              <Panel
                title={<>{step.title}에서 이 짝 <span className="num">{inStep.length}</span>개를 들어요</>}
                titleId="cta-h"
                meta={`${target === plan.stepIndex ? '오늘 연습' : '이어서 들을 수업'} · ${stepName(step)}`}
              >
                <div className={css.leadBody}>
                  <p className={css.say}>
                    {next
                      ? next.rec?.n
                        ? <>가장 헷갈리는 짝은 <b>{next.x.set.join('/')}</b>, 처음에 바로 맞힘 <span className="num">{pct(acc(next))}%</span></>
                        : <>아직 듣지 않은 짝은 <b>{next.x.set.join('/')}</b></>
                      : '이 수업의 짝은 모두 익숙해요. 들으며 이어 가요'}
                  </p>
                  {VOICE_LINE[u.id] && <p className={css.notice}>{VOICE_LINE[u.id]}</p>}
                </div>
              </Panel>
              {!moreRight && <LeadMore soon={soon.map((it) => it.x.set.join('/'))} />}
            </>
          ) : (
            <UnitLead
              stage={stage}
              kicker="준비 중"
              title="이 수업은 소리 자료를 만드는 중이에요"
              lead={`짝 ${xs.length}개의 녹음을 준비하고 있어요. 그동안 연습 길이 비슷한 소리를 먼저 들려줘요.`}
              note={<Link to="/practice?track=listen">듣기 단계 보기</Link>}
            />
          )}
        </div>

        <div className={css.sideCol}>
          <Panel title={`헷갈리기 쉬운 짝 ${xs.length}개`} titleId="list-h" meta={summaryMeta || undefined} flush>
            <div className={css.listBody}>
              {live > 0 && (
                <div className={css.scaleHead} aria-hidden>
                  <TickScale />
                  <span>처음에 바로</span>
                </div>
              )}
              {groups.map((g) => {
                const tagged = new Set(g.rows.map((it) => it.x.where ?? '')).size > 1;
                return (
                  <div key={g.step.id} className={css.group}>
                    <h3 className={css.step}>
                      {g.step.title}
                      <span className={css.stepTag}><span className="visually-hidden">, 소리 </span>{g.step.focus}</span>
                    </h3>
                    <ul className={css.rows}>
                      {g.rows.map((it) => <Row key={it.x.id} it={it} tagged={tagged} highlight={hl === it.x.id} />)}
                    </ul>
                  </div>
                );
              })}
            </div>
          </Panel>
          {moreRight && <LeadMore soon={soon.map((it) => it.x.set.join('/'))} />}
        </div>
      </div>

      <nav className={css.pager} aria-label="다른 듣기 수업">
        {idx > 0 && <Link to={`/practice/listen/${UNITS[idx - 1]!.id}`} viewTransition><CaretLeft size={16} weight="bold" aria-hidden />{UNITS[idx - 1]!.title}</Link>}
        {idx < UNITS.length - 1 && <Link to={`/practice/listen/${UNITS[idx + 1]!.id}`} data-next viewTransition>{UNITS[idx + 1]!.title}<CaretRight size={16} weight="bold" aria-hidden /></Link>}
      </nav>
    </div>
  );
}
