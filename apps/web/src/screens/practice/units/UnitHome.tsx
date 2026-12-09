import { useMemo } from 'react';
import { Link } from 'react-router';
import { m as motion } from 'motion/react';
import { ArrowRight, CaretLeft, CaretRight, Check, Play, SpeakerSlash } from '@phosphor-icons/react';
import { ButtonLink } from '../../../components/ui/Button';
import { SubHead } from '../../../components/practice/SubHead';
import { enter, useCalm } from '../../../components/ui/useCalm';
import { BAND_VAR, pct } from '../../../components/charts/useWidth';
import { unitById, UNITS } from '../../../data/curriculum';
import { fmtDot } from '../../../lib/dates';
import { STEPS, WORDS, type StepId, type UnitId } from '../../../listen/bank';
import { bandOfJamo, diffs } from '../../../listen/hangul';
import { usePractice } from '../../../state/practice';
import { suggestedStep, unitProgress, UNIT_FAMILIAR, UNIT_STATE_LABEL } from '../../../state/units';
import { stepCounts, unitOpen, voicesOf } from './audio';
import sub from '../../../components/practice/sub.module.css';
import css from './UnitHome.module.css';

/** The end of a pitch line, as on the answer tiles: rising for a question, falling for an answer. */
const Tail = ({ up }: { up: boolean }) => (
  <svg className={css.tail} viewBox="0 0 48 20" aria-hidden>
    <path d={up ? 'M2 14 C 16 14, 26 15, 34 12 S 42 5, 46 3' : 'M2 6 C 16 6, 26 5, 34 8 S 42 15, 46 17'} />
  </svg>
);

/** What the learner is told about where the unit's sounds come from, and that it measures nothing. */
const VOICE_LINE: Record<UnitId, string> = {
  L0: '소리는 모두 기계로 만든 소리예요. 크기는 기기 볼륨에 따라 달라요. 청력검사가 아니에요.',
  L1: '말소리는 기계 생성 음성, 여섯 소리는 기계로 만든 소리예요. 청력검사가 아니에요.',
  L4: '소리는 모두 기계 생성 음성이에요. 청력을 재거나 판정하는 검사가 아니에요.',
  L5: '소리는 모두 기계 생성 음성이에요. 청력을 재거나 판정하는 검사가 아니에요.',
  L6: '소리는 모두 기계 생성 음성이에요. 소음 크기는 기기 볼륨에 따라 달라요. 청력검사가 아니에요.',
  L7: '소리는 모두 기계 생성 음성이에요. 청력을 재거나 판정하는 검사가 아니에요.',
};

/** A worked example of how the unit scores, drawn with the same marks the practice uses. */
export function Sample({ unit }: { unit: UnitId }) {
  if (unit === 'L0') {
    return (
      <div className={css.sample} aria-label="예: 딩동 소리를 듣고 초인종을 골라요. 보기에는 전화벨, 전자레인지처럼 비슷한 소리가 함께 나와요">
        <p className={css.sampleNum} aria-hidden>딩동</p>
        <p className={css.sampleChips} aria-hidden>
          <span data-ok><Check size={14} weight="bold" />초인종</span>
          <span>전화벨</span>
          <span>전자레인지</span>
        </p>
        <p>무슨 소리인지 골라요. 비슷한 소리끼리 보기로 나와요.</p>
      </div>
    );
  }
  if (unit === 'L1') {
    return (
      <div className={css.sample} aria-label="예: 집에 가요? 는 끝이 올라가는 질문, 집에 가요. 는 끝이 내려가는 대답이에요">
        <p className={css.samplePitch} aria-hidden>
          <span>집에 가요? <Tail up /></span>
          <span>집에 가요. <Tail up={false} /></span>
        </p>
        <p>같은 말도 끝이 올라가면 질문, 내려가면 대답이에요.</p>
      </div>
    );
  }
  if (unit === 'L6') {
    return (
      <div className={css.sample} aria-label="예: 따뜻한 물 한 잔 주세요를 소음 속에서 들어요. 두 번 연달아 맞히면 소음이 커져요">
        <p className={css.sampleLine} aria-hidden><mark>따뜻한</mark> <mark>물</mark> 한 잔 주세요</p>
        <p className={css.sampleSteps} aria-hidden>
          소음 <b className="mono">+10</b><ArrowRight size={14} weight="bold" /><b className="mono">+7</b><ArrowRight size={14} weight="bold" /><b className="mono">+4</b> dB
        </p>
        <p>두 번 연달아 맞히면 소음이 커지고, 틀리면 작아져요.</p>
      </div>
    );
  }
  if (unit === 'L4') {
    const set = ['밥', '방', '밤'];
    return (
      <div className={css.sample} aria-label="예: 밥, 방, 밤. 받침 하나만 달라요">
        <div className={css.sampleWords} aria-hidden>
          {set.map((w) => {
            const d = w === set[0] ? null : diffs(set[0]!, w)?.[0];
            const band = bandOfJamo(d ? d.b : 'ㅂ');
            return (
              <span key={w} className={css.sampleWord}>
                {w}
                <i style={{ background: band ? BAND_VAR[band] : undefined }} />
              </span>
            );
          })}
        </div>
        <p>받침 하나만 다른 낱말 중에 골라요. 밑줄 색은 소리의 높낮이예요.</p>
      </div>
    );
  }
  if (unit === 'L5') {
    return (
      <div className={css.sample} aria-label="예: 따뜻한 물 한 잔 주세요. 핵심어는 따뜻한, 물">
        <p className={css.sampleLine} aria-hidden><mark>따뜻한</mark> <mark>물</mark> 한 잔 주세요</p>
        <p className={css.sampleChips} aria-hidden>
          <span data-ok><Check size={14} weight="bold" />따뜻한</span>
          <span>물 → 차</span>
        </p>
        <p>핵심어 2개 중 1개를 들었다면 그만큼 셈해요.</p>
      </div>
    );
  }
  return (
    <div className={css.sample} aria-label="예: 6시 50분. 시는 맞고 분을 15분으로 들으면 비슷한 소리로 알려 줘요">
      <p className={css.sampleNum} aria-hidden><span className="mono">6</span>시 <span className="mono">50</span>분</p>
      <p className={css.sampleChips} aria-hidden>
        <span data-ok><Check size={14} weight="bold" />시 <b className="mono">6</b></span>
        <span>분 <b className="mono">50</b> → <b className="mono">15</b> <em>비슷한 소리</em></span>
      </p>
      <p>시와 분을 따로 채점하고, 헷갈리기 쉬운 수는 알려 줘요.</p>
    </div>
  );
}

