import { useEffect, useId, useMemo, useRef, useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router';
import { AnimatePresence, m as motion } from 'motion/react';
import { ArrowClockwise, ArrowRight, Check, Eye, EyeSlash, Pause, Play } from '@phosphor-icons/react';
import { syllableAt, type Track } from '@liplab/avatar-motion';
import { Mover } from '../../components/lips/Mover';
import { useLipClock } from '../../components/lips/Stage';
import { useClockTracks, type Speed } from '../../components/lips/Transport';
import type { LipClock } from '../../components/lips/clock';
import { Button } from '../../components/ui/Button';
import { Panel } from '../../components/ui/Panel';
import { Segmented } from '../../components/ui/Segmented';
import { SheetHead } from '../../components/ui/SheetHead';
import { useCalm } from '../../components/ui/useCalm';
import { SAY_MAX, SAY_OUT, SAY_PAIRS, cleanGuess, cleanSay, guessOptions, hasDropped, nextGuess, recentSays, rememberSay } from '../../lips/say';
import { looksSame } from '../../lips/visemes';
import { dueLips, lipReviewActions, lipReviewId, lipReviewStore, useLipReview, type LipReviewFrom } from '../../state/lipsReview';
import css from './LipsSay.module.css';

const SPEEDS = [
  { value: 0.5 as Speed, label: '천천히' },
  { value: 1 as Speed, label: '보통' },
];
const EASE = [0.22, 1, 0.36, 1] as const;

/**
 * 음절마다 뒤에 띄어쓰기가 오는지: 적은 말의 띄어쓰기를 음절 줄에 되살린다.
 * 음절 수가 글자 수와 다르면 띄우지 않는다.
 */
function gapsAfter(text: string, n: number): boolean[] {
  const out: boolean[] = [];
  for (const ch of text) {
    if (ch === ' ') { if (out.length) out[out.length - 1] = true; } else out.push(false);
  }
  return out.length === n ? out : Array<boolean>(n).fill(false);
}

/** 말하는 말: 지금 소리 나는 음절에 옵틱 틸 밑줄(매 프레임 React 렌더 없이). 가린 때는 음절마다 빈 칸 하나 */
function Spoken({ clock, track, text, hide = false }: { clock: LipClock; track: Track; text: string; hide?: boolean }) {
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
  const gaps = gapsAfter(text, track.syllables.length);
  return (
    <span className={css.spoken} lang="ko" data-hide={hide || undefined} aria-hidden={hide || undefined}>
      {track.syllables.map((y, i) => (
        <span key={i} ref={(el) => { syl.current[i] = el; }} data-s="rest" data-gap={gaps[i] || undefined}>{hide ? '' : y.text}</span>
      ))}
    </span>
  );
}

/* ── 맞혀 보기 ─────────────────────────────────────────── */

type FromReview = { or?: string; from: LipReviewFrom; show?: string };
type Guess = { answer: string; options: string[]; picked: string | null; round: number; review: FromReview | null };

function guessFor(answer: string, round: number, review: FromReview | null): Guess {
  return { answer, options: guessOptions(answer, { vs: review?.or, salt: String(round) }), picked: null, round, review };
}

/** 오늘 다시 볼 '입으로 볼 것' 다음 하나(없으면 null) */
function nextDue(now = Date.now()): (FromReview & { say: string }) | null {
  const it = dueLips(lipReviewStore.get().items, now)[0];
  return it ? { say: it.say, or: it.vs, from: it.from, show: it.show } : null;
}

function GuessPanel({ g, dueLeft, onPick, onNext, onCompare, onStop }: {
  g: Guess; dueLeft: number; onPick: (o: string) => void; onNext: () => void; onCompare: () => void; onStop: () => void;
}) {
  const calm = useCalm();
  const answered = g.picked !== null;
  const ok = g.picked === g.answer;
  const short = g.options.every((o) => o.length <= 3);
  const next = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (answered) next.current?.focus({ preventScroll: true });
  }, [answered]);
  return (
    <Panel
      title={`${g.review ? '입으로 볼 것' : '맞혀 보기'}: 어느 말이었나요?`}
      titleId="guess-h"
      action={
        <Button variant="quiet" size="md" onClick={onStop}>
          그만하기
        </Button>
      }
    >
      <div className={css.guess}>
        <div className={css.guessOpts} data-short={short || undefined} role="group" aria-labelledby="guess-h">
          {g.options.map((o) => {
            const state = !answered ? undefined : o === g.answer ? 'best' : o === g.picked ? 'picked' : 'rest';
            return (
              <motion.button
                key={o}
                type="button"
                className={css.guessOpt}
                data-state={state}
                aria-pressed={g.picked === o}
                aria-disabled={answered || undefined}
                whileTap={calm || answered ? undefined : { scale: 0.98 }}
                transition={{ type: 'spring', stiffness: 520, damping: 38 }}
                onClick={() => { if (!answered) onPick(o); }}
              >
                <span lang="ko">{o}</span>
                {state === 'best' && <span className={css.guessMark} data-ok aria-label="정답"><Check size={16} weight="bold" /></span>}
                {state === 'picked' && <span className={css.guessMark} aria-label="고른 말">↺</span>}
              </motion.button>
            );
          })}
        </div>
        <AnimatePresence initial={false}>
          {answered && (
            <motion.p
              className={css.guessSaid}
              data-ok={ok || undefined}
              role="status"
              initial={calm ? { opacity: 0 } : { opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.22, ease: EASE }}
            >
              {ok ? '맞아요. 입으로 잡았어요.' : '내일 복습에 다시 나와요.'}
            </motion.p>
          )}
        </AnimatePresence>
        {answered && (
          <div className={css.guessFoot}>
            <Button ref={next} variant="primary" size="lg" onClick={onNext} iconEnd={<ArrowRight size={18} weight="bold" aria-hidden />}>
              {dueLeft > 0 ? <>다음 복습 <span className="num">{dueLeft}</span>개</> : '다음 문제'}
            </Button>
            {!ok && <Button variant="secondary" size="lg" onClick={onCompare}>두 입 견주기</Button>}
          </div>
        )}
      </div>
    </Panel>
  );
}

