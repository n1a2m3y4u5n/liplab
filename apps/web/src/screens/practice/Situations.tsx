import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type RefObject } from 'react';
import { markOpened } from '../../state/opened';
import { Link, useParams } from 'react-router';
import { m as motion, AnimatePresence } from 'motion/react';
import { enter, useCalm } from '../../components/ui/useCalm';
import { ArrowClockwise, ArrowRight, Check, CaretRight, CornersOut, Pause, Play, Plus } from '@phosphor-icons/react';
import { syllableAt, type Track } from '@liplab/avatar-motion';
import { HOSPITAL, PACKS, type Phrase, type RepairScenario } from '../../data/curriculum';
import { useCards } from '../../state/cards';
import { useProfile } from '../../state/profile';
import { Mover } from '../../components/lips/Mover';
import { useLipClock } from '../../components/lips/Stage';
import { useClockTracks, type Speed } from '../../components/lips/Transport';
import { syllableMoment } from '../../components/lips/tracks';
import type { LipClock } from '../../components/lips/clock';
import { Segmented } from '../../components/ui/Segmented';
import { native, sino } from '../../listen/numbers';
import { SubHead } from '../../components/practice/SubHead';
import sub from '../../components/practice/sub.module.css';
import css from './Situations.module.css';

const KIND: Record<RepairScenario['options'][number]['kind'], string> = {
  vague: '막연한 되묻기',
  open: '못 들은 부분만 묻기',
  specific: '들은 걸로 확인하기',
};
const EASE = [0.22, 1, 0.36, 1] as const;
const SOON_NAMED = 3;
const SPEEDS = [
  { value: 0.5 as Speed, label: '천천히' },
  { value: 1 as Speed, label: '보통' },
];

/* ── index ─────────────────────────────────────────────── */

/**
 * 상황 연습 (one name everywhere, 결정 0017-7): the open packs, each previewed with one real line you will hear there.
 * Packs not open yet are not listed one by one; they are one line, "곧 열려요".
 */
