import { useMemo } from 'react';
import { m as motion } from 'motion/react';
import { ArrowRight, Check, Play, SpeakerSlash } from '@phosphor-icons/react';
import { ButtonLink } from '../../../components/ui/Button';
import { PageHead } from '../../../components/ui/PageHead';
import { TickMeter } from '../../../components/ui/TickMeter';
import { enter, useCalm } from '../../../components/ui/useCalm';
import { BAND_VAR, pct } from '../../../components/charts/useWidth';
import { unitById, UNITS } from '../../../data/curriculum';
import { fmtDot } from '../../../lib/dates';
import { STEPS, WORDS, type StepId, type UnitId } from '../../../listen/bank';
import { bandOfJamo, diffs } from '../../../listen/hangul';
import { usePractice } from '../../../state/practice';
import { suggestedStep, unitProgress, UNIT_FAMILIAR, UNIT_STATE_LABEL } from '../../../state/units';
import { stepCounts, unitOpen, voicesOf } from './audio';
import page from '../../../components/practice/page.module.css';
import css from './UnitHome.module.css';

/** The end of a pitch line, as on the answer tiles: rising for a question, falling for an answer. */
const Tail = ({ up }: { up: boolean }) => (
  <svg className={css.tail} viewBox="0 0 48 20" aria-hidden>
    <path d={up ? 'M2 14 C 16 14, 26 15, 34 12 S 42 5, 46 3' : 'M2 6 C 16 6, 26 5, 34 8 S 42 15, 46 17'} />
  </svg>
);

/** A step's meter: one tick per item up to 40, then scaled to 40 ticks (a long bank must not push the row wider). */
const MAX_TICKS = 40;
const ticks = (seen: number, total: number) =>
  total > MAX_TICKS ? { value: Math.round((seen / total) * MAX_TICKS), total: MAX_TICKS } : { value: seen, total: Math.max(1, total) };

/** What the learner is told about where the unit's sounds come from, and that it measures nothing. */
const VOICE_LINE: Record<UnitId, string> = {
  L0: '소리는 모두 기계로 만든 소리예요. 크기는 기기 볼륨에 따라 달라요. 청력검사가 아니에요.',
  L1: '말소리는 기계 생성 음성, Ling-6는 기계로 만든 소리예요. 청력검사가 아니에요.',
  L4: '소리는 모두 기계 생성 음성이에요. 청력을 재거나 판정하는 검사가 아니에요.',
  L5: '소리는 모두 기계 생성 음성이에요. 청력을 재거나 판정하는 검사가 아니에요.',
  L6: '소리는 모두 기계 생성 음성이에요. 소음 크기는 기기 볼륨에 따라 달라요. 청력검사가 아니에요.',
  L7: '소리는 모두 기계 생성 음성이에요. 청력을 재거나 판정하는 검사가 아니에요.',
};

