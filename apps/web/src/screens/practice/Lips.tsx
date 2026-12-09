import { lazy, Suspense, useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { AnimatePresence, m as motion } from 'motion/react';
import { ArrowClockwise, CaretLeft, CaretRight, Check, Pause, Play } from '@phosphor-icons/react';
import { emptyParams, evaluate, syllableAt, type Track } from '@liplab/avatar-motion';
import { LIP_LESSONS, type LipLesson } from '../../data/curriculum';
import { LIP_CONTENT, type LessonId } from '../../lips/content';
import { buildLipDeck } from '../../lips/deck';
import { posture, type MouthParams } from '../../lips/geometry';
import { looksSame } from '../../lips/visemes';
import { lipsActions, lipsProgress, STATE_LABEL, useLipsPlayed, type LessonProgress, type LessonState } from '../../state/lips';
import { usePractice } from '../../state/practice';
import { MouthFront, type FaceHandle } from '../../components/lips/Face';
import { hasWebGL } from '../../components/lips/Face3D';
import { useLipClock } from '../../components/lips/Stage';
import { useClockTracks, type Speed } from '../../components/lips/Transport';
import type { LipClock } from '../../components/lips/clock';
import { stillParams } from '../../components/lips/tracks';
import { Button } from '../../components/ui/Button';
import { Segmented } from '../../components/ui/Segmented';
import { EASE_OUT, enter, useCalm } from '../../components/ui/useCalm';
import { MouthPhoto } from '../../components/practice/MouthPhoto';
import { SubHead } from '../../components/practice/SubHead';
import sub from '../../components/practice/sub.module.css';
import css from './Lips.module.css';

export { LipsPractice } from './LipsPractice';

/** 검수 전 표시는 맨 아래 각주 한 줄로만(결정 0017 §6) */
const FOOTNOTE = '입모양 수업은 미리보기예요. 언어재활사 검수 전이에요.';

/** the lesson's face in the list: its most telling sound (a mouth photo when there is one, else the letter, big) */
const FACE: Record<LessonId, string> = { closed: 'ㅁ', round: 'ㅜ', spread: 'ㅣ', open: 'ㅏ', teeth: 'ㅅ', hidden: 'ㄱ' };

const SPEED_OPTIONS = [
  { value: 1 as Speed, label: '보통' },
  { value: 0.5 as Speed, label: '천천히' },
];

function useLessonProgress() {
  const sessions = usePractice((s) => s.sessions);
  const played = useLipsPlayed();
  return useMemo(() => lipsProgress(sessions, played), [sessions, played]);
}

function StateText({ state }: { state: LessonState }) {
  return (
    <span className={css.state} data-state={state}>
      {state === 'familiar' && <Check size={14} weight="bold" aria-hidden />}
      {STATE_LABEL[state]}
    </span>
  );
}

/**
 * 하나 고르기 칩(글자·낱말·짝). 고른 칩 뒤의 보라 면이 미끄러져 옮겨 가고(줄인 모션이면 바로), 화살표 키로 옮긴다.
 * 휴대폰에서 넘치면 한 줄 가로 스크롤.
 */
function Chips<T extends string>({ label, options, value, onChange, big = false }: { label: string; options: { value: T; label: string; aria?: string }[]; value: T; onChange: (v: T) => void; big?: boolean }) {
  const calm = useCalm();
  const group = useRef<HTMLDivElement>(null);
  const id = `chip${useId()}`;
  const idx = options.findIndex((o) => o.value === value);
  const onKey = (e: KeyboardEvent) => {
    const d = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
    if (!d) return;
    e.preventDefault();
    const next = options[(idx + d + options.length) % options.length]!;
    onChange(next.value);
    group.current?.querySelector<HTMLButtonElement>(`[data-v="${next.value}"]`)?.focus();
  };
  return (
    <div ref={group} className={css.chips} data-big={big || undefined} role="radiogroup" aria-label={label} onKeyDown={onKey}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={on}
            aria-label={o.aria}
            tabIndex={on ? 0 : -1}
            data-v={o.value}
            className={css.chip}
            onClick={() => onChange(o.value)}
          >
            {on && <motion.span layoutId={id} className={css.chipOn} transition={calm ? { duration: 0 } : { type: 'spring', stiffness: 520, damping: 40 }} />}
            <span className={css.chipText}>{o.label}</span>
          </button>
        );
      })}
    </div>
  );
}

