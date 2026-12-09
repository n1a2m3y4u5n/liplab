import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { AnimatePresence, m as motion } from 'motion/react';
import { enter, useCalm } from '../../components/ui/useCalm';
import { ArrowRight, CaretDown, CaretLeft, CaretRight, Check } from '@phosphor-icons/react';
import { contrastsOf, unitById, UNITS, type ContrastUnit } from '../../data/curriculum';
import { PHONEMES, bandOf } from '../../data/phonemes';
import { fmtDay } from '../../lib/dates';
import { LADDER_LEVEL, LISTEN_LEVELS } from '../../learn/core';
import { LADDER, todayPlan, type Step } from '../../session/plan';
import { PhonemeRuler } from '../../components/charts/PhonemeRuler';
import { TickBar, TickScale } from '../../components/charts/TickBar';
import { BAND_VAR, pct } from '../../components/charts/useWidth';
import { PairPlay } from '../../components/practice/PairPlay';
import { SubHead } from '../../components/practice/SubHead';
import { phonemeMastery, usePractice, type PhonemeMastery } from '../../state/practice';
import { useProfile } from '../../state/profile';
import { MASTERY_RULE, VOICES, contrastRecord, coveringSteps, type ContrastRecord } from '../../state/records';
import { UnitLead } from './units/UnitHome';
import home from './units/UnitHome.module.css';
import sub from '../../components/practice/sub.module.css';
import css from './UnitDetail.module.css';

/**
 * 모음, 자음 단원(결정 0017, 0020): UnitHome과 같은 넓은 틀(sub.module.css).
 * 왼쪽 하늘색 무대는 이 단원 소리의 자리(낮은 소리에서 높은 소리까지, 띠마다 소리 글자를 크게), 그 아래 오늘 연습과 시작 단추,
 * 그리고 '곧 열려요' 짝 칩과 '익숙해요' 기준(접는 한 줄). 두 칸의 끝선을 맞춘다(전문가 2차 채점: 왼쪽 아래 380px가 비었다).
 * 오른쪽은 헷갈리기 쉬운 짝을 한 줄씩: 짝, 첫 시도 막대와 %, 듣기 단추. 숫자 설명(첫 시도·목소리·날, 어느 단계에서 듣는지)은
 * 줄마다 '자세히'를 눌러 펼친다(결정 0020 4번 덧붙임: 굵은 이름 뒤 회색 문단 금지).
 * 단계 이름은 학습 탭과 같은 꼴 '자음 · 첫소리 구별'(사다리 번호를 쓰지 않는다).
 */
const STEP_NAME: Record<string, string> = {
  '큰 대조': '크게 다른 모음',
  '작은 대조': '조금 다른 모음',
  방식: '소리 내는 방식',
  위치: '소리 나는 자리',
  '평음·경음·격음': '예사소리, 된소리, 거센소리(가 까 카)',
};
type RowState = 'soon' | 'new' | 'practicing' | 'familiar';
const STATE_LABEL: Record<RowState, string> = { soon: '준비 중', new: '아직', practicing: '연습 중', familiar: '익숙해요' };
const BANDS = ['low', 'mid', 'high'] as const;
const BAND_NAME = { low: '낮은 소리', mid: '중간', high: '높은 소리' } as const;

type Item = { x: ContrastUnit; steps: number[]; rec: ContrastRecord | null; state: RowState };

/** 학습 탭 듣기와 같은 이름: '자음 · 첫소리 구별'(learn/core의 듣기 단계 + 사다리 단계 이름) */
const stepName = (step: Step) => {
  const level = LISTEN_LEVELS[LADDER_LEVEL[step.id] ?? -1];
  return level ? `${level.title} · ${step.title}` : step.title;
};

function rowState(x: ContrastUnit, steps: number[], rec: ContrastRecord | null, m: Record<string, PhonemeMastery>): RowState {
  if (!steps.length) return 'soon';
  if (!rec?.n) return 'new';
  return x.phonemes.length > 0 && x.phonemes.every((id) => m[id]?.state === 'familiar') ? 'familiar' : 'practicing';
}

/**
 * 짝 한 줄(두 줄로): 위 = 짝·자리·상태(누르면 숫자 설명이 펼쳐진다), 아래 = 첫 시도 막대와 %, 짝 듣기.
 * 숫자 설명(첫 시도·목소리·날, 어느 단계에서 듣는지)은 펼침 안의 ink 글(결정 0020 4번 덧붙임).
 */
