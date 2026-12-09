import { useEffect, type ReactNode } from 'react';
import { Link } from 'react-router';
import { AnimatePresence, m as motion } from 'motion/react';
import { ArrowCounterClockwise, ArrowDown, ArrowUp } from '@phosphor-icons/react';
import { ArrowRight, Cards } from '../../components/icons/lite';
import { Logo } from '../../components/Logo';
import { SoundMap } from '../../components/SoundMap';
import { Badge } from '../../components/ui/Badge';
import { Button, ButtonLink } from '../../components/ui/Button';
import { Panel } from '../../components/ui/Panel';
import { SheetHead } from '../../components/ui/SheetHead';
import { useCalm } from '../../components/ui/useCalm';
import { LingStrip } from '../../components/onboarding/LingStrip';
import { EyesTools } from '../../components/onboarding/EyesTools';
import { betterEar } from '../../components/onboarding/AudiogramEditor';
import { HEARING } from '../../components/onboarding/labels';
import { LING, useCheck } from '../../components/onboarding/checkStore';
import { hearingNote, soundDifficulty } from '../../hearing/audibility';
import { LISTEN_LEVELS, listenAt } from '../../learn/core';
import { keepGroups } from '../../lib/text';
import { LADDER, SEGMENT_LABEL, todayPlan, type Plan, type Segment } from '../../session/plan';
import { BAND_NAME, estimateBand, isStreamRoute, profileStore, useProfile, type Band } from '../../state/profile';
import css from './Start.module.css';

const EASE = [0.22, 1, 0.36, 1] as const;

const PLAIN: Record<Band, string> = {
  0: '요청 카드와 ‘함께’부터 쓰고, 듣기 연습은 원할 때 켜요.',
  1: '소리가 한 번인지 두 번인지, 크게 다른 소리인지부터 연습해요.',
  2: '‘아’와 ‘이’처럼 크게 다른 소리를 둘이나 셋 중에서 골라요.',
  3: '조용한 곳에서 비슷하게 들리는 자음을 둘이나 셋 중에서 골라요.',
  4: '비슷하게 들리는 자음을 잡음 속에서, 여러 목소리로 골라요.',
};
const BANDS: Band[] = [0, 1, 2, 3, 4];
const SEGMENTS: Segment[] = ['warm', 'core', 'review', 'close'];

const focusOf = (plan: Plan) => plan.step.focus.split('·');
const jamoOf = (plan: Plan) => focusOf(plan).map((s) => s.trim()).filter((s) => s.length === 1);
const optionRange = (plan: Plan) => {
  const n = plan.step.sets.map((x) => x.length);
  const lo = Math.min(...n), hi = Math.max(...n);
  return lo === hi ? `${lo}` : `${lo}~${hi}`;
};

function BandLadder({ band }: { band: Band }) {
  const calm = useCalm();
  return (
    <ol className={css.ladder} aria-label={`시작점: 다섯 칸 중 ${band + 1}번째, ${BAND_NAME[band]}`}>
      {BANDS.map((b) => (
        <li key={b} data-on={b === band || undefined}>
          {b === band && (
            <motion.i
              className={css.ladderMark}
              layoutId="band-mark"
              transition={calm ? { duration: 0 } : { duration: 0.28, ease: EASE }}
              aria-hidden
            />
          )}
          <span className={css.stair} aria-hidden>
            {BANDS.map((k) => <i key={k} data-on={k <= b || undefined} style={{ height: `${36 + k * 16}%` }} />)}
          </span>
          <b className={css.ladderName}>{BAND_NAME[b]}</b>
          <span className="visually-hidden">: {PLAIN[b]}</span>
          {b === band && <Badge tone="accent" className={css.ladderNow}>지금</Badge>}
        </li>
      ))}
    </ol>
  );
}