/**
 * 움직이는 입 한 자리: 입술만(얼굴 선 없이) 엔진 트랙대로 매 프레임 다시 그린다. 실사 3D 얼굴이 오면 이 칸에 그대로 들어간다.
 * 칸은 입 사진과 같은 비율(16:10)의 옅은 면이다.
 */
/**
 * 실사 3D 얼굴(메타휴먼, 결정 0014). 두상 파일이 개발 서버에만 있어서 개발·데모 빌드에서만 불린다.
 * 정식 빌드에서는 import.meta.env.DEV가 false라 three.js와 함께 번들에서 빠지고 선화가 그대로 나온다.
 */
const Head3DMover = import.meta.env.DEV ? lazy(() => import('../../components/lips/Head3DMover')) : null;
/** 자동 시험(e2e)은 배포와 같은 선화를 본다. 화면 확인용으로 켤 때만 localStorage 'liplab.dev3d'='1'. */
const want3d = () => {
  try {
    return !navigator.webdriver || localStorage.getItem('liplab.dev3d') === '1';
  } catch {
    return false;
  }
};

function Mover({ clock, track, label, onTap, size = 'lg' }: { clock: LipClock; track: Track; label: string; onTap?: () => void; size?: 'lg' | 'md' }) {
  const handle = useRef<FaceHandle>(null);
  // 3D 얼굴이 준비될 때까지는 선화를 보이고, 준비되면 그 위로 얼굴이 나타난다. 실패하면 선화가 남는다.
  const [three, setThree] = useState<'off' | 'loading' | 'ready'>(() => (Head3DMover && want3d() && hasWebGL() ? 'loading' : 'off'));
  const root = useRef<HTMLDivElement>(null);
  const initial = useMemo(() => evaluate(track, Math.min(clock.t, track.duration)), [track, clock]);
  useEffect(() => {
    const out = emptyParams();
    const off = clock.subscribe((t) => {
      evaluate(track, Math.min(t, track.duration), out);
      handle.current?.draw(out);
    });
    const unobserve = root.current ? clock.observe(root.current) : () => undefined;
    return () => {
      off();
      unobserve();
    };
  }, [clock, track]);
  return (
    <div
      ref={root}
      className={css.mover}
      data-size={size}
      data-tap={onTap ? '' : undefined}
      data-three={three === 'ready' || undefined}
      onClick={onTap}
      role={three === 'ready' ? 'img' : undefined}
      aria-label={three === 'ready' ? label : undefined}
    >
      {three !== 'ready' && <MouthFront params={initial} handle={handle} crop="icon" label={label} />}
      {Head3DMover && three !== 'off' && (
        <Suspense fallback={null}>
          <Head3DMover clock={clock} track={track} onState={(s) => setThree(s === 'ready' ? 'ready' : 'off')} />
        </Suspense>
      )}
    </div>
  );
}

/** 말하는 낱말: 지금 소리 나는 음절에 밑줄(매 프레임 React 렌더 없이) */
function Spoken({ clock, track }: { clock: LipClock; track: Track }) {
  const syl = useRef<(HTMLSpanElement | null)[]>([]);
  useEffect(() => {
    let last = -9;
    return clock.subscribe((t) => {
      const tt = Math.min(t, track.duration);
      const k = syllableAt(track, tt);
      const during = k >= 0 || (tt > track.speech[0] && tt < track.speech[1]);
      const key = during ? k : -2;
      if (key === last) return;
      last = key;
      syl.current.forEach((el, i) => el?.setAttribute('data-s', !during ? 'rest' : i === k ? 'now' : i < k ? 'done' : 'next'));
    });
  }, [clock, track]);
  return (
    <span className={css.spoken} lang="ko">
      {track.syllables.map((y, i) => (
        <span key={i} ref={(el) => { syl.current[i] = el; }} data-s="rest">{y.text}</span>
      ))}
    </span>
  );
}

function PlayButton({ clock, playing, onPlay, label = '보기' }: { clock: LipClock; playing: boolean; onPlay?: () => void; label?: string }) {
  const atEnd = !playing && clock.t >= clock.duration - 1e-3;
  return (
    <Button
      variant="secondary"
      size="md"
      className={css.play}
      icon={playing ? <Pause size={20} weight="fill" aria-hidden /> : atEnd ? <ArrowClockwise size={20} weight="bold" aria-hidden /> : <Play size={20} weight="fill" aria-hidden />}
      onClick={() => {
        if (!playing) onPlay?.();
        clock.toggle();
      }}
    >
      {playing ? '멈추기' : atEnd ? '다시 보기' : label}
    </Button>
  );
}

