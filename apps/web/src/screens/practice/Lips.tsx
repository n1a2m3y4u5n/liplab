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
import { Badge } from '../../components/ui/Badge';
import { Button, ButtonLink } from '../../components/ui/Button';
import { Panel } from '../../components/ui/Panel';
import { Segmented } from '../../components/ui/Segmented';
import { SheetHead } from '../../components/ui/SheetHead';
import { useCalm } from '../../components/ui/useCalm';
import { SEE_OPTIONS, SoundTag, canHear, unlockSound, useClipAudio, useLipClip, type See } from './lipSound';
import css from './Lips.module.css';

export { LipsPractice } from './LipsPractice';

const FOOTNOTE = '언어재활사 검수 전 미리보기예요.';

const SPEED_OPTIONS = [
  { value: 0.5 as Speed, label: '천천히' },
  { value: 1 as Speed, label: '보통' },
];

const CHO = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';
const JUNG = 'ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ';
const JONG = ['', 'ㄱ', 'ㄲ', 'ㄳ', 'ㄴ', 'ㄵ', 'ㄶ', 'ㄷ', 'ㄹ', 'ㄺ', 'ㄻ', 'ㄼ', 'ㄽ', 'ㄾ', 'ㄿ', 'ㅀ', 'ㅁ', 'ㅂ', 'ㅄ', 'ㅅ', 'ㅆ', 'ㅇ', 'ㅈ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ'];

function findLipLesson(param: string | undefined): LipLesson | undefined {
  if (!param) return undefined;
  return LIP_LESSONS.find((x) => x.id === param || String(x.n) === param);
}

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

function StateBadge({ state }: { state: LessonState }) {
  const tone = state === 'familiar' ? 'positive' : state === 'practising' ? 'accent' : 'neutral';
  return (
    <Badge tone={tone}>
      {state === 'familiar' && <Check size={15} weight="bold" aria-hidden />}
      {STATE_LABEL[state]}
    </Badge>
  );
}

function Chips<T extends string>({
  label,
  options,
  value,
  onChange,
  big = false,
  pill,
}: {
  label: string;
  options: { value: T; label: string; aria?: string }[];
  value: T | null;
  onChange: (v: T) => void;
  big?: boolean;
  pill?: string;
}) {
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
            {on && (
              <motion.span
                layoutId={id}
                className={css.chipOn}
                transition={calm ? { duration: 0 } : { type: 'spring', stiffness: 520, damping: 40 }}
              />
            )}
            <span className={css.chipText}>{o.label}</span>
          </button>
        );
      })}
    </div>
  );
}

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

function PlayButton({ playing, atEnd, onClick, label = '보기' }: { playing: boolean; atEnd: boolean; onClick: () => void; label?: string }) {
  return (
    <Button
      variant="secondary"
      size="md"
      icon={playing ? <Pause size={18} weight="fill" aria-hidden /> : atEnd ? <ArrowClockwise size={18} weight="bold" aria-hidden /> : <Play size={18} weight="fill" aria-hidden />}
      onClick={onClick}
    >
      {playing ? '멈추기' : atEnd ? '다시 보기' : label}
    </Button>
  );
}

type Pick = { kind: 'jamo' | 'word'; v: string };

function Progress({ p }: { p: LessonProgress | undefined }) {
  if (!p || p.state === 'new' || p.state === 'seen') return null;
  const v = p.visual;
  return (
    <div className={css.progress}>
      <StateBadge state={p.state} />
      <span>
        {v.n > 0 ? <>입만 보고 <span className="num">{v.n}</span>문제 중 <span className="num">{v.k}</span>개 맞혔어요. </> : null}
        연습 <span className="num">{p.sessions}</span>번 했어요.
      </span>
    </div>
  );
}

function LessonPager({ l }: { l: LipLesson }) {
  const i = LIP_LESSONS.findIndex((x) => x.id === l.id);
  const prev = LIP_LESSONS[i - 1];
  const next = LIP_LESSONS[i + 1];
  return (
    <nav className={css.pager} aria-label="다른 입모양 수업">
      {prev && (
        <Link to={`/practice/lips/${prev.id}`} viewTransition>
          <CaretLeft size={18} weight="bold" aria-hidden />
          {prev.title}
        </Link>
      )}
      {next && (
        <Link to={`/practice/lips/${next.id}`} data-next viewTransition>
          {next.title}
          <CaretRight size={18} weight="bold" aria-hidden />
        </Link>
      )}
    </nav>
  );
}

