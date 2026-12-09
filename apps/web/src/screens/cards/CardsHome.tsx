import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import { m as motion } from 'motion/react';
import { Armchair, CornersOut, LinkSimple, Plus, X } from '@phosphor-icons/react';
import { CaretRight } from '../../components/icons/lite';
import { enter, useCalm } from '../../components/ui/useCalm';
import { useTogether } from '../../components/cards/useTogether';
import { useCards, type RequestCard } from '../../state/cards';
import { PREP } from './prep';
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
 * 대화 (v4): one job, said to the person in front of you. Write a line and show it big, or tap a line you use often.
 * Below: 가기 전에 준비 (the places, each with its words and practice). Everything else (all cards, filters, editing,
 * together card, seat noise) is one step away, never on this screen.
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
    <div className={css.page}>
      <h1 className={css.title}>대화</h1>

      <div className={css.grid}>
        <div className={css.col}>
          <motion.div {...enter(0, calm)}><SayBox /></motion.div>

          <motion.section className={css.section} aria-labelledby="say-often" {...enter(1, calm)}>
            <div className={css.secHead}>
              <h2 id="say-often">자주 쓰는 말</h2>
              <span id="say-often-hint">눌러서 바로 보여 주기</span>
            </div>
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
        </div>

        <div className={css.col}>
          <motion.section className={css.section} data-first aria-labelledby="prep-title" {...enter(2, calm)}>
            <div className={css.secHead}>
              <h2 id="prep-title">가기 전에 준비</h2>
              <span>말과 연습이 같이 있어요</span>
            </div>
            <ul className={css.places}>
              {PREP.map((p) => (
                <li key={p.id}>
                  <Link to={p.to} className={`${css.place} sq`} viewTransition>
                    <img src={`/f3d/${p.art}.webp`} alt="" width={56} height={56} loading="lazy" decoding="async" />
                    <span className={css.placeText}>
                      <b>{p.label}</b>
                      {p.line && <small>{p.line}</small>}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </motion.section>

          <motion.section className={`${css.section} ${css.mine}`} aria-labelledby="mine-title" {...enter(3, calm)}>
            <div className={css.secHead}>
              <h2 id="mine-title">내가 만든 말</h2>
              {mine.length > 0 && <span className="mono">{mine.length}개</span>}
            </div>
            {mine.length ? (
              <ul className={css.rows}>
                {mine.slice(0, MINE).map((c) => <PhraseRow key={c.id} card={c} deck="all" />)}
              </ul>
            ) : (
              <p className={css.empty}>직접 쓴 말을 카드로 남기면 여기에 모여요.</p>
            )}
            <Link to="/cards/new" className={css.all} viewTransition>
              <Plus size={16} weight="bold" aria-hidden />
              새 카드 만들기
            </Link>
          </motion.section>

          <motion.div {...enter(4, calm)}><MoreTools /></motion.div>
        </div>
      </div>
    </div>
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
      <label htmlFor={`${uid}-say`} className="visually-hidden">상대에게 보여 줄 말</label>
      <textarea
        id={`${uid}-say`}
        ref={ref}
        className={css.input}
        value={text}
        onChange={(e) => { setText(e.target.value); setNudge(false); }}
        onKeyDown={onKey}
        placeholder="상대에게 보여 줄 말을 쓰세요"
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
        <CornersOut size={22} weight="bold" aria-hidden />
      </Link>
    </li>
  );
}

/** The quieter tools of this tab: the together card to send, and the seat-noise check. */
function MoreTools() {
  const t = useTogether();
  const asks = t.lines.filter((l) => l.on).length;
  return (
    <nav className={css.more} aria-label="함께 쓰는 도구">
      <Link to="/cards/together" className={css.moreRow} viewTransition>
        <LinkSimple size={24} aria-hidden className={css.moreIcon} />
        <span>
          <b>나와 대화하는 법</b>
          <small>상대에게 링크로 보내는 함께 카드, 부탁 {asks}가지</small>
        </span>
        <CaretRight size={18} weight="bold" aria-hidden className={css.caret} />
      </Link>
      <Link to="/cards/place" className={css.moreRow} viewTransition>
        <Armchair size={24} aria-hidden className={css.moreIcon} />
        <span>
          <b>자리 고르기</b>
          <small>앉을 자리의 소음을 휴대폰으로 비교해요</small>
        </span>
        <CaretRight size={18} weight="bold" aria-hidden className={css.caret} />
      </Link>
    </nav>
  );
}
