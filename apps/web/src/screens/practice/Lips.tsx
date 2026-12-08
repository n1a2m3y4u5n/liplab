import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { m as motion } from 'motion/react';
import { CaretRight, Equals, NotEquals, Play } from '@phosphor-icons/react';
import { LIP_LESSONS, type LipLesson } from '../../data/curriculum';
import { LIP_CONTENT, type LessonId } from '../../lips/content';
import { looksSame } from '../../lips/visemes';
import { lipsActions, lipsProgress, STATE_LABEL, useLipsPlayed, type LessonProgress, type LessonState } from '../../state/lips';
import { usePractice } from '../../state/practice';
import { MouthFront, MouthSide } from '../../components/lips/Face';
import { LipStage, Meters, SyllableRuler, useLipClock } from '../../components/lips/Stage';
import { Transport, useClockTracks, type Speed } from '../../components/lips/Transport';
import { stillParams } from '../../components/lips/tracks';
import { useFaceView, type FaceMode } from '../../components/lips/faceView';
import type { Camera3D } from '../../components/lips/Face3D';
import { DevHeadToggle } from '../../components/lips/DevHead';
import { Segmented } from '../../components/ui/Segmented';
import { Button, ButtonLink } from '../../components/ui/Button';
import { ChoiceList } from '../../components/ui/ChoiceList';
import { PageHead } from '../../components/ui/PageHead';
import { TickMeter } from '../../components/ui/TickMeter';
import { enter, useCalm } from '../../components/ui/useCalm';
import page from '../../components/practice/page.module.css';
import css from './Lips.module.css';

export { LipsPractice } from './LipsPractice';

function PreviewBadge() {
  return <span className={page.badge}><i />미리보기 · 언어재활사 검수 전</span>;
}

/** the lesson's face in the list: the engine's own still frame of its most telling sound */
const ICON: Record<LessonId, [string, string]> = {
  closed: ['마', 'ㅁ'], round: ['우', 'ㅜ'], spread: ['이', 'ㅣ'], open: ['아', 'ㅏ'], teeth: ['사', 'ㅅ'], hidden: ['가', 'ㄱ'],
};
const LEVEL: Record<LessonState, number> = { new: 0, seen: 1, practising: 2, familiar: 3 };

function useLessonProgress() {
  const sessions = usePractice((s) => s.sessions);
  const played = useLipsPlayed();
  return useMemo(() => lipsProgress(sessions, played), [sessions, played]);
}

function State({ state }: { state: LessonState }) {
  return (
    <span className={css.lessonState} data-state={state}>
      <TickMeter value={LEVEL[state]} total={3} size="sm" label={`진행: ${STATE_LABEL[state]}`} />
      <span aria-hidden>{STATE_LABEL[state]}</span>
    </span>
  );
}

function LessonList({ current, progress, wide = false }: { current?: string; progress: Record<LessonId, LessonProgress>; wide?: boolean }) {
  const icons = useMemo(() => Object.fromEntries(Object.entries(ICON).map(([id, [w, j]]) => [id, stillParams(w, j)])), []);
  return (
    <ol className={css.lessons} data-wide={wide || undefined} aria-label="입모양 수업 6개">
      {LIP_LESSONS.map((l) => {
        const p = progress[l.id as LessonId];
        const state = p?.state ?? 'new';
        return (
          <li key={l.id}>
            <Link to={`/practice/lips/${l.id}`} className={css.lesson} aria-current={current === l.id ? 'page' : undefined} viewTransition>
              <span className={css.lessonIcon} aria-hidden>
                <MouthFront params={icons[l.id]!} crop="icon" />
              </span>
              <span className={css.lessonText}>
                <b><span className={`${css.lessonN} mono`}>{l.n}</span>{l.title}</b>
                <small>{l.jamo.join(' · ')}</small>
                {wide && <span className={css.lessonSummary}>{l.summary}</span>}
                {!wide && <State state={state} />}
              </span>
              {wide && <State state={state} />}
              <CaretRight size={18} aria-hidden className={css.chev} />
            </Link>
          </li>
        );
      })}
    </ol>
  );
}

