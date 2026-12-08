import { useEffect, useMemo, useRef, useState } from 'react';
import { useParams, useSearchParams } from 'react-router';
import { m as motion } from 'motion/react';
import { enter, useCalm } from '../../components/ui/useCalm';
import { Check, Play, SpeakerHigh } from '@phosphor-icons/react';
import { contrastsOf, unitById, UNITS, type ContrastUnit } from '../../data/curriculum';
import { PHONEMES } from '../../data/phonemes';
import { fmtDot } from '../../lib/dates';
import { clipUrl } from '../../session/useSession';
import { LADDER, todayPlan } from '../../session/plan';
import { load, play, unlock } from '../../audio/engine';
import { PhonemeRuler } from '../../components/charts/PhonemeRuler';
import { TalkerDots, TickBar, TickScale, TrialStrip } from '../../components/charts/TickBar';
import { BAND_VAR, pct } from '../../components/charts/useWidth';
import { ButtonLink } from '../../components/ui/Button';
import { PageHead } from '../../components/ui/PageHead';
import { phonemeMastery, usePractice, type PhonemeMastery } from '../../state/practice';
import { useProfile } from '../../state/profile';
import { MASTERY_RULE, VOICES, VOICE_LABEL, VOICE_SHORT, contrastRecord, coveringSteps, type ContrastRecord } from '../../state/records';
import page from '../../components/practice/page.module.css';
import css from './UnitDetail.module.css';

const TALKERS = VOICES.map((v) => ({ id: v, short: VOICE_SHORT[v], label: VOICE_LABEL[v] }));
type RowState = 'soon' | 'new' | 'practicing' | 'familiar';
const STATE_LABEL: Record<RowState, string> = { soon: '준비 중', new: '아직', practicing: '연습 중', familiar: '익숙해요' };

function PairPlayer({ x }: { x: ContrastUnit }) {
  const [on, setOn] = useState<number | null>(null);
  const live = useRef(true);
  useEffect(() => () => { live.current = false; }, []);
  const urls = x.examples.map((e) => clipUrl(e, 'f1'));
  if (urls.some((u) => !u) || x.examples.length < 2) return null;
  const run = async () => {
    await unlock();
    for (let i = 0; i < x.examples.length; i++) {
      if (!live.current) return;
      const buf = await load(urls[i]!);
      setOn(i);
      await play(buf).done;
      await new Promise((r) => setTimeout(r, 320));
    }
    if (live.current) setOn(null);
  };
  return (
    <button type="button" className={css.pair} onClick={run} disabled={on !== null}>
      {on === null ? <Play size={16} weight="fill" aria-hidden /> : <SpeakerHigh size={16} weight="fill" aria-hidden />}
      {/* the visible syllables are the button's name; hidden separators + verb make it read "사, 자, 차 차례로 듣기" */}
      <span>{x.examples.map((e, i) => <b key={e} data-on={on === i || undefined}>{i > 0 && <span className="visually-hidden">, </span>}{e}</b>)}</span>
      <span className="visually-hidden"> 차례로 듣기</span>
    </button>
  );
}

type Item = { x: ContrastUnit; steps: number[]; rec: ContrastRecord | null; state: RowState };

