import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link, useLocation, useParams, useSearchParams } from 'react-router';
import { AnimatePresence, m as motion } from 'motion/react';
import { ArrowClockwise, ArrowRight, Check, Eye, SpeakerHigh, X } from '@phosphor-icons/react';
import { unlock, audioContext } from '../../audio/engine';
import { haptic } from '../../lib/platform';
import { LIP_LESSONS, type LipLesson } from '../../data/curriculum';
import { LIP_CONTENT, type LessonId } from '../../lips/content';
import { buildLipDeck, deckSeed, requeue, type LipItem } from '../../lips/deck';
import { contrastPoint, looksSame, targetClass, type LipClass } from '../../lips/visemes';
import { lipReport, lipsProgress, nextLipStep, STATE_LABEL, useLipsPlayed, type NextStep } from '../../state/lips';
import { lipReviewActions } from '../../state/lipsReview';
import { practiceActions, usePractice, type SessionLog, type TrialLog } from '../../state/practice';
import { LipStage, useLipClock } from '../../components/lips/Stage';
import { SPEEDS, useClockTracks, type Speed } from '../../components/lips/Transport';
import { loadClip, soundReady, VOICE_NAME, type Clip } from '../../components/lips/sound';
import { trackFor } from '../../components/lips/tracks';
import { Button, ButtonLink } from '../../components/ui/Button';
import { GearButton, SettingsSheet, SheetField, SheetRules } from '../../components/session/SettingsSheet';
import { ProgressTicks } from '../../components/ui/ProgressTicks';
import { Segmented } from '../../components/ui/Segmented';
import { EASE_OUT, enter, useCalm } from '../../components/ui/useCalm';
import css from './LipsPractice.module.css';

type Mode = 'visual' | 'av';
/** '입만 | 소리와 입': 설정 시트 안에 숨어 있던 것을 빠르기 옆으로 꺼냈다(인공와우 사용자 검토 2026-12-09) */
const MODES: { value: Mode; label: string }[] = [
  { value: 'visual', label: '입만' },
  { value: 'av', label: '소리와 입' },
];
type Kind = 'correct' | 'miss' | 'alike';
type Answered = { picked: string; kind: Kind };

/** what each look class shows on the lips, for the feedback line */
const LOOK: Record<LipClass, string> = {
  lips: '입술이 한 번 닫혀요',
  round: '입술이 둥글게 모여요',
  spread: '입꼬리가 옆으로 가요',
  open: '턱이 크게 내려가요',
  teeth: '이가 가까이 보여요',
  tongue: '혀끝이 윗니 뒤에 닿아요',
  hidden: '입 안쪽 소리라 입술에는 안 보여요',
};

/** "‘바’는 입술이 한 번 닫혀요. " — what the lips do for this option, at the place the options differ */
function lookLine(word: string, options: string[]): string {
  const c = targetClass(word, options);
  return c ? `‘${word}’${josa(word, '은', '는')} ${LOOK[c]}. ` : '';
}

const josa = (w: string, a: string, b: string) => {
  const c = w.charCodeAt(w.length - 1) - 0xac00;
  return c >= 0 && c < 11172 && c % 28 ? a : b;
};

export function LipsPractice() {
  const { lesson } = useParams();
  const loc = useLocation();
  const l = LIP_LESSONS.find((x) => x.id === lesson);
  if (!l) {
    return (
      <div className={css.page}>
        <main className={css.intro}>
          <h1 className={css.h1}>없는 수업이에요</h1>
          <ButtonLink to="/practice?track=lips" variant="secondary">독화 수업 보기</ButtonLink>
        </main>
      </div>
    );
  }
  // a new visit to the same address (한 번 더) starts a fresh practice
  return <Practice key={loc.key} l={l} />;
}

