import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router';
import { m as motion, AnimatePresence } from 'motion/react';
import { enter, useCalm } from '../../components/ui/useCalm';
import { ArrowClockwise, ArrowRight, Check, CaretRight } from '@phosphor-icons/react';
import { HOSPITAL, PACKS, type Phrase, type RepairScenario } from '../../data/curriculum';
import { useCards } from '../../state/cards';
import { useProfile } from '../../state/profile';
import { PageHead } from '../../components/ui/PageHead';
import page from '../../components/practice/page.module.css';
import css from './Situations.module.css';

const KIND: Record<RepairScenario['options'][number]['kind'], string> = {
  vague: '막연한 되묻기',
  open: '못 들은 부분만 묻기',
  specific: '들은 걸로 확인하기',
};
const EASE = [0.22, 1, 0.36, 1] as const;

/* ── index ─────────────────────────────────────────────── */

function PackIndex() {
  const reduce = useCalm();
  return (
    <div className={page.page}>
      <PageHead back={{ to: '/practice', label: '연습' }} title="대화 준비" lead="자주 가는 장소에서 듣게 될 말을 미리 읽어 두고, 못 들었을 때 되묻는 법을 골라 봐요." />
      <motion.ul className={css.packs} aria-label="장면 묶음 10개" {...enter(1, reduce)}>
        {PACKS.map((p) => {
          const n = p.ready ? HOSPITAL.phrases.length : p.phrases;
          const body = (
            <>
              <img className={css.packArt} src={`/f3d/${PACK_ART[p.id] ?? 'balloon'}.webp`} alt="" width={44} height={44} />
              <span className={css.packTitle}>{p.title}</span>
              <span className={css.packWhere}>{p.where}</span>
              <span className={css.packTicks} aria-hidden>
                {Array.from({ length: n }, (_, i) => <i key={i} data-on={p.ready ? '' : undefined} />)}
              </span>
              <span className={css.packMeta}>
                {p.ready ? <><b className="mono">{n}</b>문장 · 되묻기 {HOSPITAL.scenarios.length}장면</> : <>준비 중</>}
              </span>
            </>
          );
          return (
            <li key={p.id}>
              {p.ready
                ? <Link to={`/practice/situations/${p.id}`} className={`${css.pack} sq`} viewTransition>{body}<CaretRight size={18} className={css.packChev} aria-hidden /></Link>
                : <div className={`${css.pack} sq`} data-off>{body}</div>}
            </li>
          );
        })}
      </motion.ul>
      <p className={`${page.note} ${css.indexNote}`}>장면 문장은 실제 창구에서 쓰는 말투를 모아 만들고 있어요. 열린 묶음부터 차례로 늘어나요.</p>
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
    <section className={page.block} aria-labelledby="phr-h">
      <div className={page.blockHead}>
        <h2 id="phr-h">자주 듣는 말</h2>
        <span className={page.meta}><b className="num">{HOSPITAL.phrases.length}</b>문장 · 말이 오가는 순서대로</span>
      </div>
      <ol className={css.journey} aria-label="병원에서 말이 오가는 순서">
        {parts.map(([part, ps], i) => {
          return (
            <li key={part} className={css.stage}>
              <div className={css.stageHead}>
                <span className={`${css.stageN} mono`}>{i + 1}</span>
                <h3>{part}</h3>
                <span className={css.stageMeta}><b className="mono">{ps.length}</b>문장</span>
              </div>
              <ul className={css.phrases}>
                {ps.map((p) => (
                  <li key={p.text}>
                    <span className={css.phraseText}><Highlight p={p} /></span>
                  </li>
                ))}
              </ul>
            </li>
          );
        })}
      </ol>
      <p className={page.note}>밑줄 친 낱말이 그 문장에서 꼭 잡아야 하는 말이에요. 연습할 때는 이 낱말을 놓쳤는지부터 확인해요.</p>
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

function Scenario({ s, n, pick, onPick }: { s: RepairScenario; n: number; pick: number | null; onPick: (i: number) => void }) {
  const reduce = useCalm();
  const answered = pick !== null;
  const ok = pick === s.best;
  return (
    <li className={css.scn}>
      <div className={css.scnHead}>
        <span className={`${css.scnN} mono`}>{n}</span>
        <span className={css.place}>{s.place}</span>
      </div>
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
    <section className={page.block} aria-labelledby="quiz-h">
      <div className={page.blockHead}>
        <h2 id="quiz-h">못 들었을 때 되묻기</h2>
        <span className={page.meta}>
          {done < picks.length ? <><b className="mono">{done}</b>/{picks.length} 답함</> : <>가장 짧은 되묻기 <b className="mono">{best}</b>/{picks.length}</>}
          {done > 0 && <button type="button" className={css.reset} onClick={() => setPicks(picks.map(() => null))}><ArrowClockwise size={14} weight="bold" aria-hidden />처음부터</button>}
        </span>
      </div>
      <p className={page.note}>빗금 부분이 못 들은 곳이에요. 정답은 하나가 아니에요. 상대가 가장 짧게 다시 말할 수 있는 되묻기를 골라 봐요.</p>
      <ol className={css.quiz}>
        {scenarios.map((s, i) => (
          <Scenario key={s.id} s={s} n={i + 1} pick={picks[i]} onPick={(k) => setPicks(picks.map((p, j) => (j === i ? k : p)))} />
        ))}
      </ol>
    </section>
  );
}

/* ── hospital pack ─────────────────────────────────────── */

function Hospital() {
  const reduce = useCalm();
  const mine = useCards((s) => s.cards);
  const has = (text: string) => mine.some((c) => c.text.trim() === text.trim());
  return (
    <div className={page.page}>
      <PageHead
        back={{ to: '/practice/situations', label: '대화 준비' }}
        title="병원"
        lead="접수에서 수납까지, 순서대로 듣게 되는 말이에요."

      />
      <div className={css.grid}>
        <div className={css.main}>
          <motion.div {...enter(1, reduce)}><Phrases /></motion.div>
          <motion.div {...enter(2, reduce)}><RepairQuiz /></motion.div>
        </div>
        <motion.aside className={css.side} {...enter(1, reduce)}>
          <section className={`${page.card} ${css.cta} sq`} aria-labelledby="cta-h">
            <div className={css.ctaHead}>
              <h2 id="cta-h">병원 장면 듣기</h2>
              <span className={page.badge} data-tone="quiet">준비 중</span>
            </div>
            <p className={page.note}>이 문장들을 소리로 듣고 핵심 낱말을 고르는 연습은 녹음을 준비하고 있어요. 열리면 대기실 정도의 소음과 함께 들려줘요.</p>
            <p className={page.note}>지금은 문장을 읽어 두고, 아래에서 못 들었을 때 되묻는 법을 골라 볼 수 있어요.</p>
          </section>
          <section className={page.block} aria-labelledby="cards-h">
            <div className={page.blockHead}>
              <h2 id="cards-h" className={css.sideH}>같이 쓰면 좋은 카드</h2>
              <Link to="/cards" className={page.more}>카드<ArrowRight size={14} aria-hidden /></Link>
            </div>
            <ul className={css.cards}>
              {HOSPITAL.cards.map((c) => (
                <li key={c}>
                  <Link to="/cards" className={css.cardRow} viewTransition>
                    <span>{c}</span>
                    <span className={css.cardState} data-mine={has(c) || undefined}>{has(c) ? '내 카드' : '보기'}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        </motion.aside>
      </div>
    </div>
  );
}

/** v3: the 3D art on each scene pack */
const PACK_ART: Record<string, string> = {
  hospital: 'hospital', pharmacy: 'pill', bank: 'bank', office: 'office-building', meeting: 'meeting',
  phone: 'phone', restaurant: 'restaurant', taxi: 'taxi', interview: 'necktie', school: 'school',
};

export function Situations() {
  const { pack } = useParams();
  if (pack === 'hospital') return <Hospital />;
  return <PackIndex />;
}
