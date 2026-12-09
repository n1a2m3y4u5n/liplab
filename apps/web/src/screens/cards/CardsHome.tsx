import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router';
import { m as motion } from 'motion/react';
import { CaretDown, Check, MagnifyingGlass, PencilSimple, Plus, PushPin, X } from '@phosphor-icons/react';
import { Button, ButtonLink } from '../../components/ui/Button';
import { ChoiceList } from '../../components/ui/ChoiceList';
import { PageHead } from '../../components/ui/PageHead';
import { TickMeter } from '../../components/ui/ProgressTicks';
import { enter, useCalm } from '../../components/ui/useCalm';
import { CardTile } from '../../components/cards/CardTile';
import { SITUATION_ART, SITUATION_ICON } from '../../components/cards/meta';
import { TogetherTeaser } from '../../components/cards/TogetherTeaser';
import { PlaceTeaser } from '../../components/cards/PlaceTeaser';
import { cardActions, SITUATIONS, STARTER_CARDS, useCards, type Situation } from '../../state/cards';
import { useSettings } from '../../state/settings';
import css from './CardsHome.module.css';

type Filter = Situation | 'all';

export function CardsHome() {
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

  // "/" jumps to search on a keyboard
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
    document.getElementById(`tile-${flashId}`)?.scrollIntoView({ block: 'center', behavior: calm ? 'auto' : 'smooth' });
  }, [flashId, calm]);

  const pinned = cards.filter((c) => c.pinned);
  const shown = cards.reduce((a, c) => a + c.uses, 0);
  const mostUsed = [...cards].filter((c) => c.uses > 0).sort((a, b) => b.uses - a.uses).slice(0, 3);
  const missingStarter = STARTER_CARDS.filter((sc) => !cards.some((c) => c.id === sc.id)).length;
  const counts = useMemo(() => {
    const m: Record<string, number> = { all: cards.length };
    for (const c of cards) m[c.situation] = (m[c.situation] ?? 0) + 1;
    return m;
  }, [cards]);
  const q = query.trim();
  const results = q ? cards.filter((c) => c.text.includes(q) || (c.note ?? '').includes(q)) : [];
  // On the 전체 view the pinned cards already stand on the shelf above: groups list the rest only.
  const dedupe = filter === 'all' && !editing;
  const groups = SITUATIONS.filter((s) => filter === 'all' || s.key === filter).map((s) => {
    const all = cards.filter((c) => c.situation === s.key);
    return { ...s, all, items: dedupe ? all.filter((c) => !c.pinned) : all };
  });
  const showGroups = !simple || more || editing || filter !== 'all';
  const rest = cards.length - pinned.length;

  return (
    <div className={css.page}>
      <PageHead
        title="카드"
        lead="보여 주면 바로 전해지는 말이에요. 카드는 언제나 무료예요."
        ledger={<>카드 <b>{cards.length}</b>장 · 고정 <b>{pinned.length}</b>장 · {shown ? <>지금까지 <b>{shown}</b>번 보여 줬어요</> : '아직 보여 준 적 없어요'}</>}
        actions={
          <>
            {!simple && (
              <Button variant="secondary" size="md" aria-pressed={editing} onClick={() => setEditing((e) => !e)} icon={editing ? <Check size={18} weight="bold" aria-hidden /> : <PencilSimple size={18} aria-hidden />}>
                {editing ? '고치기 끝' : '고치기'}
              </Button>
            )}
            <ButtonLink to="/cards/new" variant="primary" size="md" icon={<Plus size={18} weight="bold" aria-hidden />}>새 카드</ButtonLink>
          </>
        }
      />

      <div className={css.layout}>
        <div className={css.main}>
          <motion.div className={css.tools} {...enter(0, calm)}>
            <div className={`${css.search} sq`} role="search">
              <MagnifyingGlass size={22} aria-hidden className={css.searchIcon} />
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
                <button type="button" className={css.clear} onClick={() => { setQuery(''); searchRef.current?.focus(); }} aria-label="찾는 말 지우기">
                  <X size={18} weight="bold" />
                </button>
              )}
              <kbd className={`${css.kbd} mono`} aria-hidden>/</kbd>
            </div>

            {!q && !simple && (
              <ChoiceList<Filter>
                name="cards-filter"
                legend="상황으로 거르기"
                layout="chips"
                value={filter}
                onChange={setFilter}
                choices={[{ value: 'all' as Filter, label: '전체', count: counts.all }, ...SITUATIONS.map((s) => {
                  const Icon = SITUATION_ICON[s.key];
                  return { value: s.key as Filter, label: s.label, count: counts[s.key] ?? 0, art: <Icon size={18} /> };
                })]}
              />
            )}
          </motion.div>

          {editing && (
            <p className={css.editNote} aria-live="polite">
              카드를 누르면 문장을 고칠 수 있어요. 화살표로 상황 안에서 순서를 바꿔요.
              {missingStarter > 0 && (
                <> <button type="button" className={css.inlineBtn} onClick={cardActions.resetStarter}>지운 기본 카드 {missingStarter}장 다시 받기</button></>
              )}
            </p>
          )}

          {q ? (
            <section aria-labelledby="results-title" className={css.section}>
              <div className={css.sectionHead}>
                <h2 id="results-title">‘{q}’ 찾은 카드</h2>
                <span className={`${css.count} mono`} aria-live="polite">{results.length}장</span>
              </div>
              {results.length ? (
                <ul className={css.grid}>
                  {results.map((c) => (
                    <li key={c.id} id={`tile-${c.id}`}><CardTile card={c} deck="all" query={q} showSituation editing={editing} first last /></li>
                  ))}
                </ul>
              ) : (
                <div className={`${css.empty} sq`}>
                  <p><b>‘{q}’이(가) 들어간 카드가 없어요.</b> 이 말로 바로 카드를 만들 수 있어요.</p>
                  <ButtonLink to={`/cards/new?text=${encodeURIComponent(q)}`} variant="secondary" size="md" icon={<Plus size={18} weight="bold" aria-hidden />}>
                    ‘{q.length > 14 ? `${q.slice(0, 14)}…` : q}’ 카드 만들기
                  </ButtonLink>
                </div>
              )}
            </section>
          ) : (
            <>
              {filter === 'all' && !editing && (
                <motion.section aria-labelledby="pinned-title" className={css.section} {...enter(1, calm)}>
                  <div className={css.sectionHead}>
                    <h2 id="pinned-title"><img src="/f3d/pin.webp" alt="" width={28} height={28} /> 고정한 카드</h2>
                    <span className={`${css.count} mono`}>{pinned.length}장</span>
                  </div>
                  {pinned.length ? (
                    <ul className={css.pinned}>
                      {pinned.map((c) => (
                        <li key={c.id} id={`pin-${c.id}`}><CardTile card={c} deck="pinned" size="lg" showSituation flash={flashId === c.id} /></li>
                      ))}
                    </ul>
                  ) : (
                    <p className={css.hint}>카드의 <PushPin size={16} aria-hidden /> 표시를 누르면 여기에 모여요. 창구 앞에서 바로 꺼낼 수 있어요.</p>
                  )}
                </motion.section>
              )}

              {!showGroups && (
                <Button variant="secondary" block onClick={() => setMore(true)} icon={<CaretDown size={20} weight="bold" aria-hidden />}>
                  다른 카드 {rest}장 보기
                </Button>
              )}

              {showGroups && groups.map((g, gi) => {
                const pinnedHere = g.all.length - g.items.length;
                return (
                  <motion.section key={g.key} aria-labelledby={`g-${g.key}`} className={css.section} {...enter(2 + gi, calm)}>
                    <div className={css.sectionHead}>
                      <h2 id={`g-${g.key}`}><img src={`/f3d/${SITUATION_ART[g.key]}.webp`} alt="" width={28} height={28} /> {g.label}</h2>
                      <span className={`${css.count} mono`}>{g.all.length}장{pinnedHere > 0 && ` · 고정 ${pinnedHere}`}</span>
                    </div>
                    {g.items.length ? (
                      <ul className={css.grid}>
                        {g.items.map((c, ci) => (
                          <li key={c.id} id={`tile-${c.id}`}>
                            <CardTile card={c} deck={g.key} flash={flashId === c.id && !c.pinned} editing={editing} first={ci === 0} last={ci === g.items.length - 1} morph={!c.pinned || editing || filter !== 'all'} />
                          </li>
                        ))}
                      </ul>
                    ) : g.all.length ? (
                      <p className={css.hint}>이 상황의 카드는 모두 위에 고정했어요.</p>
                    ) : (
                      <p className={css.hint}>아직 카드가 없어요. <Link to={`/cards/new?situation=${g.key}`}>{g.label} 카드 만들기</Link></p>
                    )}
                  </motion.section>
                );
              })}

              {filter === 'all' && !editing && (
                <motion.div className={css.teaserInline} {...enter(9, calm)}>
                  <TogetherTeaser />
                  <PlaceTeaser />
                </motion.div>
              )}
            </>
          )}
        </div>

        <aside className={css.aside} aria-label="함께 카드와 도움말">
          <TogetherTeaser />
          <PlaceTeaser />
          {mostUsed.length > 0 && (
            <section className={css.most} aria-labelledby="most-title">
              <h2 id="most-title">많이 꺼낸 카드</h2>
              <ol>
                {mostUsed.map((c) => (
                  <li key={c.id}>
                    <Link to={`/cards/show/${c.id}?deck=all`} viewTransition>{c.text}</Link>
                    <span className={css.mostCount}>
                      <TickMeter value={c.uses} total={10} size="sm" label={`${c.uses}번 보여 줬어요`} />
                      <span className="mono" aria-hidden>{c.uses}회</span>
                    </span>
                  </li>
                ))}
              </ol>
            </section>
          )}
          <div className={css.keys}>
            <h2>보여 주기 모드에서</h2>
            <dl>
              <div><dt><kbd className="mono">←</kbd><kbd className="mono">→</kbd></dt><dd>앞뒤 카드</dd></div>
              <div><dt><kbd className="mono">Space</kbd></dt><dd>상대 쪽으로 돌리기</dd></div>
              <div><dt><kbd className="mono">Esc</kbd></dt><dd>닫기</dd></div>
            </dl>
            <p>휴대폰에서는 옆으로 밀어 넘겨요. 보여 주는 동안 화면이 꺼지지 않아요.</p>
          </div>
        </aside>
      </div>
    </div>
  );
}