function Practice({ l }: { l: LipLesson }) {
  const calm = useCalm();
  const id = l.id as LessonId;
  const [params] = useSearchParams();
  // 들어오자마자 기본값(입모양만, 보통 빠르기)으로 시작한다. 바꿀 것은 머리의 톱니(연습 설정)에서 (critique 2026-12-09)
  const [phase, setPhase] = useState<'item' | 'done'>('item');
  const [sheet, setSheet] = useState(false);
  const [mode, setMode] = useState<Mode>('visual');
  const [speed, setSpeed] = useState<Speed>(params.get('speed') === '0.5' || calm ? 0.5 : 1);
  const [sound, setSound] = useState<boolean | null>(null);
  const [startedAt] = useState(() => Date.now());
  const seed = useMemo(() => deckSeed(id, startedAt), [id, startedAt]);
  const [deck, setDeck] = useState<LipItem[]>(() => buildLipDeck(id, seed));
  const [index, setIndex] = useState(0);
  const [answered, setAnswered] = useState<Answered | null>(null);
  const trials = useRef<TrialLog[]>([]);
  const [log, setLog] = useState<SessionLog | null>(null);

  useEffect(() => {
    let live = true;
    soundReady().then((ok) => live && setSound(ok));
    return () => {
      live = false;
    };
  }, []);

  const save = useCallback(
    (end = Date.now()) => {
      if (!trials.current.length) return null;
      const out: SessionLog = {
        id: `l${startedAt.toString(36)}`,
        unit: `lips:${id}`,
        title: `입모양 연습, ${l.title}`,
        focus: l.jamo.join('·'),
        startedAt,
        endedAt: end,
        trials: [...trials.current],
        effort: null,
      };
      practiceActions.record(out);
      return out;
    },
    [id, l, startedAt],
  );

  const choose = (item: LipItem, picked: string, ms: number, heard: boolean) => {
    const correct = picked === item.answer;
    const kind: Kind = item.lookAlike ? 'alike' : correct ? 'correct' : 'miss';
    trials.current.push({
      at: Date.now(),
      contrast: item.contrast,
      options: item.options,
      answer: item.answer,
      picked,
      correct,
      retest: !!item.retest,
      hinted: heard,
      ms: Math.round(ms),
      voice: item.voice,
    });
    if (kind === 'miss') setDeck((d) => requeue(d, index, seed));
    // 간격 복습(1·3·7일, 입으로 볼 것): 첫 시도에서 틀린 짝을 넣고, 입만 보고 맞히면 앞으로 보낸다(입으로 같은 짝은 빼고)
    if (!item.retest && kind === 'miss') lipReviewActions.miss({ say: item.answer, vs: picked, from: 'lips' });
    if (!item.retest && kind === 'correct' && !heard) lipReviewActions.hit(item.answer, item.options);
    setAnswered({ picked, kind });
    haptic(kind === 'correct' ? 'success' : 'retry');
  };

  const next = () => {
    if (index + 1 >= deck.length) {
      setLog(save());
      setPhase('done');
      return;
    }
    setIndex((i) => i + 1);
    setAnswered(null);
  };

  const close = (
    <Link to={`/practice/lips/${id}`} className={css.close} aria-label={phase === 'item' ? '연습 그만하기 (지금까지 한 건 저장돼요)' : '수업으로 돌아가기'} onClick={() => phase === 'item' && save()}>
      <X size={24} weight="bold" />
    </Link>
  );

  if (phase === 'done') return <Done l={l} log={log} mode={mode} close={close} />;

  const item = deck[index]!;
  return (
    <div className={css.page}>
      <header className={css.top} data-run>
        {close}
        <ProgressTicks total={deck.length} index={index} label="입모양 연습 진행" keys={deck.map((d) => d.key)} marked={(i) => !!deck[i]?.retest} addedText={(n) => `틀린 문제 ${n}개가 조금 뒤에 다시 나와요`} addedPill={false} />
        <GearButton open={sheet} onOpen={() => setSheet(true)} />
      </header>
      <SettingsSheet open={sheet} onClose={() => setSheet(false)}>
        {!sound && (
          <SheetField label="보는 방법" note="소리와 함께 보기는 녹음이 준비되면 열려요.">
            <p className={css.sheetValue}><Eye size={20} aria-hidden /> 입모양만</p>
          </SheetField>
        )}
        <SheetRules rules={[
          `${deck.length}문제예요. 쉬운 짝부터, 뒤로 갈수록 이 수업의 짝이 나와요.`,
          '입으로 같은 짝은 점수에 넣지 않고, 왜 같은지 보여 줘요.',
          '틀리면 두 입을 천천히 나란히 보고, 조금 뒤 다시 나와요.',
          ...(sound ? ['‘익숙해요’는 입만 보고 고른 문제로만 세요. 소리와 입은 기계 생성 음성과 함께 보고, 보통 빠르기에서만 소리가 나요.'] : []),
          '틀린 짝은 다음 날 복습의 ‘입으로 볼 것’에 다시 나와요.',
        ]} />
      </SettingsSheet>
      <Item
        key={`${item.key}-${mode}`}
        l={l}
        item={item}
        mode={mode}
        sound={sound}
        setMode={(m) => {
          if (m === 'av') {
            void unlock(); // a tap: the browser lets the voice play from here on
            setSpeed(1); // the voice plays at 보통 only
          }
          setMode(m);
        }}
        speed={speed}
        setSpeed={setSpeed}
        answered={answered}
        onChoose={choose}
        onNext={next}
        last={index + 1 >= deck.length}
      />
    </div>
  );
}

