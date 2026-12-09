import { useMemo, type ReactNode } from 'react';
import { Link } from 'react-router';
import { m as motion } from 'motion/react';
import { ArrowRight, CaretDown, CaretLeft, CaretRight, Check, SpeakerSlash } from '@phosphor-icons/react';
import { SubHead } from '../../../components/practice/SubHead';
import { enter, useCalm } from '../../../components/ui/useCalm';
import { BAND_VAR, pct } from '../../../components/charts/useWidth';
import { unitById, UNITS, type UnitId as AnyUnitId } from '../../../data/curriculum';
import { fmtDot } from '../../../lib/dates';
import { LISTEN_LEVELS } from '../../../learn/core';
import { NOT_CARE } from '../../../listen/notice';
import { itemsFor, STEPS, WORDS, type StepId, type UnitId } from '../../../listen/bank';
import { pickLabel } from '../../../listen/pick';
import { bandOfJamo, diffs } from '../../../listen/hangul';
import { usePractice } from '../../../state/practice';
import { MASTERY_RULE } from '../../../state/records';
import { suggestedStep, unitProgress, UNIT_FAMILIAR, UNIT_STATE_LABEL } from '../../../state/units';
import { stepCounts, unitOpen, voicesOf } from './audio';
import sub from '../../../components/practice/sub.module.css';
import css from './UnitHome.module.css';

/** 자음·모음 짝의 '익숙해요' 기준(소리·짝과 같은 엔진 기준 85%) */
const PAIR_THRESHOLD = MASTERY_RULE.threshold;

/** The end of a pitch line, as on the answer tiles: rising for a question, falling for an answer. */
const Tail = ({ up }: { up: boolean }) => (
  <svg className={css.tail} viewBox="0 0 48 20" aria-hidden>
    <path d={up ? 'M2 14 C 16 14, 26 15, 34 12 S 42 5, 46 3' : 'M2 6 C 16 6, 26 5, 34 8 S 42 15, 46 17'} />
  </svg>
);

/**
 * 소리가 어디서 왔는지(기계로 만든 소리, 기계 생성 음성)와 무엇도 재지 않는다는 한 줄. 모음·자음(UnitDetail)은 시작 단추 아래에
 * 듣기 고지(NOT_CARE)를 함께 둔다(언어재활사 3차 채점 5번).
 */
export const VOICE_LINE: Partial<Record<AnyUnitId, string>> = {
  L0: '소리는 모두 기계로 만든 소리예요. 크기는 기기 볼륨에 따라 달라요. 청력검사가 아니에요.',
  L1: '말소리는 기계 생성 음성, 여섯 소리는 기계로 만든 소리예요. 청력검사가 아니에요.',
  L2: `소리는 모두 기계 생성 음성이에요. ${NOT_CARE}`,
  L3: `소리는 모두 기계 생성 음성이에요. ${NOT_CARE}`,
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
        <p className={css.sampleSay}>무슨 소리인지 골라요. 비슷한 소리끼리 보기로 나와요.</p>
      </div>
    );
  }
  if (unit === 'L1') {
    return (
      <div className={css.sample} aria-label="예: 집에 가요? 는 끝이 올라가는 질문, 집에 가요. 는 끝이 내려가는 대답이에요">
        <p className={css.samplePitch} aria-hidden>
          <span>집에 가요? <Tail up /><b>질문 ↗</b></span>
          <span>집에 가요. <Tail up={false} /><b>대답 ↘</b></span>
        </p>
      </div>
    );
  }
  if (unit === 'L6') {
    return (
      <div className={css.sample} aria-label="예: 따뜻한 물 한 잔 주세요를 소음 속에서 들어요. 두 번 연달아 맞히면 소음이 커져요">
        <p className={css.sampleLine} aria-hidden><mark>따뜻한</mark> <mark>물</mark> 한 잔 주세요</p>
        <p className={css.sampleSteps} aria-hidden>
          소음 <b>작게</b><ArrowRight size={14} weight="bold" /><b>보통</b><ArrowRight size={14} weight="bold" /><b>크게</b>
        </p>
        <p className={css.sampleSay}>두 번 연달아 맞히면 소음이 커지고, 틀리면 작아져요.</p>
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
        <p className={css.sampleSay}>받침 하나만 다른 낱말 중에 골라요. 밑줄 색은 소리의 높낮이예요.</p>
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
        <p className={css.sampleSay}>핵심어 2개 중 1개를 들었다면 그만큼 셈해요.</p>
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
      <p className={css.sampleSay}>시와 분을 따로 채점하고, 헷갈리기 쉬운 수는 알려 줘요.</p>
    </div>
  );
}

