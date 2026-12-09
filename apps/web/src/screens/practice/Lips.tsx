import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { m as motion } from 'motion/react';
import { CaretRight, Check, Equals, NotEquals, Play } from '@phosphor-icons/react';
import { LIP_LESSONS, type LipLesson } from '../../data/curriculum';
import { LIP_CONTENT, type LessonId } from '../../lips/content';
import { looksSame } from '../../lips/visemes';
import { lipsActions, lipsProgress, STATE_LABEL, useLipsPlayed, type LessonProgress, type LessonState } from '../../state/lips';
import { usePractice } from '../../state/practice';
import { LipStage, Meters, SyllableRuler, useLipClock } from '../../components/lips/Stage';
import { Transport, useClockTracks, type Speed } from '../../components/lips/Transport';
import { stillParams } from '../../components/lips/tracks';
import { DevHeadToggle } from '../../components/lips/DevHead';
import { ButtonLink } from '../../components/ui/Button';
import { ChoiceList } from '../../components/ui/ChoiceList';
import { enter, useCalm } from '../../components/ui/useCalm';
import { MouthPhoto } from '../../components/practice/MouthPhoto';
import { SubHead } from '../../components/practice/SubHead';
import sub from '../../components/practice/sub.module.css';
import css from './Lips.module.css';

export { LipsPractice } from './LipsPractice';

/** 언어재활사 검수 전이라는 것을 늘 같은 말로 (가운뎃점 메타 대신 한 문장) */
const PREVIEW = '미리보기, 언어재활사 검수 전';

/** the lesson's face in the list: its most telling sound (a mouth photo when there is one, else the letter, big) */
const FACE: Record<LessonId, string> = { closed: 'ㅁ', round: 'ㅜ', spread: 'ㅣ', open: 'ㅏ', teeth: 'ㅅ', hidden: 'ㄱ' };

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