function FirstSession({ band, plan }: { band: Band; plan: Plan }) {
  const calm = useCalm();
  if (band === 0) {
    return (
      <Panel tone="raised" title="먼저 열어 볼 것" titleId="first-title" className={css.panelFill}>
        <div className={css.eyes}>
          <EyesTools links label="먼저 열어 볼 도구" />
          <Link to="/session/today" className={css.alt}>듣기 연습도 {plan.minutes}분 해 볼게요</Link>
        </div>
      </Panel>
    );
  }
  const segs = SEGMENTS.filter((k) => plan.counts[k] > 0);
  const jamo = jamoOf(plan);
  const lv = listenAt(plan);
  const sampleSets = plan.step.sets.slice(0, 6);
  return (
    <Panel
      tone="raised"
      title={`${lv + 1}단계 ${LISTEN_LEVELS[lv]!.title}`}
      titleId="first-title"
      meta="첫 연습"
      className={css.panelFill}
    >
      <div className={css.first}>
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={plan.step.id}
            className={css.firstBody}
            initial={calm ? { opacity: 0 } : { opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={calm ? { opacity: 0 } : { opacity: 0, y: -4, transition: { duration: 0.14 } }}
            transition={{ duration: calm ? 0.14 : 0.24, ease: EASE }}
          >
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
            {sampleSets.length > 0 && (
              <div className={css.setPreview}>
                <span className={css.setLabel}>연습에 나오는 보기</span>
                <ul className={css.setList}>
                  {sampleSets.map((set) => (
                    <li key={set.join('/')}>{set.join(' · ')}</li>
                  ))}
                </ul>
              </div>
            )}
          </motion.div>
        </AnimatePresence>

        <div className={css.plan}>
          <div className={css.planBar} aria-hidden>
            {segs.flatMap((k) => Array.from({ length: plan.counts[k] }, (_, i) => <i key={`${k}${i}`} data-k={k} data-first={i === 0 || undefined} />))}
          </div>
          <ol className={css.planLegend} aria-label={`첫 연습 구성, 문제 ${plan.items}개`}>
            {segs.map((k) => <li key={k} data-k={k}><i aria-hidden />{SEGMENT_LABEL[k]} <span className="num">{plan.counts[k]}</span></li>)}
          </ol>
          <p className={css.planNote}>헷갈린 짝은 며칠 뒤 복습에 다시 나와요</p>
        </div>
      </div>
    </Panel>
  );
}

function NextSteps({ plan }: { plan: Plan }) {
  const next = LADDER.slice(plan.stepIndex + 1, plan.stepIndex + 3);
  if (!next.length) return null;
  return (
    <Panel title="이어서 배울 수업" titleId="path-title" flush className={css.panelFill}>
      <ol className={css.checkSteps}>
        {next.map((x, i) => <li key={x.id}><span className="num">{i + 1}</span>{keepGroups(x.title)}</li>)}
      </ol>
    </Panel>
  );
}

function hearingShort(note: string): string {
  const m = /처럼 (?:(높은|낮은|중간) )?소리가/.exec(note);
  return m?.[1] ? `${m[1]} 소리가 약해 보여요` : '몇몇 소리가 약해 보여요';
}

const dinWords = (srt: number) =>
  srt <= -3 ? '잡음이 말소리보다 클 때도 숫자를 알아들었어요.'
    : srt < 3 ? '잡음과 말소리가 비슷한 크기일 때 숫자를 알아들었어요.'
      : '말소리가 잡음보다 뚜렷하게 클 때 숫자를 알아들었어요.';

const CHECK_STEPS = ['듣는 크기 맞추기', '소리 알아차리기', '두 소리 구별', '낱말 고르기', '소음 속 숫자'];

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
    c.dinSrt !== null ? { k: '소음 속 숫자', v: <>{dinWords(c.dinSrt)}{stream && <Badge tone="neutral" className={css.ref}>참고용</Badge>}</> } : null,
  ] as (R | null)[]).filter((r): r is R => r !== null);

  const checked = c.detected !== null || c.discrimination !== null || c.words !== null || c.dinSrt !== null;
  return (
    <Panel
      title={rows.length ? '이렇게 정했어요' : '시작점을 더 맞추려면'}
      titleId="basis-title"
      action={
        <ButtonLink
          to="/check/0"
          variant="secondary"
          size="md"
          icon={<ArrowCounterClockwise size={16} weight="bold" aria-hidden />}
        >
          {c.doneAt ? '소리 체크 다시 하기' : <>소리 체크 하기, <span className="num">6~8</span>분</>}
        </ButtonLink>
      }
    >
      <div className={css.basis}>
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
            <ol className={css.checkStepsInline} aria-label="소리 체크에서 하는 것">
              {CHECK_STEPS.map((x, i) => <li key={x}><span className="num">{i + 1}</span>{x}</li>)}
            </ol>
          </>
        )}
      </div>
    </Panel>
  );
}