/* ── 수업 목록 ─────────────────────────────────────────── */

/** The six lessons: the mouth photo (or the letter), the name, its letters, where it stands. Rows on a phone, tiles when wide. */
function LessonList({ progress }: { progress: Record<LessonId, LessonProgress> }) {
  return (
    <ol className={css.lessons} aria-label="입모양 수업 6개">
      {LIP_LESSONS.map((l) => {
        const state = progress[l.id as LessonId]?.state ?? 'new';
        return (
          <li key={l.id}>
            <Link to={`/practice/lips/${l.id}`} className={css.lesson} viewTransition>
              <MouthPhoto jamo={FACE[l.id as LessonId]} size="md" chip={false} className={css.lessonPic} />
              <span className={css.lessonText}>
                <b>{l.title}</b>
                <small><span className="visually-hidden">글자 </span>{l.jamo.join(' ')}</small>
                <span className={css.lessonSummary}>{l.summary}</span>
              </span>
              <StateText state={state} />
              <CaretRight size={16} weight="bold" aria-hidden className={css.chev} />
            </Link>
          </li>
        );
      })}
    </ol>
  );
}

/* ── 수업 하나 ─────────────────────────────────────────── */

/** 실사 입 사진 한 장과 글자 칩 한 줄: 칩을 고르면 사진이 바뀌고(겹쳐 사라지며), 그 글자에서 볼 것을 한 줄로 */
function Look({ l }: { l: LipLesson }) {
  const calm = useCalm();
  const [j, setJ] = useState(l.jamo[0]!);
  const glide = l.glide?.[j];
  return (
    <section className={css.look} aria-labelledby="look-h">
      <h2 id="look-h" className="visually-hidden">글자마다 입모양</h2>
      <figure className={css.hero}>
        <div className={css.heroPic}>
          <AnimatePresence initial={false}>
            <motion.div
              key={j}
              className={css.heroLayer}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: calm ? 0.12 : 0.32, ease: EASE_OUT }}
            >
              <MouthPhoto jamo={j} size="xl" chip={false} />
            </motion.div>
          </AnimatePresence>
        </div>
        <figcaption className={css.heroCap} aria-live="polite">
          <b className={css.heroJamo}>{j}</b>
          <span>
            {glide && <span className={css.glide}>{glide[0]}에서 {glide[1]}로. </span>}
            {l.notes[j]}
          </span>
        </figcaption>
      </figure>
      <Chips label="볼 글자" big options={l.jamo.map((x) => ({ value: x, label: x }))} value={j} onChange={setJ} />
    </section>
  );
}

/** 움직이는 입: 낱말 칩 한 줄, 입 칸, 낱말, 보기·빠르기. 앞모습 입술만(선화 얼굴 없음). */
function Speaker({ l, word, setWord, cue }: { l: LipLesson; word: string; setWord: (w: string) => void; cue: number }) {
  const calm = useCalm();
  const content = LIP_CONTENT[l.id]!;
  const { clock, playing } = useLipClock('viewer');
  const [speed, setSpeed] = useState<Speed>(calm ? 0.5 : 1);
  const [track] = useClockTracks(clock, [word], speed);
  const words = useMemo(() => [...new Set([...content.words, word])], [content, word]);
  const played = () => lipsActions.played(l.id);
  const [ask, setAsk] = useState(0);
  // a word picked here, or a "움직임 보기" from the shapes screen, plays from the start (after the clock has the track)
  useEffect(() => {
    if (ask + cue > 0) clock.restart();
  }, [ask, cue, clock]);
  return (
    <section className={sub.section} aria-labelledby="viewer-h" id="viewer">
      <div className={sub.secHead}>
        <h2 id="viewer-h">말하는 입</h2>
        <span>소리 없이 입만 움직여요</span>
      </div>
      <Chips
        label="볼 낱말"
        options={words.map((w) => ({ value: w, label: w }))}
        value={word}
        onChange={(w) => {
          setWord(w);
          played();
          setAsk((n) => n + 1);
        }}
      />
      <figure className={css.stage}>
        <Mover
          clock={clock}
          track={track!}
          label={`‘${word}’를 말하는 입`}
          onTap={() => {
            if (!clock.playing) played();
            clock.toggle();
          }}
        />
        <figcaption className={css.stageCap}>
          <Spoken clock={clock} track={track!} />
        </figcaption>
      </figure>
      <div className={css.controls}>
        <PlayButton clock={clock} playing={playing} onPlay={played} />
        <Segmented label="빠르기" value={speed} options={SPEED_OPTIONS} onChange={setSpeed} />
      </div>
    </section>
  );
}