/** The six lessons: the mouth photo (or the letter), the name, its letters, where it stands. Rows on a phone, tiles when wide. */
function LessonList({ current, progress, compact = false }: { current?: string; progress: Record<LessonId, LessonProgress>; compact?: boolean }) {
  return (
    <ol className={css.lessons} data-compact={compact || undefined} aria-label="입모양 수업 6개">
      {LIP_LESSONS.map((l) => {
        const state = progress[l.id as LessonId]?.state ?? 'new';
        return (
          <li key={l.id}>
            <Link to={`/practice/lips/${l.id}`} className={css.lesson} aria-current={current === l.id ? 'page' : undefined} viewTransition>
              <MouthPhoto jamo={FACE[l.id as LessonId]} size={compact ? 'sm' : 'md'} chip={false} className={css.lessonPic} />
              <span className={css.lessonText}>
                <b>{l.title}</b>
                <small><span className="visually-hidden">글자 </span>{l.jamo.join(' ')}</small>
                {!compact && <span className={css.lessonSummary}>{l.summary}</span>}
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

/**
 * The talking mouth: one word at a time, front and side, live meters, the syllable ruler and the transport. Only the
 * drawing: the procedural 3D head is not offered to learners (decision: not photoreal enough); the dev stand-in head
 * stays behind the dev-only toggle until the photoreal head is ready.
 */
function Viewer({ l, word, setWord, cue }: { l: LipLesson; word: string; setWord: (w: string) => void; cue: number }) {
  const calm = useCalm();
  const content = LIP_CONTENT[l.id]!;
  const { clock, playing, looping } = useLipClock('viewer');
  const [speed, setSpeed] = useState<Speed>(calm ? 0.5 : 1);
  const [track] = useClockTracks(clock, [word], speed);
  const words = useMemo(() => [...new Set([...content.words, ...Object.values(content.still).map((s) => s.word), word])], [content, word]);
  const played = () => lipsActions.played(l.id);
  const [ask, setAsk] = useState(0);
  // a word picked here or a "움직임 보기" below plays from the start (after the clock has the new track)
  useEffect(() => {
    if (ask + cue > 0) clock.restart();
  }, [ask, cue, clock]);
  return (
    <section className={css.viewer} aria-labelledby="viewer-h" id="viewer">
      <div className={sub.secHead}>
        <h2 id="viewer-h">말하는 입</h2>
        <span>소리 없이 입만 움직여요</span>
      </div>
      <ChoiceList
        name="lips-word"
        legend="볼 낱말"
        layout="chips"
        choices={words.map((w) => ({ value: w, label: w }))}
        value={word}
        onChange={(w) => {
          setWord(w);
          played();
          setAsk((n) => n + 1);
        }}
      />
      <LipStage
        clock={clock}
        track={track!}
        label={`‘${word}’를 말하는 입, 앞모습과 옆모습`}
        meters
        tapToPlay={() => {
          if (!clock.playing) played();
          clock.toggle();
        }}
      >
        <Transport clock={clock} playing={playing} looping={looping} track={track!} speed={speed} onSpeed={setSpeed} onPlay={played} />
        <SyllableRuler clock={clock} track={track!} />
      </LipStage>
      {import.meta.env.DEV && <DevHeadToggle clock={clock} track={track!} />}
    </section>
  );
}

/** Each sound of the lesson at its clearest moment: the mouth photo (or the letter), what to look at, the engine's meters. */
function Stills({ l, onShow }: { l: LipLesson; onShow: (word: string) => void }) {
  const content = LIP_CONTENT[l.id]!;
  const shapes = useMemo(
    () => l.jamo.map((j) => {
      const s = content.still[j]!;
      return { j, word: s.word, p: stillParams(s.word, s.jamo) };
    }),
    [l, content],
  );
  return (
    <section className={sub.section} aria-labelledby="stills-h">
      <div className={sub.secHead}>
        <h2 id="stills-h">한 모양씩</h2>
        <span>가장 잘 보이는 순간의 입</span>
      </div>
      <div className={css.stills} data-n={shapes.length}>
        {shapes.map(({ j, word, p }) => {
          const glide = l.glide?.[j];
          return (
            <article key={j} className={css.still} aria-labelledby={`still-${j}`}>
              <MouthPhoto jamo={j} size="lg" chip={false} className={css.stillPic} />
              <div className={css.stillBody}>
                <h3 id={`still-${j}`} className={css.stillHead}>
                  <b className={css.big}>{j}</b>
                  <span className={css.ex}>{word}</span>
                  {glide && <span className={css.glide} aria-label={`${glide[0]}에서 ${glide[1]}로`}><span>{glide[0]}</span>→<span>{glide[1]}</span></span>}
                </h3>
                <p className={css.stillNote}>{l.notes[j]}</p>
              </div>
              <div className={css.stillMeters}><Meters params={p} /></div>
              <button type="button" className={`${sub.quietBtn} ${css.stillPlay}`} onClick={() => onShow(word)}>
                <Play size={16} weight="fill" aria-hidden />‘{word}’ 움직임 보기
              </button>
            </article>
          );
        })}
      </div>
    </section>
  );
}

/** Two mouths on one clock, slowed: what differs, and what does not. */
function Compare({ l }: { l: LipLesson }) {
  const pairs = LIP_CONTENT[l.id]!.pairs;
  const same = LIP_CONTENT[l.id]!.same;
  const [k, setK] = useState(0);
  const pair = pairs[Math.min(k, pairs.length - 1)]!;
  const { clock, playing, looping } = useLipClock('compare');
  const [speed, setSpeed] = useState<Speed>(0.5);
  const [ta, tb] = useClockTracks(clock, [pair.a, pair.b], speed);
  const [ask, setAsk] = useState(0);
  useEffect(() => {
    if (ask > 0) clock.restart();
  }, [ask, clock]);
  const alike = looksSame(pair.a, pair.b);
  return (
    <section className={css.compare} aria-labelledby="compare-h">
      <div className={sub.secHead}>
        <h2 id="compare-h">나란히 비교</h2>
        <span>두 입이 같은 시각에 말해요</span>
      </div>
      <ChoiceList
        name="lips-pair"
        legend="비교할 짝"
        layout="chips"
        choices={pairs.map((p, i) => ({ value: String(i), label: `${p.a} 대 ${p.b}` }))}
        value={String(k)}
        onChange={(v) => {
          setK(Number(v));
          lipsActions.played(l.id);
          setAsk((n) => n + 1);
        }}
      />
      <div className={css.pair}>
        <LipStage clock={clock} track={ta!} label={`‘${pair.a}’를 말하는 입`} size="md" caption="word" />
        <LipStage clock={clock} track={tb!} label={`‘${pair.b}’를 말하는 입`} size="md" caption="word" />
      </div>
      <div className={css.verdict} data-same={alike || undefined}>
        <span className={css.verdictIcon} aria-hidden>{alike ? <Equals size={22} weight="bold" /> : <NotEquals size={22} weight="bold" />}</span>
        <b>{alike ? '입으로는 거의 같아요' : '입으로 달라요'}</b>
        <p>{pair.note}</p>
        {alike && same && <p className={css.verdictMore}>{same}</p>}
      </div>
      <Transport clock={clock} playing={playing} looping={looping} track={ta!} speed={speed} onSpeed={setSpeed} onPlay={() => lipsActions.played(l.id)} full={false} playLabel="같이 보기" />
    </section>
  );
}

function PracticeCta({ l, p }: { l: LipLesson; p: LessonProgress | undefined }) {
  const v = p?.visual;
  return (
    <section className={`${sub.panel} ${css.cta}`} aria-labelledby="cta-h">
      <div className={css.ctaText}>
        <h2 id="cta-h" className={sub.panelTitle}>입만 보고 골라 보기</h2>
        <p className={sub.note}>입을 보고 2~4개 중에 골라요. 입으로 같은 짝은 점수에 넣지 않아요.</p>
        {p && p.state !== 'new' && (
          <p className={css.ctaState}>
            <StateText state={p.state} />
            {v && v.n > 0 && <span>입모양만 <span className="num">{v.k}/{v.n}</span> 맞힘, 연습 <span className="num">{p.sessions}</span>번</span>}
          </p>
        )}
      </div>
      <ButtonLink to={`/practice/lips/${l.id}/practice`} variant="primary" size="lg" icon={<CaretRight size={20} weight="bold" aria-hidden />} className={css.ctaBtn}>
        연습 시작
      </ButtonLink>
    </section>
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
          <SubHead back={{ to: '/practice', label: '연습' }} title="입모양 수업" lead="듣기의 힌트로 쓰는 ‘보는 법’ 6가지예요. 입모양에는 늘 글자를 함께 보여 줘요." tag={PREVIEW} />
          <motion.div className={css.index} {...enter(1, calm)}>
            <LessonList progress={progress} />
            <p className={sub.note}>입모양만으로 구별되지 않는 소리도 있어요. 마지막 수업 ‘안 보이는 소리’에서 그 한계를 솔직하게 다뤄요.</p>
          </motion.div>
        </div>
      </div>
    );
  }
  return <Lesson key={l.id} l={l} progress={progress} />;
}

function Lesson({ l, progress }: { l: LipLesson; progress: Record<LessonId, LessonProgress> }) {
  const calm = useCalm();
  const content = LIP_CONTENT[l.id]!;
  // ?w=낱말 opens the viewer on any short Hangul word (links from cards and records, screenshot flows)
  const [params] = useSearchParams();
  const asked = params.get('w');
  const [word, setWord] = useState(asked && /^[가-힣]{1,8}$/.test(asked) ? asked : content.words[0]!);
  const [cue, setCue] = useState(0);
  const viewer = useRef<HTMLDivElement>(null);
  const show = (w: string) => {
    setWord(w);
    setCue((n) => n + 1);
    lipsActions.played(l.id);
    viewer.current?.scrollIntoView({ behavior: calm ? 'auto' : 'smooth', block: 'start' });
  };
  return (
    <div className={sub.page}>
      <div className={sub.inner}>
        <SubHead
          back={{ to: '/practice/lips', label: '입모양 수업' }}
          title={<>{l.title}<small><span className="visually-hidden">, 글자 </span>{l.jamo.join(' ')}</small></>}
          lead={l.summary}
          tag={PREVIEW}
        />
        <div className={css.grid}>
          {/* PC only: the six lessons stay at hand; on a phone the back link is the way to them */}
          <aside className={css.side} aria-labelledby="lessons-h">
            <h2 id="lessons-h" className={css.sideH}>수업 6개</h2>
            <LessonList current={l.id} progress={progress} compact />
          </aside>
          <div className={css.main}>
            {l.limit && <p className={css.limit}>{l.limit}</p>}
            <motion.div ref={viewer} className={css.anchor} {...enter(1, calm)}>
              <Viewer l={l} word={word} setWord={setWord} cue={cue} />
            </motion.div>
            {/* watch, then practise; the still shapes and the comparison below are there to study */}
            <motion.div {...enter(2, calm)}><PracticeCta l={l} p={progress[l.id as LessonId]} /></motion.div>
            <motion.div {...enter(3, calm)}><Stills l={l} onShow={show} /></motion.div>
            <motion.div {...enter(4, calm)}><Compare l={l} /></motion.div>
          </div>
        </div>
      </div>
    </div>
  );
}

