import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { AnimatePresence, m as motion } from 'motion/react';
import { enter, useCalm } from '../../components/ui/useCalm';
import { ArrowRight, CaretDown, CaretLeft, CaretRight, Check } from '@phosphor-icons/react';
import { contrastsOf, unitById, UNITS, type ContrastUnit } from '../../data/curriculum';
import { PHONEMES, bandOf } from '../../data/phonemes';
import { fmtDay } from '../../lib/dates';
import { LADDER_LEVEL, LISTEN_LEVELS } from '../../learn/core';
import { pairMastery, type PairStat } from '../../learn/pairs';
import { LADDER, todayPlan, type Step } from '../../session/plan';
import { PhonemeRuler } from '../../components/charts/PhonemeRuler';
import { TickBar, TickScale } from '../../components/charts/TickBar';
import { BAND_VAR, pct } from '../../components/charts/useWidth';
import { PairPlay } from '../../components/practice/PairPlay';
import { SubHead } from '../../components/practice/SubHead';
import { usePractice } from '../../state/practice';
import { useProfile } from '../../state/profile';
import { MASTERY_RULE, VOICES, contrastRecord, coveringSteps, type ContrastRecord } from '../../state/records';
import { UnitLead, VOICE_LINE } from './units/UnitHome';
import home from './units/UnitHome.module.css';
import sub from '../../components/practice/sub.module.css';
import css from './UnitDetail.module.css';

/**
 * 모음, 자음 화면(결정 0017, 0020): UnitHome과 같은 넓은 틀(sub.module.css). 화면에서는 '단원'이라 부르지 않는다.
 * 왼쪽 하늘색 무대는 '자음 소리의 자리'(낮은 소리에서 높은 소리까지, 띠마다 소리 글자를 크게), 그 아래 들을 수업과 시작 단추,
 * 기계 생성 음성·진단 고지, '곧 열려요' 짝 칩과 '익숙해요' 기준(접는 한 줄). 짧은 쪽 칸이 늘어나 두 칸의 끝선이 맞는다.
 * 오른쪽은 헷갈리기 쉬운 짝을 학습 탭 수업 이름으로 묶어(같이 쓰는 이름: '높은 소리 구별 ㅅ·ㅈ·ㅊ') PC에서 한 줄씩:
 * 짝 · 첫 시도 막대 · % · 짝 듣기 · 꺾쇠(디자이너 3차 채점 2번). 숫자 설명은 꺾쇠를 눌러 펼친다(결정 0020 4번 덧붙임).
 * '익숙해요'는 학습 탭·오늘·나와 같은 짝 셈(learn/pairs): 소리 하나가 아니라 짝으로 센다(언어재활사 3차 채점 3번).
 */
type RowState = 'soon' | 'new' | 'practicing' | 'familiar';
const STATE_LABEL: Record<RowState, string> = { soon: '준비 중', new: '아직', practicing: '연습 중', familiar: '익숙해요' };
const BANDS = ['low', 'mid', 'high'] as const;
const BAND_NAME = { low: '낮은 소리', mid: '중간', high: '높은 소리' } as const;

type Item = { x: ContrastUnit; steps: number[]; rec: ContrastRecord | null; state: RowState };

/** 학습 탭 듣기와 같은 이름: '자음 · 높은 소리 구별'(learn/core의 듣기 단계 + 사다리 수업 이름) */
const stepName = (step: Step) => {
  const level = LISTEN_LEVELS[LADDER_LEVEL[step.id] ?? -1];
  return level ? `${level.title} · ${step.title}` : step.title;
};

const keyOf = (a: string, b: string) => (a < b ? `${a}/${b}` : `${b}/${a}`);