/** 화면의 주 버튼 하나: 입만 보고 고르는 연습. 휴대폰은 탭 바 위에 붙는다. */
function PracticeCta({ l }: { l: LipLesson }) {
  const n = useMemo(() => buildLipDeck(l.id as LessonId, 1).length, [l.id]);
  return (
    <div className={`${sub.ctaBar} ${css.ctaSlot}`}>
      <Link to={`/practice/lips/${l.id}/practice`} className={sub.cta} viewTransition>
        <span>입만 보고 골라 보기 <span className="num">{n}</span>문제</span>
        <CaretRight size={20} weight="bold" aria-hidden />
      </Link>
    </div>
  );
}

/** 지금까지의 연습을 결과 문장 한 줄로(연습한 적이 있을 때만) */
function Progress({ p }: { p: LessonProgress | undefined }) {
  if (!p || p.state === 'new' || p.state === 'seen') return null;
  const v = p.visual;
  return (
    <p className={css.progress}>
      <StateText state={p.state} />
      <span>
        {v.n > 0 ? <>입만 보고 <span className="num">{v.n}</span>문제 중 <span className="num">{v.k}</span>개 맞혔어요. </> : null}
        연습 <span className="num">{p.sessions}</span>번 했어요.
      </span>
    </p>
  );
}

function LessonPager({ l }: { l: LipLesson }) {
  const i = LIP_LESSONS.findIndex((x) => x.id === l.id);
  const prev = LIP_LESSONS[i - 1];
  const next = LIP_LESSONS[i + 1];
  return (
    <nav className={sub.pager} aria-label="다른 입모양 수업">
      {prev && <Link to={`/practice/lips/${prev.id}`} viewTransition><CaretLeft size={16} weight="bold" aria-hidden />{prev.title}</Link>}
      {next && <Link to={`/practice/lips/${next.id}`} viewTransition>{next.title}<CaretRight size={16} weight="bold" aria-hidden /></Link>}
    </nav>
  );
}

export function Lips() {
  const { lesson: id } = useParams();
  const calm = useCalm();
  const progress = useLessonProgress();
  const l = LIP_LESSONS.find((x) => x.id === id);

  if (!l) {
    return (
      <div className={sub.page}>
        <div className={sub.inner}>
          <SubHead back={{ to: '/practice', label: '연습' }} title="입모양 수업" lead="듣기의 힌트로 쓰는 ‘보는 법’ 6가지예요. 입모양에는 늘 글자를 함께 보여 줘요." />
          <motion.div className={css.index} {...enter(1, calm)}>
            <LessonList progress={progress} />
            <p className={sub.note}>입모양만으로 구별되지 않는 소리도 있어요. 마지막 수업 ‘안 보이는 소리’에서 그 한계를 솔직하게 다뤄요.</p>
          </motion.div>
          <p className={sub.footnote}>{FOOTNOTE}</p>
        </div>
      </div>
    );
  }
  return <Lesson key={l.id} l={l} progress={progress} />;
}

