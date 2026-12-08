import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router';
import { motion } from 'motion/react';
import { CaretRight, Check, MagnifyingGlass, PencilSimple, Plus, PushPin, X } from '@phosphor-icons/react';
import { Button, ButtonLink } from '../../components/ui/Button';
import { PageHead } from '../../components/ui/PageHead';
import { enter, useCalm } from '../../components/ui/useCalm';
import { CardTile } from '../../components/cards/CardTile';
import { SITUATION_ICON } from '../../components/cards/meta';
import { TogetherTeaser } from '../../components/cards/TogetherTeaser';
import { cardActions, SITUATIONS, STARTER_CARDS, useCards, type Situation } from '../../state/cards';
import css from './CardsHome.module.css';

type Filter = Situation | 'all';

export function CardsHome() {
  const cards = useCards((s) => s.cards);
  const calm = useCalm();
  const loc = useLocation();
  const flashId = (loc.state as { saved?: string } | null)?.saved;
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [editing, setEditing] = useState(false);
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
  const missingStarter = STARTER_CARDS.filter((sc) => !cards.some((c) => c.id === sc.id)).length;
  const counts = useMemo(() => {
    const m: Record<string, number> = { all: cards.length };
    for (const c of cards) m[c.situation] = (m[c.situation] ?? 0) + 1;
    return m;
  }, [cards]);
  const q = query.trim();
  const results = q ? cards.filter((c) => c.text.includes(q) || (c.note ?? '').includes(q)) : [];
  const groups = SITUATIONS.filter((s) => filter === 'all' || s.key === filter).map((s) => ({
    ...s,
    items: cards.filter((c) => c.situation === s.key),
  }));

  return (
    <div className={css.page}>
      <PageHead
        title="카드"
        lead="보여 주면 바로 전해지는 말이에요. 카드는 언제나 무료예요."
        actions={
          <>
            <Button variant={editing ? 'ink' : 'quiet'} size="md" aria-pressed={editing} onClick={() => setEditing((e) => !e)} icon={editing ? <Check size={18} weight="bold" aria-hidden /> : <PencilSimple size={18} aria-hidden />}>
              {editing ? '고치기 끝' : '고치기'}
            </Button>
            <ButtonLink to="/cards/new" variant="secondary" size="md" icon={<Plus size={18} weight="bold" aria-hidden />}>새 카드</ButtonLink>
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

            {!q && (
              <div className={css.filters} role="group" aria-label="상황으로 거르기">
                {[{ key: 'all' as const, label: '전체' }, ...SITUATIONS].map((s) => {
                  const Icon = s.key === 'all' ? null : SITUATION_ICON[s.key];
                  return (
                    <button
                      key={s.key}
                      type="button"
                      className={`${css.chip} sq`}
                      aria-pressed={filter === s.key}
                      onClick={() => setFilter(s.key)}
                    >
                      {Icon && <Icon size={18} aria-hidden />}
                      {s.label}
                      <span className="mono">{counts[s.key] ?? 0}</span>
                    </button>
                  );
                })}
              </div>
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
                  <ButtonLink to={`/cards/new?text=${encodeURIComponent(q)}`} variant="primary" size="md" icon={<Plus size={18} weight="bold" aria-hidden />}>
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
                    <h2 id="pinned-title"><PushPin size={20} weight="fill" aria-hidden /> 고정한 카드</h2>
                    <span className={`${css.count} num`}>{pinned.length}장</span>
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

              {filter === 'all' && !editing && (
                <motion.div className={css.teaserInline} {...enter(2, calm)}>
                  <TogetherTeaser />
                </motion.div>
              )}

              {groups.map((g, gi) => {
                const Icon = SITUATION_ICON[g.key];
                return (
                  <motion.section key={g.key} aria-labelledby={`g-${g.key}`} className={css.section} {...enter(3 + gi, calm)}>
                    <div className={css.sectionHead}>
                      <h2 id={`g-${g.key}`}><Icon size={22} aria-hidden /> {g.label}</h2>
                      <span className={`${css.count} num`}>{g.items.length}장</span>
                    </div>
                    {g.items.length ? (
                      <ul className={css.grid}>
                        {g.items.map((c, ci) => (
                          <li key={c.id} id={`tile-${c.id}`}>
                            <CardTile card={c} deck={g.key} flash={flashId === c.id && !c.pinned} editing={editing} first={ci === 0} last={ci === g.items.length - 1} morph={!c.pinned || editing || filter !== 'all'} />
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className={css.hint}>아직 카드가 없어요. <Link to="/cards/new">{g.label} 카드 만들기</Link></p>
                    )}
                  </motion.section>
                );
              })}
            </>
          )}
        </div>

        <aside className={css.aside} aria-label="함께 카드와 도움말">
          <TogetherTeaser />
          <div className={css.keys}>
            <h2>보여 주기 모드에서</h2>
            <dl>
              <div><dt><kbd className="mono">←</kbd><kbd className="mono">→</kbd></dt><dd>앞뒤 카드</dd></div>
              <div><dt><kbd className="mono">Space</kbd></dt><dd>상대 쪽으로 돌리기</dd></div>
              <div><dt><kbd className="mono">Esc</kbd></dt><dd>닫기</dd></div>
            </dl>
            <p>휴대폰에서는 옆으로 밀어 넘겨요. 보여 주는 동안 화면이 꺼지지 않아요.</p>
          </div>
          <Link to="/cards/new" className={css.asideLink}>
            <Plus size={18} weight="bold" aria-hidden /> 내 말로 새 카드 만들기 <CaretRight size={16} aria-hidden />
          </Link>
        </aside>
      </div>
    </div>
  );
}