/** A worked example of how the unit scores, drawn with the same marks the practice uses. */
function Sample({ unit }: { unit: UnitId }) {
  if (unit === 'L0') {
    return (
      <div className={css.sample} aria-label="예: 딩동 소리를 듣고 초인종을 골라요. 보기에는 전화벨, 전자레인지처럼 비슷한 소리가 함께 나와요">
        <p className={css.sampleNum} aria-hidden>딩동</p>
        <p className={css.sampleChips} aria-hidden>
          <span data-ok><Check size={14} weight="bold" />초인종</span>
          <span>전화벨</span>
          <span>전자레인지</span>
        </p>
        <p>무슨 소리인지, 몇 번 울렸는지 골라요. 비슷한 소리끼리 보기로 나와요. 답한 뒤에 소리 모양을 보여 줘요.</p>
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
        <p>같은 말도 끝이 올라가면 질문, 내려가면 대답이에요. 뜻보다 소리의 모양을 들어요. 음절 수와 길이도 같은 방법으로 들어요.</p>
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
        <p>구·문장의 말을 소음, 전화, 안내 방송 소리로 바꿔 들어요. 소음은 두 번 연달아 맞히면 조금 커지고, 틀리면 작아져요.</p>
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
        <p>받침 하나만 다른 낱말 가운데 들린 것을 골라요. 밑줄 색은 그 소리의 높낮이예요.</p>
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
        <p>핵심어 2개 중 1개를 들었다면 그만큼 셈해요. 놓친 핵심어만 다시 들을 수 있어요.</p>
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
      <p>시와 분처럼 묶음마다 따로 채점해요. 오십과 십오처럼 헷갈리기 쉬운 수는 그렇다고 알려 줘요.</p>
    </div>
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
  const waiting = Object.values(counts).reduce((n, c) => n + c.all - c.ready, 0);
  const idx = UNITS.findIndex((x) => x.id === unit);
  const to = (step: StepId) => `/practice/listen/${unit}/practice?step=${step}`;
  const topics = (step: StepId) => (unit === 'L4' ? [...new Set(WORDS.filter((w) => w.step === step && voicesOf(w.word).length).map((w) => w.topic))] : []);
  const familiar = progress.filter((p) => p.state === 'familiar').length;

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
        <motion.section className={`${page.card} ${css.cta} sq`} aria-labelledby="cta-h" {...enter(1, calm)}>
          {open ? (
            <>
              <span className={css.kicker}>{progress.some((p) => p.sessions) ? '다음으로 들을 단계' : '여기서 시작해요'}</span>
              <h2 id="cta-h" className={css.ctaTitle}>{sDef.label}{sDef.short !== sDef.label && <> <small>{sDef.short}</small></>}</h2>
              <p className={page.note}>{sDef.lead}</p>
              <ButtonLink to={to(suggested)} variant="primary" icon={<Play size={20} weight="fill" aria-hidden />}>
                {sDef.label} 연습 시작
              </ButtonLink>
              <p className={css.voice}>{VOICE_LINE[unit]}</p>
            </>
          ) : (
            <>
              <span className={css.kicker}><SpeakerSlash size={16} aria-hidden /> 준비 중</span>
              <h2 id="cta-h" className={css.ctaTitle}>녹음이 준비되면 열려요</h2>
              <p className={page.note}>
                문제 <b className="num">{total}</b>개는 준비해 두었어요. {unit === 'L6' ? '구·문장 녹음과 검수가 끝나면 그 말을 소음, 전화, 방송 소리로 바꿔 들려줘요.' : '목소리 녹음과 검수가 끝나면 이 화면에서 바로 연습할 수 있어요.'}
                그동안 듣기 길의 단계가 비슷한 소리를 먼저 들려줘요.
              </p>
              <ButtonLink to="/practice#listen-path" variant="secondary" size="md">듣기 길 보기</ButtonLink>
            </>
          )}
          <Sample unit={unit} />
        </motion.section>

        <section className={css.list} aria-labelledby="steps-h">
          <div className={page.blockHead}>
            <h2 id="steps-h">단계 <span className="mono">{STEPS[unit].length}</span></h2>
            <span className={page.meta}>
              익숙해요 <b className="num">{familiar}</b>/{STEPS[unit].length} · 문제 <b className="num">{total}</b>개{waiting > 0 && open ? <> · 녹음 대기 <b className="num">{waiting}</b></> : null}
            </span>
          </div>
          <ol className={css.steps}>
            {STEPS[unit].map((s, i) => {
              const p = progress[i]!;
              const c = counts[s.id];
              const ready = open && c.ready > 0;
              const ts = topics(s.id);
              return (
                <motion.li key={s.id} className={css.step} data-s={ready ? p.state : 'soon'} {...enter(i + 2, calm)}>
                  <span className={`${css.num} mono`} aria-hidden>{i + 1}</span>
                  <div className={css.stepBody}>
                    <div className={css.stepHead}>
                      <h3>{s.label}</h3>
                      <span className={css.state} data-s={ready ? p.state : 'soon'}>
                        {ready && p.state === 'familiar' && <Check size={14} weight="bold" aria-hidden />}
                        {ready ? UNIT_STATE_LABEL[p.state] : '녹음 대기'}
                        {ready && p.lastAt && <span className="mono">{fmtDot(new Date(p.lastAt))}</span>}
                      </span>
                    </div>
                    <p className={css.stepLead}>{s.lead}</p>
                    {ts.length > 0 && <p className={css.topics}>{ts.map((t) => <span key={t}>{t}</span>)}</p>}
                    <div className={css.measure}>
                      <TickMeter {...ticks(p.seen, ready ? c.ready : c.all)} size="sm" label={`${s.label}: 문제 ${ready ? c.ready : c.all}개 중 ${p.seen}개를 들었어요`} />
                      <span className={css.measureText}>
                        들은 문제 <b className="mono">{p.seen}</b>/<span className="mono">{ready ? c.ready : c.all}</span>
                        {p.recentAcc !== null && <> · 최근 첫 시도 <b className="mono">{pct(p.recentAcc)}%</b></>}
                        {ready && c.all > c.ready && <> · 녹음 대기 <span className="mono">{c.all - c.ready}</span></>}
                      </span>
                    </div>
                  </div>
                  {ready && (
                    <ButtonLink to={to(s.id)} variant="secondary" size="md" className={css.go} aria-label={`${s.label} 연습`} icon={<ArrowRight size={18} weight="bold" aria-hidden />}>
                      연습
                    </ButtonLink>
                  )}
                </motion.li>
              );
            })}
          </ol>
          <nav className={css.pager} aria-label="다른 단원">
            {idx > 0 && <ButtonLink to={`/practice/listen/${UNITS[idx - 1]!.id}`} variant="secondary" size="md"><span className="mono">{UNITS[idx - 1]!.id}</span> {UNITS[idx - 1]!.title}</ButtonLink>}
            {idx < UNITS.length - 1 && <ButtonLink to={`/practice/listen/${UNITS[idx + 1]!.id}`} variant="secondary" size="md"><span className="mono">{UNITS[idx + 1]!.id}</span> {UNITS[idx + 1]!.title}</ButtonLink>}
          </nav>
        </section>

        <motion.aside className={css.side} {...enter(2, calm)}>
          <section aria-labelledby="rule-h">
            <h2 id="rule-h" className={css.sideH}>익숙함 기준 <small>단계마다</small></h2>
            <dl className={css.ruleList}>
              <div><dt className="mono">{pct(UNIT_FAMILIAR.recentAcc)}%+</dt><dd>최근 첫 시도 {UNIT_FAMILIAR.recent}문제</dd></div>
              <div><dt className="mono">{UNIT_FAMILIAR.minItems}개+</dt><dd>서로 다른 문제</dd></div>
              <div><dt className="mono">{UNIT_FAMILIAR.minSessions}번+</dt><dd>따로 한 연습</dd></div>
              <div><dt className="mono">0</dt><dd>다시 나온 문제는 세지 않아요</dd></div>
            </dl>
            <p className={page.note}>이 단원의 기록은 단원 안에서만 세요. 듣기 길의 소리별 익숙함과 복습 카드에는 섞지 않아요.</p>
          </section>
        </motion.aside>
      </div>
    </div>
  );
}