/** 짝 줄의 상태: 그 짝의 보기 음절끼리 짝(사/자)이 learn/pairs에서 모두 익숙하면 '익숙해요' */
function rowState(x: ContrastUnit, steps: number[], rec: ContrastRecord | null, pairs: Map<string, PairStat>): RowState {
  if (!steps.length) return 'soon';
  if (!rec?.n) return 'new';
  const keys = x.examples.flatMap((a, i) => x.examples.slice(i + 1).map((b) => keyOf(a, b)));
  return keys.length > 0 && keys.every((k) => pairs.get(k)?.state === 'familiar') ? 'familiar' : 'practicing';
}

/**
 * 짝 한 줄: 짝(익숙하면 체크) · 첫 시도 막대 · % · 짝 듣기 · 꺾쇠. PC는 한 줄, 휴대폰은 짝 줄 + 막대 줄.
 * 상태 말과 숫자 설명(첫 시도·목소리·날, 마지막으로 들은 날)은 꺾쇠를 눌러 펼친다(결정 0020 4번 덧붙임).
 */
function Row({ it, highlight, i, tagged }: { it: Item; highlight: boolean; i: number; tagged: boolean }) {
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
    <motion.li ref={ref} className={css.row} data-s={state} data-hl={highlight || undefined} {...enter(Math.min(i, 8) + 3, reduce)}>
      <span className={css.rowName}>
        <span className={css.set} style={{ ['--c' as string]: BAND_VAR[x.band] }}>
          {x.set.map((g, k) => <span key={g}>{k > 0 && <i>/</i>}{g}</span>)}
        </span>
        {tagged && x.where && <span className={css.where}>{x.where}</span>}
        {state === 'familiar' && <Check size={18} weight="bold" className={css.done} aria-hidden />}
        <span className="visually-hidden">, {STATE_LABEL[state]}</span>
      </span>
      <span className={css.bar}>
        <TickBar value={acc} band={x.band} mastered={state === 'familiar'} empty={!rec?.n} threshold={MASTERY_RULE.threshold}
          label={rec?.n ? `${label} 처음에 바로 맞힘 ${pct(acc)}퍼센트, ${rec.n}번 중 ${rec.k}번` : `${label} 아직 듣지 않았어요`} />
      </span>
      <span className={`${css.val} num`} data-empty={!rec?.n || undefined}>{rec?.n ? <>{pct(acc)}<small>%</small></> : '—'}</span>
      <span className={css.play}><PairPlay sounds={x.examples} /></span>
      <button type="button" className={css.more} aria-expanded={open} aria-controls={metaId} aria-label={`${label} 자세히`} onClick={() => setOpen((v) => !v)}>
        <CaretDown size={18} weight="bold" aria-hidden className={css.caret} data-open={open || undefined} />
      </button>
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
              <b>{STATE_LABEL[state]}</b>{rec?.lastAt && <> · 마지막 <span className="num">{fmtDay(new Date(rec.lastAt))}</span></>}.{' '}
              {rec?.n
                ? <>처음에 바로 맞힘 <span className="num">{rec.k}/{rec.n}</span>번, 목소리 {VOICES.length}명 중 <span className="num">{voices}</span>명, <span className="num">{rec.days}</span>일 들었어요.</>
                : '아직 듣지 않았어요.'}
            </p>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.li>
  );
}

/**
 * 왼쪽 시작 단추 아래(결정 0020 빈자리 금지): 곧 열려요 짝은 칩으로(실제 재료), '익숙해요' 기준은 접는 한 줄.
 * 이름 + 오른쪽 값 한 줄, 기준 설명은 펼침 안의 ink 글. 기준은 학습 탭·오늘의 '익숙한 짝'과 같다.
 */
function LeadMore({ soon }: { soon: string[] }) {
  const t = pct(MASTERY_RULE.threshold);
  return (
    <div className={css.leadMore} data-more>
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
          <span className={css.ruleVal}>짝마다 처음에 바로 <span className="num">{t}</span>%</span>
          <CaretDown size={18} weight="bold" aria-hidden className={css.caret} />
        </summary>
        <p>
          짝마다 최근에 처음 들었을 때 <b className="num">{t}%</b> 이상 바로 맞히고, 처음 듣는 문제를 <b className="num">{MASTERY_RULE.minItems}</b>번 이상
          기계 목소리 <b className="num">{MASTERY_RULE.minTalkers}</b>명 이상으로 들으면 붙어요. 다시 들은 문제는 최근 5번 중 4번을
          맞혀야 해요. 학습 탭과 오늘 화면의 '익숙한 짝'과 같은 기준이에요.
        </p>
      </details>
    </div>
  );
}