export function Lips() {
  const { lesson: id } = useParams();
  const progress = useLessonProgress();
  const l = findLipLesson(id);
  if (!l) return <Navigate to="/practice?track=lips" replace />;
  return <Lesson key={l.id} l={l} progress={progress} />;
}

/**
 * 독화 수업 하나(v6 Framed Sheet):
 * 실시간 3D 얼굴(Mover)의 내부 동작은 유지하고, 스튜디오 무대 프레임과 7:5 닫힌 그리드로 둘레를 재설계했다.
 */
function Lesson({ l, progress }: { l: LipLesson; progress: Record<LessonId, LessonProgress> }) {
  const calm = useCalm();
  const content = LIP_CONTENT[l.id]!;
  const [params] = useSearchParams();
  const asked = params.get('w');
  const wanted = asked && /^[가-힣]{1,8}$/.test(asked) ? asked : null;
  const [pick, setPick] = useState<Pick>(() => (wanted ? { kind: 'word', v: wanted } : { kind: 'jamo', v: l.jamo[0]! }));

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

  const moment = useMemo(() => {
    if (pick.kind !== 'jamo') return null;
    const segs = track!.segments;
    const sym = still?.jamo ?? pick.v;
    const seg = segs.find((x) => x.sym === sym && x.syl >= 0) ?? segs.find((x) => x.role === 'nucleus');
    return seg ? momentOf(seg) : track!.duration / 2;
  }, [track, still, pick]);

  useLayoutEffect(() => {
    if (!playing && moment !== null) clock.seek(moment);
  }, [clock, moment, playing, track]);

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
    <div className={css.page}>
      <SheetHead
        back={{ to: '/practice?track=lips', label: '독화' }}
        title={l.title}
        actions={
          <ButtonLink
            to={`/practice/lips/${l.id}/practice`}
            variant="primary"
            size="lg"
            iconEnd={<CaretRight size={18} weight="bold" aria-hidden />}
            viewTransition
          >
            입만 보고 골라 보기 <span className="num">{deck}</span>문제
          </ButtonLink>
        }
      />

      <div className={css.grid}>
        <section ref={viewer} id="viewer" className={css.stageCol} aria-labelledby="look-h">
          <h2 id="look-h" className="visually-hidden">글자마다 입모양</h2>
          <figure className={css.stage}>
            <div className={css.stageTop}>
              <figcaption className={css.cap}>
                {pick.kind === 'jamo' && <b className={css.capJamo}>{pick.v}</b>}
                <Spoken clock={clock} track={track!} />
              </figcaption>
              <span className={css.madeTag}>기계로 만든 입</span>
            </div>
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
            <div className={css.controls}>
              <PlayButton playing={playing} atEnd={atEnd} onClick={play} />
              <Segmented label="빠르기" value={speed} options={SPEED_OPTIONS} onChange={setSpeed} />
              {canSee && <Segmented label="보는 방법" value={see} options={SEE_OPTIONS} onChange={setSee} />}
            </div>
          </figure>
        </section>

        <div className={css.side}>
          <Panel title="볼 포인트" titleId="lip-point-h">
            <p className={css.line} aria-live="polite">
              {focus ? (
                <>
                  <b className={css.lineJamo}>{focus}</b>
                  <span>
                    {glide && <b className={css.glide}>{glide[0]}에서 {glide[1]}로. </b>}
                    {l.notes[focus]}
                  </span>
                </>
              ) : (
                <span>{l.summary}</span>
              )}
            </p>
            {l.limit && <p className={css.limit}>{l.limit}</p>}
          </Panel>

          <Panel title="글자와 낱말 고르기" titleId="lip-pick-h">
            <div className={css.picks}>
              <div className={css.pickRow}>
                <span className={css.pickTitle} aria-hidden="true">{kind}</span>
                <Chips
                  label="볼 글자"
                  big
                  pill={pill}
                  options={l.jamo.map((x) => ({ value: x, label: x }))}
                  value={pick.kind === 'jamo' ? pick.v : null}
                  onChange={pickJamo}
                />
              </div>
              <div className={css.pickRow}>
                <span className={css.pickTitle} aria-hidden="true">낱말</span>
                <Chips
                  label="볼 낱말"
                  pill={pill}
                  options={words.map((w) => ({ value: w, label: w }))}
                  value={pick.kind === 'word' ? pick.v : null}
                  onChange={pickWord}
                />
              </div>
            </div>
          </Panel>

          <Progress p={progress[l.id as LessonId]} />

          <Link to={`/practice/lips/${l.id}/shapes`} className={css.compareCard} viewTransition>
            <div className={css.compareHead}>
              <span className={css.compareTitle}>
                멈춰서 입모양 견주기
                <span className="visually-hidden">, 나란히 비교 {content.pairs.length}쌍</span>
              </span>
              <CaretRight size={18} weight="bold" aria-hidden className={css.chev} />
            </div>
            <div className={css.comparePairs} aria-hidden="true">
              {content.pairs.map((p) => {
                const same = looksSame(p.a, p.b);
                return (
                  <span key={`${p.a}${p.b}`} className={css.pairItem} data-same={same || undefined}>
                    {p.a}<i>{same ? '=' : '≠'}</i>{p.b}
                  </span>
                );
              })}
            </div>
          </Link>

          <LessonPager l={l} />
          <p className={css.foot}>{FOOTNOTE}</p>
        </div>
      </div>
    </div>
  );
}