function rowState(x: ContrastUnit, steps: number[], rec: ContrastRecord | null, m: Record<string, PhonemeMastery>): RowState {
  if (!steps.length) return 'soon';
  if (!rec?.n) return 'new';
  return x.phonemes.length > 0 && x.phonemes.every((id) => m[id]?.state === 'familiar') ? 'familiar' : 'practicing';
}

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
  return (
    <motion.li ref={ref} className={css.row} data-s={state} data-hl={highlight || undefined} {...enter(Math.min(i, 8) + 2, reduce)}>
      <div className={css.rowHead}>
        <span className={css.set} style={{ ['--c' as string]: BAND_VAR[x.band] }}>
          {x.set.map((g, k) => <span key={g}>{k > 0 && <i>/</i>}{g}</span>)}
        </span>
        {x.where && <span className={css.where}>{x.where}</span>}
        <span className={css.state} data-s={state}>
          {state === 'familiar' && <Check size={14} weight="bold" aria-hidden />}
          {STATE_LABEL[state]}
          {rec?.lastAt && <span className="mono">{fmtDot(new Date(rec.lastAt))}</span>}
        </span>
      </div>

      {state === 'soon' ? null : (
        <>
          <div className={css.measure}>
            <TickBar value={acc} band={x.band} mastered={state === 'familiar'} empty={!rec?.n} threshold={MASTERY_RULE.threshold}
              label={rec?.n ? `${label} 첫 시도 정답 ${pct(acc)}퍼센트, ${rec.n}번 중 ${rec.k}번` : `${label} 아직 듣지 않았어요`} />
            <span className={`${css.val} mono`} data-empty={!rec?.n || undefined}>{rec?.n ? <>{pct(acc)}<small>%</small></> : '—'}</span>
          </div>
          <div className={css.metaRow}>
            <dl className={css.meta}>
              <div><dt>첫 시도</dt><dd className="mono">{rec?.k ?? 0}<small>/{rec?.n ?? 0}</small></dd></div>
              <div><dt>목소리</dt><dd><TalkerDots heard={rec?.voices ?? []} all={TALKERS} /></dd></div>
              <div><dt>날</dt><dd className="mono">{rec?.days ?? 0}<small>일</small></dd></div>
              {rec && rec.recent.length > 0 && <div className={css.recent}><dt>최근 {rec.recent.length}번</dt><dd><TrialStrip outcomes={rec.recent} label={label} /></dd></div>}
            </dl>
            <div className={css.listen}><PairPlayer x={x} /></div>
          </div>
          <p className={css.from}>{where}에서 들어요</p>
        </>
      )}
    </motion.li>
  );
}

