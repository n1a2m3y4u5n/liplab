import { useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { ArrowCounterClockwise, CaretRight, Cards, ChatCircleText, Handshake, Play } from '@phosphor-icons/react';
import { Doka } from '../../components/Doka';
import { Logo } from '../../components/Logo';
import { SoundMap } from '../../components/SoundMap';
import { FrequencyStrip } from '../../components/FrequencyStrip';
import { LingStrip } from '../../components/onboarding/LingStrip';
import { betterEar } from '../../components/onboarding/AudiogramEditor';
import { HEARING } from '../../components/onboarding/labels';
import { LING, useCheck } from '../../components/onboarding/checkStore';
import { BAND_NAME, estimateBand, isStreamRoute, profileStore, useProfile, type Band } from '../../state/profile';
import { srtSentence } from './check/Din';
import { useMedia } from '../../components/onboarding/useMedia';
import css from './Start.module.css';

const EASE = [0.22, 1, 0.36, 1] as const;

/** What the band means, in plain words (02 §3). */
const PLAIN: Record<Band, string> = {
  0: '지금은 눈으로 보는 도구부터 써요. 요청 카드와 ‘함께’가 먼저 나오고, 듣기 연습은 꺼 두었어요. 원할 때 켤 수 있어요.',
  1: '소리가 났는지, 몇 번 났는지, 길었는지 짧았는지부터 연습해요. 맞히기 쉬운 것부터 시작해요.',
  2: '‘아’와 ‘이’처럼 크게 다른 소리를 둘이나 셋 중에서 골라요. 차이가 보이도록 두 소리를 나란히 비교해요.',
  3: '조용한 곳에서 낱말을 넷 중에서 고르고, 짧은 구와 문장으로 넓혀 가요. 헷갈리면 입모양을 같이 봐요.',
  4: '잡음, 여러 목소리, 전화 음질처럼 실제 생활에 가까운 소리로 연습해요.',
};

/** The first 5-minute session for each band. Ticks are 30 s each. */
const FIRST: Record<Exclude<Band, 0>, { title: string; detail: string; focus: string[] }> = {
  1: { title: '말소리 알아차리기', detail: '소리 있음·없음, 길고 짧음, 음절 수 · 보기 2개', focus: ['ㅏ', 'ㅜ'] },
  2: { title: '큰 모음 ㅏ · ㅣ · ㅜ 구별', detail: '1음절 · 보기 2~3개 · 조용한 곳', focus: ['ㅏ', 'ㅣ', 'ㅜ'] },
  3: { title: '첫소리 ㅅ · ㅈ · ㅊ 구별', detail: '1음절에서 2음절 낱말로 · 보기 3~4개', focus: ['ㅅ', 'ㅈ', 'ㅊ'] },
  4: { title: '잡음 속 ㅅ · ㅈ · ㅊ 낱말', detail: '일정한 잡음 +15 dB에서 시작 · 보기 4개', focus: ['ㅅ', 'ㅈ', 'ㅊ'] },
};
const PLAN = [
  { k: 'warm', label: '몸풀기', n: 2 },
  { k: 'core', label: '핵심', n: 7 },
  { k: 'close', label: '마무리', n: 1 },
];

function BandRuler({ band }: { band: Band }) {
  return (
    <ol className={css.ruler} aria-label={`시작점: 5단계 중 ${band + 1}번째, ${BAND_NAME[band]}`}>
      {([0, 1, 2, 3, 4] as Band[]).map((b) => (
        <li key={b} data-on={b === band || undefined} data-below={b < band || undefined}>
          <i>{b === band && <motion.b layoutId="band-mark" transition={{ duration: 0.36, ease: EASE }} />}</i>
          <span>{BAND_NAME[b]}</span>
        </li>
      ))}
    </ol>
  );
}

/** The one primary action. In the card on tablet/desktop; docked to the thumb zone on phones. */
function PrimaryCta({ band, className }: { band: Band; className?: string }) {
  return band === 0 ? (
    <Link to="/cards" className={`${css.cta} ${className ?? ''} sq`}><Cards size={22} weight="fill" aria-hidden />요청 카드 둘러보기</Link>
  ) : (
    <Link to="/session/demo" className={`${css.cta} ${className ?? ''} sq`} viewTransition><Play size={22} weight="fill" aria-hidden />오늘 연습 5분 시작</Link>
  );
}

function FirstSession({ band }: { band: Band }) {
  if (band === 0) {
    const tools = [
      { icon: <Cards size={22} aria-hidden />, t: '요청 카드', d: '상대에게 바로 보여 주는 큰 글자', to: '/cards' },
      { icon: <Handshake size={22} aria-hidden />, t: '함께', d: '‘나와 대화하는 법’ 카드 보내기', to: '/cards' },
      { icon: <ChatCircleText size={22} aria-hidden />, t: '대화 준비', d: '병원·은행에서 오갈 말 미리 보기', to: '/practice' },
    ];
    return (
      <section className={`${css.first} sq`} aria-labelledby="first-title">
        <h2 id="first-title">먼저 열어 볼 것</h2>
        <ul className={css.tools}>
          {tools.map((x) => (
            <li key={x.t}>
              <Link to={x.to}><span className={css.toolIcon}>{x.icon}</span><span><b>{x.t}</b><small>{x.d}</small></span><CaretRight size={18} aria-hidden /></Link>
            </li>
          ))}
        </ul>
        <PrimaryCta band={0} className={css.inCard} />
        <Link to="/session/demo" className={css.alt}>듣기 연습도 5분 해 볼게요</Link>
      </section>
    );
  }
  const f = FIRST[band];
  return (
    <section className={`${css.first} sq`} aria-labelledby="first-title">
      <div className={css.firstHead}>
        <h2 id="first-title">첫 연습 미리 보기</h2>
        <span className={`${css.min} mono`}>5분</span>
      </div>
      <AnimatePresence mode="wait" initial={false}>
        <motion.div key={band} className={css.firstBody} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4, transition: { duration: 0.16 } }} transition={{ duration: 0.28, ease: EASE }}>
          <p className={css.firstTitle}>{f.title}</p>
          <p className={css.firstDetail}>{f.detail}</p>
          <FrequencyStrip focus={f.focus} />
        </motion.div>
      </AnimatePresence>
      <div className={css.plan}>
        <div className={css.planBar} aria-hidden>
          {PLAN.flatMap((p) => Array.from({ length: p.n }, (_, i) => <i key={`${p.k}${i}`} data-k={p.k} data-first={i === 0 || undefined} />))}
        </div>
        <ol className={css.planLegend} aria-label="첫 연습 구성, 30초 단위">
          {PLAN.map((p) => <li key={p.k} data-k={p.k}><i aria-hidden />{p.label} <span className="mono">{p.n * 30 >= 60 ? `${(p.n * 30) / 60}분` : `${p.n * 30}초`}</span></li>)}
        </ol>
      </div>
      <PrimaryCta band={band} className={css.inCard} />
    </section>
  );
}

