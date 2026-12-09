import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router';
import { AnimatePresence, m as motion } from 'motion/react';
import { ArrowsClockwise, CaretLeft, CaretRight, Sun, X } from '@phosphor-icons/react';
import { haptic } from '../../audio/engine';
import { Button, ButtonLink } from '../../components/ui/Button';
import { ProgressTicks } from '../../components/ui/ProgressTicks';
import { useFit } from '../../components/cards/useFit';
import { useWakeLock } from '../../components/cards/useWakeLock';
import { EASE_OUT, useCalm } from '../../components/ui/useCalm';
import { cardActions, SITUATION_LABEL, SITUATIONS, useCards, type RequestCard } from '../../state/cards';
import css from './ShowMode.module.css';

const DECK_LABEL = (key: string) =>
  key === 'say' ? '방금 쓴 말' : key === 'pinned' ? '고정한 카드' : key in SITUATION_LABEL ? `${SITUATION_LABEL[key as keyof typeof SITUATION_LABEL]} 카드` : '모든 카드';
const SAY_MAX = 200;

/** 대화 탭에 쓴 말: 카드처럼 보이지만 저장하거나 세지 않는다. */
const sayCard = (text: string): RequestCard => ({
  id: 'say', text, note: null, situation: 'general', pinned: false, custom: true, uses: 0, lastUsed: null, createdAt: '',
});

/** 카드 한 장을 들어가는 가장 큰 글자로. 들어오고 나가는 장이 따로 재도록 ref를 저마다 가진다. */
function Shown({ card }: { card: RequestCard }) {
  const box = useRef<HTMLDivElement>(null);
  const fit = useRef<HTMLDivElement>(null);
  const size = useFit(box, fit, `${card.id}:${card.text}:${card.note}`, { min: 28, max: 320 });
  return (
    <div className={css.box} ref={box}>
      <div className={css.fit} ref={fit} data-ready={size !== null || undefined}>
        <p className={css.text} style={{ viewTransitionName: `card-${card.id}` }}>{card.text}</p>
        {card.note && <p className={css.note}>{card.note}</p>}
      </div>
    </div>
  );
}

/**
 * 크게 보여 주기(v6 Framed Sheet, 결정 0024):
 * 집중 전체 화면(AppShell 밖) — PC는 --ground 8px 인셋 안 흰 시트, 모바일은 풀폭 흰 시트.
 * 가운데 1px 경계의 큰 글씨 무대와 하단 엄지 조작(앞 · 상대에게 보여 주기 · 다음).
 */
