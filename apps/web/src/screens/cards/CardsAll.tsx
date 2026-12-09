import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router';
import { CaretDown, Check, MagnifyingGlass, PencilSimple, Plus, PushPin, X } from '@phosphor-icons/react';
import { Chips } from '../../components/cards/Chips';
import { Button, ButtonLink } from '../../components/ui/Button';
import { Panel } from '../../components/ui/Panel';
import { SheetHead } from '../../components/ui/SheetHead';
import { useCalm } from '../../components/ui/useCalm';
import { cardActions, SITUATIONS, STARTER_CARDS, useCards, type Situation } from '../../state/cards';
import { useSettings } from '../../state/settings';
import { CardRow } from './CardRow';
import css from './CardsAll.module.css';

type Filter = Situation | 'all';

/**
 * 모든 카드 (v6 Framed Sheet, 결정 0024):
 * SheetHead + 찾기·상황 거르기 도구 줄 + 고정한 카드 패널(PC 2열) + 상황별 패널 보드(PC 2열).
 * 카드 한 장은 한 줄(굵은 문장 + 값 + 고정/크게 단추)이며 작은 회색 설명 줄을 두지 않는다.
 */
export function CardsAll() {
  const cards = useCards((s) => s.cards);
  const simple = useSettings((s) => s.simple);
  const calm = useCalm();
  const loc = useLocation();
  const flashId = (loc.state as { saved?: string } | null)?.saved;
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [editing, setEditing] = useState(false);
  const [more, setMore] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);

  // 키보드의 '/'로 찾기 칸에 바로 간다
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (e.key === '/' && !/input|textarea/i.test(t.tagName)) { e.preventDefault(); searchRef.current?.focus(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    if (!flashId) return;
    const el = document.getElementById(`tile-${flashId}`) ?? document.getElementById(`pin-${flashId}`);
    el?.scrollIntoView({ block: 'center', behavior: calm ? 'auto' : 'smooth' });
  }, [flashId, calm]);

  const pinned = cards.filter((c) => c.pinned);
  const shown = cards.reduce((a, c) => a + c.uses, 0);
  const missingStarter = STARTER_CARDS.filter((sc) => !cards.some((c) => c.id === sc.id)).length;
  const counts = useMemo(() => {
    const m: Record<string, number> = { all: cards.length };
    for (const c of cards) m[c.situation] = (m[c.situation] ?? 0) + 1;
    return m;
  }, [cards]);
  const q = query.trim();
  const results = q ? cards.filter((c) => c.text.includes(q) || (c.note ?? '').includes(q)) : [];
  // 전체 보기에서는 고정한 카드가 이미 맨 위에 있으니, 묶음에는 나머지만 둔다
  const dedupe = filter === 'all' && !editing;
  const groups = SITUATIONS.filter((s) => filter === 'all' || s.key === filter).map((s) => {
    const all = cards.filter((c) => c.situation === s.key);
    return { ...s, all, items: dedupe ? all.filter((c) => !c.pinned) : all };
  });
  const showGroups = !simple || more || editing || filter !== 'all';
  const rest = cards.length - pinned.length;
  const showPinned = filter === 'all' && !editing;
  // 묶음이 하나뿐이면(거르기, 필요한 것만 보기) 2단 보드 대신 그 목록을 2열로 나눈다
  const single = !showGroups || filter !== 'all';

  const keys = (
    <p className={css.keys}>
      크게 보여 줄 때 <kbd>←</kbd><kbd>→</kbd> 앞뒤 카드, <kbd>띄어쓰기 키</kbd> 상대 쪽으로 돌리기, <kbd>나가기 키</kbd> 닫기
    </p>
  );

  return (
    <div className={css.page}>
      <SheetHead
        back={{ to: '/cards', label: '대화' }}
        title="모든 카드"
        summary={
          <>
            카드 <span className="num">{cards.length}</span>장,{' '}
            {shown ? <>지금까지 <span className="num">{shown}</span>번 보여 줬어요</> : '아직 보여 준 적 없어요'}. 카드는 언제나 무료예요.
          </>
        }
        actions={
          <>
            {!simple && (
              <Button
                variant="secondary"
                size="md"
                aria-pressed={editing}
                onClick={() => setEditing((e) => !e)}
                icon={editing ? <Check size={18} weight="bold" aria-hidden /> : <PencilSimple size={18} aria-hidden />}
              >
                {editing ? '고치기 끝' : '고치기'}
              </Button>
            )}
            <ButtonLink to="/cards/new" variant="primary" size="md" icon={<Plus size={18} weight="bold" aria-hidden />}>
              새 카드
            </ButtonLink>
          </>
        }
      />

      <div className={css.tools}>
        <div className={css.search} role="search">
          <MagnifyingGlass size={20} weight="bold" aria-hidden className={css.searchIcon} />
          <input
            ref={searchRef}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="카드에서 찾기 (예: 마스크, 문자)"
            aria-label="카드에서 찾기"
            enterKeyHint="search"
          />
          {query && (
            <button
              type="button"
              className={css.clear}
              onClick={() => { setQuery(''); searchRef.current?.focus(); }}
              aria-label="찾는 말 지우기"
            >
              <X size={18} weight="bold" />
            </button>
          )}
          <kbd className={css.kbd} aria-hidden>/</kbd>
        </div>

        {!q && !simple && (
          <div className={css.filters}>
            <Chips<Filter>
              name="cards-filter"
              legend="상황으로 거르기"
              value={filter}
              onChange={setFilter}
              options={[
                { value: 'all' as Filter, label: '전체', count: counts.all },
                ...SITUATIONS.map((s) => ({ value: s.key as Filter, label: s.label, count: counts[s.key] ?? 0 })),
              ]}
            />
          </div>
        )}
      </div>

      {editing && (
        <p className={css.editNote} aria-live="polite">
          카드를 누르면 문장을 고칠 수 있어요. 화살표로 상황 안에서 순서를 바꿔요.
          {missingStarter > 0 && (
            <>
              {' '}
              <button type="button" className={css.inlineBtn} onClick={cardActions.resetStarter}>
                지운 기본 카드 {missingStarter}장 다시 받기
              </button>
            </>
          )}
        </p>
      )}

      {q ? (
        <Panel
          title={`‘${q}’ 찾은 카드`}
          titleId="results-title"
          meta={<span className="num" aria-live="polite">{results.length}장</span>}
          flush
        >
          {results.length ? (
            <ul className={`${css.list} ${css.listWide}`}>
              {results.map((c) => (
                <li key={c.id} id={`tile-${c.id}`}>
                  <CardRow card={c} deck="all" query={q} showSituation editing={editing} first last />
                </li>
              ))}
            </ul>
          ) : (
            <div className={css.empty}>
              <p><b>‘{q}’이(가) 들어간 카드가 없어요.</b> 이 말로 바로 카드를 만들 수 있어요.</p>
              <ButtonLink
                to={`/cards/new?text=${encodeURIComponent(q)}`}
                variant="secondary"
                size="lg"
                icon={<Plus size={18} weight="bold" aria-hidden />}
              >
                ‘{q.length > 14 ? `${q.slice(0, 14)}…` : q}’ 카드 만들기
              </ButtonLink>
            </div>
          )}
        </Panel>
      ) : (
        <>
          {showPinned && (
            <Panel
              tone="raised"
              title="고정한 카드"
              titleId="pinned-title"
              meta={<span className="num">{pinned.length}장</span>}
              flush
            >
              {pinned.length ? (
                <ul className={`${css.list} ${css.listWide}`}>
                  {pinned.map((c) => (
                    <li key={c.id} id={`pin-${c.id}`}>
                      <CardRow card={c} deck="pinned" showSituation flash={flashId === c.id} />
                    </li>
                  ))}
                </ul>
              ) : (
                <p className={css.hint}>
                  카드의 <PushPin size={18} weight="bold" aria-hidden /> 단추를 누르면 여기와 대화 첫 화면에 먼저 나와요.
                </p>
              )}
            </Panel>
          )}

          <div className={css.board} data-single={single || undefined}>
            {!showGroups && (
              <Button
                variant="secondary"
                size="lg"
                block
                onClick={() => setMore(true)}
                icon={<CaretDown size={20} weight="bold" aria-hidden />}
              >
                다른 카드 {rest}장 보기
              </Button>
            )}

            {showGroups && groups.map((g) => {
              const pinnedHere = g.all.length - g.items.length;
              return (
                <Panel
                  key={g.key}
                  title={g.label}
                  titleId={`g-${g.key}`}
                  meta={
                    <span className="num">
                      {g.all.length}장{pinnedHere > 0 && `, 고정 ${pinnedHere}`}
                    </span>
                  }
                  action={
                    filter !== 'all' ? (
                      <Link to={`/cards/new?situation=${g.key}`} className={css.headLink} viewTransition>
                        <Plus size={16} weight="bold" aria-hidden />
                        {g.label} 카드 더 만들기
                      </Link>
                    ) : undefined
                  }
                  flush
                  className={css.groupPanel}
                >
                  {g.items.length ? (
                    <ul className={single ? `${css.list} ${css.listWide}` : css.list}>
                      {g.items.map((c, ci) => (
                        <li key={c.id} id={`tile-${c.id}`}>
                          <CardRow
                            card={c}
                            deck={g.key}
                            flash={flashId === c.id && !c.pinned}
                            editing={editing}
                            first={ci === 0}
                            last={ci === g.items.length - 1}
                            morph={!c.pinned || editing || filter !== 'all'}
                          />
                        </li>
                      ))}
                    </ul>
                  ) : g.all.length ? (
                    <p className={css.hint}>이 상황의 카드는 모두 위에 고정했어요.</p>
                  ) : (
                    <p className={css.hint}>
                      아직 카드가 없어요. <Link to={`/cards/new?situation=${g.key}`}>{g.label} 카드 만들기</Link>
                    </p>
                  )}
                </Panel>
              );
            })}

            {!single && keys}
          </div>
        </>
      )}

      {(single || !!q) && keys}
    </div>
  );
}
