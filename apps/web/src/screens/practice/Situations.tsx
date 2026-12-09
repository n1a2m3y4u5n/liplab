import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode, type RefObject } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { m as motion, AnimatePresence } from 'motion/react';
import { ArrowClockwise, ArrowRight, CaretRight, Check, Pause, Phone, Play } from '@phosphor-icons/react';
import { syllableAt, type Track } from '@liplab/avatar-motion';
import { PACKS, type Phrase, type RepairScenario } from '../../data/curriculum';
import { cardActions, useCards } from '../../state/cards';
import { markOpened } from '../../state/opened';
import { useProfile } from '../../state/profile';
import { Mover } from '../../components/lips/Mover';
import { useLipClock } from '../../components/lips/Stage';
import { useClockTracks, type Speed } from '../../components/lips/Transport';
import { sayable } from '../../lips/say';
import { lipReviewActions } from '../../state/lipsReview';
import { syllableMoment } from '../../components/lips/tracks';
import type { LipClock } from '../../components/lips/clock';
import { Button, ButtonLink } from '../../components/ui/Button';
import { ProgressTicks } from '../../components/ui/ProgressTicks';
import { Segmented } from '../../components/ui/Segmented';
import { enter, useCalm } from '../../components/ui/useCalm';
import { SubHead } from '../../components/practice/SubHead';
import sub from '../../components/practice/sub.module.css';
import { SCENES, choicesFor, partsOf, sceneById, type Scene } from './scenes';
import { SEE_OPTIONS, SoundTag, canHear, unlockSound, useClipAudio, useLipClip, type See } from './lipSound';
import css from './Situations.module.css';

const KIND: Record<RepairScenario['options'][number]['kind'], string> = {
  vague: '막연한 되묻기',
  open: '못 들은 부분만 묻기',
  specific: '들은 걸로 확인하기',
  either: '둘 중 하나로 묻기',
};
const EASE = [0.22, 1, 0.36, 1] as const;
const SOON_NAMED = 3;
const SPEEDS = [
  { value: 0.5 as Speed, label: '천천히' },
  { value: 1 as Speed, label: '보통' },
];
const BACK = { to: '/practice?track=talk', label: '상황 대화' };

/* ── 목록(열리지 않은 묶음 주소로 왔을 때) ───────────────────────── */