function Row({ it, highlight, i }: { it: Item; highlight: boolean; i: number }) {
  const { x, steps, rec, state } = it;
  const reduce = useCalm();
  const ref = useRef<HTMLLIElement>(null);
  const [open, setOpen] = useState(false);
  const metaId = useId();
  useEffect(() => {
    if (highlight) ref.current?.scrollIntoView({ block: 'center', behavior: reduce ? 'auto' : 'smooth' });
  }, [highlight, reduce]);
  const label = `${x.set.join(' 대 ')}${x.where ? `, ${x.where}` : ''}`;
  const acc = rec?.n ? rec.k / rec.n : 0;
  const where = steps.map((s) => `‘${stepName(LADDER[s]!)}’`).join(', ');
  const voices = rec?.voices.length ?? 0;
  return (
    <motion.li ref={ref} className={css.row} data-s={state} data-hl={highlight || undefined} {...enter(Math.min(i, 8) + 3, reduce)}>
      <button type="button" className={css.rowHead} aria-expanded={open} aria-controls={metaId} onClick={() => setOpen((v) => !v)}>
        <span className={css.set} style={{ ['--c' as string]: BAND_VAR[x.band] }}>
          {x.set.map((g, k) => <span key={g}>{k > 0 && <i>/</i>}{g}</span>)}
        </span>
        {x.where && <span className={css.where}>{x.where}</span>}
        <span className={css.state} data-s={state}>
          {state === 'familiar' && <Check size={14} weight="bold" aria-hidden />}
          {STATE_LABEL[state]}
          {rec?.lastAt && <span className="num">{fmtDay(new Date(rec.lastAt))}</span>}
        </span>
        <span className="visually-hidden">, 자세히</span>
        <CaretDown size={18} weight="bold" aria-hidden className={css.caret} data-open={open || undefined} />
      </button>
      <div className={css.measure}>
        <TickBar value={acc} band={x.band} mastered={state === 'familiar'} empty={!rec?.n} threshold={MASTERY_RULE.threshold}
          label={rec?.n ? `${label} 첫 시도 정답 ${pct(acc)}퍼센트, ${rec.n}번 중 ${rec.k}번` : `${label} 아직 듣지 않았어요`} />
        <span className={`${css.val} num`} data-empty={!rec?.n || undefined}>{rec?.n ? <>{pct(acc)}<small>%</small></> : '—'}</span>
        <span className={css.play}><PairPlay sounds={x.examples} /></span>
      </div>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            id={metaId} className={css.metaWrap}
            initial={reduce ? { opacity: 0 } : { height: 0, opacity: 0 }}
            animate={reduce ? { opacity: 1 } : { height: 'auto', opacity: 1 }}
            exit={reduce ? { opacity: 0 } : { height: 0, opacity: 0 }}
            transition={{ duration: reduce ? 0.15 : 0.26, ease: [0.22, 1, 0.36, 1] }}
          >
            <p className={css.meta}>
              {rec?.n
                ? <>첫 시도 <span className="num">{rec.k}/{rec.n}</span>번, 목소리 {VOICES.length}명 중 <span className="num">{voices}</span>명, <span className="num">{rec.days}</span>일 들었어요. </>
                : '아직 듣지 않았어요. '}
              {where}에서 들어요.
            </p>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.li>
  );
}

/**
 * 왼쪽 시작 단추 아래(결정 0020 빈자리 금지): 곧 열려요 짝은 칩으로(실제 재료), '익숙해요' 기준은 접는 한 줄.
 * 이름 + 오른쪽 값 한 줄, 기준 설명은 펼침 안의 ink 글.
 */
function LeadMore({ soon }: { soon: string[] }) {
  const t = pct(MASTERY_RULE.threshold);
  return (
    <div className={css.leadMore}>
      {soon.length > 0 && (
        <section className={css.soon} aria-labelledby="soon-h">
          <div className={css.soonHead}>
            <h3 id="soon-h">곧 열려요</h3>
            <span>녹음 만드는 중 · 짝 <span className="num">{soon.length}</span>개</span>
          </div>
          <ul className={css.soonChips}>{soon.map((n) => <li key={n}>{n}</li>)}</ul>
        </section>
      )}
      <details className={css.rule}>
        <summary>
          <b>‘익숙해요’가 붙는 기준</b>
          <span className={css.ruleVal}>첫 시도 <span className="num">{t}</span>% 이상</span>
          <CaretDown size={18} weight="bold" aria-hidden className={css.caret} />
        </summary>
        <p>
          최근 첫 시도에서 <b className="num">{t}%</b> 이상 맞히고, 첫 시도 <b className="num">{MASTERY_RULE.minItems}</b>번 이상을
          목소리 <b className="num">{MASTERY_RULE.minTalkers}</b>명 이상으로 들으면 붙어요. 다시 들은 문제는 최근 5번 중 4번을 맞혀야 하고,
          짝에 든 소리가 모두 익숙해지면 그 짝에도 붙어요.
        </p>
      </details>
    </div>
  );
}