/** One item: watch (autoplay), pick, then feedback that replays target and pick side by side, slowed. */
function Item({
  l, item, mode, sound, setMode, speed, setSpeed, answered, onChoose, onNext, last,
}: {
  l: LipLesson; item: LipItem; mode: Mode; sound: boolean | null; setMode: (m: Mode) => void; speed: Speed; setSpeed: (s: Speed) => void; answered: Answered | null;
  onChoose: (item: LipItem, picked: string, ms: number, heard: boolean) => void; onNext: () => void; last: boolean;
}) {
  const calm = useCalm();
  const { clock, playing } = useLipClock('practice');
  const shownAt = useRef(performance.now());
  const heard = useRef(false);
  const nextBtn = useRef<HTMLButtonElement>(null);
  // a new item starts at the top: the mouth pauses itself when it is scrolled out of view
  useEffect(() => {
    window.scrollTo(0, 0); // (scrollTo returns a promise in newer browsers: keep it out of the effect's return)
  }, []);
  // after an answer: keep the mouth (now the comparison) in view, focus 다음 without jumping to it
  useEffect(() => {
    if (!answered) return;
    nextBtn.current?.focus({ preventScroll: true });
    window.scrollTo({ top: 0, behavior: calm ? 'auto' : 'smooth' });
  }, [answered, calm]);

  // sound + mouth: the clip, and the speed that makes the mouth's speech as long as the voice in it
  const [clip, setClip] = useState<Clip | null | undefined>(mode === 'av' ? undefined : null);
  useEffect(() => {
    if (mode !== 'av') return;
    let live = true;
    loadClip(item.answer, item.voice).then((c) => live && setClip(c));
    return () => {
      live = false;
    };
  }, [mode, item]);
  const withSound = !!clip && speed === 1 && !answered;
  const matched = useMemo(() => {
    if (!clip) return null;
    const base = trackFor(item.answer, 1);
    const s = (base.speech[1] - base.speech[0]) / Math.max(0.05, clip.offset - clip.onset);
    return Math.round(Math.min(1.6, Math.max(0.6, s)) * 20) / 20;
  }, [clip, item.answer]);

  const compare = answered && answered.picked !== item.answer;
  const words = compare ? [item.answer, answered.picked] : [item.answer];
  const tSpeed = compare ? 0.5 : withSound && matched ? matched : speed;
  const tracks = useClockTracks(clock, words, tSpeed);

  useEffect(() => {
    clock.setAudio(withSound && clip ? { buf: clip.buf, at: tracks[0]!.speech[0] - clip.onset } : null);
  }, [clock, withSound, clip, tracks]);

  // answers open once the mouth has said the word once
  const [seen, setSeen] = useState(false);
  useEffect(
    () =>
      clock.subscribe((t) => {
        if (t >= tracks[0]!.speech[1] - 0.02) setSeen(true);
      }),
    [clock, tracks],
  );

  const play = useCallback(() => {
    if (withSound && audioContext().state === 'running') heard.current = true;
    clock.restart();
  }, [clock, withSound]);

  // autoplay when the item appears (after the clip, in sound mode) and when the comparison opens
  const ready = mode !== 'av' || clip !== undefined;
  useEffect(() => {
    if (!ready || answered) return;
    const id = window.setTimeout(play, calm ? 300 : 550);
    return () => window.clearTimeout(id);
  }, [ready, answered, play, calm]);
  useEffect(() => {
    if (!compare) return;
    const id = window.setTimeout(() => clock.restart(), 350);
    return () => window.clearTimeout(id);
  }, [compare, clock]);

  // keys: 1–4 pick, Enter = next
  const pick = useCallback(
    (opt: string) => {
      if (answered || !seen) return;
      clock.pause();
      onChoose(item, opt, performance.now() - shownAt.current, heard.current);
    },
    [answered, seen, clock, onChoose, item],
  );
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (document.querySelector('dialog[open]')) return; // the settings sheet is open: its keys are its own
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return;
      const n = Number(e.key);
      if (n >= 1 && n <= item.options.length) pick(item.options[n - 1]!);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [item, pick]);

  const point = contrastPoint(item.options);
  const cls = targetClass(item.answer, item.options);
  const where = point && point.pos !== '음절' ? `${point.pos} ${point.jamo[item.options.indexOf(item.answer)] ?? ''}` : '';
  const alikeSet = item.options.filter((o) => o === item.answer || looksSame(o, item.answer));
  const same = LIP_CONTENT[l.id]?.same;

  return (
    <main className={css.main} data-answered={answered ? answered.kind : undefined}>
      <section className={css.watch} aria-label="말하는 입">
        <div className={css.stages} data-n={tracks.length}>
          {tracks.map((tr, i) => (
            <LipStage
              key={i}
              clock={clock}
              track={tr}
              label={!answered ? '말하는 입, 앞모습과 옆모습' : `‘${words[i]}’를 말하는 입`}
              size={tracks.length > 1 ? 'md' : 'lg'}
              caption={answered ? 'word' : 'none'}
              tag={tracks.length > 1 ? (i === 0 ? '정답' : '고른 것') : undefined}
              narrowFront={tracks.length > 1}
              tapToPlay={() => (playing ? clock.pause() : answered ? clock.restart() : play())}
            />
          ))}
        </div>
        <div className={css.watchBar}>
          <Button
            variant="secondary"
            size="lg"
            icon={playing ? undefined : <ArrowClockwise size={20} weight="bold" aria-hidden />}
            onClick={() => (playing ? clock.pause() : answered ? clock.restart() : play())}
            className={css.replay}
          >
            {playing ? '멈추기' : compare ? '같이 다시 보기' : '다시 보기'}
          </Button>
          {!compare && <Segmented label="빠르기" value={speed} options={SPEEDS} onChange={setSpeed} />}
          {compare && <span className={css.slow}>천천히 0.5×로 나란히</span>}
          {sound && !answered && <div className={css.modeBar}><Segmented label="보는 방법" value={mode} options={MODES} onChange={setMode} /></div>}
        </div>
        <p className={css.modeLine}>
          {mode === 'av' && clip ? (
            <>
              <SpeakerHigh size={16} aria-hidden /> 기계 생성 음성, {VOICE_NAME[clip.voice]}
              {speed !== 1 && !answered && <span>천천히에서는 소리 없이 입만 봐요</span>}
            </>
          ) : mode === 'av' && clip === null ? (
            <><Eye size={16} aria-hidden /> 이 낱말은 녹음이 없어 입모양만 봐요</>
          ) : (
            <><Eye size={16} aria-hidden /> 소리 없이 입모양만 봐요</>
          )}
        </p>
      </section>

      <section className={css.answerCol} aria-label="보기">
        <div className={css.prompt}>
          {sound === false && <p className={css.honest}><b>입모양만으로 연습해요.</b> 소리와 함께 보기는 녹음이 준비되면 열려요.</p>}
          {item.retest && <span className={css.badge}><ArrowClockwise size={16} weight="bold" aria-hidden />다시 나온 문제</span>}
          <h1 className={css.h1}>입모양을 보고 골라 주세요</h1>
          {item.cue && <p className={css.cue}><b>힌트</b> {item.cue}</p>}
        </div>
        <div className={css.options} data-n={item.options.length}>
          {item.options.map((opt, i) => {
            const isPicked = answered?.picked === opt;
            const isAnswer = opt === item.answer;
            const state = !answered
              ? 'idle'
              : isPicked && isAnswer
                ? answered.kind === 'alike' ? 'lucky' : 'correct'
                : isPicked
                  ? answered.kind === 'alike' ? 'same' : 'retry'
                  : isAnswer
                    ? 'reveal'
                    : answered.kind === 'alike' && alikeSet.includes(opt) ? 'same' : 'dim';
            return (
              <motion.button
                key={opt}
                type="button"
                className={css.opt}
                data-state={state}
                data-testanswer={import.meta.env.DEV && isAnswer ? '1' : undefined}
                disabled={!!answered || !seen}
                onClick={() => pick(opt)}
                whileTap={calm || answered ? undefined : { scale: 0.96 }}
                data-key={i + 1}
                aria-keyshortcuts={String(i + 1)}
              >
                <span className={css.syl}>{opt}</span>
                {state === 'correct' && <><Check className={css.mark} size={24} weight="bold" aria-hidden /><span className="visually-hidden">, 맞았어요</span></>}
                {state === 'retry' && <><ArrowClockwise className={css.mark} size={22} weight="bold" aria-hidden /><span className="visually-hidden">, 고른 답</span></>}
                {state === 'reveal' && <span className={css.tag}>정답</span>}
                {(state === 'same' || state === 'lucky') && <span className={css.tagQuiet}>같은 입</span>}
              </motion.button>
            );
          })}
        </div>
        {!answered && !seen && <p className={css.hint}><Eye size={18} aria-hidden /> 먼저 입을 끝까지 봐요</p>}

        <AnimatePresence>
          {answered && (
            <motion.div
              key="fb"
              className={css.feedback}
              data-tone={answered.kind}
              initial={calm ? { opacity: 0 } : { opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.28, ease: EASE_OUT }}
              aria-live="polite"
            >
              {answered.kind === 'correct' && (
                <>
                  <p className={css.fbTitle}>맞았어요. <b>‘{item.answer}’</b>예요.</p>
                  <p className={css.fbSub}>{cls ? `${where ? `${where}: ` : ''}${LOOK[cls]}.` : '잘 봤어요.'}{item.cue ? ` 힌트로도 알 수 있어요.` : ''}</p>
                </>
              )}
              {answered.kind === 'miss' && (
                <>
                  <p className={css.fbTitle}><b>‘{item.answer}’</b>였어요. ‘{answered.picked}’{josa(answered.picked, '을', '를')} 골랐어요.</p>
                  <p className={css.fbSub}>
                    {lookLine(item.answer, item.options)}
                    {lookLine(answered.picked, item.options)}
                    두 입을 천천히 나란히 봐요.{item.retest ? '' : ' 이 문제는 조금 뒤에 한 번 더 나와요.'}
                  </p>
                </>
              )}
              {answered.kind === 'alike' && (
                <>
                  <p className={css.fbTitle}><b>{alikeSet.map((o) => `‘${o}’`).join(', ')}</b>{josa(alikeSet[alikeSet.length - 1]!, '은', '는')} 입모양이 같아요.</p>
                  <p className={css.fbSub}>
                    {answered.picked === item.answer ? '맞혔지만 입만으로는 알 수 없는 차이예요.' : `‘${item.answer}’였어요. 입만 보고는 구별할 수 없어요.`} 그래서 이 문제는 점수에 넣지 않아요.
                  </p>
                  <p className={css.fbMore}>{item.cue ? `대화에서는 앞뒤 말로 알아요. 여기서는 ‘${item.cue}’가 그 역할을 해요.` : (same ?? '대화에서는 앞뒤 말과 소리로 알아요.')}</p>
                </>
              )}
              <Button
                ref={nextBtn}
                variant={answered.kind === 'correct' ? 'primary' : 'secondary'}
                size="lg"
                className={css.next}
                onClick={onNext}
                icon={<ArrowRight size={20} weight="bold" aria-hidden />}
              >
                {last ? '결과 보기' : '다음'}
              </Button>
            </motion.div>
          )}
        </AnimatePresence>
      </section>
    </main>
  );
}

