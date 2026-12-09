import { useEffect, useMemo, useRef } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { m as motion } from 'motion/react';
import { enter, useCalm } from '../../components/ui/useCalm';
import { CaretLeft, CaretRight, Check, Play } from '@phosphor-icons/react';
import { contrastsOf, unitById, UNITS, type ContrastUnit } from '../../data/curriculum';
import { PHONEMES, bandOf } from '../../data/phonemes';
import { fmtDot } from '../../lib/dates';
import { LADDER, todayPlan } from '../../session/plan';
import { PhonemeRuler } from '../../components/charts/PhonemeRuler';
import { TickBar, TickScale } from '../../components/charts/TickBar';
import { BAND_VAR, pct } from '../../components/charts/useWidth';
import { PairPlay } from '../../components/practice/PairPlay';
import { SubHead } from '../../components/practice/SubHead';
import { phonemeMastery, usePractice, type PhonemeMastery } from '../../state/practice';
import { useProfile } from '../../state/profile';
import { MASTERY_RULE, VOICES, contrastRecord, coveringSteps, type ContrastRecord } from '../../state/records';
import { RuleLine, SoonLine, UnitLead } from './units/UnitHome';
import sub from '../../components/practice/sub.module.css';
import css from './UnitDetail.module.css';

/**
 * 모음, 자음 단원(결정 0017, 0020): UnitHome과 같은 틀(units/UnitHome의 UnitLead, SoonLine, RuleLine).
 * 왼쪽 하늘색 무대는 이 단원 소리의 자리(낮은 소리에서 높은 소리까지, 띠마다 소리 글자를 크게), 그 아래 오늘 연습과 시작 단추.
 * 오른쪽은 헷갈리기 쉬운 짝을 한 줄씩: 짝, 첫 시도 막대, 같은 크기 한 문단(첫 시도·목소리·날, 어느 단계에서 듣는지), 듣기 단추.
 * '대조'는 '헷갈리기 쉬운 짝'으로, 단계 이름의 전문 용어는 풀어서 말한다. 녹음을 만드는 중인 짝은 줄마다가 아니라 한 줄로.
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

function rowState(x: ContrastUnit, steps: number[], rec: ContrastRecord | null, m: Record<string, PhonemeMastery>): RowState {
  if (!steps.length) return 'soon';
  if (!rec?.n) return 'new';
  return x.phonemes.length > 0 && x.phonemes.every((id) => m[id]?.state === 'familiar') ? 'familiar' : 'practicing';
}

/** one pair: the sounds, how the first tries went (a bar against the line), one paragraph of what is behind it, a listen button */
function Row({ it, highlight, i }: { it: Item; highlight: boolean; i: number }) {
  const { x, steps, rec, state } = it;
  const reduce = useCalm();
  const ref = useRef<HTMLLIElement>(null);
  useEffect(() => {
    if (highlight) ref.current?.scrollIntoView({ block: 'center', behavior: reduce ? 'auto' : 'smooth' });
  }, [highlight, reduce]);
  const label = `${x.set.join(' 대 ')}${x.where ? `, ${x.where}` : ''}`;
  const acc = rec?.n ? rec.k / rec.n : 0;
  const where = steps.map((s) => `${s + 1}단계 ${LADDER[s]!.title}`).join(', ');
  const voices = rec?.voices.length ?? 0;
  return (
    <motion.li ref={ref} className={css.row} data-s={state} data-hl={highlight || undefined} {...enter(Math.min(i, 8) + 3, reduce)}>
      <div className={css.rowHead}>
        <span className={css.set} style={{ ['--c' as string]: BAND_VAR[x.band] }}>
          {x.set.map((g, k) => <span key={g}>{k > 0 && <i>/</i>}{g}</span>)}
        </span>
        {x.where && <span className={css.where}>{x.where}</span>}
        <span className={css.state} data-s={state}>
          {state === 'familiar' && <Check size={14} weight="bold" aria-hidden />}
          {STATE_LABEL[state]}
          {rec?.lastAt && <span className="num">{fmtDot(new Date(rec.lastAt))}</span>}
        </span>
      </div>
      <div className={css.measure}>
        <TickBar value={acc} band={x.band} mastered={state === 'familiar'} empty={!rec?.n} threshold={MASTERY_RULE.threshold}
          label={rec?.n ? `${label} 첫 시도 정답 ${pct(acc)}퍼센트, ${rec.n}번 중 ${rec.k}번` : `${label} 아직 듣지 않았어요`} />
        <span className={`${css.val} num`} data-empty={!rec?.n || undefined}>{rec?.n ? <>{pct(acc)}<small>%</small></> : '—'}</span>
      </div>
      <div className={css.metaRow}>
        <p className={css.meta}>
          {rec?.n
            ? <>첫 시도 <span className="num">{rec.k}/{rec.n}</span>번, 목소리 {VOICES.length}명 중 <span className="num">{voices}</span>명, <span className="num">{rec.days}</span>일 들었어요. </>
            : '아직 듣지 않았어요. '}
          {where}에서 들어요.
        </p>
        <PairPlay sounds={x.examples} />
      </div>
    </motion.li>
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
            <UnitLead
              stage={stage}
              kicker={`오늘 연습은 ${plan.step.title} 단계예요`}
              title={<>헷갈리기 쉬운 짝 <b className="num">{live}</b>개를 지금 연습에서 들어요</>}
              lead={next
                ? next.rec?.n
                  ? <>오늘 듣는 짝 가운데 가장 헷갈리는 건 <b>{next.x.set.join('/')}</b>(첫 시도 <span className="num">{pct(acc(next))}%</span>)예요.</>
                  : <>오늘 듣는 짝 가운데 아직 듣지 않은 것은 <b>{next.x.set.join('/')}</b>예요.</>
                : '이 단원의 짝은 다른 단계에서 들어요.'}
              cta={profile.onboarded
                ? { to: '/session/today', label: <><Play size={20} weight="fill" aria-hidden />{plan.first ? '첫 연습' : '오늘 연습'} {plan.minutes}분 시작</> }
                : { to: '/welcome', label: '내 시작점 3분 만들기' }}
              note={<>이 단원의 짝 {xs.length}개 중 {live}개예요. 단계는 내 기록을 보고 앱이 골라요.</>}
            />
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
              <SoonLine names={soon.map((it) => it.x.set.join('/'))} why="녹음을 만들고 있어요." />
            </section>

            <RuleLine>
              ‘익숙해요’는 최근 첫 시도에서 {pct(MASTERY_RULE.threshold)}% 이상 맞히고, 첫 시도 {MASTERY_RULE.minItems}번 이상을
              목소리 {MASTERY_RULE.minTalkers}명 이상으로 들으면 붙어요. 다시 들은 문항은 최근 5번 중 4번을 맞혀야 하고, 짝에 든 소리가 모두 익숙해지면 그 짝에도 붙어요.
            </RuleLine>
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