export function UnitDetail() {
  const reduce = useCalm();
  const { unit: id = 'L3' } = useParams();
  const [q] = useSearchParams();
  const sessions = usePractice((s) => s.sessions);
  const profile = useProfile((p) => p);
  const u = unitById(id) ?? UNITS[3]!;
  const xs = contrastsOf(u.id);
  const hl = q.get('c');
  const items: Item[] = useMemo(() => {
    const m = phonemeMastery(sessions);
    return xs.map((x) => {
      const steps = coveringSteps(x.examples);
      const rec = steps.length ? contrastRecord(sessions, x.examples) : null;
      return { x, steps, rec, state: rowState(x, steps, rec, m) };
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
  // the hardest pair of this unit that today's step plays (lowest first-try rate), if any
  const acc = (it: Item) => (it.rec?.n ? it.rec.k / it.rec.n : 1);
  const next = items.filter((it) => it.steps.includes(plan.stepIndex) && it.state !== 'familiar').sort((a, b) => acc(a) - acc(b))[0];

  // 무대: 이 단원 소리의 자리. 자 위에 소리 칩, 그 아래 띠마다 소리 글자를 크게(밑줄 색 = 높낮이), 띠마다 짝 수
  const stage = (
    <div className={`${sub.stage} ${css.stage}`}>
      <p className={sub.stageHead}>
        <b>이 단원 소리의 자리</b>
        <span>소리 <b className="num">{sounds.length}</b>개</span>
      </p>
      <div className={css.stageBody}>
        {sounds.length > 0 && (
          <div className={css.ruler}>
            <PhonemeRuler items={sounds} label={`이 단원 소리 ${sounds.map((p) => p.label).join(', ')}의 높낮이 위치`} />
          </div>
        )}
        <ul className={css.bands} aria-label={`이 단원 짝의 높낮이: 낮은 소리 ${pairsIn('low')}개, 중간 ${pairsIn('mid')}개, 높은 소리 ${pairsIn('high')}개`}>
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
    </div>
  );

  return (
    <div className={sub.page}>
      <div className={sub.wide}>
        <SubHead back={{ to: '/practice?track=listen', label: '듣기' }} title={u.title} lead={u.summary} />

        <div className={sub.split}>
          {live > 0 ? (
            <motion.section className={sub.leadCol} aria-labelledby="cta-h" {...enter(1, reduce)}>
              {stage}
              <span className={home.kicker}>오늘 연습 · {stepName(plan.step)}</span>
              <h2 id="cta-h" className={`${sub.big} ${home.startTitle}`}>헷갈리기 쉬운 짝 <b className="num">{live}</b>개를 지금 연습에서 들어요</h2>
              <p className={sub.say}>
                {next
                  ? next.rec?.n
                    ? <>가장 헷갈리는 짝은 <b>{next.x.set.join('/')}</b>, 첫 시도 <span className="num">{pct(acc(next))}%</span></>
                    : <>아직 듣지 않은 짝은 <b>{next.x.set.join('/')}</b></>
                  : '이 단원의 짝은 다른 단계에서 들어요'}
              </p>
              {/* 시작 단추: 오늘·학습과 같은 꼴 '〈수업 이름〉 시작 →' */}
              {profile.onboarded
                ? <Link to="/session/today" className={sub.go} viewTransition>{plan.step.title} 시작<ArrowRight size={20} weight="bold" aria-hidden /></Link>
                : <Link to="/welcome" className={sub.go}>내 시작점 3분 만들기<ArrowRight size={20} weight="bold" aria-hidden /></Link>}
              <LeadMore soon={soon.map((it) => it.x.set.join('/'))} />
            </motion.section>
          ) : (
            <UnitLead
              stage={stage}
              kicker="준비 중"
              title="이 단원은 소리 자료를 만드는 중이에요"
              lead={`짝 ${xs.length}개의 녹음을 준비하고 있어요. 그동안 연습 길이 비슷한 소리를 먼저 들려줘요.`}
              note={<Link to="/practice?track=listen">듣기 단계 보기</Link>}
            />
          )}

          <div className={sub.sideCol}>
            <section aria-labelledby="list-h">
              <div className={sub.sideHead}>
                <h2 id="list-h">헷갈리기 쉬운 짝 {xs.length}개</h2>
                <span>
                  {([['familiar', '익숙해요'], ['practicing', '연습 중'], ['new', '아직']] as const)
                    .filter(([k]) => count(k) > 0)
                    .map(([k, t]) => `${t} ${count(k)}`)
                    .join(', ')}
                </span>
              </div>
              {live > 0 && (
                <div className={css.scaleHead} aria-hidden>
                  <TickScale />
                  <span>첫 시도</span>
                </div>
              )}
              {u.steps.map((step) => {
                const group = items.filter((it) => it.x.step === step && it.state !== 'soon');
                if (!group.length) return null;
                return (
                  <div key={step} className={css.group}>
                    <h3 className={css.step}>{STEP_NAME[step] ?? step}</h3>
                    <ul className={css.rows}>
                      {group.map((it, i) => <Row key={it.x.id} it={it} i={i} highlight={hl === it.x.id} />)}
                    </ul>
                  </div>
                );
              })}
              {live === 0 && <LeadMore soon={soon.map((it) => it.x.set.join('/'))} />}
            </section>
          </div>
        </div>

        <nav className={sub.pager} aria-label="다른 단원">
          {idx > 0 && <Link to={`/practice/listen/${UNITS[idx - 1]!.id}`} viewTransition><CaretLeft size={16} weight="bold" aria-hidden />{UNITS[idx - 1]!.title}</Link>}
          {idx < UNITS.length - 1 && <Link to={`/practice/listen/${UNITS[idx + 1]!.id}`} viewTransition>{UNITS[idx + 1]!.title}<CaretRight size={16} weight="bold" aria-hidden /></Link>}
        </nav>
      </div>
    </div>
  );
}