function Basis() {
  const p = useProfile((s) => s);
  const d = useCheck((s) => s);
  const c = p.check;
  const stream = isStreamRoute(c.route ?? null);
  const noticed = d.ling ? LING.filter((s) => (d.ling![s] ?? 0) > 0) : [];
  const skipped = (why: string) => <span className={css.skipped}>{why}</span>;
  const rows: { k: string; v: ReactNode }[] = [
    { k: '평소 듣기', v: p.selfRating ? <>{HEARING[p.selfRating].where} <small>{HEARING[p.selfRating].how}</small></> : skipped('답하지 않음') },
    { k: '알아차리기', v: c.detected === null ? skipped('하지 않음') : <><span className="mono">{c.detected}/6</span> <small>{noticed.join(' · ') || '없음'}</small></> },
    { k: '두 소리 구별', v: c.discrimination === null ? skipped(d.stopped === 'detect' ? '건너뜀 · 알아차리기부터' : '하지 않음') : <span className="mono">{Math.round(c.discrimination * 12)}/12쌍</span> },
    { k: '낱말 고르기', v: c.words === null ? skipped('하지 않음') : <span className="mono">{Math.round(c.words * 10)}/10</span> },
    {
      k: '소음 속 숫자',
      v: c.dinSrt === null
        ? skipped(d.stopped === 'words' ? '건너뜀 · 조용한 곳부터' : '하지 않음')
        : <><span className="mono">상대 SRT {c.dinSrt > 0 ? '+' : c.dinSrt < 0 ? '−' : ''}{Math.abs(c.dinSrt)} dB</span>{stream && <em className={css.ref}>참고용</em>}<small>{srtSentence(c.dinSrt)}</small></>,
    },
  ];
  return (
    <section className={css.basis} aria-labelledby="basis-title">
      <h2 id="basis-title">시작점을 정한 근거</h2>
      <dl>
        {rows.map((r) => <div key={r.k}><dt>{r.k}</dt><dd>{r.v}</dd></div>)}
      </dl>
      {d.ling && <LingStrip hits={d.ling} />}
      <p className={css.foot}>
        자기 평가와 체크가 다르면 낮은 쪽에서 시작해요. 쉬운 성공으로 시작하는 편이 오래 가요.
        {stream && ' 기기로 바로 연결해서 들은 소음 속 숫자는 기기의 잡음 줄이기 때문에 시작점에 쓰지 않았어요.'}
      </p>
      <Link to="/check/0" className={css.recheck}>
        <ArrowCounterClockwise size={18} weight="bold" aria-hidden />
        {c.doneAt ? '소리 체크 다시 하기' : '소리 체크 하기 · 6~8분'}
      </Link>
    </section>
  );
}