/** the step's name on screen: the clinical code 'Ling-6' is said as what it is */
export const stepName = (s: { id: string; label: string }) => (s.id === 'ling' ? '여섯 소리' : s.label);

export function UnitHome({ unit }: { unit: UnitId }) {
  const calm = useCalm();
  const sessions = usePractice((s) => s.sessions);
  const u = unitById(unit)!;
  const open = unitOpen(unit);
  const counts = useMemo(() => stepCounts(unit), [unit]);
  const progress = useMemo(() => unitProgress(sessions, unit, Object.fromEntries(STEPS[unit].map((s) => [s.id, counts[s.id].ready]))), [sessions, unit, counts]);
  const suggested = suggestedStep(unit, progress);
  const sDef = STEPS[unit].find((s) => s.id === suggested)!;
  const total = Object.values(counts).reduce((n, c) => n + c.all, 0);
  const waiting = Object.values(counts).reduce((n, c) => n + c.all - c.ready, 0);
  const idx = UNITS.findIndex((x) => x.id === unit);
  const to = (step: StepId) => `/practice/listen/${unit}/practice?step=${step}`;
  const topics = (step: StepId) => (unit === 'L4' ? [...new Set(WORDS.filter((w) => w.step === step && voicesOf(w.word).length).map((w) => w.topic))] : []);
  const familiar = progress.filter((p) => p.state === 'familiar').length;
  const prev = idx > 0 ? UNITS[idx - 1] : undefined;
  const next = idx < UNITS.length - 1 ? UNITS[idx + 1] : undefined;

  return (
    <div className={sub.page}>
      <div className={sub.inner}>
        <SubHead back={{ to: '/practice', label: '연습' }} title={u.title} lead={u.summary} />

        <div className={css.grid}>
          {/* what this practice does, shown with the marks it uses, and the one thing to do next */}
          <motion.section className={css.hero} aria-labelledby="cta-h" {...enter(1, calm)}>
            <div className={css.heroText}>
              {open ? (
                <>
                  <span className={css.kicker}>{progress.some((p) => p.sessions) ? '다음으로 들을 단계' : '여기서 시작해요'}</span>
                  <h2 id="cta-h" className={css.ctaTitle}>{stepName(sDef)}</h2>
                  <p className={css.ctaLead}>{sDef.lead}</p>
                  <ButtonLink to={to(suggested)} variant="primary" size="lg" icon={<Play size={20} weight="fill" aria-hidden />} className={css.ctaBtn}>
                    {stepName(sDef)} 연습 시작
                  </ButtonLink>
                  <p className={css.voice}>{VOICE_LINE[unit]}</p>
                </>
              ) : (
                <>
                  <span className={css.kicker}><SpeakerSlash size={16} aria-hidden /> 준비 중</span>
                  <h2 id="cta-h" className={css.ctaTitle}>녹음이 준비되면 열려요</h2>
                  <p className={css.ctaLead}>
                    문제 <b className="num">{total}</b>개는 준비해 두었어요. {unit === 'L6' ? '녹음과 검수가 끝나면 그 말을 소음, 전화, 방송 소리로 바꿔 들려줘요.' : '녹음과 검수가 끝나면 여기서 바로 연습해요.'}
                  </p>
                  <ButtonLink to="/practice#listen-path" variant="secondary" size="md" className={css.ctaBtn}>듣기 길 보기</ButtonLink>
                </>
              )}
            </div>
            <figure className={css.preview}>
              <figcaption>이렇게 들어요</figcaption>
              <Sample unit={unit} />
            </figure>
          </motion.section>

          <section className={css.list} aria-labelledby="steps-h">
            <div className={sub.secHead}>
              <h2 id="steps-h">단계 {STEPS[unit].length}개</h2>
              <span>
                익숙해요 <em className="num">{familiar}</em>/{STEPS[unit].length}, 문제 {total}개{waiting > 0 && open ? `, 녹음 대기 ${waiting}` : ''}
              </span>
            </div>
            <ol className={css.steps}>
              {STEPS[unit].map((s, i) => {
                const p = progress[i]!;
                const c = counts[s.id];
                const ready = open && c.ready > 0;
                const n = ready ? c.ready : c.all;
                const ts = topics(s.id);
                const body = (
                  <>
                    <span className={css.stepText}>
                      <h3 className={css.stepName}>{stepName(s)}</h3>
                      <small>{s.lead}</small>
                      {ts.length > 0 && <small className={css.topics}>{ts.join(', ')}</small>}
                      <span className={css.measure}>
                        <span className={css.bar} role="img" aria-label={`${stepName(s)}: 문제 ${n}개 중 ${p.seen}개를 들었어요`}>
                          <i style={{ width: `${Math.min(100, (p.seen / Math.max(1, n)) * 100)}%` }} />
                        </span>
                        <span className={css.measureText}>
                          들은 문제 <span className="num">{p.seen}/{n}</span>
                          {p.recentAcc !== null && <>, 최근 첫 시도 <span className="num">{pct(p.recentAcc)}%</span></>}
                        </span>
                      </span>
                    </span>
                    <span className={css.state} data-s={ready ? p.state : 'soon'}>
                      {ready && p.state === 'familiar' && <Check size={14} weight="bold" aria-hidden />}
                      {ready ? UNIT_STATE_LABEL[p.state] : '녹음 대기'}
                      {ready && p.lastAt && <small className="num">{fmtDot(new Date(p.lastAt))}</small>}
                    </span>
                    {ready && <CaretRight size={16} weight="bold" aria-hidden className={sub.chev} />}
                  </>
                );
                return (
                  <motion.li key={s.id} data-s={ready ? p.state : 'soon'} {...enter(i + 2, calm)}>
                    {ready ? (
                      <Link to={to(s.id)} className={css.step} data-s={p.state} viewTransition>{body}</Link>
                    ) : (
                      <div className={css.step} data-s="soon">{body}</div>
                    )}
                  </motion.li>
                );
              })}
            </ol>
          </section>

          {/* how the app decides ‘익숙해요’: the real rule, in three numbers */}
          <motion.aside className={css.side} aria-labelledby="rule-h" {...enter(2, calm)}>
            <h2 id="rule-h" className={css.sideH}>‘익숙해요’가 붙는 때</h2>
            <dl className={css.ruleList}>
              <div><dt className="num">{pct(UNIT_FAMILIAR.recentAcc)}%</dt><dd>최근 첫 시도 {UNIT_FAMILIAR.recent}문제</dd></div>
              <div><dt className="num">{UNIT_FAMILIAR.minItems}개</dt><dd>서로 다른 문제</dd></div>
              <div><dt className="num">{UNIT_FAMILIAR.minSessions}번</dt><dd>따로 한 연습</dd></div>
            </dl>
            <p className={sub.note}>다시 나온 문제는 세지 않아요. 이 단원 기록은 단원 안에서만 세요.</p>
          </motion.aside>
        </div>

        <nav className={sub.pager} aria-label="다른 단원">
          {prev && <Link to={`/practice/listen/${prev.id}`} viewTransition><CaretLeft size={16} weight="bold" aria-hidden />{prev.title}</Link>}
          {next && <Link to={`/practice/listen/${next.id}`} viewTransition>{next.title}<CaretRight size={16} weight="bold" aria-hidden /></Link>}
        </nav>
      </div>
    </div>
  );
}