/**
 * 아무 말 입모양(v6 Framed Sheet, 결정 0024):
 * 실시간 3D 얼굴 무대(7) + 입력·헷갈리는 짝·자주 듣는 말·최근 본 말(5)의 7:5 닫힌 그리드.
 * Lips.tsx와 동일한 무대 문법과 SheetHead 주 동작('글자 없이 맞혀 보기')을 쓴다.
 */
export function LipsSay() {
  const [params, setParams] = useSearchParams();
  const a = cleanSay(params.get('text') ?? '') || '안녕하세요';
  const b = cleanSay(params.get('vs') ?? '');
  const [two, setTwo] = useState(Boolean(b));
  const [draftA, setDraftA] = useState(a);
  const [draftB, setDraftB] = useState(b);
  const [recent, setRecent] = useState(recentSays);
  const queue = useLipReview();
  const dueCount = useMemo(() => dueLips(queue, Date.now()).length, [queue]);
  const [guess, setGuess] = useState<Guess | null>(() => {
    const ask = cleanGuess(params.get('guess'));
    if (!ask) return null;
    const or = cleanGuess(params.get('or')) || undefined;
    const it = lipReviewStore.get().items.find((x) => x.id === lipReviewId(ask, or));
    return guessFor(ask, 0, { or, from: it?.from ?? 'say', show: it?.show });
  });
  const words = guess ? [guess.answer] : two && b ? [a, b] : [a];
  const { clock, playing } = useLipClock('say');
  const [speed, setSpeed] = useState<Speed>(0.5);
  const tracks = useClockTracks(clock, words, speed);
  const [go, setGo] = useState(() => (guess ? 1 : 0));
  const [hide, setHide] = useState(false);
  const [shown, setShown] = useState(false);
  const idA = useId();
  const idB = useId();
  const stageRef = useRef<HTMLElement>(null);

  useEffect(() => {
    if (go > 0) clock.restart();
  }, [go, clock]);

  const show = (x: string, y = '') => {
    const ca = cleanSay(x);
    const cb = cleanSay(y);
    if (!ca) return;
    setGuess(null);
    setDraftA(ca);
    setDraftB(cb);
    setTwo(Boolean(cb));
    setParams(cb ? { text: ca, vs: cb } : { text: ca }, { replace: true, preventScrollReset: true });
    rememberSay(ca);
    if (cb) rememberSay(cb);
    setRecent(recentSays());
    setGo((n) => n + 1);
    setShown(false);
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    show(draftA, two ? draftB : '');
  };

  const startGuess = (round = 0, last: string | null = null) => {
    const due = nextDue();
    const g = due ? guessFor(due.say, round, { or: due.or, from: due.from, show: due.show }) : guessFor(nextGuess(round, last), round, null);
    setGuess(g);
    setParams(g.review ? { guess: g.answer, ...(g.review.or ? { or: g.review.or } : {}) } : {}, { replace: true, preventScrollReset: true });
    setGo((n) => n + 1);
    stageRef.current?.scrollIntoView({ behavior: 'auto', block: 'nearest' });
  };
  const pickGuess = (o: string) => {
    if (!guess || guess.picked !== null) return;
    clock.pause();
    const r = guess.review;
    if (o === guess.answer) lipReviewActions.hit(guess.answer, guess.options);
    else if (r) lipReviewActions.miss({ say: guess.answer, vs: r.or, show: r.show, from: r.from });
    else lipReviewActions.miss({ say: guess.answer, vs: o, from: 'say' });
    setGuess({ ...guess, picked: o });
  };
  const stopGuess = () => {
    setGuess(null);
    setParams(two && b ? { text: a, vs: b } : { text: a }, { replace: true, preventScrollReset: true });
  };

  const atEnd = !playing && clock.t >= clock.duration - 1e-3 && go > 0;
  const pair = words.length === 2;
  const alike = pair && looksSame(words[0]!, words[1]!);
  const dropped = hasDropped(draftA) || (two && hasDropped(draftB));
  const veiled = !!guess && guess.picked === null;

  return (
    <div className={css.page}>
      <SheetHead
        back={{ to: '/practice?track=lips', label: '독화' }}
        title="아무 말 입모양"
        actions={
          !guess ? (
            <Button
              variant="primary"
              size="lg"
              onClick={() => startGuess()}
              iconEnd={<ArrowRight size={18} weight="bold" aria-hidden />}
            >
              {dueCount > 0 ? <>입으로 볼 것 <span className="num">{dueCount}</span>개 맞혀 보기</> : '글자 없이 맞혀 보기'}
            </Button>
          ) : undefined
        }
      />

      <div className={css.grid}>
        <section ref={stageRef} className={css.stageCol} aria-label="말하는 얼굴">
          <div className={css.stage}>
            <div className={css.stageTop}>
              <span className={css.stageKind}>{guess ? '맞혀 보기' : pair ? '두 말 견주기' : '한 말 보기'}</span>
              <span className={css.madeTag}>기계로 만든 입</span>
            </div>

            <div className={css.faces} data-two={pair || undefined}>
              {tracks.map((t, i) => (
                <figure key={`${words[i]}-${i}`} className={css.face}>
                  <div className={css.mover}>
                    <Mover
                      clock={clock}
                      track={t!}
                      label={veiled ? '소리 없이 말하는 얼굴' : `‘${words[i]}’를 말하는 입`}
                      size="fill"
                      onTap={() => clock.restart()}
                    />
                  </div>
                  <figcaption className={css.cap}>
                    {veiled ? (
                      <>
                        <Spoken clock={clock} track={t!} text={words[i]!} hide />
                        <span className="visually-hidden">글자는 고른 뒤에 보여요</span>
                      </>
                    ) : hide && !shown && !guess ? (
                      <Button
                        variant="secondary"
                        size="md"
                        icon={<Eye size={18} weight="bold" aria-hidden />}
                        onClick={() => setShown(true)}
                      >
                        글자 보기
                      </Button>
                    ) : (
                      <Spoken clock={clock} track={t!} text={words[i]!} />
                    )}
                  </figcaption>
                </figure>
              ))}
            </div>

            {pair && (
              <p className={css.verdict} data-same={alike || undefined} role="status">
                {alike ? '입으로는 거의 같아요. 말의 흐름이나 상황으로 가려야 해요.' : '입으로 달라 보여요. 차이 나는 순간을 천천히 봐요.'}
              </p>
            )}

            <div className={css.controls}>
              <Button
                variant="secondary"
                size="md"
                icon={playing ? <Pause size={18} weight="fill" aria-hidden /> : atEnd ? <ArrowClockwise size={18} weight="bold" aria-hidden /> : <Play size={18} weight="fill" aria-hidden />}
                onClick={() => (atEnd ? clock.restart() : clock.toggle())}
              >
                {playing ? '멈추기' : atEnd ? '다시 보기' : '보기'}
              </Button>
              <Segmented label="빠르기" value={speed} options={SPEEDS} onChange={setSpeed} />
              {!guess && (
                <button
                  type="button"
                  className={css.hideBtn}
                  aria-pressed={hide}
                  onClick={() => { setHide((v) => !v); setShown(false); }}
                >
                  <EyeSlash size={18} weight="bold" aria-hidden />
                  글자 가리기
                </button>
              )}
            </div>
          </div>
        </section>

        <div className={css.side}>
          {guess ? (
            <GuessPanel
              g={guess}
              dueLeft={dueCount}
              onPick={pickGuess}
              onNext={() => startGuess(guess.round + 1, guess.answer)}
              onCompare={() => show(guess.answer, guess.picked ?? '')}
              onStop={stopGuess}
            />
          ) : (
            <>
              <Panel
                title="직접 적고 보기"
                titleId="say-input-h"
                action={
                  <button type="button" className={css.toggle} aria-pressed={two} onClick={() => setTwo((v) => !v)}>
                    {two ? '한 말만 보기' : '두 말 견주기'}
                  </button>
                }
              >
                <form className={css.form} onSubmit={submit}>
                  <label htmlFor={idA} className={css.label}>볼 말</label>
                  <div className={css.inputRow}>
                    <input
                      id={idA}
                      className={css.input}
                      value={draftA}
                      maxLength={SAY_MAX + 10}
                      onChange={(e) => setDraftA(e.target.value)}
                      placeholder="예: 김민지 선생님"
                      autoComplete="off"
                      enterKeyHint="go"
                      lang="ko"
                    />
                    {!two && (
                      <button type="submit" className={css.go} aria-label="이 말로 보기">
                        <ArrowRight size={20} weight="bold" aria-hidden />
                      </button>
                    )}
                  </div>
                  {two && (
                    <>
                      <label htmlFor={idB} className={css.label}>견줄 말</label>
                      <div className={css.inputRow}>
                        <input
                          id={idB}
                          className={css.input}
                          value={draftB}
                          maxLength={SAY_MAX + 10}
                          onChange={(e) => setDraftB(e.target.value)}
                          placeholder="예: 김민희 선생님"
                          autoComplete="off"
                          enterKeyHint="go"
                          lang="ko"
                        />
                        <button type="submit" className={css.go} aria-label="두 말로 보기">
                          <ArrowRight size={20} weight="bold" aria-hidden />
                        </button>
                      </div>
                    </>
                  )}
                  {dropped && <p className={css.warn} role="status">한글만 입모양으로 바꿔요. 숫자·영문·기호는 빼고 보여 줘요.</p>}
                </form>
              </Panel>

              <Panel title="입으로 헷갈리는 짝" titleId="say-pairs">
                <ul className={css.chips}>
                  {SAY_PAIRS.map(([x, y]) => (
                    <li key={x}>
                      <button type="button" className={css.chip} onClick={() => show(x, y)}>
                        {x}<i aria-hidden>·</i>{y}
                        <span className="visually-hidden"> 견주기</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </Panel>

              <Panel title="밖에서 자주 듣는 말" titleId="say-out">
                <ul className={css.chips}>
                  {SAY_OUT.map((w) => (
                    <li key={w}>
                      <button type="button" className={css.chip} onClick={() => show(w)}>
                        {w}
                      </button>
                    </li>
                  ))}
                </ul>
              </Panel>

              {recent.length > 0 && (
                <Panel title="최근 본 말" titleId="say-recent" flush>
                  <ul className={css.recent}>
                    {recent.slice(0, 3).map((w) => (
                      <li key={w}>
                        <button type="button" className={css.recentRow} onClick={() => show(w)}>
                          <span className={css.recentText}>{w}</span>
                          <span className={css.recentGo}>
                            <Play size={15} weight="fill" aria-hidden />
                            다시 보기
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </Panel>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