/**
 * 그 단계에서 실제로 듣는 것 몇 개(낱말 넷, 수 둘, 문장 하나). 단계 줄 안에 작은 판으로 보여, 무엇을 듣는지 글보다 먼저 보이게 한다.
 * 있음·없음처럼 답이 소리 이름이 아닌 단계는 비워 둔다.
 */
function examplesOf(unit: UnitId, step: StepId): string[] {
  const out = new Set<string>();
  for (const it of itemsFor(unit, step)) {
    const t = it.kind === 'word' ? it.word : it.kind === 'number' || it.kind === 'sentence' ? it.text
      : it.answer === '있음' || it.answer === '없음' ? null : pickLabel(it.answer);
    if (t) out.add(t);
    if (out.size >= (it.kind === 'sentence' ? 1 : it.kind === 'number' ? 2 : step === 'ling' ? 6 : 4)) break;
  }
  return [...out];
}

/** the step's name on screen: the clinical code 'Ling-6' is said as what it is */
export const stepName = (s: { id: string; label: string }) => (s.id === 'ling' ? '여섯 소리' : s.label);

/**
 * 듣기 수업 화면의 같은 틀(결정 0017, 0020), UnitHome과 UnitDetail이 함께 쓴다. 왼쪽 칸(휴대폰은 맨 위):
 * 하늘색 무대(그 수업의 실제 재료) → 작은 꼬리표 → 굵은 제목 → 17px 한 줄 → 꽉 찬 보라 단추 하나 → 안내 한 줄.
 * PC에서는 오른쪽 칸에 연습(또는 짝) 줄이 오고, 왼쪽이 짧으면 무대가 늘어나 두 칸의 끝선이 맞는다(디자이너 3차 채점 2번).
 */
export function UnitLead({ stage, kicker, title, lead, cta, note, id = 'cta-h' }: {
  stage: ReactNode; kicker: ReactNode; title: ReactNode; lead?: ReactNode; cta?: { to: string; label: ReactNode }; note?: ReactNode; id?: string;
}) {
  const calm = useCalm();
  return (
    <motion.section className={`${sub.leadCol} ${css.leadCol}`} data-col="lead" aria-labelledby={id} {...enter(1, calm)}>
      {stage}
      <span className={css.kicker}>{kicker}</span>
      <h2 id={id} className={`${sub.big} ${css.startTitle}`}>{title}</h2>
      {lead && <p className={sub.say}>{lead}</p>}
      {cta && <Link to={cta.to} className={sub.go} viewTransition>{cta.label}</Link>}
      {note && <p className={sub.quiet}>{note}</p>}
    </motion.section>
  );
}

/** what is not open yet, in one line instead of a row each */
/**
 * '익숙해요'가 붙는 기준: 접는 한 줄(이름 + 오른쪽 값). 펼치면 기준 문단. 굵은 이름 뒤에 회색 문단을 늘 펼쳐 두던 것을
 * 자음 단원(UnitDetail)과 같은 꼴로 바꿨다(결정 0020 덧붙임, 2026-12-09).
 */
