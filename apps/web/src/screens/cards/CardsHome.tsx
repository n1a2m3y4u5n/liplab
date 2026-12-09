import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import { ArrowRight, CardsThree, ChatCircleText, CornersOut, Handshake, Waveform, X } from '@phosphor-icons/react';
import { CaretRight } from '../../components/icons/lite';
import { useTogether } from '../../components/cards/useTogether';
import { Button, ButtonLink } from '../../components/ui/Button';
import { Line, Lines } from '../../components/ui/Lines';
import { Panel } from '../../components/ui/Panel';
import { SheetHead } from '../../components/ui/SheetHead';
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
 * 대화(v6, 결정 0024):
 * 상단 7:5 — 좌측 '즉시 큰 글씨 보드'(입력 + 크게 보여 주기 / 카드로 남기기), 우측 '현장 도구 4종' 2×2 카드.
 * 하단 6:6 — 좌측 '자주 쓰는 말 · 내가 만든 말', 우측 '가기 전에 준비'(장소 검색 + 5개 장소).
 * 모든 대화 도구가 첫 화면에서 한눈에 보이고 한 번 누르기로 열린다.
 */
export function CardsHome() {
  const nav = useNavigate();
  const cards = useCards((s) => s.cards);
  const together = useTogether();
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
    el.style.height = `${Math.max(120, el.scrollHeight)}px`;
  }, [text]);

  const show = (e?: FormEvent) => {
    e?.preventDefault();
    if (!said) {
      setNudge(true);
      ref.current?.focus();
      return;
    }
    nav(`/cards/show?text=${encodeURIComponent(said)}`, { viewTransition: true });
  };

  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && e.keyCode !== 229) show(e);
  };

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
      <SheetHead
        title="대화"
        summary="앞에 있는 사람에게 큰 글자로 보여 주고, 가기 전에 미리 준비해요."
      />

      <div className={css.topGrid}>
        <form
          id={formId}
          className={css.board}
          onSubmit={show}
          aria-label="상대에게 보여 줄 말"
          onClick={(e) => { if (e.target === e.currentTarget) ref.current?.focus(); }}
        >
          <div className={css.boardHead}>
            <label htmlFor={sayId} className={css.boardLabel}>상대에게 보여 줄 말</label>
            {text && (
              <button
                type="button"
                className={css.clear}
                onClick={() => { setText(''); ref.current?.focus(); }}
                aria-label="쓴 말 지우기"
              >
                <X size={18} weight="bold" aria-hidden />
              </button>
            )}
          </div>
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
          <p id={nudgeId} className={css.nudge} aria-live="polite">
            {nudge ? '보여 줄 말을 먼저 써 주세요.' : ''}
          </p>
          <div className={css.boardFoot}>
            <Button
              type="submit"
              variant="primary"
              size="lg"
              iconEnd={<CornersOut size={18} weight="bold" aria-hidden />}
            >
              크게 보여 주기
            </Button>
            <ButtonLink
              to={said ? `/cards/new?text=${encodeURIComponent(said)}` : '/cards/new'}
              variant="secondary"
              size="lg"
              viewTransition
            >
              {said ? '카드로 남기기' : '새 카드'}
            </ButtonLink>
          </div>
        </form>

        <Panel title="현장 대화 도구" titleId="cards-tools" className={css.toolsPanel}>
          <div className={css.toolGrid}>
            <Link to="/cards/across" className={css.toolCard} viewTransition>
              <div className={css.toolTop}>
                <ChatCircleText size={20} weight="bold" aria-hidden className={css.toolIcon} />
                <CaretRight size={16} weight="bold" aria-hidden className={css.chev} />
              </div>
              <span className={css.toolTitle}>마주 보고 글로</span>
              <span className={css.toolMeta}>화면 나눠 대화</span>
            </Link>

            <Link to="/cards/seat" className={css.toolCard} viewTransition>
              <div className={css.toolTop}>
                <Waveform size={20} weight="bold" aria-hidden className={css.toolIcon} />
                <CaretRight size={16} weight="bold" aria-hidden className={css.chev} />
              </div>
              <span className={css.toolTitle}>자리 고르기</span>
              <span className={css.toolMeta}>5초씩 소음 재기</span>
            </Link>

            <Link to="/cards/together" className={css.toolCard} viewTransition>
              <div className={css.toolTop}>
                <Handshake size={20} weight="bold" aria-hidden className={css.toolIcon} />
                <CaretRight size={16} weight="bold" aria-hidden className={css.chev} />
              </div>
              <span className={css.toolTitle}>나와 대화하는 법</span>
              <span className={css.toolMeta}>부탁 <span className="num">{onCount}</span>가지</span>
            </Link>

            <Link to="/cards/all" className={css.toolCard} viewTransition>
              <div className={css.toolTop}>
                <CardsThree size={20} weight="bold" aria-hidden className={css.toolIcon} />
                <CaretRight size={16} weight="bold" aria-hidden className={css.chev} />
              </div>
              <span className={css.toolTitle}>모든 카드</span>
              <span className={css.toolMeta}><span className="num">{cards.length}</span>개</span>
            </Link>
          </div>
        </Panel>
      </div>

      <div className={css.bottomGrid}>
        <div className={css.cardCol}>
          <Panel
            title="자주 쓰는 말"
            titleId="say-often"
            action={<Link to="/cards/all" className={css.headLink} viewTransition>전체 {cards.length}개</Link>}
            flush
          >
            {frequent.length ? (
              <div className={css.panelLines}>
                <Lines id="say-often-list">
                  {frequent.map((c) => (
                    <Line
                      key={c.id}
                      to={`/cards/show/${c.id}?deck=${c.pinned ? 'pinned' : 'all'}`}
                      title={c.text}
                      meta={SITUATION_LABEL[c.situation]}
                    />
                  ))}
                </Lines>
              </div>
            ) : (
              <p className={css.empty}>아직 카드가 없어요. 위에 쓴 말을 카드로 남기면 여기에 모여요.</p>
            )}
          </Panel>

          {mine.length > 0 && (
            <Panel title="내가 만든 말" titleId="mine-title" flush>
              <div className={css.panelLines}>
                <Lines id="mine-list">
                  {mine.slice(0, MINE).map((c) => (
                    <Line
                      key={c.id}
                      to={`/cards/show/${c.id}?deck=all`}
                      title={c.text}
                      meta={SITUATION_LABEL[c.situation]}
                    />
                  ))}
                </Lines>
              </div>
            </Panel>
          )}
        </div>

        <GoPrep />
      </div>
    </div>
  );
}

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
    <Panel title="가기 전에 준비" titleId="prep-title" flush>
      <div className={css.prepBody}>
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
              <ArrowRight size={18} weight="bold" aria-hidden />
            </button>
          </div>
        </form>
        {near && <p className={css.prepNear} aria-live="polite">‘{near.label}’ 준비로 보여 드려요</p>}
        <ul className={css.placeGrid} aria-label="장소 목록">
          {PLACES.map((p) => {
            const count = noteCountFor(p.label);
            return (
              <li key={p.id}>
                <Link to={`/cards/place?at=${p.id}`} className={css.placeCard} viewTransition>
                  <span className={css.placeName}>{p.label}</span>
                  {count && <span className={css.placeMeta}>{count}</span>}
                  <CaretRight size={16} weight="bold" aria-hidden className={css.chev} />
                </Link>
              </li>
            );
          })}
        </ul>
      </div>
    </Panel>
  );
}
