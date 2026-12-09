import { useEffect, useMemo, useState } from 'react';
import { markOpened } from '../../state/opened';
import { Link, useParams } from 'react-router';
import { m as motion, AnimatePresence } from 'motion/react';
import { enter, useCalm } from '../../components/ui/useCalm';
import { ArrowClockwise, Check, CaretRight, CornersOut, Plus } from '@phosphor-icons/react';
import { HOSPITAL, PACKS, type Phrase, type RepairScenario } from '../../data/curriculum';
import { useCards } from '../../state/cards';
import { useProfile } from '../../state/profile';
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
        <SubHead back={{ to: '/practice?track=talk', label: '학습' }} title="상황 연습" lead="자주 가는 곳에서 듣게 될 말을 미리 읽고, 못 들었을 때 되묻는 법을 골라 봐요." />
        <div className={sub.stack}>
          <motion.ul className={css.packs} aria-label={`열린 상황 ${open.length}개`} {...enter(1, reduce)}>
            {open.map((p) => (
              <li key={p.id}>
                <Link to={`/practice/situations/${p.id}`} className={css.pack} viewTransition>
                  <span className={css.packText}>
                    <b className={css.packTitle}>{p.title}</b>
                    <small className={css.packWhere}>{p.where}</small>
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

/* ── phrases ───────────────────────────────────────────── */

function Highlight({ p }: { p: Phrase }) {
  const i = p.text.indexOf(p.key);
  if (i < 0) return <>{p.text}</>;
  return <>{p.text.slice(0, i)}<mark className={css.key}>{p.key}</mark>{p.text.slice(i + p.key.length)}</>;
}

function Phrases() {
  const parts = useMemo(() => {
    const m = new Map<string, Phrase[]>();
    HOSPITAL.phrases.forEach((p) => m.set(p.part, [...(m.get(p.part) ?? []), p]));
    return [...m.entries()];
  }, []);
  return (
    <section className={sub.section} aria-labelledby="phr-h">
      <div className={sub.secHead}>
        <h2 id="phr-h">자주 듣는 말</h2>
        <span>{HOSPITAL.phrases.length}문장, 오가는 순서대로</span>
      </div>
      <p className={sub.note}>밑줄 친 낱말이 꼭 잡아야 하는 말이에요.</p>
      <ol className={css.journey} aria-label="병원에서 말이 오가는 순서">
        {parts.map(([part, ps]) => (
          <li key={part} className={css.stage}>
            <div className={css.stageHead}>
              <h3>{part}</h3>
              <span className={css.stageMeta}>{ps.length}문장</span>
            </div>
            <ul className={css.phrases}>
              {ps.map((p) => (
                <li key={p.text}>
                  <span className={css.phraseText}><Highlight p={p} /></span>
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ol>
    </section>
  );
}

/* ── repair quiz ───────────────────────────────────────── */

function HeardLine({ s }: { s: RepairScenario }) {
  const got = s.heard.filter(Boolean).join('').length;
  const gaps = s.heard.filter((x) => x === null).length || 1;
  const gapLen = Math.max(2, Math.round((s.said.replace(/\s/g, '').length - got) / gaps));
  return (
    <p className={css.heardLine} aria-label={`들린 말: ${s.heard.map((h) => h ?? '(못 들음)').join(' ')}`}>
      {s.heard.map((h, i) => h === null
        ? <span key={i} className={css.gap} style={{ width: `${gapLen * 0.95}em` }} aria-hidden />
        : <span key={i}>{h}</span>)}
    </p>
  );
}

function Scenario({ s, pick, onPick }: { s: RepairScenario; pick: number | null; onPick: (i: number) => void }) {
  const reduce = useCalm();
  const answered = pick !== null;
  const ok = pick === s.best;
  return (
    <li className={css.scn}>
      <span className={css.place}>{s.place}</span>
      <div className={css.ear}>
        <span className={css.earLabel}>내게 들린 말</span>
        <HeardLine s={s} />
      </div>
      <fieldset className={css.options} disabled={answered}>
        <legend>어떻게 되물을까요?</legend>
        {s.options.map((o, i) => {
          const state = !answered ? undefined : i === s.best ? 'best' : i === pick ? 'picked' : 'rest';
          return (
            <motion.button
              key={o.text} type="button" className={css.option} data-state={state} onClick={() => onPick(i)}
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
            <div className={css.whyInner} role="status">
              <b>{ok ? '좋아요. 가장 짧게 풀리는 되묻기예요.' : '이것도 괜찮아요. 더 짧게 풀리는 방법이 있어요.'}</b>
              <p>{s.why}</p>
              <p className={css.said}>실제로 한 말 <span>“{s.said}”</span></p>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </li>
  );
}

/** The scene that calls a patient by name calls the learner by their own 호칭 (or a neutral ○○○), never a stranger. */
const SCENE_NAME = '김지은';
function personal(s: RepairScenario, name: string): RepairScenario {
  const f = (t: string) => t.replaceAll(SCENE_NAME, name);
  return { ...s, said: f(s.said), heard: s.heard.map((h) => (h === null ? null : f(h))), why: f(s.why), options: s.options.map((o) => ({ ...o, text: f(o.text) })) };
}

function RepairQuiz() {
  const label = useProfile((p) => p.label);
  const name = label?.trim() || '○○○';
  const scenarios = useMemo(() => HOSPITAL.scenarios.map((s) => personal(s, name)), [name]);
  const [picks, setPicks] = useState<(number | null)[]>(() => HOSPITAL.scenarios.map(() => null));
  const done = picks.filter((p) => p !== null).length;
  const best = picks.filter((p, i) => p === scenarios[i]!.best).length;
  return (
    <section className={sub.section} aria-labelledby="quiz-h">
      <div className={sub.secHead}>
        <h2 id="quiz-h">못 들었을 때 되묻기</h2>
        <span className={css.quizMeta}>
          {done < picks.length ? <>{done}/{picks.length} 답함</> : <>가장 짧은 되묻기 <em className="num">{best}</em>/{picks.length}</>}
          {done > 0 && <button type="button" className={css.reset} onClick={() => setPicks(picks.map(() => null))}><ArrowClockwise size={14} weight="bold" aria-hidden />처음부터</button>}
        </span>
      </div>
      <p className={sub.note}>보라 칸이 못 들은 곳이에요. 상대가 가장 짧게 다시 말할 수 있는 되묻기를 골라요.</p>
      <ol className={css.quiz}>
        {scenarios.map((s, i) => (
          <Scenario key={s.id} s={s} pick={picks[i]} onPick={(k) => setPicks(picks.map((p, j) => (j === i ? k : p)))} />
        ))}
      </ol>
    </section>
  );
}

/** The cards that help at this place: one that is already mine opens big, one that isn't becomes a card. */
function HelpCards() {
  const mine = useCards((s) => s.cards);
  const find = (text: string) => mine.find((c) => c.text.trim() === text.trim());
  return (
    <section className={sub.section} aria-labelledby="cards-h">
      <div className={sub.secHead}>
        <h2 id="cards-h">같이 쓰면 좋은 카드</h2>
      </div>
      <ul className={css.cards}>
        {HOSPITAL.cards.map((text) => {
          const card = find(text);
          return (
            <li key={text}>
              <Link
                to={card ? `/cards/show/${card.id}?deck=${card.situation}` : `/cards/new?situation=hospital&text=${encodeURIComponent(text)}`}
                className={css.cardRow} viewTransition
              >
                <span className={css.cardText}>{text}</span>
                <span className={css.cardState} data-mine={card ? true : undefined}>
                  {card ? <><CornersOut size={16} weight="bold" aria-hidden />보여 주기</> : <><Plus size={16} weight="bold" aria-hidden />카드로 남기기</>}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/* ── hospital pack ─────────────────────────────────────── */

/** The job first (read what you will hear, pick how to ask again), then the cards; what is not open yet is a footnote. */
function Hospital() {
  const reduce = useCalm();
  useEffect(() => markOpened('talk:hospital'), []);
  return (
    <div className={sub.page}>
      <div className={sub.inner}>
        <SubHead back={{ to: '/practice?track=talk', label: '상황 대화' }} title="병원" lead="접수에서 수납까지 듣게 될 말을 읽고, 못 들었을 때 되묻기를 골라 봐요." />
        <div className={sub.stack}>
          <motion.div {...enter(1, reduce)}><Phrases /></motion.div>
          <motion.div {...enter(2, reduce)}><RepairQuiz /></motion.div>
          <HelpCards />
        </div>
        <p className={sub.footnote}>소리로 듣기는 녹음이 끝나면 열려요. 그때는 이 문장들을 대기실 정도의 소음과 함께 들려줘요.</p>
      </div>
    </div>
  );
}

export function Situations() {
  const { pack } = useParams();
  if (pack === 'hospital') return <Hospital />;
  return <PackIndex />;
}
