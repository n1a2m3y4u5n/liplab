import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import { m as motion } from 'motion/react';
import { Armchair, ArrowRight, CornersOut, Plus, X } from '@phosphor-icons/react';
import { CaretRight } from '../../components/icons/lite';
import { enter, useCalm } from '../../components/ui/useCalm';
import { useTogether } from '../../components/cards/useTogether';
import { PLACES, matchPlace } from '../../place/places';
import { useCards, type RequestCard } from '../../state/cards';
import css from './CardsHome.module.css';

const DRAFT_KEY = 'liplab.cards.say';
const MAX_SAY = 200;
const FREQUENT = 4;
const MINE = 4;

const readDraft = () => {
  try { return sessionStorage.getItem(DRAFT_KEY) ?? ''; } catch { return ''; }
};
const writeDraft = (v: string) => {
  try { if (v) sessionStorage.setItem(DRAFT_KEY, v); else sessionStorage.removeItem(DRAFT_KEY); } catch { /* private mode */ }
};

/**
 * 대화 (v4, 결정 0020): 앞에 있는 사람에게 보여 줄 말. 쓰고 크게 보여 주거나, 자주 쓰는 말을 누른다.
 * 옆(PC)·아래(휴대폰): 가기 전에 준비(어디든 적으면 그곳 준비, 목록에 있는 곳은 한 번에), 도구 셋(마주 보고 글로,
 * 자리 고르기, 나와 대화하는 법). 사장님 2026-12-09 "기본으로 만들어진 쟤네 빼고 다른 상황에서는 못쓰는거잖아",
 * "'함께쓰는도구' 살짝 짜치는 것도 있는데 좀 신박하고 실속있는 것들로", "각 화면에서 빈자리 없게 해".
 */
export function CardsHome() {
  const cards = useCards((s) => s.cards);
  const calm = useCalm();

  // pinned first, then the most shown; the starter order breaks ties
  const frequent = useMemo(() => {
    const order = new Map(cards.map((c, i) => [c.id, i]));
    const ranked = [...cards].sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.uses - a.uses || order.get(a.id)! - order.get(b.id)!);
    const pinned = cards.filter((c) => c.pinned).length;
    return ranked.slice(0, Math.max(FREQUENT, Math.min(pinned, 6)));
  }, [cards]);
  const mine = useMemo(() => cards.filter((c) => c.custom).sort((a, b) => b.createdAt.localeCompare(a.createdAt)), [cards]);

  return (
    <div className={`${css.page} hub`}>
      <h1 className={css.title}>대화</h1>

      <div className={css.grid}>
        <div className={css.col}>
          <motion.div {...enter(0, calm)}><SayBox /></motion.div>

          <motion.section className={css.section} aria-labelledby="say-often" {...enter(1, calm)}>
            <h2 id="say-often" className={css.h2}>자주 쓰는 말</h2>
            <p id="say-often-hint" className="visually-hidden">눌러서 바로 크게 보여 줘요</p>
            {frequent.length ? (
              <ul className={css.rows} aria-describedby="say-often-hint">
                {frequent.map((c) => <PhraseRow key={c.id} card={c} deck={c.pinned ? 'pinned' : 'all'} />)}
              </ul>
            ) : (
              <p className={css.empty}>아직 카드가 없어요. 위에 쓴 말을 카드로 남기면 여기에 모여요.</p>
            )}
            <Link to="/cards/all" className={css.all} viewTransition>
              전체 {cards.length}개 보고 고치기
              <CaretRight size={16} weight="bold" aria-hidden />
            </Link>
          </motion.section>

          {mine.length > 0 && (
            <motion.section className={css.section} aria-labelledby="mine-title" {...enter(2, calm)}>
              <h2 id="mine-title" className={css.h2}>내가 만든 말 <span className="num">{mine.length}</span></h2>
              <ul className={css.rows}>
                {mine.slice(0, MINE).map((c) => <PhraseRow key={c.id} card={c} deck="all" />)}
              </ul>
            </motion.section>
          )}
        </div>

        <div className={css.col}>
          <motion.div {...enter(2, calm)}><GoPrep /></motion.div>
          <motion.div {...enter(3, calm)}><Tools /></motion.div>
        </div>
      </div>
    </div>
  );
}

/* ── 가기 전에 준비: 어디든 적으면 그곳 준비 ─────────────── */

function GoPrep() {
  const nav = useNavigate();
  const id = useId();
  const [v, setV] = useState('');
  const go = (e: FormEvent) => {
    e.preventDefault();
    const t = v.replace(/\s+/g, ' ').trim();
    if (!t) return;
    const exact = PLACES.find((p) => p.label === t);
    nav(exact ? `/cards/place?at=${exact.id}` : `/cards/place?to=${encodeURIComponent(t)}`, { viewTransition: true });
  };
  const near = v.trim() ? matchPlace(v) : null;
  return (
    <section className={css.prep} aria-labelledby="prep-title">
      <h2 id="prep-title" className={css.h2}>가기 전에 준비</h2>
      {/* 칸 위에 보이는 이름(접근성 채점 2026-12-09, 3.3.2: 쓰기 시작하면 안내 글이 사라져 무엇을 쓰는 칸인지 몰랐다).
          보내기는 칸 안 오른쪽 끝의 둥근 아이콘(결정 0020: 칸 밖 남색 채운 단추를 없앰) */}
      <form className={css.prepForm} onSubmit={go}>
        <label htmlFor={id} className={css.fieldName}>어디 가요?</label>
        <div className={css.field}>
          <input
            id={id}
            className={css.prepInput}
            value={v}
            onChange={(e) => setV(e.target.value)}
            placeholder="약국, 면접…"
            maxLength={20}
            autoComplete="off"
            enterKeyHint="go"
          />
          <button type="submit" className={css.inGo} aria-label="준비 보기"><ArrowRight size={22} weight="bold" aria-hidden /></button>
        </div>
      </form>
      <p className={css.prepNear} aria-live="polite">{near ? `‘${near.label}’ 준비로 보여 드려요` : ''}</p>
      <ul className={css.placeChips}>
        {PLACES.map((p) => (
          <li key={p.id}><Link to={`/cards/place?at=${p.id}`} className={css.placeChip} viewTransition>{p.label}</Link></li>
        ))}
      </ul>
    </section>
  );
}