/**
 * PC 두 칸 끝선(디자이너 3차 채점 2번): 왼쪽이 짧으면 무대가 늘어난다(CSS). 왼쪽이 더 길면 '곧 열려요'·기준 줄을 오른쪽
 * 목록 아래로 옮긴다. 늘이지 않은 제 키로 재고, 화면 폭이 바뀌면 다시 잰다.
 */
function useMoreSide(split: RefObject<HTMLDivElement | null>, key: string): boolean {
  const [right, setRight] = useState(false);
  useLayoutEffect(() => {
    const el = split.current;
    if (!el) return;
    const measure = () => {
      const lead = el.querySelector<HTMLElement>('[data-col="lead"]');
      const side = el.querySelector<HTMLElement>('[data-col="side"]');
      const more = el.querySelector<HTMLElement>('[data-more]');
      if (!lead || !side || !more) return;
      const two = getComputedStyle(el).gridTemplateColumns.trim().split(/\s+/).length > 1;
      if (!two) return setRight(false);
      el.dataset.measure = '';
      const m = more.getBoundingClientRect().height + parseFloat(getComputedStyle(more).marginTop || '0');
      const inRight = side.contains(more);
      const L = lead.getBoundingClientRect().height + (inRight ? m : 0);
      const R = side.getBoundingClientRect().height - (inRight ? m : 0);
      delete el.dataset.measure;
      setRight(L > R);
    };
    measure();
    const ro = new ResizeObserver(() => measure());
    ro.observe(el);
    return () => ro.disconnect();
  }, [split, key]);
  return right;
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
  /*
   * 시작 단추가 여는 수업: 오늘 연습이 이 화면의 짝을 들려주면 오늘 연습, 아니면 가장 헷갈리는 짝이 처음 나오는 수업.
   * 예전에는 늘 오늘 연습으로 가서, 모음 화면에서 '자음' 연습이 열렸다.
   */
  const heardHere = items.filter((it) => it.steps.length);
  const todayHere = heardHere.some((it) => it.steps.includes(plan.stepIndex));
  const target = todayHere ? plan.stepIndex : (hardest(heardHere) ?? heardHere[0])?.steps[0] ?? plan.stepIndex;
  const step = LADDER[target]!;
  const inStep = items.filter((it) => it.steps.includes(target));
  const next = hardest(inStep);
  const goTo = target === plan.stepIndex ? '/session/today' : `/session/today?step=${step.id}`;
  // 묶음: 그 짝이 처음 나오는 학습 탭 수업(사다리 순서), 이름도 학습 탭과 같다
  const groups = LADDER.map((s, i) => ({ step: s, rows: items.filter((it) => it.state !== 'soon' && it.steps[0] === i) })).filter((g) => g.rows.length);
  const splitRef = useRef<HTMLDivElement>(null);
  const moreRight = useMoreSide(splitRef, `${u.id}:${live}:${soon.length}`);
  const more = <LeadMore soon={soon.map((it) => it.x.set.join('/'))} />;

  // 무대: 이 단원 소리의 자리. 자 위에 소리 칩, 그 아래 띠마다 소리 글자를 크게(밑줄 색 = 높낮이), 띠마다 짝 수
  const stage = (
    <div className={`${sub.stage} ${css.stage}`}>
      <p className={sub.stageHead}>
        <b>{u.title} 소리의 자리</b>
        <span>소리 <b className="num">{sounds.length}</b>개</span>
      </p>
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
                {/* PC에서 무대가 늘어나면 그 띠의 짝이 칩으로 보인다(익숙한 짝은 초록 체크, 곧 열려요는 옅게) */}
                <span className={css.bandList} aria-hidden>
                  {items.filter((it) => it.x.band === b).map((it) => (
                    <i key={it.x.id} data-s={it.state}>{it.state === 'familiar' && <Check size={13} weight="bold" />}{it.x.set.join('/')}</i>
                  ))}
                </span>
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

        <div ref={splitRef} className={`${sub.split} ${css.split}`}>
          {live > 0 ? (
            <motion.section className={`${sub.leadCol} ${css.lead}`} data-col="lead" aria-labelledby="cta-h" {...enter(1, reduce)}>
              {stage}
              <span className={home.kicker}>{target === plan.stepIndex ? '오늘 연습' : '이어서 들을 수업'} · {stepName(step)}</span>
              <h2 id="cta-h" className={`${sub.big} ${home.startTitle}`}>{step.title}에서 이 짝 <b className="num">{inStep.length}</b>개를 들어요</h2>
              <p className={sub.say}>
                {next
                  ? next.rec?.n
                    ? <>가장 헷갈리는 짝은 <b>{next.x.set.join('/')}</b>, 처음에 바로 맞힘 <span className="num">{pct(acc(next))}%</span></>
                    : <>아직 듣지 않은 짝은 <b>{next.x.set.join('/')}</b></>
                  : '이 수업의 짝은 모두 익숙해요. 들으며 이어 가요'}
              </p>
              {/* 시작 단추: 오늘·학습과 같은 꼴 '〈수업 이름〉 시작 →' */}
              {profile.onboarded
                ? <Link to={goTo} className={sub.go} viewTransition>{step.title} 시작<ArrowRight size={20} weight="bold" aria-hidden /></Link>
                : <Link to="/welcome" className={sub.go}>내 시작점 3분 만들기<ArrowRight size={20} weight="bold" aria-hidden /></Link>}
              {VOICE_LINE[u.id] && <p className={css.notice}>{VOICE_LINE[u.id]}</p>}
              {!moreRight && more}
            </motion.section>
          ) : (
            <UnitLead
              stage={stage}
              kicker="준비 중"
              title="이 수업은 소리 자료를 만드는 중이에요"
              lead={`짝 ${xs.length}개의 녹음을 준비하고 있어요. 그동안 연습 길이 비슷한 소리를 먼저 들려줘요.`}
              note={<Link to="/practice?track=listen">듣기 단계 보기</Link>}
            />
          )}

          <div className={`${sub.sideCol} ${css.side}`} data-col="side">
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
                  <span>처음에 바로</span>
                </div>
              )}
              {groups.map((g) => {
                // 자리 꼬리표('첫소리', '받침')는 한 묶음 안에서 가를 때만(UX 리서처 3차 채점 2번)
                const tagged = new Set(g.rows.map((it) => it.x.where ?? '')).size > 1;
                return (
                  <div key={g.step.id} className={css.group}>
                    <h3 className={css.step}>{g.step.title}<span className={css.stepTag}><span className="visually-hidden">, 소리 </span>{g.step.focus}</span></h3>
                    <ul className={css.rows}>
                      {g.rows.map((it, i) => <Row key={it.x.id} it={it} i={i} tagged={tagged} highlight={hl === it.x.id} />)}
                    </ul>
                  </div>
                );
              })}
            </section>
            {(live === 0 || moreRight) && more}
          </div>
        </div>

        <nav className={sub.pager} aria-label="다른 듣기 수업">
          {idx > 0 && <Link to={`/practice/listen/${UNITS[idx - 1]!.id}`} viewTransition><CaretLeft size={16} weight="bold" aria-hidden />{UNITS[idx - 1]!.title}</Link>}
          {idx < UNITS.length - 1 && <Link to={`/practice/listen/${UNITS[idx + 1]!.id}`} viewTransition>{UNITS[idx + 1]!.title}<CaretRight size={16} weight="bold" aria-hidden /></Link>}
        </nav>
      </div>
    </div>
  );
}