export function UnitDetail() {
  const { unit: id = 'L3' } = useParams();
  const [q] = useSearchParams();
  const reduce = useCalm();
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
  const bands = (['low', 'mid', 'high'] as const).map((b) => xs.filter((x) => x.band === b).length);
  const plan = todayPlan(profile, sessions);
  const idx = UNITS.findIndex((x) => x.id === u.id);
  // the hardest contrast of this unit that today's step plays (lowest first-try rate), if any
  const acc = (it: Item) => (it.rec?.n ? it.rec.k / it.rec.n : 1);
  const next = items.filter((it) => it.steps.includes(plan.stepIndex) && it.state !== 'familiar').sort((a, b) => acc(a) - acc(b))[0];

  return (
    <div className={page.page}>
      <PageHead
        back={{ to: '/practice', label: '연습' }}
        code={u.id}
        title={u.title}
        lead={u.summary}
        actions={<><span className={page.badge} data-tone="quiet">{u.stage}</span><span className={page.badge} data-tone="quiet">밴드 {u.bands}</span></>}
      />

      <div className={css.grid}>
        <motion.div className={css.ctaWrap} {...enter(1, reduce)}>
          <section className={`${page.card} ${css.cta} sq`} aria-labelledby="cta-h">
            {live > 0 ? (
              <>
                <h2 id="cta-h" className={css.ctaTitle}>
                  대조 <b className="num">{xs.length}</b>개 중 <b className="num">{live}</b>개는 지금 연습 길에서 들어요
                </h2>
                <p className={page.note}>
                  오늘 연습은 <b>{plan.step.title}</b> 단계예요.
                  {next
                    ? next.rec?.n
                      ? <> 오늘 듣는 대조 중 가장 헷갈리는 건 <b>{next.x.set.join('/')}</b>(첫 시도 <span className="mono">{pct(acc(next))}%</span>)예요.</>
                      : <> 오늘 듣는 대조 가운데 아직 듣지 않은 것: <b>{next.x.set.join('/')}</b>.</>
                    : ' 이 단원의 대조는 다른 단계에서 들어요.'}
                  {' '}단계는 기록을 보고 앱이 골라요.
                </p>
                {profile.onboarded
                  ? <ButtonLink to="/session/today" variant="primary" icon={<Play size={20} weight="fill" aria-hidden />} viewTransition>
                      {plan.first ? '첫 연습' : '오늘 연습'} {plan.minutes}분 시작
                    </ButtonLink>
                  : <ButtonLink to="/welcome" variant="primary">내 시작점 3분 만들기</ButtonLink>}
              </>
            ) : (
              <>
                <h2 id="cta-h" className={css.ctaTitle}>이 단원은 소리 자료를 만드는 중이에요</h2>
                <p className={page.note}>대조 {xs.length}개의 목소리 녹음을 준비하고 있어요. 열리기 전까지는 연습 길의 단계가 비슷한 소리를 먼저 들려줘요.</p>
                <ButtonLink to="/practice#listen-path" variant="secondary" size="md">연습 길 보기</ButtonLink>
              </>
            )}
            <div className={css.mix} role="img" aria-label={`이 단원 대조의 높낮이: 낮은 ${bands[0]}, 중간 ${bands[1]}, 높은 ${bands[2]}`}>
              <span className={css.mixBar}>
                {bands.map((n, k) => n > 0 && <i key={k} style={{ flexGrow: n, background: BAND_VAR[(['low', 'mid', 'high'] as const)[k]] }} />)}
              </span>
              <span className={css.mixLegend}>
                {(['낮은', '중간', '높은'] as const).map((b, k) => bands[k]! > 0 && <span key={b}>{b} <b className="mono">{bands[k]}</b></span>)}
              </span>
            </div>
          </section>
        </motion.div>

        <motion.aside className={css.side} {...enter(2, reduce)}>
          {sounds.length > 0 && (
            <section className={css.strip} aria-labelledby="where-h">
              <h2 id="where-h" className={css.sideH}>이 단원 소리의 자리</h2>
              <PhonemeRuler items={sounds} label={`이 단원 소리 ${sounds.map((p) => p.label).join(', ')}의 높낮이 위치`} />
            </section>
          )}

          <section className={css.rule} aria-labelledby="rule-h">
            <h2 id="rule-h" className={css.sideH}>익숙함 기준 <small>소리마다</small></h2>
            <dl className={css.ruleList}>
              <div><dt className="mono">{pct(MASTERY_RULE.threshold)}%+</dt><dd>최근 첫 시도 정답</dd></div>
              <div><dt className="mono">{MASTERY_RULE.minItems}번+</dt><dd>첫 시도</dd></div>
              <div><dt className="mono">{MASTERY_RULE.minTalkers}명+</dt><dd>서로 다른 목소리</dd></div>
              <div><dt className="mono">4/5</dt><dd>다시 들은 문항은 최근 5번 중 4번</dd></div>
            </dl>
            <p className={page.note}>최근 기록에 더 무게를 둔 정답률이에요. 대조에 든 소리가 모두 익숙해지면 그 대조도 ‘익숙해요’로 표시해요. 아래 막대는 그 대조의 첫 시도 정답을 그대로 센 값이에요.</p>
          </section>
        </motion.aside>

        <section className={css.list} aria-labelledby="list-h">
          <div className={page.blockHead}>
            <h2 id="list-h">대조 단위 <span className="mono">{xs.length}</span></h2>
            <span className={page.meta}>
              {count('familiar') > 0 && <>익숙해요 <b className="num">{count('familiar')}</b> · </>}
              {count('practicing') > 0 && <>연습 중 <b className="num">{count('practicing')}</b> · </>}
              {count('new') > 0 && <>아직 <b className="num">{count('new')}</b> · </>}
              준비 중 <b className="num">{count('soon')}</b>
            </span>
          </div>
          {count('soon') > 0 && <p className={page.note}>‘준비 중’인 대조는 녹음을 만들고 있어요. 지금 연습 길에서는 나오지 않아요.</p>}
          {live > 0 && (
            <div className={css.scaleHead} aria-hidden>
              <TickScale />
              <span className="mono">첫 시도</span>
            </div>
          )}
          {u.steps.map((step) => {
            const group = items.filter((it) => it.x.step === step);
            if (!group.length) return null;
            return (
              <div key={step} className={css.group}>
                <h3 className={css.step}>{step}</h3>
                <ul className={css.rows}>
                  {group.map((it, i) => <Row key={it.x.id} it={it} i={i} highlight={hl === it.x.id} />)}
                </ul>
              </div>
            );
          })}
          <nav className={css.pager} aria-label="다른 단원">
            {idx > 0 && <ButtonLink to={`/practice/listen/${UNITS[idx - 1]!.id}`} variant="secondary" size="md"><span className="mono">{UNITS[idx - 1]!.id}</span> {UNITS[idx - 1]!.title}</ButtonLink>}
            {idx < UNITS.length - 1 && <ButtonLink to={`/practice/listen/${UNITS[idx + 1]!.id}`} variant="secondary" size="md"><span className="mono">{UNITS[idx + 1]!.id}</span> {UNITS[idx + 1]!.title}</ButtonLink>}
          </nav>
        </section>
      </div>
    </div>
  );
}