/* ── the say-box: write it, show it big ─────────────────── */

function SayBox() {
  const nav = useNavigate();
  const uid = useId();
  const [text, setText] = useState(readDraft);
  const [nudge, setNudge] = useState(false);
  const ref = useRef<HTMLTextAreaElement>(null);
  const said = text.trim();

  useEffect(() => { writeDraft(text); }, [text]);
  // grow with the words (no inner scrollbar for a sentence or two)
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  }, [text]);

  const show = (e?: FormEvent) => {
    e?.preventDefault();
    if (!said) { setNudge(true); ref.current?.focus(); return; }
    nav(`/cards/show?text=${encodeURIComponent(said)}`, { viewTransition: true });
  };
  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    // Enter shows it; Shift+Enter breaks the line. Never while a Korean syllable is still being composed.
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && e.keyCode !== 229) show(e);
  };

  return (
    <form className={`${css.say} sq`} onSubmit={show} aria-label="상대에게 보여 줄 말">
      <label htmlFor={`${uid}-say`} className={css.fieldName}>상대에게 보여 줄 말</label>
      <textarea
        id={`${uid}-say`}
        ref={ref}
        className={css.input}
        value={text}
        onChange={(e) => { setText(e.target.value); setNudge(false); }}
        onKeyDown={onKey}
        placeholder="여기에 쓰세요"
        rows={2}
        maxLength={MAX_SAY}
        enterKeyHint="go"
        aria-describedby={nudge ? `${uid}-nudge` : undefined}
      />
      {text && (
        <button type="button" className={css.clear} onClick={() => { setText(''); ref.current?.focus(); }} aria-label="쓴 말 지우기">
          <X size={20} weight="bold" aria-hidden />
        </button>
      )}
      <p id={`${uid}-nudge`} className={css.nudge} aria-live="polite">{nudge ? '보여 줄 말을 먼저 써 주세요.' : ''}</p>
      <div className={css.actions}>
        <Link
          to={said ? `/cards/new?text=${encodeURIComponent(said)}` : '/cards/new'}
          className={`${css.save} sq`}
          viewTransition
        >
          <Plus size={18} weight="bold" aria-hidden />
          {said ? '카드로 남기기' : '새 카드'}
        </Link>
        <button type="submit" className={`${css.show} sq`}>
          <CornersOut size={20} weight="bold" aria-hidden />
          크게 보여 주기
        </button>
      </div>
    </form>
  );
}

function PhraseRow({ card, deck }: { card: RequestCard; deck: string }) {
  return (
    <li>
      <Link to={`/cards/show/${card.id}?deck=${deck}`} className={css.row} viewTransition>
        <span className={css.rowText}>{card.text}</span>
        {/* 누르면 크게 보인다는 표시(전문가 채점 2026-12-09: 줄을 누를 수 있는지 몰랐다) */}
        <span className={css.rowBig} aria-hidden><CornersOut size={20} weight="bold" />크게</span>
        <span className="visually-hidden">, 크게 보여 주기</span>
      </Link>
    </li>
  );
}

/**
 * 도구 셋(결정 0020): 칸마다 그 도구가 실제로 보여 주는 것을 그린다. 마주 보고 글로는 위 반이 뒤집힌 작은 화면,
 * 자리 고르기는 견줄 자리 셋(잰 결과처럼 보이던 막대 대신, 전문가 채점 2026-12-09), 나와 대화하는 법은 내 카드의 실제 부탁.
 */
function Tools() {
  const t = useTogether();
  const on = t.lines.filter((l) => l.on);
  return (
    <section className={css.tools} aria-labelledby="more-tools">
      <h2 id="more-tools" className={css.h2}>도구</h2>
      <ul className={css.toolGrid}>
        <li className={css.toolWide}>
          <Link to="/cards/across" className={css.tool} data-tone="peach" viewTransition>
            <span className={css.across} aria-hidden>
              <span data-them>안녕하세요. 글로 써 주세요</span>
              <span data-me>네, 3시 맞아요</span>
            </span>
            <span className={css.toolName}>마주 보고 글로</span>
          </Link>
        </li>
        <li>
          <Link to="/cards/seat" className={css.tool} data-tone="mint" viewTransition>
            <span className={css.seats} aria-hidden>
              {['창가', '안쪽', '문 옆'].map((w) => <span key={w}><Armchair size={26} weight="duotone" /><small>{w}</small></span>)}
            </span>
            <span className={css.toolName}>자리 고르기</span>
            <span className="visually-hidden">: 자리마다 5초씩 재서 더 조용한 곳을 찾아요</span>
          </Link>
        </li>
        <li>
          <Link to="/cards/together" className={css.tool} data-tone="lilac" viewTransition>
            <span className={css.mini} aria-hidden>
              {on.slice(0, 2).map((l) => <span key={l.id}>{l.text}</span>)}
            </span>
            <span className={css.toolName}>나와 대화하는 법</span>
            <span className="visually-hidden">: 부탁 {on.length}가지를 링크로 보내요</span>
          </Link>
        </li>
      </ul>
    </section>
  );
}