const STEP_TEXT = (s: NextStep, l: LipLesson): { title: string; desc: string; to: string; cta: string } => {
  switch (s.kind) {
    case 'slower':
      return { title: '천천히 한 번 더', desc: '이번엔 헷갈린 문제가 많았어요. 0.5×로 같은 연습을 한 번 더 해요.', to: `/practice/lips/${l.id}/practice?speed=0.5`, cta: '0.5×로 다시 연습' };
    case 'lesson': {
      const nx = LIP_LESSONS.find((x) => x.id === s.lesson)!;
      return { title: `다음 수업: ${nx.title}`, desc: '이 수업은 익숙해졌어요. 다음 모양으로 넘어가요.', to: `/practice/lips/${nx.id}`, cta: '다음 수업 보기' };
    }
    case 'listen':
      return { title: '소리와 함께 익히기', desc: '입으로 구별되지 않는 짝이 많았어요. 이 소리들은 듣기 연습과 함께 익혀요.', to: '/practice?track=listen', cta: '듣기 연습으로' };
    default:
      return { title: '다른 날 한 번 더', desc: '‘익숙해요’는 다른 날에도 입만 보고 맞힐 때 붙어요. 헷갈린 짝은 1일·3일·7일 뒤 복습에 다시 나와요.', to: `/practice/lips/${l.id}/practice`, cta: '한 번 더 연습' };
  }
};

