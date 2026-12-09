import { useEffect, type ReactNode } from 'react';
import { keepGroups } from '../../lib/text';
import { Link } from 'react-router';
import { AnimatePresence, m as motion } from 'motion/react';
import { useCalm } from '../../components/ui/useCalm';
import { ArrowRight, Cards } from '../../components/icons/lite';
import { ArrowCounterClockwise } from '@phosphor-icons/react';
import { Logo } from '../../components/Logo';
import { Row, Rows } from '../../components/ui/Row';
import { SoundMap } from '../../components/SoundMap';
import { LingStrip } from '../../components/onboarding/LingStrip';
import { betterEar } from '../../components/onboarding/AudiogramEditor';
import { HEARING } from '../../components/onboarding/labels';
import { LING, useCheck } from '../../components/onboarding/checkStore';
import { BAND_NAME, estimateBand, isStreamRoute, profileStore, useProfile, type Band } from '../../state/profile';
import { SEGMENT_LABEL, todayPlan, type Plan, type Segment } from '../../session/plan';
import { hearingNote, soundDifficulty } from '../../hearing/audibility';
import css from './Start.module.css';

const EASE = [0.22, 1, 0.36, 1] as const;

/** What the band means, in plain words (02 §3). */
const PLAIN: Record<Band, string> = {
  0: '요청 카드와 ‘함께’부터 쓰고, 듣기 연습은 원할 때 켜요.',
  1: '소리가 한 번인지 두 번인지, 크게 다른 소리인지부터 연습해요.',
  2: '‘아’와 ‘이’처럼 크게 다른 소리를 둘이나 셋 중에서 골라요.',
  3: '조용한 곳에서 비슷하게 들리는 자음을 둘이나 셋 중에서 골라요.',
  4: '놓치기 쉬운 높은 소리 자음부터 여러 목소리로 확인해요.',
};

const SEGMENTS: Segment[] = ['warm', 'core', 'review', 'close'];
/** 'ㅅ·ㅈ·ㅊ' → ['ㅅ','ㅈ','ㅊ'] (the sound-map ids the step is about) */
const focusOf = (plan: Plan) => plan.step.focus.split('·');
/** the letters drawn big (as on 오늘): single jamo only */
const jamoOf = (plan: Plan) => focusOf(plan).map((s) => s.trim()).filter((s) => s.length === 1);
const optionRange = (plan: Plan) => {
  const n = plan.step.sets.map((x) => x.length);
  const lo = Math.min(...n), hi = Math.max(...n);
  return lo === hi ? `${lo}` : `${lo}~${hi}`;
};

function BandRuler({ band }: { band: Band }) {
  const calm = useCalm();
  return (
    <ol className={css.ruler} aria-label={`시작점: 5단계 중 ${band + 1}번째, ${BAND_NAME[band]}`}>
      {([0, 1, 2, 3, 4] as Band[]).map((b) => (
        <li key={b} data-on={b === band || undefined} data-below={b < band || undefined}>
          <i>{b === band && <motion.b layoutId="band-mark" transition={calm ? { duration: 0 } : { duration: 0.36, ease: EASE }} />}</i>
          <span>{BAND_NAME[b]}</span>
        </li>
      ))}
    </ol>
  );
}

/** The one primary action: docked to the thumb zone on phones, in place from tablet width. */
function PrimaryCta({ band, minutes }: { band: Band; minutes: number }) {
  return (
    <div className={css.goBar}>
      {band === 0 ? (
        <Link to="/cards" className={`${css.cta} sq`}><Cards size={22} weight="fill" aria-hidden />요청 카드 둘러보기</Link>
      ) : (
        <Link to="/session/today" className={`${css.cta} sq`} viewTransition>오늘 연습 {minutes}분 시작<ArrowRight size={20} weight="bold" aria-hidden /></Link>
      )}
    </div>
  );
}

