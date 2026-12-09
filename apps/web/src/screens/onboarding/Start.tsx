import { useEffect, type ReactNode } from 'react';
import { keepGroups } from '../../lib/text';
import { Link } from 'react-router';
import { AnimatePresence, m as motion } from 'motion/react';
import { useCalm } from '../../components/ui/useCalm';
import { ArrowRight, Cards } from '../../components/icons/lite';
import { ArrowCounterClockwise, ArrowDown, ArrowUp } from '@phosphor-icons/react';
import { Logo } from '../../components/Logo';
import { SoundMap } from '../../components/SoundMap';
import { LingStrip } from '../../components/onboarding/LingStrip';
import { EyesTools } from '../../components/onboarding/EyesTools';
import { betterEar } from '../../components/onboarding/AudiogramEditor';
import { HEARING } from '../../components/onboarding/labels';
import { LING, useCheck } from '../../components/onboarding/checkStore';
import { BAND_NAME, estimateBand, isStreamRoute, profileStore, useProfile, type Band } from '../../state/profile';
import { LADDER, SEGMENT_LABEL, todayPlan, type Plan, type Segment } from '../../session/plan';
import { LISTEN_LEVELS, listenAt } from '../../learn/core';
import { hearingNote, soundDifficulty } from '../../hearing/audibility';
import css from './Start.module.css';

const EASE = [0.22, 1, 0.36, 1] as const;

/** What the band means, in plain words (02 §3). */
const PLAIN: Record<Band, string> = {
  0: '요청 카드와 ‘함께’부터 쓰고, 듣기 연습은 원할 때 켜요.',
  1: '소리가 한 번인지 두 번인지, 크게 다른 소리인지부터 연습해요.',
  2: '‘아’와 ‘이’처럼 크게 다른 소리를 둘이나 셋 중에서 골라요.',
  3: '조용한 곳에서 비슷하게 들리는 자음을 둘이나 셋 중에서 골라요.',
  4: '비슷하게 들리는 자음을 잡음 속에서, 여러 목소리로 골라요.',
};
const BANDS: Band[] = [0, 1, 2, 3, 4];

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

/**
 * 다섯 단계 사다리(결정 0020 4번 덧붙임: 굵은 이름 뒤에 설명 문단을 잇지 않는다). 줄마다 계단 그림(어려운 만큼 높은 막대)과
 * 이름 한 줄. 지금 시작점 줄만 옅은 보라 면과 '지금'. 지금 단계에서 하는 일은 제목 아래 한 줄이 이미 말한다.
 */
function BandLadder({ band }: { band: Band }) {
  const calm = useCalm();
  return (
    <ol className={css.ladder} aria-label={`시작점: 다섯 칸 중 ${band + 1}번째, ${BAND_NAME[band]}`}>
      {BANDS.map((b) => (
        <li key={b} data-on={b === band || undefined}>
          {b === band && <motion.i className={css.ladderMark} layoutId="band-mark" transition={calm ? { duration: 0 } : { duration: 0.36, ease: EASE }} aria-hidden />}
          <span className={css.stair} aria-hidden>
            {BANDS.map((k) => <i key={k} data-on={k <= b || undefined} style={{ height: `${36 + k * 16}%` }} />)}
          </span>
          <b className={css.ladderName}>{BAND_NAME[b]}</b>
          <span className="visually-hidden">: {PLAIN[b]}</span>
          {b === band && <span className={css.ladderNow}>지금</span>}
        </li>
      ))}
    </ol>
  );
}

/** The one primary action: docked to the thumb zone on phones, in place from tablet width. 이름은 '〈수업 이름〉 시작 →'(오늘·학습과 같은 꼴) */
function PrimaryCta({ band, lesson }: { band: Band; lesson: string }) {
  return (
    <div className={css.goBar}>
      {band === 0 ? (
        <Link to="/cards" className={`${css.cta} sq`}><Cards size={22} weight="fill" aria-hidden />요청 카드 둘러보기</Link>
      ) : (
        <Link to="/session/today" className={`${css.cta} sq`} viewTransition>{lesson} 시작<ArrowRight size={20} weight="bold" aria-hidden /></Link>
      )}
    </div>
  );
}