/** 열린 수업은 그곳에서 듣는 실제 한 줄로 미리 보이고, 아직 아닌 곳은 '곧 열려요' 한 줄이다(결정 0017-7) */
function PackIndex() {
  const reduce = useCalm();
  const open = Object.values(SCENES);
  const soon = PACKS.filter((p) => !p.ready && !(p.id in SCENES));
  return (
    <div className={sub.page}>
      <div className={sub.inner}>
        <SubHead back={{ to: '/practice?track=talk', label: '학습' }} title="상황 연습" />
        <div className={sub.stack}>
          <motion.ul className={css.packs} aria-label={`열린 상황 ${open.length}개`} {...enter(1, reduce)}>
            {open.map((s) => (
              <li key={s.id}>
                <Link to={`/practice/situations/${s.id}`} className={css.pack} viewTransition>
                  <span className={css.packText}>
                    <b className={css.packTitle}>{s.title}</b>
                    <span className={css.packSample}>“<Highlight p={s.phrases[0]!} />”</span>
                  </span>
                  <CaretRight size={18} weight="bold" className={css.packChev} aria-hidden />
                </Link>
              </li>
            ))}
          </motion.ul>
          {soon.length > 0 && (
            <p className={css.soon}>
              <b>곧 열려요</b>
              {soon.slice(0, SOON_NAMED).map((p) => p.title).join(', ')}
              {soon.length > SOON_NAMED && ` 외 ${soon.length - SOON_NAMED}곳`}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

/* ── 얼굴이 말할 말 ───────────────────────────────────────── */

/* 입모양 엔진은 한글 음절만 말한다: 숫자는 읽는 대로, 기호는 빼고(lips/say.ts의 sayable, 복습과 같은 규칙) */

/** 얼굴이 말하는 한 줄: 보여 줄 글(원문)과, 꼭 잡을 말 */
type Line = { text: string; key?: string };

/**
 * 말하는 문장: 지금 소리 나는 음절이 보라로, 꼭 잡을 말은 밑줄. 낱말 사이는 띄운다(매 프레임 React 렌더 없이).
 * 가린 때(hide)는 글자 대신 음절마다 빈 칸 하나: 몇 음절인지와 박자는 보이고 말은 보이지 않는다.
 */
function Spoken({ clock, track, keyAt, hide }: { clock: LipClock; track: Track; keyAt: [number, number] | null; hide: boolean }) {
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
    <span className={css.spoken} lang="ko" data-hide={hide || undefined} aria-hidden={hide || undefined}>
      {track.syllables.map((y, i) => (
        <span
          key={i}
          ref={(el) => { syl.current[i] = el; }}
          data-s="rest"
          data-gap={i > 0 && y.word !== track.syllables[i - 1]!.word ? '' : undefined}
          data-key={!hide && keyAt && i >= keyAt[0] && i < keyAt[1] ? '' : undefined}
        >
          {hide ? '' : y.text}
        </span>
      ))}
    </span>
  );
}

/** 보는 방법과 빠르기: 수업(Lesson)이 쥐고 얼굴 무대에 내려 준다(답할 때 소리가 났는지를 수업이 알아야 한다) */
type View = { see: See; speed: Speed; setSee: (v: See) => void; setSpeed: (v: Speed) => void; canSee: boolean };

/**
 * 얼굴 무대: 실시간 3D 얼굴이 문장을 말한다(입만, 또는 기계 생성 음성 클립이 있는 말은 소리와 함께). 들을 말과 되묻기에서는
 * 고르기 전까지 글자를 가린다(언어재활사 검토: 글자를 먼저 보이면 입을 보지 않는다). 멈춰 있을 때는 꼭 잡을 말의 첫 음절
 * 순간에 서 있다. `cue`가 바뀌면 처음부터 한 번 말한다. 말만 바뀌고 cue가 그대로면 말하는 순간의 정지 모습으로 선다.
 * 글자 줄은 얼굴 아래 테두리에 걸친 흰 알약 하나(얼굴 아래 빈 띠를 없앰, 디자이너 채점 2026-12-09).
 */
function FaceStage({ line, cue, hide, hint, intro, view, salt, stageRef }: {
  line: Line; cue: number; hide: boolean; hint: boolean; intro: boolean; view: View; salt: number; stageRef: RefObject<HTMLElement | null>;
}) {
  const say = useMemo(() => sayable(line.text), [line.text]);
  const flat = say.replace(/\s/g, '');
  const keyFlat = line.key ? sayable(line.key).replace(/\s/g, '') : '';
  const at = keyFlat ? flat.indexOf(keyFlat) : -1;
  const keyAt: [number, number] | null = at >= 0 ? [at, at + keyFlat.length] : null;
  const { clock, playing } = useLipClock('situation');
  const { clip, want, withSound, trackSpeed } = useLipClip(line.text, say, view.see, view.speed, salt);
  const [track] = useClockTracks(clock, [say], trackSpeed);
  useClipAudio(clock, clip, track, withSound);
  // 소리와 입: 클립을 다 불러온 뒤에 말을 시작한다(먼저 시작하면 입만 움직였다)
  const ready = !want || clip !== undefined;
  const poster = useRef(true);
  const seenCue = useRef(cue);
  // 새 말이 cue 없이 오면(단계를 옮길 때) 다시 정지 모습으로
  useLayoutEffect(() => {
    if (cue === seenCue.current) poster.current = true;
  }, [say, cue]);
  const k0 = Math.max(0, Math.min(keyAt?.[0] ?? 0, track!.syllables.length - 1));
  const still = useMemo(() => syllableMoment(track!, k0), [track, k0]);
  useLayoutEffect(() => {
    if (!playing && poster.current) clock.seek(still);
  }, [clock, still, playing]);
  useEffect(() => {
    if (cue === seenCue.current || !ready) return;
    seenCue.current = cue;
    poster.current = false;
    clock.restart();
  }, [cue, clock, ready]);
  const atEnd = !playing && !poster.current && clock.t >= clock.duration - 1e-3;
  const play = () => {
    if (playing) {
      clock.pause();
      return;
    }
    if (poster.current) clock.seek(0);
    poster.current = false;
    clock.play();
  };
  const label = hide ? (withSound ? '소리와 함께 말하는 얼굴' : '소리 없이 말하는 얼굴') : `‘${line.text}’를 말하는 얼굴`;
  // 첫 판에서는 '보기'를 숨긴다: 주 행동은 아래 '들을 말 시작' 하나(UX 리서처 채점 2026-12-09)
  const controls = !intro || view.canSee;
  return (
    <section ref={stageRef} className={css.stageCol} aria-label="말하는 얼굴">
      <figure className={css.stage}>
        <div className={css.mover}>
          <Mover clock={clock} track={track!} label={label} size="fill" onTap={play} />
          <SoundTag see={view.see} clip={clip} speed={view.speed} />
        </div>
        <figcaption className={css.cap} data-still={(!playing && poster.current) || undefined} aria-live="polite">
          {hint ? <b className={css.capHint}>고르면 글자가 보여요</b> : <Spoken clock={clock} track={track!} keyAt={keyAt} hide={hide} />}
          {hide && !hint && <span className="visually-hidden">글자는 고른 뒤에 보여요</span>}
        </figcaption>
      </figure>
      {controls && (
        <div className={css.controls}>
          {!intro && (
            <button type="button" className={css.play} onClick={play}>
              {playing ? <Pause size={20} weight="fill" aria-hidden /> : atEnd ? <ArrowClockwise size={20} weight="bold" aria-hidden /> : <Play size={20} weight="fill" aria-hidden />}
              {playing ? '멈추기' : atEnd ? '다시 보기' : '보기'}
            </button>
          )}
          {!intro && <Segmented label="빠르기" value={view.speed} options={SPEEDS} onChange={view.setSpeed} />}
          {view.canSee && <Segmented label="보는 방법" value={view.see} options={SEE_OPTIONS} onChange={view.setSee} />}
        </div>
      )}
    </section>
  );
}

/** 앞으로 가는 단추의 글자 + 뒤 화살표 */
function Go({ children }: { children: ReactNode }) {
  return <>{children}<ArrowRight className={css.goArrow} size={20} weight="bold" aria-hidden /></>;
}

function Highlight({ p }: { p: Phrase }) {
  const i = p.text.indexOf(p.key);
  if (i < 0) return <>{p.text}</>;
  return <>{p.text.slice(0, i)}<mark className={css.key}>{p.key}</mark>{p.text.slice(i + p.key.length)}</>;
}

/* ── 단계 줄: ① 들을 말 → ② 되묻기 → ③ 카드 담기 ──────────────── */

const STEPS = [
  { id: 'listen', name: '들을 말' },
  { id: 'repair', name: '되묻기' },
  { id: 'cards', name: '카드 담기' },
] as const;
type StepId = (typeof STEPS)[number]['id'];
type StepDef = (typeof STEPS)[number];
/** 전화는 입이 안 보여서 ① 입 보고 고르기를 뺀다: '① 되묻기 → ② 카드 담기' */
const stepsOf = (scene: Scene): readonly StepDef[] => (scene.call ? STEPS.filter((s) => s.id !== 'listen') : STEPS);
const stepOf = (v: string | null, steps: readonly StepDef[]): StepId => (steps.some((s) => s.id === v) ? (v as StepId) : steps[0]!.id);

function StepBar({ steps, step, done, onGo }: { steps: readonly StepDef[]; step: StepId; done: Record<StepId, boolean>; onGo: (s: StepId) => void }) {
  const calm = useCalm();
  return (
    <nav className={css.steps} aria-label="수업 단계">
      <ol>
        {steps.map((s, i) => (
          <li key={s.id}>
            {i > 0 && <ArrowRight className={css.stepArrow} size={16} weight="bold" aria-hidden />}
            <button
              type="button"
              className={css.step}
              aria-current={s.id === step ? 'step' : undefined}
              data-done={done[s.id] || undefined}
              onClick={() => onGo(s.id)}
            >
              {s.id === step && (
                <motion.span layoutId="situation-step" className={css.stepOn} transition={calm ? { duration: 0 } : { type: 'spring', stiffness: 420, damping: 38 }} aria-hidden />
              )}
              <span className={css.stepN} aria-hidden>{done[s.id] ? <Check size={15} weight="bold" /> : i + 1}</span>
              <span className={css.stepName}>{s.name}</span>
              {done[s.id] && <span className="visually-hidden">, 마침</span>}
            </button>
          </li>
        ))}
      </ol>
    </nav>
  );
}

/* ── ① 들을 말: 입 보고 고르기 → 글자 확인 ─────────────────────── */

/** 고른 꼭 잡을 말. '?'는 '모르겠어요' */
type Answer = string | null;
/** heard: 답할 때 기계 생성 음성이 함께 났는지(소리와 입). 소리와 함께 맞힌 것은 복습을 앞으로 보내지 않는다 */
type Listen = { started: boolean; at: number; answers: Answer[]; heard?: boolean[] };

const TILE = ['sky', 'mint', 'peach'] as const;

function ListenIntro({ scene, see, hearable, onStart }: { scene: Scene; see: See; hearable: number; onStart: () => void }) {
  const parts = partsOf(scene);
  const n = scene.phrases.length;
  return (
    <>
      <div className={css.panelHead}>
        <h2 id="step-h">{scene.span} <span className="num">{n}</span>문장</h2>
        <p className={css.lead}>
          {see === 'av'
            ? <>소리는 <span className="num">{n}</span>문장 중 <b className="num">{hearable}</b>문장에 있어요. 나머지는 입만 봐요.</>
            : hearable === 0
              ? '소리는 아직 없어요. 입만 보고 골라요.'
              : '입을 보고 고른 뒤 글자로 확인해요.'}
        </p>
      </div>
      <ul className={css.partTiles} aria-label="꼭 잡을 말">
        {parts.map((p, i) => (
          <li key={p.name} className={css.partTile} data-tone={TILE[i % TILE.length]}>
            <div className={css.partHead}>
              <b>{p.name}</b>
              <span><b className="num">{p.list.length}</b>문장</span>
            </div>
            {/* PC: 그 묶음의 첫 문장을 미리 한 줄(실제로 듣게 될 말). 휴대폰은 꼭 잡을 말만 */}
            <p className={css.partSay}>“{p.list[0]!.text}”</p>
            {/* 누르는 것이 아니므로 단추 모양(흰 알약) 없이 글자만 점으로 잇는다(UX 리서처 채점 2026-12-09) */}
            <ul className={css.keyChips}>
              {p.list.map((x) => <li key={x.key}>{x.key}</li>)}
            </ul>
          </li>
        ))}
      </ul>
      <div className={css.panelFoot}>
        <Button block onClick={onStart}><Go>들을 말 {scene.phrases.length}개 시작</Go></Button>
      </div>
    </>
  );
}

function ListenQuiz({ scene, st, onPick, onNext, onReplay }: { scene: Scene; st: Listen; onPick: (a: string) => void; onNext: () => void; onReplay: () => void }) {
  const calm = useCalm();
  const p = scene.phrases[st.at]!;
  const choices = useMemo(() => choicesFor(scene, st.at), [scene, st.at]);
  const picked = st.answers[st.at] ?? null;
  const answered = picked !== null;
  const ok = picked === p.key;
  const heard = !!st.heard?.[st.at];
  const groups = useMemo(() => {
    const names = partsOf(scene).map((x) => x.name);
    return scene.phrases.map((x) => names.indexOf(x.part));
  }, [scene]);
  const lastOpen = st.answers.every((a, i) => a !== null || i === st.at);
  const foot = useRef<HTMLDivElement>(null);
  // 답하면 풀이와 '다음 말'이 휴대폰 화면 안에 들어오게
  useEffect(() => {
    if (answered) foot.current?.scrollIntoView({ behavior: calm ? 'auto' : 'smooth', block: 'nearest' });
  }, [answered, calm]);
  return (
    <>
      <div className={css.quizTop}>
        <span className={css.partNow}>{p.part}</span>
        <ProgressTicks total={scene.phrases.length} index={st.at} label="들을 말" unit="문장" isDone={(i) => st.answers[i] !== null} groups={groups} />
      </div>
      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={st.at}
          className={css.quizBody}
          initial={calm ? { opacity: 0 } : { opacity: 0, x: 24 }}
          animate={{ opacity: 1, x: 0 }}
          exit={calm ? { opacity: 0 } : { opacity: 0, x: -24 }}
          transition={{ duration: 0.24, ease: EASE }}
        >
          <fieldset className={css.choices} data-answered={answered || undefined}>
            <legend id="step-h">어느 말이 들어 있었나요?</legend>
            <div className={css.choiceGrid}>
              {choices.map((c) => {
                const state = !answered ? undefined : c === p.key ? 'best' : c === picked ? 'picked' : 'rest';
                return (
                  <motion.button
                    key={c}
                    type="button"
                    className={css.choice}
                    data-state={state}
                    aria-pressed={picked === c}
                    aria-disabled={answered || undefined}
                    whileTap={calm || answered ? undefined : { scale: 0.97 }}
                    transition={{ type: 'spring', stiffness: 520, damping: 38 }}
                    onClick={() => { if (!answered) onPick(c); }}
                  >
                    <span>{c}</span>
                    {state === 'best' && <span className={css.choiceMark} data-ok aria-label="정답"><Check size={16} weight="bold" /></span>}
                    {state === 'picked' && <span className={css.choiceMark} aria-label="고른 말">↺</span>}
                  </motion.button>
                );
              })}
            </div>
          </fieldset>
          <AnimatePresence initial={false}>
            {answered && (
              <motion.div
                className={css.reveal}
                initial={calm ? { opacity: 0 } : { opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                transition={{ duration: 0.3, ease: EASE }}
              >
                <div className={css.revealInner} data-ok={ok || undefined} role="status">
                  <b>{ok ? (heard ? '맞아요. 소리와 입으로 잡았어요.' : '맞아요. 입으로 잡았어요.') : '이번에는 이 말이었어요.'}</b>
                  <p lang="ko"><Highlight p={p} /></p>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </motion.div>
      </AnimatePresence>
      <div ref={foot} className={css.panelFoot}>
        {answered ? (
          <Button block onClick={onNext}><Go>{lastOpen ? '결과 보기' : '다음 말'}</Go></Button>
        ) : (
          <div className={css.quizAlt}>
            <button type="button" className={css.textBtn} onClick={onReplay}>
              <ArrowClockwise size={18} weight="bold" aria-hidden />한 번 더 보기
            </button>
            <button type="button" className={css.textBtn} onClick={() => onPick('?')}>모르겠어요</button>
          </div>
        )}
      </div>
    </>
  );
}

function ListenDone({ scene, st, current, onSay, onRetry, onLipsOnly, onGo }: {
  scene: Scene; st: Listen; current: string; onSay: (i: number) => void; onRetry: () => void; onLipsOnly: () => void; onGo: () => void;
}) {
  const right = st.answers.filter((a, i) => a === scene.phrases[i]!.key).length;
  const missed = scene.phrases.length - right;
  // 소리와 함께 본 말이 있으면 다 끝낸 뒤 '입만'으로 한 번 더 권한다(인공와우 사용자 검토 2026-12-09)
  const anyHeard = !!st.heard?.some(Boolean);
  const parts = useMemo(() => partsOf(scene), [scene]);
  const okAt = (p: Phrase) => st.answers[scene.phrases.indexOf(p)] === p.key;
  // 처음 펼칠 칸: 놓친 말이 있는 첫 칸
  const [tab, setTab] = useState(() => Math.max(0, parts.findIndex((x) => x.list.some((p) => !okAt(p)))));
  const tabs = useRef<HTMLDivElement>(null);
  const onKey = (e: KeyboardEvent) => {
    const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!d) return;
    e.preventDefault();
    const next = (tab + d + parts.length) % parts.length;
    setTab(next);
    tabs.current?.querySelectorAll<HTMLButtonElement>('[role="tab"]')[next]?.focus();
  };
  const part = parts[tab]!;
  return (
    <>
      <div className={css.panelHead}>
        <h2 id="step-h"><span className="num">{scene.phrases.length}</span>개 중 <span className="num">{right}</span>개를 {anyHeard ? '소리와 입으로' : '입으로'} 골랐어요</h2>
        <p className={css.lead}>문장을 누르면 얼굴이 다시 말해요.</p>
      </div>
      <div ref={tabs} className={css.tabs} role="tablist" aria-label={`${scene.title}에서 말이 오가는 순서`} onKeyDown={onKey}>
        {parts.map((x, i) => (
          <button
            key={x.name}
            type="button"
            role="tab"
            id={`part-${i}`}
            aria-selected={i === tab}
            aria-controls="part-panel"
            tabIndex={i === tab ? 0 : -1}
            className={css.tab}
            onClick={() => setTab(i)}
          >
            {x.name}<span className="num">{x.list.filter(okAt).length}/{x.list.length}</span>
          </button>
        ))}
      </div>
      {/* 목록 의미를 지키려고 탭 패널은 목록을 감싼다(접근성 검토 2026-12-09, WCAG 1.3.1) */}
      <div id="part-panel" role="tabpanel" aria-labelledby={`part-${tab}`} className={css.donePart} data-tone={TILE[tab % TILE.length]}>
        <ul className={css.phrases}>
          {part.list.map((p) => {
            const i = scene.phrases.indexOf(p);
            const ok = okAt(p);
            return (
              <li key={p.text}>
                <button type="button" className={css.phrase} aria-pressed={p.text === current} onClick={() => onSay(i)}>
                  <span className={css.phraseText}><Highlight p={p} /></span>
                  <span className={css.phraseMark} data-ok={ok || undefined} aria-label={ok ? '맞힘' : '다시 볼 말'}>
                    {ok ? <Check size={15} weight="bold" /> : '↺'}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>
      <div className={css.panelFoot} data-two>
        {anyHeard ? (
          <Button variant="secondary" onClick={onLipsOnly} icon={<ArrowClockwise size={18} weight="bold" aria-hidden />}>입만으로 한 번 더</Button>
        ) : (
          <Button variant="secondary" onClick={onRetry} icon={<ArrowClockwise size={18} weight="bold" aria-hidden />}>
            {missed > 0 ? <>놓친 말 <span className="num">{missed}</span>개 다시</> : '처음부터 다시'}
          </Button>
        )}
        <Button onClick={onGo}><Go>되묻기로</Go></Button>
      </div>
    </>
  );
}

/* ── ② 되묻기: 한 번에 한 장면 ─────────────────────────────── */

/** 들린 말: 놓친 곳은 밑줄과 물음표(켜고 끄는 단추처럼 보이던 알약 대신) */
function HeardLine({ s }: { s: RepairScenario }) {
  const got = s.heard.filter(Boolean).join('').length;
  const gaps = s.heard.filter((x) => x === null).length || 1;
  const gapLen = Math.max(2, Math.round((s.said.replace(/\s/g, '').length - got) / gaps));
  return (
    <p className={css.heardLine}>
      {/* 화면 읽기는 빈칸을 '못 들음'으로 읽는다(p의 aria-label은 읽히지 않는다, WCAG 1.3.1) */}
      <span className="visually-hidden">들린 말: {s.heard.map((h) => h ?? '(못 들음)').join(' ')}</span>
      {s.heard.map((h, i) => h === null
        ? <span key={i} className={css.gap} style={{ minWidth: `${gapLen * 0.8}em` }} aria-hidden>?</span>
        : <span key={i} aria-hidden>{h}</span>)}
    </p>
  );
}

function Scenario({ s, pick, onPick, onSay }: { s: RepairScenario; pick: number | null; onPick: (i: number) => void; onSay?: () => void }) {
  const reduce = useCalm();
  const answered = pick !== null;
  const ok = pick === s.best;
  // 답한 뒤 포커스를 풀이로 옮긴다. 묶음을 disabled로 막으면 누른 단추가 꺼지면서 포커스가 사라졌다(WCAG 2.4.3)
  const why = useRef<HTMLDivElement>(null);
  return (
    <div className={css.scn}>
      <div className={css.ear}>
        <span className={css.place}>{s.place}</span>
        <HeardLine s={s} />
      </div>
      <fieldset className={css.options} data-answered={answered || undefined}>
        <legend>빈칸을 어떻게 되물을까요?</legend>
        {s.options.map((o, i) => {
          const state = !answered ? undefined : i === s.best ? 'best' : i === pick ? 'picked' : 'rest';
          return (
            <motion.button
              key={o.text} type="button" className={css.option} data-state={state}
              onClick={() => { if (answered) return; onPick(i); window.setTimeout(() => why.current?.focus(), 80); }}
              aria-disabled={answered || undefined}
              whileTap={reduce || answered ? undefined : { scale: 0.985 }} transition={{ type: 'spring', stiffness: 520, damping: 38 }}
              aria-pressed={pick === i}
            >
              <span className={css.optText}>{o.text}</span>
              {answered && <span className={css.optKind}>{KIND[o.kind]}</span>}
              {state === 'best' && <span className={css.optMark} data-ok aria-label="가장 좋은 답"><Check size={16} weight="bold" /></span>}
              {state === 'picked' && <span className={css.optMark} aria-label="고른 답">↺</span>}
            </motion.button>
          );
        })}
      </fieldset>
      <AnimatePresence initial={false}>
        {answered && (
          <motion.div
            className={css.why} data-ok={ok || undefined}
            initial={reduce ? { opacity: 0 } : { opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} transition={{ duration: 0.34, ease: EASE }}
          >
            <div className={css.whyInner} role="status" ref={why} tabIndex={-1}>
              <p className={css.whyText} data-ok={ok || undefined}>{ok ? '가장 짧게 풀리는 되묻기예요. ' : '더 짧게 풀리는 방법이 있어요. '}{s.why}</p>
              {onSay ? (
                <button type="button" className={css.said} onClick={onSay}>
                  <span>실제로 한 말 <b>“{s.said}”</b></span>
                  <span className={css.saidGo}><Play size={16} weight="fill" aria-hidden />입모양 보기</span>
                </button>
              ) : (
                <p className={css.said} data-still><span>실제로 한 말 <b>“{s.said}”</b></span></p>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/** 이름을 부르는 장면은 학습자의 호칭(없으면 ○○○)으로 부른다. 모르는 사람 이름을 쓰지 않는다 */
const SCENE_NAME = '김지은';
function personal(s: RepairScenario, name: string): RepairScenario {
  const f = (t: string) => t.replaceAll(SCENE_NAME, name);
  return { ...s, said: f(s.said), heard: s.heard.map((h) => (h === null ? null : f(h))), why: f(s.why), options: s.options.map((o) => ({ ...o, text: f(o.text) })) };
}

function RepairStep({ scenarios, picks, at, setAt, onPick, onReset, onSay, onGo }: {
  scenarios: RepairScenario[]; picks: (number | null)[]; at: number; setAt: (i: number) => void;
  onPick: (k: number) => void; onReset: () => void; onSay?: () => void; onGo: () => void;
}) {
  const calm = useCalm();
  const done = picks.filter((p) => p !== null).length;
  const best = picks.filter((p, i) => p === scenarios[i]!.best).length;
  const s = scenarios[at]!;
  const last = at === scenarios.length - 1;
  const answered = picks[at] !== null;
  return (
    <>
      <div className={css.panelHead} data-row>
        <h2 id="step-h">못 들었을 때 되묻기</h2>
        <span className={css.count}>
          {done < picks.length ? <>답함 <b className="num">{done}</b>/{picks.length}</> : <>가장 짧은 되묻기 <b className="num">{best}</b>/{picks.length}</>}
        </span>
      </div>
      <ol className={css.dots} aria-label="장면">
        {scenarios.map((x, i) => (
          <li key={x.id}>
            <button
              type="button"
              className={css.dot}
              aria-current={i === at ? 'step' : undefined}
              data-state={picks[i] === null ? undefined : picks[i] === x.best ? 'best' : 'other'}
              onClick={() => setAt(i)}
            >
              <span className="num">{i + 1}</span>
              <span className={css.dotText}>{x.place.split(',')[0]}</span>
              {picks[i] !== null && <span className="visually-hidden">{picks[i] === x.best ? ', 가장 짧은 되묻기로 답함' : ', 답함'}</span>}
            </button>
          </li>
        ))}
      </ol>
      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={s.id}
          initial={calm ? { opacity: 0 } : { opacity: 0, x: 24 }}
          animate={{ opacity: 1, x: 0 }}
          exit={calm ? { opacity: 0 } : { opacity: 0, x: -24 }}
          transition={{ duration: 0.24, ease: EASE }}
        >
          <Scenario s={s} pick={picks[at] ?? null} onPick={onPick} onSay={onSay} />
        </motion.div>
      </AnimatePresence>
      <div className={css.panelFoot} data-two={done === picks.length || undefined}>
        {done === picks.length ? (
          <>
            <Button variant="secondary" onClick={onReset} icon={<ArrowClockwise size={18} weight="bold" aria-hidden />}>처음부터</Button>
            <Button onClick={onGo}><Go>카드 담기로</Go></Button>
          </>
        ) : answered ? (
          <Button block onClick={() => setAt(last ? picks.findIndex((p) => p === null) : at + 1)}><Go>{last ? '남은 장면' : '다음 장면'}</Go></Button>
        ) : null}
      </div>
    </>
  );
}

/* ── ③ 카드 담기 ───────────────────────────────────────────── */

/** 이미 내 카드면 '크게 보기'(보여 주기 화면), 아니면 '담기'(누르면 바로 내 카드). 칸 전체를 누른다 */
function CardsStep({ scene }: { scene: Scene }) {
  const calm = useCalm();
  const mine = useCards((s) => s.cards);
  const find = (text: string) => mine.find((c) => c.text.trim() === text.trim());
  const left = scene.cards.filter((t) => !find(t));
  const [said, setSaid] = useState('');
  const save = (text: string) => cardActions.save({ text, note: null, situation: scene.situation, pinned: false });
  const add = (text: string) => {
    if (find(text)) return;
    save(text);
    setSaid(`‘${text}’를 내 카드에 담았어요.`);
  };
  const addAll = () => {
    left.forEach(save);
    setSaid(`카드 ${left.length}장을 내 카드에 담았어요.`);
  };
  return (
    <>
      <div className={css.panelHead}>
        <h2 id="step-h">같이 쓰면 좋은 카드</h2>
      </div>
      <ul className={css.cards} aria-label="같이 쓰면 좋은 카드">
        {scene.cards.map((text) => {
          const card = find(text);
          return (
            <li key={text}>
              {card ? (
                <Link to={`/cards/show/${card.id}?deck=${card.situation}`} className={css.card} data-mine viewTransition>
                  <span className={css.cardText}>{text}</span>
                  <motion.span className={css.cardDo} initial={calm ? false : { opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.28, ease: EASE }}>크게 보기</motion.span>
                </Link>
              ) : (
                <button type="button" className={css.card} onClick={() => add(text)}>
                  <span className={css.cardText}>{text}</span>
                  <span className={css.cardDo}>담기</span>
                </button>
              )}
            </li>
          );
        })}
      </ul>
      <p className="visually-hidden" role="status">{said}</p>
      <div className={css.panelFoot} data-two={left.length > 0 || undefined}>
        {left.length > 0 ? (
          <>
            <ButtonLink variant="secondary" to={BACK.to} viewTransition>마치기</ButtonLink>
            <Button onClick={addAll}>남은 카드 <span className="num">{left.length}</span>장 담기</Button>
          </>
        ) : (
          <ButtonLink block to={BACK.to} viewTransition icon={<Check size={20} weight="bold" aria-hidden />}>마치기</ButtonLink>
        )}
      </div>
    </>
  );
}

/** ③에서 얼굴 대신: 이 수업에서 한 것(실제 숫자) */
function Tally({ scene, right, best, have, heard }: { scene: Scene; right: number; best: number; have: number; heard: boolean }) {
  const rows = [
    { tone: 'sky', n: right, of: scene.phrases.length, name: heard ? '소리와 입으로 맞힌 말' : '입으로 맞힌 말' },
    { tone: 'mint', n: best, of: scene.scenarios.length, name: '가장 짧은 되묻기' },
    { tone: 'peach', n: have, of: scene.cards.length, name: '내 카드' },
  ];
  return (
    <section className={css.tally} aria-label="이 수업에서 한 것">
      {rows.map((r) => (
        <div key={r.name} className={css.tallyTile} data-tone={r.tone}>
          <span className={css.tallyN}><b className="num">{r.n}</b><span className="num">/{r.of}</span></span>
          <b className={css.tallyName}>{r.name}</b>
        </div>
      ))}
    </section>
  );
}

/* ── 전화: 얼굴 대신 통화에서 들을 말 ─────────────────────────── */

/** 전화 음질 듣기는 듣기 6단계 '전화 음질'(listen/rooms.ts의 telephone으로 바꾼 기계 생성 음성)로 잇는다 */
const PHONE_LISTEN = '/practice/listen/L6/practice?step=phone';

/**
 * 전화(입이 안 보이는 곳)의 왼쪽 칸: 얼굴 대신 통화에서 들을 말을 칸마다 색 면 하나로 미리 읽는다. 꼭 잡을 말은 밑줄.
 * 입 보고 고르기를 뺀 까닭과 이 문장들에 소리가 없다는 것을 잉크색 한 줄로 알리고, 전화 음질 듣기는 다른 문장으로 잇는다.
 */
function CallScript({ scene }: { scene: Scene }) {
  const parts = useMemo(() => partsOf(scene), [scene]);
  return (
    <section className={css.script} aria-labelledby="script-h">
      <div className={css.panelHead}>
        <h2 id="script-h">{scene.span} <span className="num">{scene.phrases.length}</span>문장</h2>
        <p className={css.lead}>입이 안 보이고 소리도 아직 없어서, 글로 미리 읽어요.</p>
      </div>
      <ul className={css.scriptTiles} aria-label="통화에서 들을 말">
        {parts.map((p, i) => (
          <li key={p.name} className={css.partTile} data-tone={TILE[i % TILE.length]}>
            <div className={css.partHead}>
              <b>{p.name}</b>
              <span><b className="num">{p.list.length}</b>문장</span>
            </div>
            <ul className={css.scriptLines}>
              {p.list.map((x) => <li key={x.text} lang="ko"><Highlight p={x} /></li>)}
            </ul>
          </li>
        ))}
      </ul>
      <ButtonLink variant="secondary" block to={PHONE_LISTEN} viewTransition icon={<Phone size={20} weight="bold" aria-hidden />}>
        다른 문장으로 전화 음질 듣기
      </ButtonLink>
    </section>
  );
}

/* ── 수업 ─────────────────────────────────────────────────── */

type Kept = { listen: Listen; picks: (number | null)[]; repairAt: number };
/** 카드를 크게 보고 돌아와도 하던 곳이 남도록(이 탭에서만, 저장하지 않음) */
const kept = new Map<string, Kept>();

/**
 * 상황 대화 수업(결정 0020, 고치기 3차). 머리의 단계 줄 '① 들을 말 → ② 되묻기 → ③ 카드 담기'에서 지금 단계 하나만
 * 펼치고, 꽉 찬 주 단추는 그 단계의 다음 일 하나다. PC는 왼쪽 실시간 3D 얼굴(따라 다님), 오른쪽 지금 단계.
 * 전화(scene.call)는 입이 안 보여서 '① 되묻기 → ② 카드 담기'이고, 얼굴 자리에 통화에서 들을 말(CallScript)을 둔다.
 */
function Lesson({ scene }: { scene: Scene }) {
  const calm = useCalm();
  const [params, setParams] = useSearchParams();
  const steps = stepsOf(scene);
  const step = stepOf(params.get('step'), steps);
  const label = useProfile((p) => p.label);
  const name = label?.trim() || '○○○';
  const scenarios = useMemo(() => scene.scenarios.map((s) => personal(s, name)), [scene, name]);
  const [st, setSt] = useState<Kept>(() => kept.get(scene.id) ?? {
    listen: { started: false, at: 0, answers: scene.phrases.map(() => null) },
    picks: scene.scenarios.map(() => null),
    repairAt: 0,
  });
  useEffect(() => { kept.set(scene.id, st); }, [scene.id, st]);
  const cards = useCards((s) => s.cards);
  const have = scene.cards.filter((t) => cards.some((c) => c.text.trim() === t.trim())).length;

  const L = st.listen;
  const n = scene.phrases.length;
  // 보는 방법(입만 | 소리와 입)과 빠르기. 소리는 기계 생성 음성 클립이 있는 말에만 난다
  const hearable = useMemo(() => scene.phrases.filter((p) => canHear(p.text)).length, [scene]);
  const [see, setSeeRaw] = useState<See>('lips');
  const [speed, setSpeed] = useState<Speed>(0.5);
  const setSee = (v: See) => {
    if (v === 'av') {
      unlockSound(); // 누른 순간: 이 뒤로 브라우저가 소리를 낸다
      setSpeed(1); // 소리는 보통 빠르기에서만 난다
    }
    setSeeRaw(v);
  };
  const viewState: View = { see, speed, setSee, setSpeed, canSee: hearable > 0 };
  const anyHeard = !!L.heard?.some(Boolean);
  const listenDone = L.answers.every((a) => a !== null);
  const repairDone = st.picks.every((p) => p !== null);
  const right = L.answers.filter((a, i) => a === scene.phrases[i]!.key).length;
  const best = st.picks.filter((p, i) => p === scenarios[i]!.best).length;
  const view = !L.started ? 'intro' : L.at >= n ? 'done' : 'quiz';
  // 해 본 수업은 실제로 한 단계를 마쳤을 때만 센다(학습과학 검토: 열어 보기만 해도 세지 않는다)
  useEffect(() => {
    if (listenDone || repairDone) markOpened(`talk:${scene.id}`);
  }, [listenDone, repairDone, scene.id]);

  // 얼굴이 말할 줄
  const [review, setReview] = useState(0);
  const [cue, setCue] = useState(0);
  const replay = () => setCue((c) => c + 1);
  const s = scenarios[st.repairAt]!;
  const line: Line =
    step === 'repair' ? { text: s.said }
      : view === 'done' ? scene.phrases[review]!
        : scene.phrases[Math.min(L.at, n - 1)]!;
  const hide = step === 'repair' ? st.picks[st.repairAt] === null : view !== 'done' && L.answers[Math.min(L.at, n - 1)] === null;
  // 처음 한 번(첫 판과 첫 문장): 가린 칸 대신 '고르면 글자가 보여요'(줄표만으로는 고장처럼 보였다, UX 리서처 채점 2026-12-09)
  const hint = step === 'listen' && hide && L.answers.every((a) => a === null);
  // 답할 때 소리가 함께 났는지: 소리와 입 + 이 말의 클립 + 보통 빠르기
  const heardNow = step === 'listen' && see === 'av' && speed === 1 && canHear(line.text);

  const stage = useRef<HTMLElement>(null);
  const showFace = () => {
    // 얼굴이 화면 밖이면(휴대폰에서 아래 줄을 누를 때) 얼굴이 보이게 올린다
    const r = stage.current?.getBoundingClientRect();
    if (r && (r.top < -r.height * 0.4 || r.top > window.innerHeight - r.height * 0.5)) {
      stage.current?.scrollIntoView({ behavior: calm ? 'auto' : 'smooth', block: 'start' });
    }
  };

  const setListen = (f: (l: Listen) => Listen) => setSt((x) => ({ ...x, listen: f(x.listen) }));
  const order = steps.map((x) => x.id);
  const [dir, setDir] = useState(1);
  const go = (to: StepId) => {
    if (to === step) return;
    setDir(order.indexOf(to) > order.indexOf(step) ? 1 : -1);
    setParams(to === order[0] ? {} : { step: to }, { replace: true, preventScrollReset: true });
    // 새 단계는 맨 위(단계 줄)부터 보인다
    window.scrollTo({ top: 0, behavior: calm ? 'auto' : 'smooth' });
  };

  const firstOpen = (answers: Answer[], from = 0) => {
    const i = answers.findIndex((a, k) => k >= from && a === null);
    return i >= 0 ? i : answers.findIndex((a) => a === null);
  };

  let panel;
  if (step === 'listen') {
    panel =
      view === 'intro' ? (
        <ListenIntro scene={scene} see={see} hearable={hearable} onStart={() => { setListen((l) => ({ ...l, started: true, at: Math.max(0, firstOpen(l.answers)) })); replay(); }} />
      ) : view === 'quiz' ? (
        <ListenQuiz
          scene={scene}
          st={L}
          onPick={(a) => {
            const p = scene.phrases[L.at]!;
            // 간격 복습(1·3·7일): 놓친 말(모르겠어요 포함)은 '입으로 볼 것'에 넣고, 입만 보고 맞히면 앞으로 보낸다
            if (a !== p.key) lipReviewActions.miss({ say: sayable(p.text), show: p.text, from: scene.id });
            else if (!heardNow) lipReviewActions.hit(sayable(p.text));
            setListen((l) => ({
              ...l,
              answers: l.answers.map((x, i) => (i === l.at ? a : x)),
              heard: scene.phrases.map((_, i) => (i === l.at ? heardNow : !!l.heard?.[i])),
            }));
            replay();
          }}
          onReplay={replay}
          onNext={() => {
            const next = firstOpen(L.answers, L.at + 1);
            setListen((l) => ({ ...l, at: next < 0 ? n : next }));
            if (next >= 0) replay();
            else setReview(0);
          }}
        />
      ) : (
        <ListenDone
          scene={scene}
          st={L}
          current={line.text}
          onSay={(i) => { setReview(i); replay(); showFace(); }}
          onRetry={() => {
            const answers = L.answers.map((a, i) => (right === n || a !== scene.phrases[i]!.key ? null : a));
            setListen((l) => ({ started: true, at: Math.max(0, answers.findIndex((a) => a === null)), answers, heard: l.heard?.map((h, i) => (answers[i] === null ? false : h)) }));
            replay();
          }}
          onLipsOnly={() => {
            setSee('lips');
            setListen(() => ({ started: true, at: 0, answers: scene.phrases.map(() => null), heard: [] }));
            replay();
          }}
          onGo={() => go('repair')}
        />
      );
  } else if (step === 'repair') {
    panel = (
      <RepairStep
        scenarios={scenarios}
        picks={st.picks}
        at={st.repairAt}
        setAt={(i) => setSt((x) => ({ ...x, repairAt: i }))}
        onPick={(k) => setSt((x) => ({ ...x, picks: x.picks.map((p, j) => (j === x.repairAt ? k : p)) }))}
        onReset={() => setSt((x) => ({ ...x, picks: x.picks.map(() => null), repairAt: 0 }))}
        onSay={scene.call ? undefined : () => { replay(); showFace(); }}
        onGo={() => go('cards')}
      />
    );
  } else {
    panel = <CardsStep scene={scene} />;
  }

  const slide = calm
    ? { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 }, transition: { duration: 0.16 } }
    : { initial: { opacity: 0, x: 28 * dir }, animate: { opacity: 1, x: 0 }, exit: { opacity: 0, x: -28 * dir }, transition: { duration: 0.26, ease: EASE } };

  return (
    <div className={sub.page}>
      <div className={css.inner}>
        <SubHead
          back={BACK}
          title={scene.title}
          aside={<StepBar steps={steps} step={step} done={{ listen: listenDone, repair: repairDone, cards: have === scene.cards.length }} onGo={go} />}
        />
        <div className={css.grid} data-step={step} data-call={scene.call || undefined}>
          <motion.div className={css.left} {...enter(1, calm)}>
            {scene.call ? (
              // 전화는 두 단계 모두 같은 대본이 왼쪽에 남는다(얼굴이 남듯이). 휴대폰에서는 지금 단계 아래로 간다
              <CallScript scene={scene} />
            ) : (
              <AnimatePresence mode="wait" initial={false}>
                {step === 'cards' ? (
                  <motion.div key="tally" {...slide}>
                    <Tally scene={scene} right={right} best={best} have={have} heard={anyHeard} />
                  </motion.div>
                ) : (
                  <motion.div key="face" {...slide}>
                    <FaceStage line={line} cue={cue} hide={hide} hint={hint} intro={step === 'listen' && view === 'intro'} view={viewState} salt={step === 'listen' ? Math.min(L.at, n - 1) : 0} stageRef={stage} />
                  </motion.div>
                )}
              </AnimatePresence>
            )}
          </motion.div>
          <motion.section className={css.panel} aria-labelledby="step-h" {...enter(2, calm)}>
            <AnimatePresence mode="wait" initial={false}>
              <motion.div key={step === 'listen' ? `listen-${view}` : step} className={css.panelBody} {...slide}>
                {panel}
              </motion.div>
            </AnimatePresence>
          </motion.section>
        </div>
      </div>
    </div>
  );
}

export function Situations() {
  const { pack } = useParams();
  const scene = sceneById(pack);
  if (scene) return <Lesson key={scene.id} scene={scene} />;
  return <PackIndex />;
}