export function ShowMode() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const said = id ? '' : (params.get('text') ?? '').trim().slice(0, SAY_MAX);
  const free = !id;
  const deckKey = free ? 'say' : (params.get('deck') ?? 'all');
  const nav = useNavigate();
  const calm = useCalm();
  const cards = useCards((s) => s.cards);
  const [flipped, setFlipped] = useState(false);
  const [dir, setDir] = useState<1 | -1>(1);

  const deck = useMemo(() => {
    if (free) return said ? [sayCard(said)] : [];
    if (deckKey === 'pinned') return cards.filter((c) => c.pinned);
    if (deckKey in SITUATION_LABEL) return cards.filter((c) => c.situation === deckKey);
    return SITUATIONS.flatMap((s) => cards.filter((c) => c.situation === s.key));
  }, [cards, deckKey, free, said]);
  const cardId = free ? 'say' : id;
  const inDeck = deck.findIndex((c) => c.id === cardId);
  const list = inDeck >= 0 || free ? deck : SITUATIONS.flatMap((s) => cards.filter((c) => c.situation === s.key));
  const index = list.findIndex((c) => c.id === cardId);
  const card = index >= 0 ? list[index] : undefined;
  const wake = useWakeLock(!!card);

  // 보여 준 횟수는 카드마다 한 번만 센다(StrictMode에서도)
  const counted = useRef<string | null>(null);
  useEffect(() => {
    if (card && !free && counted.current !== card.id) { counted.current = card.id; cardActions.markUsed(card.id); }
  }, [card, free]);

  const close = useCallback(() => {
    const idx = (window.history.state as { idx?: number } | null)?.idx ?? 0;
    if (idx > 0) nav(-1);
    else nav('/cards', { replace: true });
  }, [nav]);

  const go = useCallback((d: 1 | -1) => {
    if (list.length < 2 || index < 0) return;
    const next = list[(index + d + list.length) % list.length];
    setDir(d);
    haptic('tap');
    nav(`/cards/show/${next.id}?deck=${inDeck >= 0 ? deckKey : 'all'}`, { replace: true });
  }, [list, index, nav, deckKey, inDeck]);

  const flip = useCallback(() => { setFlipped((f) => !f); haptic('tap'); }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') { e.preventDefault(); go(1); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); go(-1); }
      else if (e.key === 'Escape') { e.preventDefault(); close(); }
      else if (e.key === ' ' && !(e.target instanceof HTMLButtonElement)) { e.preventDefault(); flip(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [go, close, flip]);

  if (!card) {
    return (
      <div className={css.shell}>
        <div className={css.sheet}>
          <main className={css.missing}>
            <h1>{free ? '보여 줄 말이 없어요' : '이 카드를 찾지 못했어요'}</h1>
            <p>{free ? '대화 화면에서 상대에게 보여 줄 말을 먼저 써 주세요.' : '지웠거나 다른 기기에서 만든 카드일 수 있어요.'}</p>
            <ButtonLink to={free ? '/cards' : '/cards/all'} variant="primary">{free ? '대화로 돌아가기' : '카드 목록으로'}</ButtonLink>
          </main>
        </div>
      </div>
    );
  }

  const slide = {
    enter: (d: number) => (calm ? { opacity: 0 } : { opacity: 0, x: `${d * 18}%` }),
    center: { opacity: 1, x: 0 },
    exit: (d: number) => (calm ? { opacity: 0 } : { opacity: 0, x: `${d * -18}%` }),
  };

  return (
    <div className={css.shell}>
      <div className={css.sheet} data-flipped={flipped || undefined}>
        <header className={css.top}>
          <Button variant="quiet" size="md" onClick={close} icon={<X size={20} weight="bold" aria-hidden />} className={css.close}>닫기</Button>
          <div className={css.where} data-many={list.length > 24 || undefined}>
            <span className={css.deck}>{DECK_LABEL(inDeck >= 0 ? deckKey : 'all')}</span>
            {!free && <ProgressTicks total={list.length} index={index} unit="장" label={`${DECK_LABEL(inDeck >= 0 ? deckKey : 'all')}에서 보는 카드`} fit="compact" isDone={() => false} keys={list.map((c) => c.id)} counter={false} />}
            {!free && <span className={`${css.count} num`} aria-hidden>{index + 1}/{list.length}</span>}
          </div>
          <span className={css.wake} data-state={wake} title={wake === 'unsupported' ? '이 브라우저는 화면 꺼짐 방지를 지원하지 않아요' : undefined}>
            <Sun size={18} weight={wake === 'on' ? 'fill' : 'regular'} aria-hidden />
            {wake === 'on' ? '화면 켜 둠' : wake === 'unsupported' ? '화면 꺼짐 방지 없음' : '화면 켜 두는 중'}
          </span>
        </header>

        <main className={css.stage} aria-live="polite">
          <h1 className="visually-hidden">상대에게 보여 주는 카드</h1>
          <AnimatePresence initial={false} custom={dir} mode="popLayout">
            <motion.div
              key={card.id}
              className={css.slide}
              custom={dir}
              variants={slide}
              initial="enter"
              animate="center"
              exit="exit"
              transition={{ duration: calm ? 0.16 : 0.32, ease: EASE_OUT }}
              drag={list.length > 1 ? 'x' : false}
              dragConstraints={{ left: 0, right: 0 }}
              dragElastic={0.32}
              dragMomentum={false}
              onDragEnd={(_, info) => {
                if (info.offset.x < -64 || info.velocity.x < -480) go(1);
                else if (info.offset.x > 64 || info.velocity.x > 480) go(-1);
              }}
            >
              <motion.div
                className={css.rot}
                initial={false}
                animate={{ rotate: flipped ? 180 : 0 }}
                transition={calm ? { duration: 0 } : { duration: 0.56, ease: EASE_OUT }}
              >
                <Shown card={card} />
              </motion.div>
            </motion.div>
          </AnimatePresence>
          <span className="visually-hidden">{flipped ? '상대 쪽으로 화면을 돌렸어요' : ''}</span>
        </main>

        <footer className={css.bottom}>
          {free ? <span aria-hidden /> : (
            <button type="button" className={css.nav} onClick={() => go(-1)} disabled={list.length < 2} aria-label="앞 카드">
              <CaretLeft size={24} weight="bold" aria-hidden />
            </button>
          )}
          <motion.button
            type="button"
            className={css.flip}
            onClick={flip}
            aria-pressed={flipped}
            whileTap={calm ? undefined : { scale: 0.98 }}
            transition={{ type: 'spring', stiffness: 520, damping: 38 }}
          >
            <motion.span
              className={css.flipIcon}
              animate={{ rotate: flipped ? 180 : 0 }}
              transition={calm ? { duration: 0 } : { duration: 0.56, ease: EASE_OUT }}
              aria-hidden
            >
              <ArrowsClockwise size={22} weight="bold" />
            </motion.span>
            {flipped ? '내 쪽으로 돌리기' : '상대에게 보여 주기'}
          </motion.button>
          {free ? <span aria-hidden /> : (
            <button type="button" className={css.nav} onClick={() => go(1)} disabled={list.length < 2} aria-label="다음 카드">
              <CaretRight size={24} weight="bold" aria-hidden />
            </button>
          )}
          {free ? (
            <p className={css.keys} aria-hidden><kbd>띄어쓰기 키</kbd> 돌리기, <kbd>나가기 키</kbd> 닫기</p>
          ) : (
            <>
              <p className={css.keys} aria-hidden><kbd>←</kbd><kbd>→</kbd> 넘기기, <kbd>띄어쓰기 키</kbd> 돌리기, <kbd>나가기 키</kbd> 닫기</p>
              <p className={css.swipe} aria-hidden>옆으로 밀어서 넘겨요</p>
            </>
          )}
        </footer>
      </div>
    </div>
  );
}