/** The lips completion panel: what you got, which sets looked alike, one next step. */
function Done({ l, log, mode, close }: { l: LipLesson; log: SessionLog | null; mode: Mode; close: ReactNode }) {
  const calm = useCalm();
  const sessions = usePractice((s) => s.sessions);
  const played = useLipsPlayed();
  const id = l.id as LessonId;
  const progress = useMemo(() => lipsProgress(sessions, played), [sessions, played]);
  const report = useMemo(() => (log ? lipReport(log) : null), [log]);
  if (!log || !report) return null;
  const step = STEP_TEXT(nextLipStep(id, report, progress), l);
  const p = progress[id];
  const av = mode === 'av' && log.trials.some((t) => t.hinted);
  return (
    <div className={css.page}>
      <header className={css.top}>{close}</header>
      <main className={css.done}>
        <motion.div className={css.doneHead} {...enter(0, calm)}>
          <span className={css.code}>{l.title}</span>
          <h1 className={css.h1}>연습을 마쳤어요</h1>
        </motion.div>

        <motion.section className={css.score} aria-label="이번 결과" {...enter(1, calm)}>
          <p className={css.scoreBig}>
            <span className="mono">{report.correct}</span><i>/</i><span className="mono">{report.scored}</span>
          </p>
          <div className={css.scoreText}>
            <span className={css.scoreBar} role="img" aria-label={`점수에 넣은 ${report.scored}문제 중 ${report.correct}개 맞았어요`}>
              <i style={{ width: `${(report.correct / Math.max(1, report.scored)) * 100}%` }} />
            </span>
            <p>점수에 넣은 {report.scored}문제 중 {report.correct}개를 입모양으로 맞혔어요.</p>
            {av && <p className={css.small}>소리와 함께 본 연습이라 ‘익숙해요’에는 세지 않아요.</p>}
          </div>
        </motion.section>

        <motion.section className={css.details} aria-label="이번 연습 자세히" {...enter(2, calm)}>
          <ul className={css.detailList}>
            {report.alike.length > 0 && (
              <li>
                <b className={css.dTitle}>입모양이 같은 짝</b>
                <span className={css.sets}>
                  {report.alike.map((a) => <span key={a.options.join('')} className={css.same}>{[...a.options].sort().join(', ')}</span>)}
                </span>
                <span className={css.dNote}>점수에 넣지 않았어요. 대화에서는 앞뒤 말로 알아요.</span>
              </li>
            )}
            {report.confused.length > 0 && (
              <li>
                <b className={css.dTitle}>헷갈린 것</b>
                <span className={css.sets}>
                  {report.confused.map((c) => (
                    <span key={c.answer + c.picked} className={css.pairChip}>
                      <span aria-hidden className={css.pairInner}>{c.answer}<ArrowRight size={12} weight="bold" />{c.picked}{c.n > 1 && <b className="mono"> ×{c.n}</b>}</span>
                      <span className="visually-hidden">‘{c.answer}’{josa(c.answer, '을', '를')} ‘{c.picked}’{josa(c.picked, '으로', '로')} {c.n}번 봤어요</span>
                    </span>
                  ))}
                </span>
                <span className={css.dNote}>정답 → 고른 것. 내일 복습의 ‘입으로 볼 것’에 다시 나와요.</span>
              </li>
            )}
            {report.retests > 0 && (
              <li className={css.dRow}>
                <span><b className={css.dTitle}>다시 나온 문제</b><span className={css.dNote}>틀린 문제를 한 번 더 봤어요.</span></span>
                <span className={`${css.dValue} mono`}>{report.retestOk}/{report.retests}</span>
              </li>
            )}
            {p && (
              <li className={css.dRow}>
                <span>
                  <b className={css.dTitle}>이 수업</b>
                  <span className={css.dNote}>{p.visual.n ? `입모양만 맞힌 수 ${p.visual.k}/${p.visual.n}, 연습 ${p.sessions}번` : `연습 ${p.sessions}번`}</span>
                </span>
                <span className={css.state} data-state={p.state}>{p.state === 'familiar' && <Check size={14} weight="bold" aria-hidden />}{STATE_LABEL[p.state]}</span>
              </li>
            )}
          </ul>
        </motion.section>

        <motion.section className={css.nextStep} aria-labelledby="next-h" {...enter(3, calm)}>
          <div>
            <h2 id="next-h">{step.title}</h2>
            <p>{step.desc}</p>
          </div>
          <div className={css.nextActions}>
            <ButtonLink to={step.to} variant="primary" size="lg" icon={<ArrowRight size={20} weight="bold" aria-hidden />}>{step.cta}</ButtonLink>
            <ButtonLink to={`/practice/lips/${l.id}`} variant="secondary" size="lg">수업으로 돌아가기</ButtonLink>
          </div>
        </motion.section>
      </main>
    </div>
  );
}