const FACES: { value: FaceMode; label: ReactNode; aria: string }[] = [
  { value: '2d', label: '그림', aria: '그림' },
  { value: '3d', label: <>3D 얼굴<small className={css.preTag}>미리보기</small></>, aria: '3D 얼굴 미리보기' },
];
const CAMERAS: { value: Camera3D; label: string; aria: string }[] = [
  { value: 'front', label: '앞', aria: '앞에서 보기' },
  { value: 'side', label: '옆', aria: '옆에서 보기' },
  { value: 'mouth', label: '입 가까이', aria: '입 가까이 보기' },
];

/** The talking mouth: one word at a time, front and side, live meters, the syllable ruler and the transport. */
function Viewer({ l, word, setWord, cue, asked }: { l: LipLesson; word: string; setWord: (w: string) => void; cue: number; asked: { face: string | null; cam: string | null } }) {
  const calm = useCalm();
  const content = LIP_CONTENT[l.id]!;
  const [view, setView] = useFaceView(asked);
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
    <section className={`${page.card} ${css.viewer}`} aria-labelledby="viewer-h" id="viewer">
      <div className={css.sectionHead}>
        <h2 id="viewer-h">말하는 입</h2>
        <span className={page.badge} data-tone="quiet">{view.face === '3d' ? '엔진이 움직이는 3D 얼굴 · 소리 없음' : '엔진이 그린 2D 입 · 소리 없음'}</span>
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
      <div className={css.faceBar}>
        <div className={css.faceMode}>
          <Segmented label="입을 보는 방식" value={view.face} options={FACES} onChange={(face) => setView({ face })} />
        </div>
        {view.face === '3d' && (
          <div className={css.faceCam}>
            <Segmented label="3D 얼굴을 보는 방향" value={view.camera} options={CAMERAS} onChange={(camera) => setView({ camera })} />
          </div>
        )}
      </div>
      {view.face === '3d' && (
        <p className={css.faceNote}>
          3D 얼굴은 <b>미리보기</b>예요. 사람이 읽기 쉬운지 확인하는 실험을 마치기 전이라, 입모양은 그림을 기준으로 익혀 주세요.
        </p>
      )}
      <LipStage
        clock={clock}
        track={track!}
        label={view.face === '3d' ? `‘${word}’를 말하는 3D 얼굴` : `‘${word}’를 말하는 입, 앞모습과 옆모습`}
        face={view.face}
        camera={view.camera}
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

/** The defining frame of each sound, still: front, side, meters and what to look at. */
function Stills({ l, onShow }: { l: LipLesson; onShow: (word: string) => void }) {
  const content = LIP_CONTENT[l.id]!;
  const shapes = useMemo(
    () =>
      l.jamo.map((j) => {
        const s = content.still[j]!;
        return { j, word: s.word, p: stillParams(s.word, s.jamo), ghost: s.from ? stillParams(s.word, s.from) : undefined };
      }),
    [l, content],
  );
  return (
    <section className={css.block} aria-labelledby="stills-h">
      <div className={css.sectionHead}>
        <h2 id="stills-h">한 모양씩</h2>
        <span className={page.meta}>가장 잘 보이는 순간에 멈춘 모양</span>
      </div>
      <div className={css.stills} data-n={shapes.length}>
        {shapes.map(({ j, word, p, ghost }) => {
          const glide = l.glide?.[j];
          return (
            <article key={j} className={css.still} aria-label={`${j} 모양`}>
              <header className={css.stillHead}>
                <b className={css.big}>{j}</b>
                <span className={css.ex}>{word}</span>
                {glide && <span className={css.glide} aria-label={`${glide[0]}에서 ${glide[1]}로`}><span>{glide[0]}</span>→<span>{glide[1]}</span></span>}
              </header>
              <div className={css.stillViews}>
                <div className={css.well}><MouthFront params={p} ghost={ghost} label={`${j} 앞모습${ghost ? `, 점선은 시작 모양 ${glide?.[0] ?? 'ㅣ'}` : ''}`} /></div>
                <div className={css.well}><MouthSide params={p} label={`${j} 옆모습`} /></div>
              </div>
              <Meters params={p} />
              <p className={css.stillNote}>{l.notes[j]}</p>
              <Button variant="quiet" size="md" icon={<Play size={16} weight="fill" aria-hidden />} onClick={() => onShow(word)} className={css.stillPlay}>
                ‘{word}’ 움직임 보기
              </Button>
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
    <section className={`${page.card} ${css.compare}`} aria-labelledby="compare-h">
      <div className={css.sectionHead}>
        <h2 id="compare-h">나란히 비교</h2>
        <span className={page.meta}>두 입이 같은 시각에 말해요</span>
      </div>
      <ChoiceList
        name="lips-pair"
        legend="비교할 짝"
        layout="chips"
        choices={pairs.map((p, i) => ({ value: String(i), label: `${p.a} · ${p.b}` }))}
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
    <section className={`${page.card} ${css.cta}`} aria-labelledby="cta-h">
      <div className={css.ctaText}>
        <h2 id="cta-h">입만 보고 골라 보기</h2>
        <p className={page.note}>
          입모양을 보고 2–4개 중에서 골라요. 입으로 구별되지 않는 짝은 <b>점수에 넣지 않고</b> 왜 같은지 보여 줘요.
        </p>
        {p && p.state !== 'new' && (
          <p className={css.ctaState}>
            <b>{STATE_LABEL[p.state]}</b>
            {v && v.n > 0 && <span> · 입모양만 <span className="mono">{v.k}/{v.n}</span> · 연습 {p.sessions}번</span>}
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
      <div className={`${page.page} ${css.indexPage}`}>
        <PageHead back={{ to: '/practice', label: '연습' }} title="입모양 수업" lead="듣기의 힌트로 쓰는 ‘보는 법’ 6가지예요. 모든 입모양에는 글자를 함께 보여 줘요." actions={<PreviewBadge />} />
        <motion.div className={css.indexGrid} {...enter(1, calm)}>
          <LessonList progress={progress} wide />
          <p className={`${page.note} ${css.indexNote}`}>입모양만으로 구별되지 않는 소리도 있어요. 6번 수업에서 그 한계를 솔직하게 다뤄요.</p>
        </motion.div>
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
    <div className={page.page}>
      <PageHead
        back={{ to: '/practice/lips', label: '입모양 수업' }}
        code={`${l.n}/6`}
        title={<>{l.title} <span className={css.titleJamo}>{l.jamo.join('·')}</span></>}
        lead={l.summary}
        actions={<PreviewBadge />}
      />
      <div className={css.grid}>
        <aside className={css.side}>
          <LessonList current={l.id} progress={progress} />
        </aside>
        <div className={css.main}>
          {l.limit && <p className={`${css.limit} sq`}>{l.limit}</p>}
          <motion.div ref={viewer} className={css.anchor} {...enter(1, calm)}>
            <Viewer l={l} word={word} setWord={setWord} cue={cue} asked={{ face: params.get('face'), cam: params.get('cam') }} />
          </motion.div>
          {/* watch, then practise; the still shapes and the comparison below are there to study */}
          <motion.div {...enter(2, calm)}><PracticeCta l={l} p={progress[l.id as LessonId]} /></motion.div>
          <motion.div {...enter(3, calm)}><Stills l={l} onShow={show} /></motion.div>
          <motion.div {...enter(4, calm)}><Compare l={l} /></motion.div>
        </div>
      </div>
    </div>
  );
}