function PackIndex() {
  const reduce = useCalm();
  const open = PACKS.filter((p) => p.ready);
  const soon = PACKS.filter((p) => !p.ready);
  // the real preview of an open pack: one line you will hear there, the word to catch underlined
  const sample = HOSPITAL.phrases[0];
  return (
    <div className={sub.page}>
      <div className={sub.inner}>
        <SubHead back={{ to: '/practice?track=talk', label: '학습' }} title="상황 연습" />
        <div className={sub.stack}>
          <motion.ul className={css.packs} aria-label={`열린 상황 ${open.length}개`} {...enter(1, reduce)}>
            {open.map((p) => (
              <li key={p.id}>
                <Link to={`/practice/situations/${p.id}`} className={css.pack} viewTransition>
                  <span className={css.packText}>
                    <b className={css.packTitle}>{p.title}</b>
                    {sample && <span className={css.packSample}>“<Highlight p={sample} />”</span>}
                    <span className={css.packMeta}>문장 <b className="num">{HOSPITAL.phrases.length}</b>, 되묻기 {HOSPITAL.scenarios.length}장면</span>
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

/**
 * 입모양 엔진은 한글 음절만 말한다: 숫자는 읽는 대로 한글로 바꾸고(시·개·명·살 앞은 고유어, 나머지는 한자어:
 * 3시 → 세시, 1층 → 일층, 30분 → 삼십분), 물음표·쉼표 같은 기호는 뺀다(결정 0020, say.ts의 cleanSay와 같은 규칙).
 */
function sayable(text: string): string {
  return text
    .replace(/\d+(?=\s*(시|개|명|살)(?!간))/g, (d) => native(Number(d)))
    .replace(/\d+/g, (d) => sino(Number(d)))
    .replace(/[^가-힣\s]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** 얼굴이 말하는 한 줄: 보여 줄 글(원문)과, 꼭 잡을 말 */
type Line = { text: string; key?: string };

/** 말하는 문장: 지금 소리 나는 음절이 보라로, 꼭 잡을 말은 밑줄. 낱말 사이는 띄운다(매 프레임 React 렌더 없이) */
function Spoken({ clock, track, keyAt }: { clock: LipClock; track: Track; keyAt: [number, number] | null }) {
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
        <span
          key={i}
          ref={(el) => { syl.current[i] = el; }}
          data-s="rest"
          data-gap={i > 0 && y.word !== track.syllables[i - 1]!.word ? '' : undefined}
          data-key={keyAt && i >= keyAt[0] && i < keyAt[1] ? '' : undefined}
        >
          {y.text}
        </span>
      ))}
    </span>
  );
}

/**
 * 맨 위 무대: 실시간 3D 얼굴이 고른 문장을 소리 없이 말한다(처음에는 '성함이 어떻게 되세요?').
 * 멈춰 있을 때는 꼭 잡을 말의 첫 음절을 내는 순간에 서 있어서, 말하는 얼굴로 보인다.
 */
function FaceStage({ line, cue, stageRef }: { line: Line; cue: number; stageRef: RefObject<HTMLElement | null> }) {
  const say = useMemo(() => sayable(line.text), [line.text]);
  const flat = say.replace(/\s/g, '');
  const keyFlat = line.key ? sayable(line.key).replace(/\s/g, '') : '';
  const at = keyFlat ? flat.indexOf(keyFlat) : -1;
  const keyAt: [number, number] | null = at >= 0 ? [at, at + keyFlat.length] : null;
  const { clock, playing } = useLipClock('situation');
  const [speed, setSpeed] = useState<Speed>(0.5);
  const [track] = useClockTracks(clock, [say], speed);
  const poster = useRef(true);
  const k0 = Math.max(0, Math.min(keyAt?.[0] ?? 0, track!.syllables.length - 1));
  const still = useMemo(() => syllableMoment(track!, k0), [track, k0]);
  useLayoutEffect(() => {
    if (!playing && poster.current) clock.seek(still);
  }, [clock, still, playing]);
  // 문장을 고르면 처음부터 한 번 말한다(시계가 새 트랙을 받은 뒤)
  useEffect(() => {
    if (cue === 0) return;
    poster.current = false;
    clock.restart();
  }, [cue, clock]);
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
  return (
    <section ref={stageRef} className={css.stageCol} aria-label="말하는 얼굴">
      <figure className={css.stage}>
        <div className={css.mover}>
          <Mover clock={clock} track={track!} label={`‘${line.text}’를 말하는 얼굴`} size="fill" onTap={play} />
        </div>
        <figcaption className={css.cap} data-still={(!playing && poster.current) || undefined} aria-live="polite">
          <Spoken clock={clock} track={track!} keyAt={keyAt} />
          {line.key && <span className={css.keyTag}>꼭 잡을 말 <b>{line.key}</b></span>}
        </figcaption>
      </figure>
      <div className={css.controls}>
        <button type="button" className={css.play} onClick={play}>
          {playing ? <Pause size={20} weight="fill" aria-hidden /> : atEnd ? <ArrowClockwise size={20} weight="bold" aria-hidden /> : <Play size={20} weight="fill" aria-hidden />}
          {playing ? '멈추기' : atEnd ? '다시 보기' : '보기'}
        </button>
        <Segmented label="빠르기" value={speed} options={SPEEDS} onChange={setSpeed} />
      </div>
    </section>
  );
}

/* ── 자주 듣는 말: 접수·진료·수납 세 칸 ─────────────────────── */

function Highlight({ p }: { p: Phrase }) {
  const i = p.text.indexOf(p.key);
  if (i < 0) return <>{p.text}</>;
  return <>{p.text.slice(0, i)}<mark className={css.key}>{p.key}</mark>{p.text.slice(i + p.key.length)}</>;
}

function Phrases({ current, onPick }: { current: string; onPick: (p: Phrase) => void }) {
  const parts = useMemo(() => {
    const m = new Map<string, Phrase[]>();
    HOSPITAL.phrases.forEach((p) => m.set(p.part, [...(m.get(p.part) ?? []), p]));
    return [...m.entries()];
  }, []);
  const [tab, setTab] = useState(0);
  const tabs = useRef<HTMLDivElement>(null);
  const onKey = (e: KeyboardEvent) => {
    const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!d) return;
    e.preventDefault();
    const next = (tab + d + parts.length) % parts.length;
    setTab(next);
    tabs.current?.querySelectorAll<HTMLButtonElement>('[role="tab"]')[next]?.focus();
  };
  const ps = parts[tab]![1];
  return (
    <section className={css.block} aria-labelledby="phr-h">
      <div className={css.blockHead}>
        <h2 id="phr-h">자주 듣는 말</h2>
        <span className={css.count}><b className="num">{HOSPITAL.phrases.length}</b>문장</span>
      </div>
      <div ref={tabs} className={css.tabs} role="tablist" aria-label="병원에서 말이 오가는 순서" onKeyDown={onKey}>
        {parts.map(([name, list], i) => (
          <button
            key={name}
            type="button"
            role="tab"
            id={`part-${i}`}
            aria-selected={i === tab}
            aria-controls="part-panel"
            tabIndex={i === tab ? 0 : -1}
            className={css.tab}
            onClick={() => setTab(i)}
          >
            {name}<span className="num">{list.length}</span>
          </button>
        ))}
      </div>
      {/* 목록 의미를 지키려고 탭 패널은 목록을 감싼다(접근성 검토 2026-12-09, WCAG 1.3.1) */}
      <div id="part-panel" role="tabpanel" aria-labelledby={`part-${tab}`}>
      <ul className={css.phrases}>
        {ps.map((p) => {
          const on = p.text === current;
          return (
            <li key={p.text}>
              <button type="button" className={css.phrase} aria-pressed={on} onClick={() => onPick(p)}>
                <span className={css.phraseText}><Highlight p={p} /></span>
                <span className={css.phraseMark} aria-hidden><Play size={16} weight={on ? 'fill' : 'bold'} /></span>
                <span className="visually-hidden">, 얼굴로 보기</span>
              </button>
            </li>
          );
        })}
      </ul>
      </div>
    </section>
  );
}

/* ── 되묻기: 한 번에 한 장면 ─────────────────────────────── */

function HeardLine({ s }: { s: RepairScenario }) {
  const got = s.heard.filter(Boolean).join('').length;
  const gaps = s.heard.filter((x) => x === null).length || 1;
  const gapLen = Math.max(2, Math.round((s.said.replace(/\s/g, '').length - got) / gaps));
  return (
    <p className={css.heardLine}>
      {/* 화면 읽기는 빈칸을 '못 들음'으로 읽는다(p의 aria-label은 읽히지 않는다, WCAG 1.3.1) */}
      <span className="visually-hidden">들린 말: {s.heard.map((h) => h ?? '(못 들음)').join(' ')}</span>
      {s.heard.map((h, i) => h === null
        ? <span key={i} className={css.gap} style={{ width: `${gapLen * 0.95}em` }} aria-hidden />
        : <span key={i} aria-hidden>{h}</span>)}
    </p>
  );
}

function Scenario({ s, pick, onPick, onSay }: { s: RepairScenario; pick: number | null; onPick: (i: number) => void; onSay: (l: Line) => void }) {
  const reduce = useCalm();
  const answered = pick !== null;
  const ok = pick === s.best;
  // 답한 뒤 포커스를 풀이로 옮긴다. 묶음을 disabled로 막으면 누른 단추가 꺼지면서 포커스가 사라졌다(WCAG 2.4.3)
  const why = useRef<HTMLDivElement>(null);
  return (
    <div className={css.scn}>
      <div className={css.ear}>
        <span className={css.place}>{s.place}에서 들린 말</span>
        <HeardLine s={s} />
      </div>
      <fieldset className={css.options} data-answered={answered || undefined}>
        <legend>빈칸을 어떻게 되물을까요?</legend>
        {s.options.map((o, i) => {
          const state = !answered ? undefined : i === s.best ? 'best' : i === pick ? 'picked' : 'rest';
          return (
            <motion.button
              key={o.text} type="button" className={css.option} data-state={state} onClick={() => { if (answered) return; onPick(i); window.setTimeout(() => why.current?.focus(), 80); }}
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
              <b>{ok ? '좋아요. 가장 짧게 풀리는 되묻기예요.' : '이것도 괜찮아요. 더 짧게 풀리는 방법이 있어요.'}</b>
              <p>{s.why}</p>
              <button type="button" className={css.said} onClick={() => onSay({ text: s.said })}>
                <span>실제로 한 말 <b>“{s.said}”</b></span>
                <span className={css.saidGo}><Play size={16} weight="fill" aria-hidden />입모양 보기</span>
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/** The scene that calls a patient by name calls the learner by their own 호칭 (or a neutral ○○○), never a stranger. */
const SCENE_NAME = '김지은';
function personal(s: RepairScenario, name: string): RepairScenario {
  const f = (t: string) => t.replaceAll(SCENE_NAME, name);
  return { ...s, said: f(s.said), heard: s.heard.map((h) => (h === null ? null : f(h))), why: f(s.why), options: s.options.map((o) => ({ ...o, text: f(o.text) })) };
}

function RepairQuiz({ onSay }: { onSay: (l: Line) => void }) {
  const calm = useCalm();
  const label = useProfile((p) => p.label);
  const name = label?.trim() || '○○○';
  const scenarios = useMemo(() => HOSPITAL.scenarios.map((s) => personal(s, name)), [name]);
  const [picks, setPicks] = useState<(number | null)[]>(() => HOSPITAL.scenarios.map(() => null));
  const [at, setAt] = useState(0);
  const done = picks.filter((p) => p !== null).length;
  const best = picks.filter((p, i) => p === scenarios[i]!.best).length;
  const s = scenarios[at]!;
  const last = at === scenarios.length - 1;
  const answered = picks[at] !== null;
  return (
    <section className={css.block} aria-labelledby="quiz-h">
      <div className={css.blockHead}>
        <h2 id="quiz-h">못 들었을 때 되묻기</h2>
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
          <Scenario s={s} pick={picks[at] ?? null} onPick={(k) => setPicks(picks.map((p, j) => (j === at ? k : p)))} onSay={onSay} />
        </motion.div>
      </AnimatePresence>
      {answered && (
        <div className={css.quizNav}>
          {!last ? (
            <button type="button" className={css.next} onClick={() => setAt(at + 1)}>
              다음 장면<ArrowRight size={18} weight="bold" aria-hidden />
            </button>
          ) : done < picks.length ? (
            <button type="button" className={css.next} onClick={() => setAt(picks.findIndex((p) => p === null))}>
              남은 장면<ArrowRight size={18} weight="bold" aria-hidden />
            </button>
          ) : (
            <button
              type="button"
              className={css.next}
              onClick={() => {
                setPicks(picks.map(() => null));
                setAt(0);
              }}
            >
              <ArrowClockwise size={18} weight="bold" aria-hidden />처음부터
            </button>
          )}
        </div>
      )}
    </section>
  );
}

/* ── 같이 쓰면 좋은 카드: 카드 한 장 = 누르는 칸 하나 ─────────── */

/** 이미 내 카드면 누르면 크게 보여 주고, 아니면 누르면 카드로 남긴다. 칸 전체를 누른다 */
function HelpCards() {
  const mine = useCards((s) => s.cards);
  const find = (text: string) => mine.find((c) => c.text.trim() === text.trim());
  const have = HOSPITAL.cards.filter((t) => find(t)).length;
  return (
    <section className={css.block} aria-labelledby="cards-h">
      <div className={css.blockHead}>
        <h2 id="cards-h">같이 쓰면 좋은 카드</h2>
        <span className={css.count}>내 카드 <b className="num">{have}</b>/{HOSPITAL.cards.length}</span>
      </div>
      <ul className={css.cards}>
        {HOSPITAL.cards.map((text) => {
          const card = find(text);
          return (
            <li key={text}>
              <Link
                to={card ? `/cards/show/${card.id}?deck=${card.situation}` : `/cards/new?situation=hospital&text=${encodeURIComponent(text)}`}
                className={css.card} data-mine={card ? true : undefined} viewTransition
              >
                <span className={css.cardText}>{text}</span>
                <span className={css.cardDo} aria-hidden>
                  {card ? <CornersOut size={20} weight="bold" /> : <Plus size={20} weight="bold" />}
                </span>
                <span className="visually-hidden">{card ? ', 크게 보여 주기' : ', 카드로 남기기'}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/* ── hospital pack ─────────────────────────────────────── */

/**
 * 병원(결정 0020): 맨 위에 실시간 3D 얼굴 무대(PC는 왼쪽에 붙어 다님). 자주 듣는 말은 접수·진료·수납 세 칸으로 넘겨 보고,
 * 문장을 누르면 얼굴이 그 문장을 말한다. 되묻기는 한 번에 한 장면, 답한 뒤 '실제로 한 말'도 얼굴로 본다. 카드는 칸 전체를 누른다.
 */
function Hospital() {
  const reduce = useCalm();
  useEffect(() => markOpened('talk:hospital'), []);
  const [line, setLine] = useState<Line>(() => HOSPITAL.phrases[0]!);
  const [cue, setCue] = useState(0);
  const stage = useRef<HTMLElement>(null);
  const say = (l: Line) => {
    setLine(l);
    setCue((n) => n + 1);
    // 얼굴이 화면 밖이면(휴대폰에서 아래 줄을 누를 때) 얼굴이 보이게 올린다
    const r = stage.current?.getBoundingClientRect();
    if (r && (r.top < -r.height * 0.4 || r.top > window.innerHeight - r.height * 0.5)) {
      stage.current?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
    }
  };
  return (
    <div className={sub.page}>
      <div className={css.inner}>
        <SubHead back={{ to: '/practice?track=talk', label: '상황 대화' }} title="병원" />
        <div className={css.grid}>
          <motion.div className={css.left} {...enter(1, reduce)}>
            <FaceStage line={line} cue={cue} stageRef={stage} />
          </motion.div>
          <motion.div className={css.side} {...enter(2, reduce)}>
            <Phrases current={line.text} onPick={say} />
            <RepairQuiz onSay={say} />
            <HelpCards />
            <p className={css.later}>소리로 듣기는 녹음이 끝나면 대기실 소음과 함께 열려요.</p>
          </motion.div>
        </div>
      </div>
    </div>
  );
}

export function Situations() {
  const { pack } = useParams();
  if (pack === 'hospital') return <Hospital />;
  return <PackIndex />;
}
