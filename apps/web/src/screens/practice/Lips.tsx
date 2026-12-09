import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { Link, Navigate, useParams, useSearchParams } from 'react-router';
import { m as motion } from 'motion/react';
import { ArrowClockwise, CaretLeft, CaretRight, Check, Pause, Play } from '@phosphor-icons/react';
import { syllableAt, type Track } from '@liplab/avatar-motion';
import { LIP_LESSONS, type LipLesson } from '../../data/curriculum';
import { LIP_CONTENT, type LessonId } from '../../lips/content';
import { buildLipDeck } from '../../lips/deck';
import { looksSame } from '../../lips/visemes';
import { lipsActions, lipsProgress, STATE_LABEL, useLipsPlayed, type LessonProgress, type LessonState } from '../../state/lips';
import { usePractice } from '../../state/practice';
import { useLipClock } from '../../components/lips/Stage';
import { Mover } from '../../components/lips/Mover';
import { useClockTracks, type Speed } from '../../components/lips/Transport';
import type { LipClock } from '../../components/lips/clock';
import { momentOf, syllableMoment } from '../../components/lips/tracks';
import { Segmented } from '../../components/ui/Segmented';
import { enter, useCalm } from '../../components/ui/useCalm';
import { SubHead } from '../../components/practice/SubHead';
import sub from '../../components/practice/sub.module.css';
import { SEE_OPTIONS, SoundTag, canHear, unlockSound, useClipAudio, useLipClip, type See } from './lipSound';
import css from './Lips.module.css';

export { LipsPractice } from './LipsPractice';

/** 검수 전 표시: 맨 아래 한 줄(결정 0017 §6). 결정 0020에 따라 15px, ink-2 */
const FOOTNOTE = '언어재활사 검수 전 미리보기예요.';

/** 빠르기는 앱 어디서나 '천천히 | 보통' 순서(전문가 채점: 화면마다 순서가 거꾸로였다) */
const SPEED_OPTIONS = [
  { value: 0.5 as Speed, label: '천천히' },
  { value: 1 as Speed, label: '보통' },
];

/* ── 한글 나누기: 낱말 속에서 이 수업의 글자 찾기 ─────────────── */
const CHO = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';
const JUNG = 'ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ';
const JONG = ['', 'ㄱ', 'ㄲ', 'ㄳ', 'ㄴ', 'ㄵ', 'ㄶ', 'ㄷ', 'ㄹ', 'ㄺ', 'ㄻ', 'ㄼ', 'ㄽ', 'ㄾ', 'ㄿ', 'ㅀ', 'ㅁ', 'ㅂ', 'ㅄ', 'ㅅ', 'ㅆ', 'ㅇ', 'ㅈ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ'];

/** 낱말에 처음 나오는 이 수업의 글자(낱말을 볼 때 설명 줄이 그 글자를 말한다) */
function firstJamo(word: string, jamo: string[]): string | null {
  for (const ch of word) {
    const c = ch.charCodeAt(0) - 0xac00;
    if (c < 0 || c > 11171) continue;
    const parts = [CHO[Math.floor(c / 588)], JUNG[Math.floor((c % 588) / 28)], JONG[c % 28]];
    const hit = parts.find((p) => p && jamo.includes(p));
    if (hit) return hit;
  }
  return null;
}
const isVowel = (j: string) => j >= 'ㅏ' && j <= 'ㅣ';

function useLessonProgress() {
  const sessions = usePractice((s) => s.sessions);
  const played = useLipsPlayed();
  return useMemo(() => lipsProgress(sessions, played), [sessions, played]);
}

function StateText({ state }: { state: LessonState }) {
  return (
    <span className={css.state} data-state={state}>
      {state === 'familiar' && <Check size={16} weight="bold" aria-hidden />}
      {STATE_LABEL[state]}
    </span>
  );
}

/**
 * 하나 고르기 칩(글자·낱말·짝). 고른 칩 뒤의 보라 면이 미끄러져 옮겨 가고(줄인 모션이면 바로), 화살표 키로 옮긴다.
 * `pill`을 같이 주면 두 줄(글자·낱말)이 보라 면 하나를 나눠 쓴다: 고른 것이 줄을 건너가면 면도 따라 건너간다.
 * 고른 것이 이 줄에 없으면 아무 칩도 켜지지 않고, 첫 칩이 탭 차례를 받는다.
 */