/** The first session exactly as Session will play it: todayPlan with no history yet. */
function FirstSession({ band, plan }: { band: Band; plan: Plan }) {
  const calm = useCalm();
  if (band === 0) {
    return (
      <section className={css.first} aria-labelledby="first-title">
        <h2 id="first-title" className={css.label}>먼저 열어 볼 것</h2>
        <div className={css.tools}>
          <Rows framed={false}>
            <Row to="/cards" title="요청 카드" description="상대에게 바로 보여 주는 큰 글자" />
            <Row to="/cards/together" title="나와 대화하는 법" description="가족과 동료에게 부탁을 링크로 보내기" />
            <Row to="/cards/place" title="가기 전에 준비" description="병원, 은행에서 할 일과 보여 줄 말" />
          </Rows>
        </div>
      </section>
    );
  }
  const segs = SEGMENTS.filter((k) => plan.counts[k] > 0);
  const jamo = jamoOf(plan);
  return (
    <section className={css.first} aria-labelledby="first-title">
      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={plan.step.id}
          className={css.firstBody}
          initial={calm ? { opacity: 0 } : { opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={calm ? { opacity: 0 } : { opacity: 0, y: -4, transition: { duration: 0.16 } }}
          transition={{ duration: calm ? 0.16 : 0.28, ease: EASE }}
        >
          <p className={css.label}>첫 연습</p>
          <h2 id="first-title" className={css.firstTitle}>{keepGroups(plan.step.title)}</h2>
          <p className={css.firstSpec}>
            <span className="num">{plan.minutes}</span>분, 보기 <span className="num">{optionRange(plan)}</span>개,{' '}
            {plan.noise && plan.noise.start > 0
              ? <>핵심 문항에는 말소리보다 <span className="num">{plan.noise.start}</span>dB 작은 잡음을 섞어요.</>
              : '조용한 곳에서 해요.'}
          </p>
          {jamo.length > 0 && (
            <ul className={css.jamo} aria-label={`첫 연습에서 다룰 소리 ${jamo.join(', ')}`}>
              {jamo.map((j) => <li key={j}>{j}</li>)}
            </ul>
          )}
        </motion.div>
      </AnimatePresence>
      <div className={css.plan}>
        <div className={css.planBar} aria-hidden>
          {segs.flatMap((k) => Array.from({ length: plan.counts[k] }, (_, i) => <i key={`${k}${i}`} data-k={k} data-first={i === 0 || undefined} />))}
        </div>
        <ol className={css.planLegend} aria-label={`첫 연습 구성, 문항 ${plan.items}개`}>
          {segs.map((k) => <li key={k} data-k={k}><i aria-hidden />{SEGMENT_LABEL[k]} <span className="num">{plan.counts[k]}</span></li>)}
        </ol>
        {/* what runs behind the session (session/deck learner model, session/review FSRS), said once in plain words */}
        <p className={css.planNote}>앱이 답을 보고 다음 문항을 고르고, 헷갈린 짝은 며칠 뒤 복습에 다시 꺼내요.</p>
      </div>
    </section>
  );
}

/** 소음 속 숫자 결과를 단위 없이 한 줄로(결정 0017 §5). 정확한 값은 소리 체크 결과 화면에 있다. */
const dinWords = (srt: number) =>
  srt <= -3 ? '잡음이 말소리보다 클 때도 숫자를 알아들었어요.'
    : srt < 3 ? '잡음과 말소리가 비슷한 크기일 때 숫자를 알아들었어요.'
      : '말소리가 잡음보다 뚜렷하게 클 때 숫자를 알아들었어요.';

/**
 * 시작점을 정한 근거: 실제로 한 것만 줄로 보인다. 하나도 하지 않았으면(새 사용자) 표 대신 소리 체크 안내 한 줄과 길 하나.
 */
function Basis() {
  const p = useProfile((s) => s);
  const d = useCheck((s) => s);
  const c = p.check;
  const stream = isStreamRoute(c.route ?? null);
  const noticed = d.ling ? LING.filter((s) => (d.ling![s] ?? 0) > 0) : [];
  type R = { k: string; v: ReactNode };
  const rows = ([
    p.selfRating ? { k: '평소 듣기', v: <>{HEARING[p.selfRating].where} <small>{HEARING[p.selfRating].how}</small></> } : null,
    c.detected !== null ? { k: '알아차리기', v: <><span className="num">{c.detected}/6</span>{d.ling && <> <small>{noticed.join(', ') || '알아차린 소리 없음'}</small></>}</> } : null,
    c.discrimination !== null ? { k: '두 소리 구별', v: <><span className="num">{Math.round(c.discrimination * 12)}/12</span>쌍</> } : null,
    c.words !== null ? { k: '낱말 고르기', v: <span className="num">{Math.round(c.words * 10)}/10</span> } : null,
    c.dinSrt !== null ? { k: '소음 속 숫자', v: <>{dinWords(c.dinSrt)}{stream && <em className={css.ref}>참고용</em>}</> } : null,
  ] as (R | null)[]).filter((r): r is R => r !== null);
  const recheck = (
    <Link to="/check/0" className={css.recheck}>
      <ArrowCounterClockwise size={18} weight="bold" aria-hidden />
      {c.doneAt ? '소리 체크 다시 하기' : <>소리 체크 하기 <small>6~8분</small></>}
    </Link>
  );
  if (!rows.length) {
    return (
      <section className={css.basis} aria-labelledby="basis-title">
        <h2 id="basis-title" className={css.secTitle}>시작점을 더 맞추려면</h2>
        <p className={css.foot}>소리 체크를 하면 들은 결과로 시작점을 다시 정해요.</p>
        {recheck}
      </section>
    );
  }
  return (
    <section className={css.basis} aria-labelledby="basis-title">
      <h2 id="basis-title" className={css.secTitle}>시작점을 정한 근거</h2>
      <dl>
        {rows.map((r) => <div key={r.k}><dt>{r.k}</dt><dd>{r.v}</dd></div>)}
      </dl>
      {d.ling && <div className={css.ling}><LingStrip hits={d.ling} /></div>}
      <p className={css.foot}>
        자기 평가와 체크가 다르면 낮은 쪽에서 시작해요.
        {stream && ' 기기로 바로 들은 소음 속 숫자는 시작점에 쓰지 않았어요.'}
      </p>
      {recheck}
    </section>
  );
}

export function Start() {
  const reduce = useCalm();
  const p = useProfile((s) => s);
  const band: Band = p.band ?? estimateBand(p);
  const audiogram = betterEar(p.audiogram);

  useEffect(() => {
    profileStore.set((s) => ({ onboarded: true, onboardedAt: s.onboardedAt ?? Date.now(), band: s.band ?? estimateBand(s) }));
  }, []);

  const move = (d: -1 | 1) => profileStore.set((s) => ({ band: Math.max(0, Math.min(4, (s.band ?? band) + d)) as Band }));
  // the same plan Session builds for a first visit (no history yet), so the preview never promises something else
  const plan = todayPlan({ band, minutes: p.minutes }, []);
  const focus = band === 0 ? [] : focusOf(plan);
  // what the entered audiogram suggests (hearing/audibility): information only, the first session is unchanged
  const model = soundDifficulty(p);
  const hearing = model && hearingNote(model, 'none');
  const enter = (i: number) => ({
    initial: reduce ? { opacity: 0 } : { opacity: 0, y: 12 },
    animate: { opacity: 1, y: 0 },
    transition: { delay: 0.08 * i, duration: 0.56, ease: EASE },
  });

  return (
    <div className={css.page}>
      <header className={css.top}>
        <Logo height={24} />
        <Link to="/" className={css.skipHome}>홈으로</Link>
      </header>

      <main className={css.main}>
        {/* the one thing: where you start and the first session, with its button. The map is the picture beside it. */}
        <div className={css.hero}>
          <motion.section className={css.copy} aria-labelledby="start-title" {...enter(0)}>
            <p className={css.sub}>{p.label ? `${p.label}님, ` : ''}시작점을 찾았어요</p>
            <h1 id="start-title" className={css.title}><em>‘{BAND_NAME[band]}’</em>부터<br />시작해요</h1>
            <AnimatePresence mode="wait" initial={false}>
              <motion.p key={band} className={css.plain} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, transition: { duration: 0.12 } }} transition={{ duration: 0.24 }}>
                {PLAIN[band]}
              </motion.p>
            </AnimatePresence>
            <FirstSession band={band} plan={plan} />
            <PrimaryCta band={band} minutes={plan.minutes} />
            {band === 0 && <Link to="/session/today" className={css.alt}>듣기 연습도 {plan.minutes}분 해 볼게요</Link>}
          </motion.section>

          <motion.section className={`${css.map} sq`} aria-labelledby="map-title" {...enter(1)}>
            <h2 id="map-title" className={css.mapTitle}>내 소리 지도</h2>
            <SoundMap mastery={{}} audiogram={audiogram} focus={focus} reveal caption={false} interactive={false} />
            <div className={css.mapLegend}>
              <span><i data-k="new" />아직 연습 전</span>
              {focus.length > 0 && <span><i data-k="focus" />첫 연습에서 다룰 소리</span>}
              {audiogram && <span><i data-k="hatch" />들리기 어려울 수 있는 영역</span>}
            </div>
            {hearing && <p className={css.mapHearing}>{hearing}</p>}
            <p className={css.mapNote}>연습할 때마다 점이 색으로 채워져요.</p>
          </motion.section>
        </div>

        <motion.div className={css.more} {...enter(2)}>
          <section className={css.adjust} aria-labelledby="adjust-title">
            <h2 id="adjust-title" className={css.secTitle}>시작점이 맞지 않으면</h2>
            <BandRuler band={band} />
            <div className={css.adjButtons}>
              <button type="button" onClick={() => move(-1)} disabled={band === 0}><b>너무 어려워요</b><small>한 칸 쉽게 시작</small></button>
              <button type="button" onClick={() => move(1)} disabled={band === 4}><b>너무 쉬워요</b><small>한 칸 어렵게 시작</small></button>
            </div>
            <p className={css.auto}>연습하면서 맞힌 비율을 보고 앱이 시작점을 한 칸씩 옮겨요.</p>
          </section>
          <Basis />
        </motion.div>
      </main>
    </div>
  );
}