/* ── 멈춰서 입모양 견주기 (하위 화면) ── */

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

function Stills({ l }: { l: LipLesson }) {
  const content = LIP_CONTENT[l.id]!;
  const [sel, setSel] = useState(l.jamo[0]!);
  const shapes = useMemo(
    () => l.jamo.map((j) => ({ j, word: content.still[j]!.word })),
    [l, content],
  );
  const cur = shapes.find((x) => x.j === sel) ?? shapes[0]!;
  return (
    <section className={css.block} aria-labelledby="stills-h">
      <h2 id="stills-h" className={css.blockTitle}>한 모양씩</h2>
      <div className={css.grid}>
        <div className={css.stageCol}>
          <figure className={css.stage}>
            <div className={css.stageTop}>
              <span className={css.capJamo}>{cur.j}</span>
              <span className={css.madeTag}>기계로 만든 입</span>
            </div>
            <JamoFace l={l} jamo={sel} />
            <figcaption className={css.capLine} aria-live="polite">
              <span>{l.notes[cur.j]}</span>
            </figcaption>
          </figure>
        </div>
        <div className={css.side}>
          <ul className={css.stills}>
            {shapes.map(({ j, word }) => {
              const glide = l.glide?.[j];
              const on = sel === j;
              return (
                <li key={j}>
                  <button
                    type="button"
                    className={css.still}
                    aria-pressed={on}
                    aria-label={`‘${j}’ 입모양을 얼굴에 보이기`}
                    onClick={() => setSel(j)}
                  >
                    <b className={css.stillJamo} aria-hidden="true">{j}</b>
                    <span className={css.stillWord} aria-hidden="true">
                      {word}
                      {glide && <span className={css.stillGlide}>{glide[0]}에서 {glide[1]}로</span>}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
          <ButtonLink
            to={`/practice/lips/${l.id}?w=${encodeURIComponent(cur.word)}`}
            variant="secondary"
            size="lg"
            icon={<Play size={18} weight="fill" aria-hidden />}
            viewTransition
          >
            ‘{cur.word}’ 움직임 보기
          </ButtonLink>
        </div>
      </div>
    </section>
  );
}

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
  const poster = useRef(true);
  const still = useMemo(() => syllableMoment(ta!, 0), [ta]);
  useLayoutEffect(() => {
    if (playing) return;
    clock.seek(still);
    poster.current = true;
  }, [clock, still, playing]);
  const alike = looksSame(pair.a, pair.b);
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
          <Panel title="비교할 짝" titleId="compare-pick-h">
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
          </Panel>

          <div className={css.verdict} data-same={alike || undefined} aria-live="polite">
            <span className={css.vs} aria-hidden="true">{pair.a}<i>{alike ? '=' : '≠'}</i>{pair.b}</span>
            <span className="visually-hidden">{alike ? '입으로는 거의 같아요.' : '입으로 달라 보여요.'}</span>
            <span className={css.verdictText}>{alike && same ? same : note}</span>
          </div>

          <ButtonLink
            to={`/practice/lips/${l.id}/practice`}
            variant="primary"
            size="lg"
            block
            iconEnd={<CaretRight size={18} weight="bold" aria-hidden />}
            viewTransition
          >
            입만 보고 골라 보기
          </ButtonLink>
          <p className={css.foot}>{FOOTNOTE}</p>
        </div>
      </div>
    </section>
  );
}

export function LipShapes() {
  const { lesson: id } = useParams();
  const l = findLipLesson(id);
  if (!l) return <Lips />;
  return (
    <div className={css.page}>
      <SheetHead
        back={{ to: `/practice/lips/${l.id}`, label: l.title }}
        title="멈춰서 입모양 견주기"
      />
      <div className={css.blocks}>
        <Stills l={l} />
        <Compare l={l} />
      </div>
    </div>
  );
}
