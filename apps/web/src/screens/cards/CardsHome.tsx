import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import { m as motion } from 'motion/react';
import { ArrowRight, CornersOut, X } from '@phosphor-icons/react';
import { useTogether } from '../../components/cards/useTogether';
import { Line, Lines } from '../../components/ui/Lines';
import { enter, useCalm } from '../../components/ui/useCalm';
import { PLACES, matchPlace } from '../../place/places';
import { SITUATION_LABEL, useCards } from '../../state/cards';
import { useEarNotes } from '../../state/notes';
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
 * 대화(디자인 v5, 결정 0023): 제목 → 까닭 한 줄 → 회색 재료 판 하나('상대에게 보여 줄 말' 입력) → 주 단추 하나('크게 보여 주기') → 줄 목록.
 * 파스텔 판, 도구 미리보기 그림, 장소 칩, '크게' 배지를 걷어 내고 '오늘'·'나'와 같은 문법으로 맞췄다.
 * PC(1024px 이상)는 두 칸: 왼쪽 재료 판(스크롤을 따라옴), 오른쪽 단추와 줄 목록(자주 쓰는 말, 가기 전에 준비, 도구).
 */
export function CardsHome() {
  const nav = useNavigate();
  const cards = useCards((s) => s.cards);
  const together = useTogether();
  const calm = useCalm();
  const uid = useId();
  const formId = `${uid}-form`;
  const sayId = `${uid}-say`;
  const nudgeId = `${uid}-nudge`;

  const [text, setText] = useState(readDraft);
  const [nudge, setNudge] = useState(false);
  const ref = useRef<HTMLTextAreaElement>(null);
  const said = text.trim();

  useEffect(() => { writeDraft(text); }, [text]);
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
    // Enter는 바로 크게 보여 주고, Shift+Enter는 줄을 바꾼다. 한글 조합 중에는 보내지 않는다.
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && e.keyCode !== 229) show(e);
  };

  // 고정한 카드 먼저, 그다음 많이 보여 준 카드, 같으면 기본 순서
  const frequent = useMemo(() => {
    const order = new Map(cards.map((c, i) => [c.id, i]));
    const ranked = [...cards].sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.uses - a.uses || order.get(a.id)! - order.get(b.id)!);
    const pinned = cards.filter((c) => c.pinned).length;
    return ranked.slice(0, Math.max(FREQUENT, Math.min(pinned, 6)));
  }, [cards]);
  const mine = useMemo(() => cards.filter((c) => c.custom).sort((a, b) => b.createdAt.localeCompare(a.createdAt)), [cards]);
  const onCount = together.lines.filter((l) => l.on).length;

  return (
    <div className={`${css.page} hub`}>
      <header className={css.top}>
        <h1 className={css.title}>대화</h1>
        <p className={css.why}>앞에 있는 사람에게 큰 글자로 보여 주고, 가기 전에 미리 준비해요.</p>
      </header>

      <div className={css.grid}>
        <motion.form
          id={formId}
          className={css.stage}
          onSubmit={show}
          aria-label="상대에게 보여 줄 말"
          onClick={(e) => { if (e.target === e.currentTarget) ref.current?.focus(); }}
          {...enter(0, calm)}
        >
          <label htmlFor={sayId} className={css.stageLabel}>상대에게 보여 줄 말</label>
          <textarea
            id={sayId}
            ref={ref}
            className={css.input}
            value={text}
            onChange={(e) => { setText(e.target.value); setNudge(false); }}
            onKeyDown={onKey}
            placeholder="여기에 쓰세요"
            rows={3}
            maxLength={MAX_SAY}
            enterKeyHint="go"
            aria-describedby={nudge ? nudgeId : undefined}
          />
          {text && (
            <button
              type="button"
              className={css.clear}
              onClick={() => { setText(''); ref.current?.focus(); }}
              aria-label="쓴 말 지우기"
            >
              <X size={20} weight="bold" aria-hidden />
            </button>
          )}
          <p id={nudgeId} className={css.nudge} aria-live="polite">{nudge ? '보여 줄 말을 먼저 써 주세요.' : ''}</p>
        </motion.form>

        <div className={css.side}>
          <motion.div className={css.acts} {...enter(1, calm)}>
            <button type="submit" form={formId} className={css.go}>
              <span>크게 보여 주기</span>
              <CornersOut size={20} weight="bold" aria-hidden />
            </button>
            <Link
              to={said ? `/cards/new?text=${encodeURIComponent(said)}` : '/cards/new'}
              className={css.goMore}
              viewTransition
            >
              {said ? '카드로 남기기' : '새 카드'}
            </Link>
          </motion.div>

          <motion.div className={css.lists} {...enter(2, calm)}>
            {frequent.length ? (
              <Lines title="자주 쓰는 말" id="say-often">
                {frequent.map((c) => (
                  <Line
                    key={c.id}
                    to={`/cards/show/${c.id}?deck=${c.pinned ? 'pinned' : 'all'}`}
                    title={c.text}
                    meta={SITUATION_LABEL[c.situation]}
                  />
                ))}
              </Lines>
            ) : (
              <section className={css.emptySec} aria-labelledby="say-often">
                <h2 id="say-often" className={css.h2}>자주 쓰는 말</h2>
                <p className={css.empty}>아직 카드가 없어요. 위에 쓴 말을 카드로 남기면 여기에 모여요.</p>
              </section>
            )}

            {mine.length > 0 && (
              <Lines title="내가 만든 말" id="mine-title">
                {mine.slice(0, MINE).map((c) => (
                  <Line
                    key={c.id}
                    to={`/cards/show/${c.id}?deck=all`}
                    title={c.text}
                    meta={SITUATION_LABEL[c.situation]}
                  />
                ))}
              </Lines>
            )}

            <GoPrep />

            <Lines title="도구" id="cards-tools">
              <Line to="/cards/across" title="마주 보고 글로" meta="화면 나눠 대화" />
              <Line to="/cards/seat" title="자리 고르기" meta="5초씩 소음 재기" />
              <Line to="/cards/together" title="나와 대화하는 법" meta={<>부탁 <span className="num">{onCount}</span>가지</>} />
              <Line to="/cards/all" title="모든 카드" meta={<><span className="num">{cards.length}</span>개</>} />
            </Lines>
          </motion.div>
        </div>
      </div>
    </div>
  );
}

/* ── 가기 전에 준비: 어디든 적으면 그곳 준비, 목록은 장소마다 한 줄 ── */

function GoPrep() {
  const nav = useNavigate();
  const notes = useEarNotes((s) => s.notes);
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
  const noteCountFor = (label: string) => {
    const n = notes.filter((x) => x.title.includes(label)).length;
    return n > 0 ? <>노트 <span className="num">{n}</span>개</> : undefined;
  };

  return (
    <section className={css.prep} aria-labelledby="prep-title">
      <h2 id="prep-title" className={css.h2}>가기 전에 준비</h2>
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
          <button type="submit" className={css.inGo} aria-label="준비 보기">
            <ArrowRight size={20} weight="bold" aria-hidden />
          </button>
        </div>
      </form>
      <p className={css.prepNear} aria-live="polite">{near ? `‘${near.label}’ 준비로 보여 드려요` : ''}</p>
      <Lines id="장소 목록">
        {PLACES.map((p) => (
          <Line
            key={p.id}
            to={`/cards/place?at=${p.id}`}
            title={p.label}
            meta={noteCountFor(p.label)}
          />
        ))}
      </Lines>
    </section>
  );
}