function Chips<T extends string>({ label, options, value, onChange, big = false, pill }: { label: string; options: { value: T; label: string; aria?: string }[]; value: T | null; onChange: (v: T) => void; big?: boolean; pill?: string }) {
  const calm = useCalm();
  const group = useRef<HTMLDivElement>(null);
  const own = `chip${useId()}`;
  const id = pill ?? own;
  const idx = options.findIndex((o) => o.value === value);
  const onKey = (e: KeyboardEvent) => {
    const d = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
    if (!d) return;
    e.preventDefault();
    const n = options.length;
    const next = options[idx < 0 ? (d > 0 ? 0 : n - 1) : (idx + d + n) % n]!;
    onChange(next.value);
    group.current?.querySelector<HTMLButtonElement>(`[data-v="${next.value}"]`)?.focus();
  };
  return (
    <div ref={group} className={css.chips} data-big={big || undefined} role="radiogroup" aria-label={label} onKeyDown={onKey}>
      {options.map((o, i) => {
        const on = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={on}
            aria-label={o.aria}
            tabIndex={on || (idx < 0 && i === 0) ? 0 : -1}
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

/** 말하는 낱말: 지금 소리 나는 음절이 보라로(매 프레임 React 렌더 없이) */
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

/** 테두리 보기 단추(LipsSay와 같은 모양). 화면의 꽉 찬 보라 단추는 '입만 보고 골라 보기' 하나뿐 */
function PlayButton({ playing, atEnd, onClick, label = '보기' }: { playing: boolean; atEnd: boolean; onClick: () => void; label?: string }) {
  return (
    <button type="button" className={css.play} onClick={onClick}>
      {playing ? <Pause size={20} weight="fill" aria-hidden /> : atEnd ? <ArrowClockwise size={20} weight="bold" aria-hidden /> : <Play size={20} weight="fill" aria-hidden />}
      {playing ? '멈추기' : atEnd ? '다시 보기' : label}
    </button>
  );
}

/* ── 수업 하나 ─────────────────────────────────────────── */

type Pick = { kind: 'jamo' | 'word'; v: string };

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
    <nav className={css.pager} aria-label="다른 입모양 수업">
      {prev && <Link to={`/practice/lips/${prev.id}`} viewTransition><CaretLeft size={18} weight="bold" aria-hidden />{prev.title}</Link>}
      {next && <Link to={`/practice/lips/${next.id}`} data-next viewTransition>{next.title}<CaretRight size={18} weight="bold" aria-hidden /></Link>}
    </nav>
  );
}

export function Lips() {
  const { lesson: id } = useParams();
  const progress = useLessonProgress();
  const l = LIP_LESSONS.find((x) => x.id === id);
  // 수업 목록은 학습 탭의 독화에 있다(결정 0018): 모르는 수업 주소도 그리로
  if (!l) return <Navigate to="/practice?track=lips" replace />;
  return <Lesson key={l.id} l={l} progress={progress} />;
}

/**
 * 수업 하나(결정 0020): 실시간 3D 얼굴 하나가 주인공이다. 글자 칩을 고르면 얼굴이 그 글자가 가장 잘 보이는 순간에 서고,
 * 누르면 그 글자의 예를 한 번 말한 뒤 그 순간으로 돌아온다. 낱말 칩을 고르면 같은 얼굴이 그 낱말을 소리 없이 말한다.
 * PC는 얼굴이 왼쪽에 붙어 다니고, 오른쪽에 설명 한 줄·칩 두 줄·시작 단추(아무 말 입모양과 같은 배치).
 * 두상 캡처 사진·만화 입 그림은 쓰지 않는다(사장님 2026-12-09).
 */
function Lesson({ l, progress }: { l: LipLesson; progress: Record<LessonId, LessonProgress> }) {
  const calm = useCalm();
  const content = LIP_CONTENT[l.id]!;
  // ?w=낱말: 다른 화면(모양 하나씩, 카드, 기록)에서 부른 짧은 한글 낱말을 바로 말한다
  const [params] = useSearchParams();
  const asked = params.get('w');
  const wanted = asked && /^[가-힣]{1,8}$/.test(asked) ? asked : null;
  const [pick, setPick] = useState<Pick>(() => (wanted ? { kind: 'word', v: wanted } : { kind: 'jamo', v: l.jamo[0]! }));
  // 낱말 줄: 글자 칩과 겹치는 한 글자 예(오·우·유)는 빼고 두 글자 이상 낱말만. 다른 화면에서 부른 낱말은 뒤에 붙인다
  const words = useMemo(() => {
    const own = new Set(l.jamo.map((j) => content.still[j]?.word));
    const base = content.words.filter((w) => !own.has(w));
    const list = base.length ? base : content.words;
    return wanted && !list.includes(wanted) ? [...list, wanted] : list;
  }, [l, content, wanted]);

  const { clock, playing } = useLipClock('viewer');
  const [speed, setSpeed] = useState<Speed>(calm ? 0.5 : 1);
  const still = pick.kind === 'jamo' ? content.still[pick.v] : undefined;
  const said = pick.kind === 'jamo' ? (still?.word ?? pick.v) : pick.v;
  // 입만 | 소리와 입: 기계 생성 음성 클립이 있는 낱말만 소리가 난다(인공와우 사용자 검토 2026-12-09)
  const [see, setSeeRaw] = useState<See>('lips');
  const canSee = useMemo(() => [...words, ...l.jamo.map((j) => content.still[j]?.word ?? j)].some(canHear), [words, l, content]);
  const setSee = (v: See) => {
    if (v === 'av') {
      unlockSound();
      setSpeed(1);
    }
    setSeeRaw(v);
  };
  const { clip, want, withSound, trackSpeed } = useLipClip(said, said, see, speed);
  const [track] = useClockTracks(clock, [said], trackSpeed);
  useClipAudio(clock, clip, track, withSound);
  const ready = !want || clip !== undefined;
  // 글자를 볼 때: 멈춰 있으면 늘 그 글자의 순간(처음에도, 한 번 말하고 난 뒤에도)
  const moment = useMemo(() => {
    if (pick.kind !== 'jamo') return null;
    const segs = track!.segments;
    const sym = still?.jamo ?? pick.v;
    const seg = segs.find((x) => x.sym === sym && x.syl >= 0) ?? segs.find((x) => x.role === 'nucleus');
    return seg ? momentOf(seg) : track!.duration / 2;
  }, [track, still, pick]);
  // 길이가 같은 글자끼리 바꾸면 멈춤 순간 값이 같아도 시계는 새 트랙을 0에서 받는다. 그래서 트랙이 바뀔 때도 다시 건다
  useLayoutEffect(() => {
    if (!playing && moment !== null) clock.seek(moment);
  }, [clock, moment, playing, track]);
  // 낱말을 고르면(또는 다른 화면에서 부르면) 처음부터 한 번 말한다(시계가 새 트랙을 받은 뒤)
  const [cue, setCue] = useState(0);
  const said0 = useRef(0);
  useEffect(() => {
    if (cue > said0.current && ready) {
      said0.current = cue;
      clock.restart();
    }
  }, [cue, clock, ready]);
  const viewer = useRef<HTMLElement>(null);
  const arrived = useRef(wanted);
  useEffect(() => {
    if (!arrived.current) return;
    arrived.current = null;
    viewer.current?.scrollIntoView({ behavior: calm ? 'auto' : 'smooth', block: 'start' });
    setCue((n) => n + 1);
    lipsActions.played(l.id);
  }, [calm, l.id]);

  const atEnd = pick.kind === 'word' && !playing && clock.t >= clock.duration - 1e-3;
  const play = () => {
    if (playing) {
      clock.pause();
      return;
    }
    lipsActions.played(l.id);
    if (pick.kind === 'jamo') clock.restart();
    else clock.play();
  };
  const pickJamo = (j: string) => {
    clock.pause();
    setPick({ kind: 'jamo', v: j });
  };
  const pickWord = (w: string) => {
    setPick({ kind: 'word', v: w });
    lipsActions.played(l.id);
    setCue((n) => n + 1);
  };

  const focus = pick.kind === 'jamo' ? pick.v : firstJamo(pick.v, l.jamo);
  const glide = focus ? l.glide?.[focus] : undefined;
  const kind = l.jamo.every(isVowel) ? '모음' : l.jamo.some(isVowel) ? '글자' : '자음';
  const deck = useMemo(() => buildLipDeck(l.id as LessonId, 1).length, [l.id]);
  const pill = `lesson-pick-${l.id}`;

  return (
    <div className={sub.page}>
      <div className={css.inner}>
        <SubHead back={{ to: '/practice?track=lips', label: '독화' }} title={l.title} />
        <div className={css.grid}>
          <motion.section ref={viewer} id="viewer" className={css.stageCol} aria-labelledby="look-h" {...enter(1, calm)}>
            <h2 id="look-h" className="visually-hidden">글자마다 입모양</h2>
            <figure className={css.stage}>
              <div className={css.mover}>
                <Mover
                  clock={clock}
                  track={track!}
                  size="fill"
                  label={pick.kind === 'jamo' ? `‘${pick.v}’ 입모양, 눌러서 ‘${said}’ 말하기` : `‘${said}’를 말하는 입`}
                  onTap={play}
                />
                <SoundTag see={see} clip={clip} speed={speed} />
              </div>
              <figcaption className={css.cap}>
                {pick.kind === 'jamo' && <b className={css.capJamo}>{pick.v}</b>}
                <Spoken clock={clock} track={track!} />
              </figcaption>
            </figure>
            <div className={css.controls}>
              <PlayButton playing={playing} atEnd={atEnd} onClick={play} />
              <Segmented label="빠르기" value={speed} options={SPEED_OPTIONS} onChange={setSpeed} />
              {canSee && <Segmented label="보는 방법" value={see} options={SEE_OPTIONS} onChange={setSee} />}
            </div>
          </motion.section>

          <motion.div className={css.side} {...enter(2, calm)}>
            <p className={css.line} aria-live="polite">
              {focus ? (
                <>
                  <b className={css.lineJamo}>{focus}</b>
                  <span>{glide && <b className={css.glide}>{glide[0]}에서 {glide[1]}로. </b>}{l.notes[focus]}</span>
                </>
              ) : (
                <span>{l.summary}</span>
              )}
            </p>
            <div className={css.picks}>
              <div className={css.pickRow}>
                <span className={css.pickTitle} aria-hidden>{kind}</span>
                <Chips label="볼 글자" big pill={pill} options={l.jamo.map((x) => ({ value: x, label: x }))} value={pick.kind === 'jamo' ? pick.v : null} onChange={pickJamo} />
              </div>
              <div className={css.pickRow}>
                <span className={css.pickTitle} aria-hidden>낱말</span>
                <Chips label="볼 낱말" pill={pill} options={words.map((w) => ({ value: w, label: w }))} value={pick.kind === 'word' ? pick.v : null} onChange={pickWord} />
              </div>
            </div>
            {l.limit && <p className={css.limit}>{l.limit}</p>}
            {/* 휴대폰: 주 단추가 첫 화면 아래에 붙는다(UX 리서처 채점 2026-12-09) */}
            <div className={css.goBar}>
              <Link to={`/practice/lips/${l.id}/practice`} className={css.go} viewTransition>
                <span>입만 보고 골라 보기 <span className="num">{deck}</span>문제</span>
                <CaretRight size={20} weight="bold" aria-hidden />
              </Link>
            </div>
            <Progress p={progress[l.id as LessonId]} />
            {/* 더 보기 타일: 이름 한 줄 + 실제 재료(나란히 견줄 짝, 입으로 같으면 =, 다르면 ≠) */}
            <Link to={`/practice/lips/${l.id}/shapes`} className={css.tile} viewTransition>
              <span className={css.tilePairs} aria-hidden>
                {content.pairs.map((p) => (
                  <span key={`${p.a}${p.b}`}>{p.a}<i>{looksSame(p.a, p.b) ? '=' : '≠'}</i>{p.b}</span>
                ))}
              </span>
              <span className={css.tileName}>
                멈춰서 입모양 견주기<span className="visually-hidden">, 나란히 비교 {content.pairs.length}쌍</span>
                <CaretRight size={20} weight="bold" aria-hidden />
              </span>
            </Link>
            <LessonPager l={l} />
            <p className={css.foot}>{FOOTNOTE}</p>
          </motion.div>
        </div>
      </div>
    </div>
  );
}

/* ── 모양 하나씩 (하위 화면) ──────────────────────────── */

/**
 * 글자 하나의 입모양: 실시간 3D 얼굴이 그 글자가 가장 잘 보이는 순간에 멈춰 있다.
 * 누르면 그 음절을 한 번 말하고 다시 그 순간으로 돌아온다. 캡처 사진은 쓰지 않는다(사장님 2026-12-09).
 */
function JamoFace({ l, jamo }: { l: LipLesson; jamo: string }) {
  const still = LIP_CONTENT[l.id]?.still[jamo];
  const word = still?.word ?? jamo;
  const { clock, playing } = useLipClock('look');
  const [track] = useClockTracks(clock, [word], 1);
  const moment = useMemo(() => {
    const segs = track!.segments;
    const sym = still?.jamo ?? jamo;
    const seg = segs.find((x) => x.sym === sym && x.syl >= 0) ?? segs.find((x) => x.role === 'nucleus');
    return seg ? momentOf(seg) : track!.duration / 2;
  }, [track, still, jamo]);
  useLayoutEffect(() => {
    if (!playing) clock.seek(moment);
  }, [clock, moment, playing]);
  return (
    <div className={css.mover}>
      <Mover
        clock={clock}
        track={track!}
        size="fill"
        label={`‘${jamo}’ 입모양, 눌러서 ‘${word}’ 말하기`}
        onTap={() => {
          if (playing) return;
          clock.seek(0);
          clock.play();
        }}
      />
    </div>
  );
}

/**
 * 한 모양씩: 실시간 3D 얼굴 하나가 고른 글자의 가장 잘 보이는 순간에 서 있고(PC는 왼쪽에 붙어 다님), 글자 줄 전체를
 * 누르면 그 글자로 바뀐다. 줄에는 볼 것 한 줄만, 엔진이 잰 자세 한 문장과 '움직임 보기'는 얼굴 아래 하나만 둔다.
 */
function Stills({ l }: { l: LipLesson }) {
  const content = LIP_CONTENT[l.id]!;
  const [sel, setSel] = useState(l.jamo[0]!);
  const shapes = useMemo(
    () => l.jamo.map((j) => {
      const s = content.still[j]!;
      return { j, word: s.word };
    }),
    [l, content],
  );
  const cur = shapes.find((x) => x.j === sel) ?? shapes[0]!;
  return (
    <section className={css.block} aria-labelledby="stills-h">
      <h2 id="stills-h" className={css.blockTitle}>한 모양씩</h2>
      <div className={css.grid}>
        <div className={css.stageCol}>
          <figure className={css.stage}>
            <JamoFace l={l} jamo={sel} />
            {/* 볼 것 한 줄은 얼굴 아래 하나만(글자 줄마다 설명 문단이 붙어 '굵은 이름 + 설명'으로 읽혔다, 결정 0020 덧붙임) */}
            <figcaption className={css.capLine} aria-live="polite">
              <b className={css.capJamo}>{cur.j}</b>
              <span>{l.notes[cur.j]}</span>
            </figcaption>
          </figure>
        </div>
        <div className={css.side}>
          <ul className={css.stills} data-n={shapes.length}>
            {shapes.map(({ j, word }) => {
              const glide = l.glide?.[j];
              const on = sel === j;
              return (
                <li key={j}>
                  <button type="button" className={css.still} aria-pressed={on} aria-label={`‘${j}’ 입모양을 얼굴에 보이기`} onClick={() => setSel(j)}>
                    <b className={css.stillJamo} aria-hidden>{j}</b>
                    <span className={css.stillWord} aria-hidden>{word}{glide && <span className={css.stillGlide}>{glide[0]}에서 {glide[1]}로</span>}</span>
                  </button>
                </li>
              );
            })}
          </ul>
          <Link to={`/practice/lips/${l.id}?w=${encodeURIComponent(cur.word)}`} className={css.play} viewTransition>
            <Play size={20} weight="fill" aria-hidden />‘{cur.word}’ 움직임 보기
          </Link>
        </div>
      </div>
    </section>
  );
}

/** 두 입이 한 시계로 천천히: 무엇이 다르고 무엇이 같은지 */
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
  // 멈춰 있을 때는 두 입이 첫 모음을 내는 순간에 서 있다(다문 입 둘로는 차이가 안 보인다). 보기를 누르면 처음부터
  const poster = useRef(true);
  const still = useMemo(() => syllableMoment(ta!, 0), [ta]);
  useLayoutEffect(() => {
    if (playing) return;
    clock.seek(still);
    poster.current = true;
  }, [clock, still, playing]);
  const alike = looksSame(pair.a, pair.b);
  // 옆모습 그림은 걷었으니 옆모습을 가리키는 문장은 보여 주지 않는다
  const note = pair.note.split(/(?<=\.)\s+/).filter((x) => !x.includes('옆모습')).join(' ');
  const atEnd = !playing && clock.t >= clock.duration - 1e-3;
  const play = () => {
    if (playing) {
      clock.pause();
      return;
    }
    if (poster.current) clock.seek(0);
    poster.current = false;
    lipsActions.played(l.id);
    clock.play();
  };
  return (
    <section className={css.block} aria-labelledby="compare-h">
      <h2 id="compare-h" className={css.blockTitle}>나란히 비교</h2>
      <div className={css.grid}>
        <div className={css.stageCol}>
          <div className={css.stage} data-two>
            {([[ta!, pair.a], [tb!, pair.b]] as const).map(([t, w]) => (
              <figure key={w} className={css.face}>
                <div className={css.mover}>
                  <Mover clock={clock} track={t} label={`‘${w}’를 말하는 입`} size="fill" onTap={play} />
                </div>
                <figcaption className={css.cap}><Spoken clock={clock} track={t} /></figcaption>
              </figure>
            ))}
          </div>
          <div className={css.controls}>
            <PlayButton playing={playing} atEnd={atEnd} onClick={play} label="같이 보기" />
            <Segmented label="빠르기" value={speed} options={SPEED_OPTIONS} onChange={setSpeed} />
          </div>
        </div>
        <div className={css.side}>
          <div className={css.pickRow}>
            <span className={css.pickTitle} aria-hidden>짝</span>
            <Chips
              label="비교할 짝"
              options={pairs.map((p, i) => ({ value: String(i), label: `${p.a} · ${p.b}`, aria: `${p.a}와 ${p.b}` }))}
              value={String(k)}
              onChange={(v) => {
                setK(Number(v));
                lipsActions.played(l.id);
                setAsk((n) => n + 1);
              }}
            />
          </div>
          <div className={css.verdict} data-same={alike || undefined} aria-live="polite">
            <span className={css.vs} aria-hidden>{pair.a}<i>{alike ? '=' : '≠'}</i>{pair.b}</span>
            {/* 판정은 = / ≠ 기호가 말한다. 굵은 판정 + 설명 문단 대신 볼 것 한 덩이만(결정 0020 덧붙임) */}
            <span className="visually-hidden">{alike ? '입으로는 거의 같아요.' : '입으로 달라 보여요.'}</span>
            {/* 같은 모양 짝은 수업의 규칙 한 덩이(짝 설명과 겹쳐 '입만 보고는 같아요'가 두 번 나왔다) */}
            <span className={css.verdictText}>{alike && same ? same : note}</span>
          </div>
          <Link to={`/practice/lips/${l.id}/practice`} className={css.go} viewTransition>
            입만 보고 골라 보기
            <CaretRight size={20} weight="bold" aria-hidden />
          </Link>
          <p className={css.foot}>{FOOTNOTE}</p>
        </div>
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
      <div className={css.inner}>
        <SubHead back={{ to: `/practice/lips/${l.id}`, label: l.title }} title="멈춰서 입모양 견주기" />
        <div className={css.blocks}>
          <motion.div {...enter(1, calm)}><Stills l={l} /></motion.div>
          <motion.div {...enter(2, calm)}><Compare l={l} /></motion.div>
        </div>
      </div>
    </div>
  );
}