export function Start() {
  const reduce = useReducedMotion();
  const desk = useMedia('(min-width: 1180px)');
  const p = useProfile((s) => s);
  const band: Band = p.band ?? estimateBand(p);
  const audiogram = betterEar(p.audiogram);
  const [dokaState, setDokaState] = useState<'cheer' | 'idle'>('cheer');

  useEffect(() => {
    profileStore.set((s) => ({ onboarded: true, band: s.band ?? estimateBand(s) }));
    const t = window.setTimeout(() => setDokaState('idle'), 900);
    return () => window.clearTimeout(t);
  }, []);

  const move = (d: -1 | 1) => profileStore.set((s) => ({ band: Math.max(0, Math.min(4, (s.band ?? band) + d)) as Band }));
  const focus = band === 0 ? [] : FIRST[band].focus;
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

      <main className={css.desk}>
        <div className={css.colResult}>
          <motion.section className={css.result} aria-labelledby="start-title" {...enter(0)}>
            <Doka state={dokaState} size={72} />
            <h1 id="start-title" className={css.title}><em>‘{BAND_NAME[band]}’</em>부터<br />시작해요</h1>
            <AnimatePresence mode="wait" initial={false}>
              <motion.p key={band} className={css.plain} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, transition: { duration: 0.12 } }} transition={{ duration: 0.24 }}>
                {PLAIN[band]}
              </motion.p>
            </AnimatePresence>
          </motion.section>

          <motion.section className={css.adjust} aria-labelledby="adjust-title" {...enter(1)}>
            <h2 id="adjust-title" className="visually-hidden">시작점 조절</h2>
            <BandRuler band={band} />
            <div className={css.adjButtons}>
              <button type="button" onClick={() => move(-1)} disabled={band === 0}><b>너무 어려워요</b><small>한 칸 쉽게 시작</small></button>
              <button type="button" onClick={() => move(1)} disabled={band === 4}><b>너무 쉬워요</b><small>한 칸 어렵게 시작</small></button>
            </div>
            <p className={css.auto}>시작점은 연습하면서 저절로 계속 맞춰져요. 맞힌 비율을 보고 앱이 한 칸씩 옮겨요.</p>
          </motion.section>

          {!desk && (
            <motion.div className={css.firstWrap} {...enter(2)}>
              <FirstSession band={band} />
            </motion.div>
          )}
        </div>

        <motion.section className={`${css.map} sq`} aria-labelledby="map-title" {...enter(1)}>
          <div className={css.mapHead}>
            <h2 id="map-title">내 소리 지도</h2>
            <span className={css.mapSub}>첫 모습</span>
          </div>
          <SoundMap mastery={{}} audiogram={audiogram} focus={focus} reveal caption={false} />
          <div className={css.mapLegend}>
            <span><i data-k="new" />아직 연습 전</span>
            {focus.length > 0 && <span><i data-k="focus" />첫 연습에서 다룰 소리</span>}
            {audiogram && <span><i data-k="hatch" />들리기 어려울 수 있는 영역</span>}
          </div>
          <p className={css.mapNote}>연습할 때마다 점이 색으로 채워져요. 지금 비어 있는 건 아직 기록이 없어서예요.</p>
        </motion.section>

        <motion.div className={css.colSide} {...enter(3)}>
          {/* on a desk the first session sits at the top of the right column, so its button is above the fold */}
          {desk && <FirstSession band={band} />}
          <Basis />
        </motion.div>
      </main>
      <footer className={css.dock}><PrimaryCta band={band} /></footer>
    </div>
  );
}