export function RuleLine({ value, children }: { value: ReactNode; children: ReactNode }) {
  return (
    <details className={css.rule}>
      <summary>
        <b>‘익숙해요’가 붙는 기준</b>
        <span className={css.ruleVal}>{value}</span>
        <CaretDown size={18} weight="bold" aria-hidden className={css.caret} />
      </summary>
      <p>{children}</p>
    </details>
  );
}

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
  const idx = UNITS.findIndex((x) => x.id === unit);
  const to = (step: StepId) => `/practice/listen/${unit}/practice?step=${step}`;
  const topics = (step: StepId) => (unit === 'L4' ? [...new Set(WORDS.filter((w) => w.step === step && voicesOf(w.word).length).map((w) => w.topic))] : []);
  const ready = (id: StepId) => open && counts[id].ready > 0;
  const live = STEPS[unit].filter((s) => ready(s.id));
  const familiar = progress.filter((p) => p.state === 'familiar').length;
  const prev = idx > 0 ? UNITS[idx - 1] : undefined;
  const next = idx < UNITS.length - 1 ? UNITS[idx + 1] : undefined;
  // 이 수업이 든 학습 탭 단계(UX 리서처 3차 채점 2번: '말소리의 모양' 머리에 '1단계 소리 알아차리기'가 없었다)
  const lv = LISTEN_LEVELS.findIndex((l) => l.units.includes(unit));

  // 무대: 이 단원이 어떻게 듣는지, 실제 연습과 같은 표시로
  const stage = (
    <div className={`${sub.stage} ${css.stage}`}>
      <p className={sub.stageHead}>
        <span>{lv >= 0 && <b>{lv + 1}단계 {LISTEN_LEVELS[lv]!.title}</b>} 이렇게 들어요</span>
        {live.length > 0 && <span>익숙한 연습 <b className="num">{familiar}</b> / {STEPS[unit].length}</span>}
      </p>
      <Sample unit={unit} />
    </div>
  );

  return (
    <div className={sub.page}>
      <div className={sub.wide}>
        <SubHead back={{ to: '/practice?track=listen', label: '듣기' }} title={u.title} lead={u.summary} />

        <div className={`${sub.split} ${css.split}`}>
          {open ? (
            <UnitLead
              stage={stage}
              kicker={progress.some((p) => p.sessions) ? '다음으로 들을 연습' : '여기서 시작해요'}
              title={stepName(sDef)}
              lead={sDef.lead}
              cta={{ to: to(suggested), label: <>{stepName(sDef)} 연습 시작<ArrowRight size={20} weight="bold" aria-hidden /></> }}
              note={VOICE_LINE[unit]}
            />
          ) : (
            <UnitLead
              stage={stage}
              kicker={<><SpeakerSlash size={16} aria-hidden />준비 중</>}
              title="녹음이 준비되면 열려요"
              lead={<>문제 <b className="num">{total}</b>개는 준비해 두었어요. {unit === 'L6' ? '녹음과 검수가 끝나면 그 말을 소음, 전화, 방송 소리로 바꿔 들려줘요.' : '녹음과 검수가 끝나면 여기서 바로 연습해요.'}</>}
              note={<Link to="/practice?track=listen">듣기 단계 보기</Link>}
            />
          )}

          <div className={sub.sideCol} data-col="side">
            <section aria-labelledby="steps-h">
              <div className={sub.sideHead}>
                <h2 id="steps-h">연습 {STEPS[unit].length}가지</h2>
                {live.length > 0 && <span>익숙한 연습 <em className="num">{familiar}</em>/{STEPS[unit].length}</span>}
              </div>
              <ol className={css.steps}>
                {STEPS[unit].map((s, i) => {
                  const ts = topics(s.id);
                  const ex = examplesOf(unit, s.id);
                  const descId = `step-${s.id}-d`;
                  // 줄 = 연습 이름 + 실제로 듣는 말 칩, 한 줄(결정 0020: 굵은 이름 뒤에 회색 설명을 잇지 않는다)
                  const para = (
                    <span className={css.stepTop}>
                      <h3 className={css.stepName}>{stepName(s)}</h3>
                      {ex.length > 0 && <span className={css.examples} aria-hidden>{ex.map((x) => <span key={x}>{x}</span>)}</span>}
                    </span>
                  );
                  // 설명(무엇을 듣는지, 주제, 예)은 링크 밖 숨은 글로 두고 aria-describedby로 잇는다
                  const desc = (
                    <span id={descId} className="visually-hidden">
                      {s.lead}{ts.length > 0 && <> 주제는 {ts.join(', ')}.</>}{ex.length > 0 && <> 예: {ex.join(', ')}.</>}
                    </span>
                  );
                  // 녹음을 기다리는 단계도 한 줄로 보인다: 무엇을 듣는지와 '녹음 대기'
                  if (!ready(s.id)) {
                    return (
                      <motion.li key={s.id} data-s="soon" {...enter(i + 3, calm)}>
                        <div className={css.step} data-s="soon" aria-describedby={descId}>
                          <span className={css.stepText}>{para}</span>
                          <span className={css.state} data-s="soon">녹음 대기</span>
                        </div>
                        {desc}
                      </motion.li>
                    );
                  }
                  const p = progress[i]!;
                  return (
                    <motion.li key={s.id} data-s={p.state} {...enter(i + 3, calm)}>
                      <Link
                        to={to(s.id)} className={css.step} data-s={p.state} viewTransition aria-describedby={descId}
                        aria-label={`${stepName(s)}, 들은 문제 ${p.seen}개${p.recentAcc !== null ? `, 최근 처음에 바로 맞힘 ${pct(p.recentAcc)}%` : ''}, ${UNIT_STATE_LABEL[p.state]}`}
                      >
                        <span className={css.stepText}>
                          {para}
                          {/* 막대는 '익숙해요' 기준까지(서로 다른 문제 8개): '들은 문제 0/80'은 80개를 다 들어야 하는 것처럼 읽혔다(학습과학 3차) */}
                          <span className={css.measure}>
                            <span className={css.bar} aria-hidden>
                              <i style={{ width: `${Math.min(100, (p.seen / UNIT_FAMILIAR.minItems) * 100)}%` }} />
                            </span>
                            <span className={css.measureText}>
                              들은 문제 <span className="num">{p.seen}</span>개
                              {p.recentAcc !== null && <>, 최근 처음에 바로 맞힘 <span className="num">{pct(p.recentAcc)}%</span></>}
                            </span>
                          </span>
                        </span>
                        <span className={css.state} data-s={p.state}>
                          {p.state === 'familiar' && <Check size={14} weight="bold" aria-hidden />}
                          {UNIT_STATE_LABEL[p.state]}
                          {p.lastAt && <span className="num">{fmtDot(new Date(p.lastAt))}</span>}
                        </span>
                        <CaretRight size={18} weight="bold" aria-hidden className={css.chev} />
                      </Link>
                      {desc}
                    </motion.li>
                  );
                })}
              </ol>
            </section>

            {/* 기준이 자음·모음 짝(85%)과 다른 까닭을 적는다(학습과학 3차 채점 4번) */}
            <RuleLine value={<>최근 <span className="num">{UNIT_FAMILIAR.recent}</span>문제 중 <span className="num">{Math.round(UNIT_FAMILIAR.recent * UNIT_FAMILIAR.recentAcc)}</span>문제</>}>
              ‘익숙해요’는 한 연습에서 서로 다른 문제 {UNIT_FAMILIAR.minItems}개 이상을 {UNIT_FAMILIAR.minSessions}번 이상 따로 연습하고,
              최근 첫 시도 {UNIT_FAMILIAR.recent}문제 중 {Math.round(UNIT_FAMILIAR.recent * UNIT_FAMILIAR.recentAcc)}문제({pct(UNIT_FAMILIAR.recentAcc)}%) 이상
              맞히면 붙어요. 다시 나온 문제는 세지 않아요. 자음·모음 짝은 {pct(PAIR_THRESHOLD)}%인데, 여기는 짝이 아니라 최근 문제
              {UNIT_FAMILIAR.recent}개로 세서 {pct(PAIR_THRESHOLD)}%로 하면 {UNIT_FAMILIAR.recent}문제 중 {Math.ceil(UNIT_FAMILIAR.recent * PAIR_THRESHOLD)}문제를 맞혀야 해서 그래요.
            </RuleLine>
          </div>
        </div>

        <nav className={sub.pager} aria-label="다른 듣기 수업">
          {prev && <Link to={`/practice/listen/${prev.id}`} viewTransition><CaretLeft size={16} weight="bold" aria-hidden />{prev.title}</Link>}
          {next && <Link to={`/practice/listen/${next.id}`} viewTransition>{next.title}<CaretRight size={16} weight="bold" aria-hidden /></Link>}
        </nav>
      </div>
    </div>
  );
}