export function Start() {
  const p = useProfile((s) => s);
  const band: Band = p.band ?? estimateBand(p);
  const audiogram = betterEar(p.audiogram);

  useEffect(() => {
    profileStore.set((s) => ({ onboarded: true, onboardedAt: s.onboardedAt ?? Date.now(), band: s.band ?? estimateBand(s) }));
  }, []);

  const move = (d: -1 | 1) => profileStore.set((s) => ({ band: Math.max(0, Math.min(4, (s.band ?? band) + d)) as Band }));
  const plan = todayPlan({ band, minutes: p.minutes, audiogram: p.audiogram, device: p.device }, []);
  const focus = band === 0 ? [] : focusOf(plan);
  const model = soundDifficulty(p);
  const hearing = model && hearingNote(model, 'none');

  const primaryAction = band === 0 ? (
    <ButtonLink to="/cards" variant="primary" size="lg" icon={<Cards size={20} weight="fill" aria-hidden />} viewTransition>
      요청 카드 둘러보기
    </ButtonLink>
  ) : (
    <ButtonLink to="/session/today" variant="primary" size="lg" iconEnd={<ArrowRight size={18} weight="bold" aria-hidden />} viewTransition>
      {plan.step.title} 시작
    </ButtonLink>
  );

  return (
    <div className={css.shell}>
      <div className={css.sheet}>
        <header className={css.top}>
          <div className={css.topInner}>
            <Logo height={24} />
            <ButtonLink to="/" variant="quiet" size="md">홈으로</ButtonLink>
          </div>
        </header>

        <main className={css.main}>
          <SheetHead
            meta={<>{p.label ? `${p.label}님, ` : ''}시작점을 찾았어요</>}
            title={<><em>‘{band === 0 ? BAND_NAME[0] : keepGroups(plan.step.title)}’</em>부터 시작해요</>}
            titleId="start-title"
            summary={PLAIN[band]}
            actions={primaryAction}
          />

          <div className={css.hero}>
            <FirstSession band={band} plan={plan} />

            <Panel title="내 청력과 소리" titleId="map-title" className={css.panelFill}>
              <div className={css.map}>
                <SoundMap mastery={{}} audiogram={audiogram} focus={focus} reveal caption={false} interactive={false} />
                <div className={css.mapLegend}>
                  <span><i data-k="new" />아직 연습 전</span>
                  {focus.length > 0 && <span><i data-k="focus" />첫 연습에서 다룰 소리</span>}
                  {audiogram && <span><i data-k="hatch" />들리기 어려울 수 있는 영역</span>}
                </div>
                {hearing && (
                  <p className={css.mapHearing}>
                    {hearingShort(hearing)}
                    <Badge tone="neutral">
                      <span className="visually-hidden">, </span>앱의 예상 · 청력검사가 아니에요
                    </Badge>
                  </p>
                )}
              </div>
            </Panel>
          </div>

          <div className={css.more}>
            <Panel title="시작점이 맞지 않으면" titleId="adjust-title" className={css.panelFill}>
              <div className={css.adjust}>
                <BandLadder band={band} />
                <div className={css.adjButtons}>
                  <Button
                    variant="secondary"
                    size="md"
                    icon={<ArrowUp size={18} weight="bold" aria-hidden />}
                    onClick={() => move(-1)}
                    disabled={band === 0}
                  >
                    너무 어려워요, 한 칸 쉽게
                  </Button>
                  <Button
                    variant="secondary"
                    size="md"
                    icon={<ArrowDown size={18} weight="bold" aria-hidden />}
                    onClick={() => move(1)}
                    disabled={band === 4}
                  >
                    너무 쉬워요, 한 칸 어렵게
                  </Button>
                </div>
                <p className={css.auto}>맞힌 비율을 보고 앱도 한 칸씩 옮겨요</p>
              </div>
            </Panel>

            <div className={css.moreCol}>
              <Basis />
              {band > 0 && <NextSteps plan={plan} />}
            </div>
          </div>
        </main>
      </div>
    </div>
  );
}