/** The first session exactly as Session will play it: todayPlan with no history yet. 색 면 무대 하나에 재료와 시작 단추. */
function FirstSession({ band, plan }: { band: Band; plan: Plan }) {
  const calm = useCalm();
  if (band === 0) {
    return (
      <section className={css.eyes} aria-labelledby="first-title">
        <h2 id="first-title" className={css.secTitle}>먼저 열어 볼 것</h2>
        <EyesTools links label="먼저 열어 볼 도구" />
        <PrimaryCta band={band} lesson={plan.step.title} />
        <Link to="/session/today" className={css.alt}>듣기 연습도 {plan.minutes}분 해 볼게요</Link>
      </section>
    );
  }
  const segs = SEGMENTS.filter((k) => plan.counts[k] > 0);
  const jamo = jamoOf(plan);
  // 제목(h1)이 첫 수업 이름이라 판 머리는 그 수업이 든 학습 탭 단계('3단계 자음')
  const lv = listenAt(plan);
  return (
    <section className={`${css.first} sq`} aria-labelledby="first-title">
      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={plan.step.id}
          className={css.firstBody}
          initial={calm ? { opacity: 0 } : { opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={calm ? { opacity: 0 } : { opacity: 0, y: -4, transition: { duration: 0.16 } }}
          transition={{ duration: calm ? 0.16 : 0.28, ease: EASE }}
        >
          <p className={css.tileLabel}>첫 연습</p>
          <h2 id="first-title" className={css.firstTitle}>{lv + 1}단계 {LISTEN_LEVELS[lv]!.title}</h2>
          {jamo.length > 0 && (
            <ul className={css.jamo} aria-label={`첫 연습에서 다룰 소리 ${jamo.join(', ')}`}>
              {jamo.map((j) => <li key={j}>{j}</li>)}
            </ul>
          )}
          <p className={css.firstSpec}>
            <span className="num">{plan.minutes}</span>분, 보기 <span className="num">{optionRange(plan)}</span>개,{' '}
            {plan.noise && plan.noise.start > 0
              ? <>{SEGMENT_LABEL.core} 문제에는 말소리보다 <span className="num">{plan.noise.start}</span>dB 작은 잡음을 섞어요.</>
              : '조용한 곳에서 해요.'}
          </p>
        </motion.div>
      </AnimatePresence>
      <div className={css.plan}>
        <div className={css.planBar} aria-hidden>
          {segs.flatMap((k) => Array.from({ length: plan.counts[k] }, (_, i) => <i key={`${k}${i}`} data-k={k} data-first={i === 0 || undefined} />))}
        </div>
        <ol className={css.planLegend} aria-label={`첫 연습 구성, 문제 ${plan.items}개`}>
          {segs.map((k) => <li key={k} data-k={k}><i aria-hidden />{SEGMENT_LABEL[k]} <span className="num">{plan.counts[k]}</span></li>)}
        </ol>
        {/* what runs behind the session (session/deck learner model, session/review FSRS), said once: ink 한 줄 */}
        <p className={css.planNote}>헷갈린 짝은 며칠 뒤 복습에 다시 나와요</p>
      </div>
      <PrimaryCta band={band} lesson={plan.step.title} />
    </section>
  );
}

/** 첫 연습 다음에 이어지는 듣기 단계 둘(session/plan의 LADDER 순서 그대로). 근거 판 아래에서 두 칸 끝선을 맞춘다. */
function NextSteps({ plan }: { plan: Plan }) {
  const next = LADDER.slice(plan.stepIndex + 1, plan.stepIndex + 3);
  if (!next.length) return null;
  return (
    <section className={css.path} aria-labelledby="path-title">
      <h2 id="path-title" className={css.secTitle}>이어서 배울 수업</h2>
      <ol className={css.checkSteps}>
        {next.map((x, i) => <li key={x.id}><span className="num">{i + 1}</span>{keepGroups(x.title)}</li>)}
      </ol>
    </section>
  );
}

/**
 * 청력 지도 아래 한 줄(디자이너 3차 채점: 잉크 두 줄 문단을 '높은 소리가 약해요 · 앱의 예상' 한 줄로).
 * hearingNote 문장에서 소리 영역 한 낱말만 읽는다. 청력검사가 아니라는 말은 읽기 프로그램에 이어 읽힌다.
 */
function hearingShort(note: string): string {
  const m = /처럼 (?:(높은|낮은|중간) )?소리가/.exec(note);
  return m?.[1] ? `${m[1]} 소리가 약해 보여요` : '몇몇 소리가 약해 보여요';
}

/** 소음 속 숫자 결과를 단위 없이 한 줄로(결정 0017 §5). 정확한 값은 소리 체크 결과 화면에 있다. */
const dinWords = (srt: number) =>
  srt <= -3 ? '잡음이 말소리보다 클 때도 숫자를 알아들었어요.'
    : srt < 3 ? '잡음과 말소리가 비슷한 크기일 때 숫자를 알아들었어요.'
      : '말소리가 잡음보다 뚜렷하게 클 때 숫자를 알아들었어요.';

/** 소리 체크가 하는 일(아직 안 했을 때 근거 대신 보여 준다) */
const CHECK_STEPS = ['듣는 크기 맞추기', '소리 알아차리기', '두 소리 구별', '낱말 고르기', '소음 속 숫자'];

/**
 * 시작점을 정한 근거: 실제로 한 것만 줄로 보인다(이름과 값을 같은 크기 한 줄로). 하나도 하지 않았으면(새 사용자)
 * 소리 체크가 하는 다섯 가지와 길 하나.
 */
function Basis() {
  const p = useProfile((s) => s);
  const d = useCheck((s) => s);
  const c = p.check;
  const stream = isStreamRoute(c.route ?? null);
  const noticed = d.ling ? LING.filter((s) => (d.ling![s] ?? 0) > 0) : [];
  type R = { k: string; v: ReactNode };
  const rows = ([
    p.selfRating ? { k: '평소 듣기', v: <><b>{HEARING[p.selfRating].where}</b>, {HEARING[p.selfRating].how}</> } : null,
    c.detected !== null ? { k: '알아차리기', v: <><b className="num">{c.detected}/6</b>{d.ling && <>, {noticed.join(', ') || '알아차린 소리 없음'}</>}</> } : null,
    c.discrimination !== null ? { k: '두 소리 구별', v: <><b className="num">{Math.round(c.discrimination * 12)}/12</b>짝</> } : null,
    c.words !== null ? { k: '낱말 고르기', v: <b className="num">{Math.round(c.words * 10)}/10</b> } : null,
    c.dinSrt !== null ? { k: '소음 속 숫자', v: <>{dinWords(c.dinSrt)}{stream && <em className={css.ref}>참고용</em>}</> } : null,
  ] as (R | null)[]).filter((r): r is R => r !== null);
  const recheck = (
    <Link to="/check/0" className={css.recheck}>
      <ArrowCounterClockwise size={20} weight="bold" aria-hidden />
      <span>{c.doneAt ? '소리 체크 다시 하기' : <>소리 체크 하기, <span className="num">6~8</span>분</>}</span>
    </Link>
  );
  // 체크 결과가 하나도 없으면(자기 평가만 있거나 아무것도 없으면) 소리 체크가 하는 다섯 가지를 함께 보인다
  const checked = c.detected !== null || c.discrimination !== null || c.words !== null || c.dinSrt !== null;
  return (
    <section className={css.basis} aria-labelledby="basis-title">
      <h2 id="basis-title" className={css.secTitle}>{rows.length ? '이렇게 정했어요' : '시작점을 더 맞추려면'}</h2>
      {rows.length > 0 && (
        <dl>
          {rows.map((r) => <div key={r.k}><dt>{r.k}</dt><dd>{r.v}</dd></div>)}
        </dl>
      )}
      {d.ling && <div className={css.ling}><LingStrip hits={d.ling} /></div>}
      {checked ? (
        <p className={css.foot}>
          {stream ? '기기로 바로 들은 소음 속 숫자는 쓰지 않았어요' : '평소 듣기와 체크 중 낮은 쪽에서 시작해요'}
        </p>
      ) : (
        <>
          <p className={css.basisLead}>소리 체크를 하면 들은 결과로 다시 정해요</p>
          <ol className={css.checkSteps} aria-label="소리 체크에서 하는 것">
            {CHECK_STEPS.map((x, i) => <li key={x}><span className="num">{i + 1}</span>{x}</li>)}
          </ol>
        </>
      )}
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
  // 청력도와 기기도 넘긴다: 연습(Session)은 프로필 전체로 계획을 짜므로, 빠지면 ㅅ 묶음을 미루는 첫 수업이 여기서만 달라졌다
  const plan = todayPlan({ band, minutes: p.minutes, audiogram: p.audiogram, device: p.device }, []);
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
        {/* 제목: 어디서 시작하는지와 그 뜻 한 줄 */}
        <motion.section className={css.head} aria-labelledby="start-title" {...enter(0)}>
          <p className={css.sub}>{p.label ? `${p.label}님, ` : ''}시작점을 찾았어요</p>
          {/* 제목은 실제 첫 수업(학습과학·리서처 3차 채점). 시작점 이름은 아래 사다리에 */}
          <h1 id="start-title" className={css.title}><em>‘{band === 0 ? BAND_NAME[0] : keepGroups(plan.step.title)}’</em>부터 시작해요</h1>
          <AnimatePresence mode="wait" initial={false}>
            <motion.p key={band} className={css.plain} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, transition: { duration: 0.12 } }} transition={{ duration: 0.24 }}>
              {PLAIN[band]}
            </motion.p>
          </AnimatePresence>
        </motion.section>

        {/* 첫 연습 무대(시작 단추 하나)와 내 청력과 소리: PC는 나란히, 높이를 맞춘다 */}
        <div className={css.hero}>
          <motion.div className={css.heroCell} {...enter(1)}>
            <FirstSession band={band} plan={plan} />
          </motion.div>

          {/* '내 소리 지도'는 나·기록의 자모 격자만 가리킨다. 청력도 위 자모 그림은 '내 청력과 소리'(리서처 2차 채점) */}
          <motion.section className={`${css.map} sq`} aria-labelledby="map-title" {...enter(2)}>
            <h2 id="map-title" className={css.secTitle}>내 청력과 소리</h2>
            <SoundMap mastery={{}} audiogram={audiogram} focus={focus} reveal caption={false} interactive={false} />
            <div className={css.mapLegend}>
              <span><i data-k="new" />아직 연습 전</span>
              {focus.length > 0 && <span><i data-k="focus" />첫 연습에서 다룰 소리</span>}
              {audiogram && <span><i data-k="hatch" />들리기 어려울 수 있는 영역</span>}
            </div>
            {hearing && (
              <p className={css.mapHearing}>
                {hearingShort(hearing)}
                {/* 듣기 고지는 눈에 보이게 남긴다(문구 규칙: '청력검사가 아니에요') */}
                <span className={css.est}><span className="visually-hidden">, </span>앱의 예상 · 청력검사가 아니에요</span>
              </p>
            )}
          </motion.section>
        </div>

        {/* 시작점 고치기 | 근거와 이어서 배울 단계: 선 판, PC는 나란히. 왼쪽 사다리 판과 오른쪽 두 판의 끝선을 맞춘다 */}
        <motion.div className={css.more} {...enter(3)}>
          <div className={css.moreCol}>
            <section className={css.adjust} aria-labelledby="adjust-title">
              <h2 id="adjust-title" className={css.secTitle}>시작점이 맞지 않으면</h2>
              <BandLadder band={band} />
              <div className={css.adjButtons}>
                <button type="button" onClick={() => move(-1)} disabled={band === 0}><ArrowUp size={20} weight="bold" aria-hidden />너무 어려워요, 한 칸 쉽게</button>
                <button type="button" onClick={() => move(1)} disabled={band === 4}><ArrowDown size={20} weight="bold" aria-hidden />너무 쉬워요, 한 칸 어렵게</button>
              </div>
              <p className={css.auto}>맞힌 비율을 보고 앱도 한 칸씩 옮겨요</p>
            </section>
          </div>
          <div className={css.moreCol}>
            <Basis />
            {band > 0 && <NextSteps plan={plan} />}
          </div>
        </motion.div>
      </main>
    </div>
  );
}