function Lesson({ l, progress }: { l: LipLesson; progress: Record<LessonId, LessonProgress> }) {
  const calm = useCalm();
  const content = LIP_CONTENT[l.id]!;
  // ?w=낱말 opens the viewer on any short Hangul word and plays it (from the shapes screen, cards and records)
  const [params] = useSearchParams();
  const asked = params.get('w');
  const wanted = asked && /^[가-힣]{1,8}$/.test(asked) ? asked : null;
  const [word, setWord] = useState(wanted ?? content.words[0]!);
  const [cue, setCue] = useState(0);
  const viewer = useRef<HTMLDivElement>(null);
  // only on arrival: a word asked for from another screen is shown moving right away
  const arrived = useRef(wanted);
  useEffect(() => {
    if (!arrived.current) return;
    arrived.current = null;
    viewer.current?.scrollIntoView({ behavior: calm ? 'auto' : 'smooth', block: 'start' });
    setCue((n) => n + 1);
    lipsActions.played(l.id);
  }, [calm, l.id]);
  return (
    <div className={sub.page}>
      <div className={`${sub.inner} ${css.one}`}>
        <SubHead back={{ to: '/practice/lips', label: '입모양 수업' }} title={l.title} lead={l.summary} />
        <div className={`${sub.stack} ${css.col}`}>
          <motion.div className={css.lookWrap} {...enter(1, calm)}>
            <Look l={l} />
            {l.limit && <p className={css.limit}>{l.limit}</p>}
            <Progress p={progress[l.id as LessonId]} />
          </motion.div>
          <PracticeCta l={l} />
          <motion.div ref={viewer} className={css.anchor} {...enter(2, calm)}>
            <Speaker l={l} word={word} setWord={setWord} cue={cue} />
          </motion.div>
          <motion.ul className={sub.list} {...enter(3, calm)} aria-label="더 보기">
            <li>
              <Link to={`/practice/lips/${l.id}/shapes`} className={sub.row} viewTransition>
                <span className={css.rowPics} aria-hidden>
                  {l.jamo.slice(0, 3).map((x) => <MouthPhoto key={x} jamo={x} size="sm" chip={false} className={css.rowPic} />)}
                </span>
                <span className={sub.rowText}>
                  <b>모양 하나씩 보기</b>
                  <small>가장 잘 보이는 순간의 입과, 비슷한 소리 나란히 비교</small>
                </span>
                <CaretRight className={sub.chev} weight="bold" aria-hidden />
              </Link>
            </li>
          </motion.ul>
          <div className={css.tail}>
            <LessonPager l={l} />
            <p className={sub.footnote}>{FOOTNOTE}</p>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ── 모양 하나씩 (하위 화면) ──────────────────────────── */

const OPEN = [['거의 닫고', '거의 닫아요'], ['조금 벌리고', '조금 벌려요'], ['반쯤 벌리고', '반쯤 벌려요'], ['크게 벌리고', '크게 벌려요'], ['가장 크게 벌리고', '가장 크게 벌려요']] as const;
const step5 = (v: number) => Math.max(1, Math.min(5, Math.round(v * 4) + 1));

/** 엔진이 잰 입 자세(벌림·둥글기·내밀기·옆으로 다섯 단계)를 축 이름 없이 한 문장으로 */
export function postureLine(p: MouthParams): string {
  const m = posture(p);
  const parts: (readonly [string, string])[] = [OPEN[step5(m.open) - 1]!];
  const round = step5(m.round);
  const out = step5(m.protrude);
  const wide = step5(m.spread);
  if (round >= 4) parts.push(['동그랗게 모으고', '동그랗게 모아요']);
  else if (round === 3) parts.push(['조금 둥글게 하고', '조금 둥글게 해요']);
  if (out >= 4) parts.push(['앞으로 내밀고', '앞으로 내밀어요']);
  else if (out === 3) parts.push(['살짝 내밀고', '살짝 내밀어요']);
  if (wide >= 4) parts.push(['옆으로 당기고', '옆으로 당겨요']);
  else if (wide === 3 && round < 3) parts.push(['살짝 옆으로 펴고', '살짝 옆으로 펴요']);
  return parts.map((x, i) => (i === parts.length - 1 ? x[1] : x[0])).join(' ') + '.';
}

function Stills({ l }: { l: LipLesson }) {
  const content = LIP_CONTENT[l.id]!;
  const shapes = useMemo(
    () => l.jamo.map((j) => {
      const s = content.still[j]!;
      return { j, word: s.word, line: postureLine(stillParams(s.word, s.jamo)) };
    }),
    [l, content],
  );
  return (
    <section className={sub.section} aria-labelledby="stills-h">
      <div className={sub.secHead}>
        <h2 id="stills-h">한 모양씩</h2>
        <span>가장 잘 보이는 순간의 입</span>
      </div>
      <ul className={css.stills}>
        {shapes.map(({ j, word, line }) => {
          const glide = l.glide?.[j];
          return (
            <li key={j} className={css.still} aria-labelledby={`still-${j}`}>
              <MouthPhoto jamo={j} size="md" chip={false} className={css.stillPic} />
              <div className={css.stillBody}>
                <h3 id={`still-${j}`} className={css.stillHead}>
                  <b className={css.big}>{j}</b>
                  <span className={css.ex}>{word}</span>
                  {glide && <span className={css.glide}>{glide[0]}에서 {glide[1]}로</span>}
                </h3>
                <p className={css.stillNote}>{l.notes[j]}</p>
                <p className={css.stillLine}>{line}</p>
                <Link to={`/practice/lips/${l.id}?w=${encodeURIComponent(word)}`} className={`${sub.quietBtn} ${css.stillPlay}`} viewTransition>
                  <Play size={16} weight="fill" aria-hidden />‘{word}’ 움직임 보기
                </Link>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** Two mouths on one clock, slowed: what differs, and what does not. */
function Compare({ l }: { l: LipLesson }) {
  const pairs = LIP_CONTENT[l.id]!.pairs;
  const same = LIP_CONTENT[l.id]!.same;
  const [k, setK] = useState(0);
  const pair = pairs[Math.min(k, pairs.length - 1)]!;
  const { clock, playing } = useLipClock('compare');
  const [speed, setSpeed] = useState<Speed>(0.5);
  const [ta, tb] = useClockTracks(clock, [pair.a, pair.b], speed);
  const [ask, setAsk] = useState(0);
  useEffect(() => {
    if (ask > 0) clock.restart();
  }, [ask, clock]);
  const alike = looksSame(pair.a, pair.b);
  // 옆모습 그림은 걷었으니(선화 얼굴 없음) 옆모습을 가리키는 문장은 보여 주지 않는다
  const note = pair.note.split(/(?<=\.)\s+/).filter((x) => !x.includes('옆모습')).join(' ');
  return (
    <section className={sub.section} aria-labelledby="compare-h">
      <div className={sub.secHead}>
        <h2 id="compare-h">나란히 비교</h2>
        <span>두 입이 같은 때에 말해요</span>
      </div>
      <Chips
        label="비교할 짝"
        options={pairs.map((p, i) => ({ value: String(i), label: `${p.a}, ${p.b}`, aria: `${p.a}와 ${p.b}` }))}
        value={String(k)}
        onChange={(v) => {
          setK(Number(v));
          lipsActions.played(l.id);
          setAsk((n) => n + 1);
        }}
      />
      <div className={css.pair}>
        {([[ta!, pair.a], [tb!, pair.b]] as const).map(([t, w]) => (
          <figure key={w} className={css.stage} data-size="md">
            <Mover clock={clock} track={t} label={`‘${w}’를 말하는 입`} size="md" />
            <figcaption className={css.stageCap}><Spoken clock={clock} track={t} /></figcaption>
          </figure>
        ))}
      </div>
      <p className={css.verdict} data-same={alike || undefined}>
        <b>{alike ? '입으로는 거의 같아요.' : '입으로 달라요.'}</b> {note}
        {alike && same && <> {same}</>}
      </p>
      <div className={css.controls}>
        <PlayButton clock={clock} playing={playing} onPlay={() => lipsActions.played(l.id)} label="같이 보기" />
        <Segmented label="빠르기" value={speed} options={SPEED_OPTIONS} onChange={setSpeed} />
      </div>
    </section>
  );
}

export function LipShapes() {
  const { lesson: id } = useParams();
  const calm = useCalm();
  const l = LIP_LESSONS.find((x) => x.id === id);
  if (!l) return <Lips />;
  return (
    <div className={sub.page}>
      <div className={`${sub.inner} ${css.one}`}>
        <SubHead back={{ to: `/practice/lips/${l.id}`, label: l.title }} title="모양 하나씩 보기" lead="글자마다 가장 잘 보이는 순간의 입과, 비슷한 소리를 나란히 봐요." />
        <div className={sub.stack}>
          <motion.div {...enter(1, calm)}><Stills l={l} /></motion.div>
          <motion.div {...enter(2, calm)}><Compare l={l} /></motion.div>
          <div className={css.shapesCta}>
            <Link to={`/practice/lips/${l.id}/practice`} className={sub.cta} viewTransition>
              입만 보고 골라 보기
              <CaretRight size={20} weight="bold" aria-hidden />
            </Link>
          </div>
          <p className={sub.footnote}>{FOOTNOTE}</p>
        </div>
      </div>
    </div>
  );
}
