import { useEffect, useId, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { m as motion, AnimatePresence } from 'motion/react';
import { EASE_OUT, useCalm } from '../../components/ui/useCalm';
import { ArrowCounterClockwise, CaretDown, CaretRight, Check, Trash } from '@phosphor-icons/react';
import { daysBetween, fmtIso, fromIso } from '../../lib/dates';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { ChoiceList } from '../../components/ui/ChoiceList';
import { EffortScale, EffortValue } from '../../components/ui/EffortScale';
import { Line, Lines } from '../../components/ui/Lines';
import { Panel } from '../../components/ui/Panel';
import { Segmented } from '../../components/ui/Segmented';
import { SheetHead } from '../../components/ui/SheetHead';
import { HELPS, addNote, byDateDesc, earNotes, removeNote, restoreNote, type EarNote, type NoteKind } from '../../state/notes';
import { useProfile } from '../../state/profile';
import { isCI } from '../../components/onboarding/labels';
import css from './Notes.module.css';

const KINDS: NoteKind[] = ['situation', 'fatigue', 'mapping', 'device'];
const KIND_LABEL: Record<NoteKind, string> = { situation: '상황', fatigue: '피로', mapping: '조절', device: '기기' };
function useKindLabel(): Record<NoteKind, string> {
  const ci = isCI(useProfile((p) => p.device));
  return ci ? { ...KIND_LABEL, mapping: '맵핑' } : KIND_LABEL;
}
const LEVEL_Q: Partial<Record<NoteKind, string>> = { situation: '얼마나 힘들었나요', fatigue: '귀가 얼마나 피곤했나요' };
const fmtK = (iso: string) => { const d = fromIso(iso); return `${d.getMonth() + 1}.${String(d.getDate()).padStart(2, '0')}`; };
const UNDO_MS = 10_000;

function NoteForm({ onSaved }: { onSaved: (title: string) => void }) {
  const uid = useId();
  const calm = useCalm();
  const labels = useKindLabel();
  const ci = labels.mapping === '맵핑';
  const titleRef = useRef<HTMLInputElement>(null);
  const [kind, setKind] = useState<NoteKind>('situation');
  const [today] = useState(() => fmtIso(new Date()));
  const [date, setDate] = useState(today);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [level, setLevel] = useState<number | null>(null);
  const [helped, setHelped] = useState<string[]>([]);
  const [tried, setTried] = useState(false);
  const dirty = !!title.trim() || !!body.trim() || level !== null || helped.length > 0 || date !== today;
  const open = !!title.trim() || !!body || level !== null || helped.length > 0;
  const reset = () => { setTitle(''); setBody(''); setLevel(null); setHelped([]); setDate(today); setTried(false); };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    setTried(true);
    if (!title.trim()) { titleRef.current?.focus(); return; }
    addNote({ kind, date, title: title.trim(), body: body.trim() || undefined, level: LEVEL_Q[kind] ? level ?? undefined : undefined, helped: kind === 'situation' && helped.length ? helped : undefined });
    onSaved(title.trim());
    reset();
  };
  const cancel = () => { reset(); titleRef.current?.focus(); };
  const bad = tried && !title.trim();

  return (
    <Panel
      tone="raised"
      title="새 노트"
      titleId={`${uid}-h`}
      action={
        <label className={css.dateField}>
          <span className="visually-hidden">날짜</span>
          <input type="date" value={date} max={today} onChange={(e) => setDate(e.target.value || today)} className={css.input} required />
        </label>
      }
    >
      <form className={css.form} onSubmit={submit} aria-labelledby={`${uid}-h`} noValidate>
        <Segmented label="노트 종류" value={kind} onChange={setKind} options={KINDS.map((k) => ({ value: k, label: labels[k] }))} />
        <label className={css.field}>
          <span className={css.label}>한 줄 제목</span>
          <input
            ref={titleRef}
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className={css.input}
            maxLength={40}
            placeholder={kind === 'situation' ? '예: 은행 창구' : kind === 'fatigue' ? '예: 저녁 모임 뒤' : kind === 'mapping' ? (ci ? '예: 3차 맵핑' : '예: 고음 크기 올림') : '예: 새 보청기'}
            aria-invalid={bad || undefined}
            aria-describedby={bad ? `${uid}-err` : undefined}
          />
          {bad && <span id={`${uid}-err`} className={css.err}>제목을 한 줄 적어 주세요.</span>}
        </label>

        <AnimatePresence initial={false}>
          {open && (
            <motion.div
              key="more"
              className={css.more}
              initial={calm ? { opacity: 0 } : { opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={calm ? { opacity: 0 } : { opacity: 0, height: 0 }}
              transition={{ duration: 0.28, ease: EASE_OUT }}
              style={{ overflow: 'hidden' }}
            >
              <div className={css.moreIn}>
                {LEVEL_Q[kind] && (
                  <div className={css.field}>
                    <span className={css.label} id={`${uid}-l`}>{LEVEL_Q[kind]}</span>
                    <EffortScale value={level} onChange={setLevel} labelledBy={`${uid}-l`} />
                  </div>
                )}
                {kind === 'situation' && (
                  <div className={`${css.field} ${css.helpPick}`}>
                    <ChoiceList
                      name={`${uid}-help`}
                      legend="도움이 된 것"
                      showLegend
                      multiple
                      layout="chips"
                      value={helped}
                      choices={HELPS.map((h) => ({ value: h, label: h }))}
                      onChange={(h) => setHelped(helped.includes(h) ? helped.filter((x) => x !== h) : [...helped, h])}
                    />
                  </div>
                )}
                <label className={css.field}>
                  <span className={css.label}>메모</span>
                  <textarea value={body} onChange={(e) => setBody(e.target.value)} className={css.textarea} rows={2} maxLength={300} placeholder="무엇이 들렸고, 무엇을 놓쳤나요?" />
                </label>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        <div className={css.actions}>
          <Button type="submit" variant="primary" size="lg">노트 저장</Button>
          {dirty && <Button variant="quiet" size="md" onClick={cancel}>취소</Button>}
          <span className={css.privacy}>이 기기에만 저장돼요</span>
        </div>
      </form>
    </Panel>
  );
}

function Item({ n, onDelete }: { n: EarNote; onDelete: (n: EarNote) => void }) {
  const reduce = useCalm();
  const labels = useKindLabel();
  const more = !!(n.body || n.level || n.helped?.length);
  const badgeTone = n.kind === 'mapping' || n.kind === 'device' ? 'accent' : 'neutral';
  const head = (
    <>
      <span className={css.title}>{n.title}</span>
      <Badge tone={badgeTone} className={css.kind}>
        <span className="visually-hidden">종류 </span>
        {labels[n.kind]}
      </Badge>
    </>
  );
  return (
    <motion.li
      layout={!reduce}
      className={css.item}
      data-kind={n.kind}
      initial={reduce ? false : { opacity: 0, y: -8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.25, ease: EASE_OUT }}
    >
      <span className={`${css.date} num`}>{fmtK(n.date)}</span>
      <span className={css.dot} aria-hidden />
      {more ? (
        <details className={css.fold}>
          <summary className={css.head}>
            {head}
            <CaretDown size={18} weight="bold" aria-hidden className={css.caret} />
          </summary>
          <div className={css.detail}>
            {(!!n.level || !!n.helped?.length) && (
              <div className={css.meta}>
                {n.level ? <EffortValue v={n.level} className={css.effort} /> : null}
                {!!n.helped?.length && (
                  <>
                    <span className="visually-hidden">도움이 된 것: </span>
                    {n.helped.map((h) => (
                      <Badge key={h} tone="positive" className={css.helped}>
                        <Check size={14} weight="bold" aria-hidden />
                        {h}
                      </Badge>
                    ))}
                  </>
                )}
              </div>
            )}
            {n.body && <p className={css.memo}>{n.body}</p>}
          </div>
        </details>
      ) : (
        <div className={css.head}>{head}<span className={css.caret} aria-hidden /></div>
      )}
      <button type="button" className={css.del} data-del={n.id} onClick={() => onDelete(n)} aria-label={`${n.title} 노트 지우기`}>
        <Trash size={18} />
      </button>
    </motion.li>
  );
}

type Gone = { note: EarNote; at: number };
type News = { kind: 'gone'; gone: Gone } | { kind: 'said'; text: string } | null;

/**
 * 내 귀 노트(v6 Framed Sheet, 결정 0024):
 * PC 7:5 닫힌 그리드 — 왼쪽 새 노트 패널 + 지난 노트 타임라인 패널,
 * 오른쪽 기기·조절 날짜 패널 + 상황에서 배운 것 패널 + 병원 보고서 링크.
 */
export function Notes() {
  const reduce = useCalm();
  const map = useKindLabel().mapping;
  const notes = earNotes.use((s) => s.notes);
  const [news, setNews] = useState<News>(null);
  const focusTo = useRef<string | null>(null);
  const listHead = useRef<HTMLHeadingElement>(null);
  const dock = useRef<HTMLDivElement>(null);
  const sorted = useMemo(() => [...notes].sort(byDateDesc), [notes]);
  const months = useMemo(() => {
    const m = new Map<string, EarNote[]>();
    sorted.forEach((n) => { const k = n.date.slice(0, 7); m.set(k, [...(m.get(k) ?? []), n]); });
    return [...m.entries()];
  }, [sorted]);

  useEffect(() => {
    const to = focusTo.current;
    if (to === null) return;
    focusTo.current = null;
    const el = to ? document.querySelector<HTMLElement>(`[data-del="${CSS.escape(to)}"]`) : null;
    (el ?? listHead.current)?.focus();
  }, [notes]);

  useEffect(() => {
    if (!news) return;
    let t = 0;
    const tick = () => {
      if (dock.current?.contains(document.activeElement)) { t = window.setTimeout(tick, 1000); return; }
      setNews(null);
    };
    t = window.setTimeout(tick, news.kind === 'gone' ? UNDO_MS : 4000);
    return () => window.clearTimeout(t);
  }, [news]);

  const onDelete = (n: EarNote) => {
    const i = sorted.findIndex((x) => x.id === n.id);
    const next = sorted[i + 1] ?? sorted[i - 1];
    focusTo.current = next?.id ?? '';
    setNews({ kind: 'gone', gone: { note: n, at: earNotes.get().notes.findIndex((x) => x.id === n.id) } });
    removeNote(n.id);
  };
  const undo = (g: Gone) => {
    focusTo.current = g.note.id;
    restoreNote(g.note, g.at);
    setNews({ kind: 'said', text: '노트를 되살렸어요' });
  };

  const keyDates = sorted.filter((n) => n.kind === 'mapping' || n.kind === 'device');
  const lastMap = sorted.find((n) => n.kind === 'mapping');
  const helpCount = HELPS.map((h) => ({ h, n: notes.filter((x) => x.helped?.includes(h)).length })).filter((x) => x.n).sort((a, b) => b.n - a.n);
  const hardest = notes.filter((n) => n.kind === 'situation' && n.level).sort((a, b) => (b.level ?? 0) - (a.level ?? 0)).slice(0, 3);

  return (
    <div className={css.page}>
      <SheetHead
        back={{ to: '/records', label: '연습 기록' }}
        title="내 귀 노트"
        summary={`기기를 바꾼 날, ${map} 받은 날, 힘들었던 상황을 한 줄씩 적어요.`}
      />

      <div className={css.grid}>
        <div className={css.main}>
          <NoteForm onSaved={(t) => setNews({ kind: 'said', text: `‘${t}’ 노트를 남겼어요` })} />

          <section className={css.listPanel} aria-labelledby="tl-h">
            <div className={css.listHead}>
              <h2 id="tl-h" ref={listHead} tabIndex={-1}>지난 노트</h2>
              {notes.length > 0 && <span className={css.listMeta}><span className="num">{notes.length}</span>개</span>}
            </div>
            <div className={css.listBody}>
              {notes.length === 0 ? (
                <div className={css.empty}>
                  <p className={css.emptyLine}>아직 노트가 없어요.</p>
                  <ul className={css.kinds}>
                    <li><i data-kind="device" aria-hidden />기기를 바꾼 날, {map} 받은 날</li>
                    <li><i data-kind="situation" aria-hidden />힘들었던 상황과 도움이 된 것</li>
                    <li><i data-kind="fatigue" aria-hidden />귀가 피곤했던 날</li>
                  </ul>
                </div>
              ) : months.map(([ym, ns]) => (
                <div key={ym} className={css.month}>
                  <h3 className={css.monthH}>{Number(ym.slice(0, 4))}년 {Number(ym.slice(5))}월</h3>
                  <ol className={css.timeline}>
                    <AnimatePresence initial={false}>{ns.map((n) => <Item key={n.id} n={n} onDelete={onDelete} />)}</AnimatePresence>
                  </ol>
                </div>
              ))}
            </div>
          </section>

          <div ref={dock} className={css.dock} role="status" aria-live="polite">
            <AnimatePresence>
              {news && (
                <motion.div
                  key={news.kind === 'gone' ? `g-${news.gone.note.id}` : news.text}
                  className={css.toast}
                  initial={reduce ? { opacity: 0 } : { opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, transition: { duration: 0.16 } }}
                  transition={{ duration: 0.24, ease: EASE_OUT }}
                >
                  {news.kind === 'gone' ? (
                    <>
                      <span className={css.toastText}>노트를 지웠어요</span>
                      <span className={css.toastSep} aria-hidden>·</span>
                      <button type="button" className={css.undo} onClick={() => undo(news.gone)}>
                        <ArrowCounterClockwise size={18} weight="bold" aria-hidden />되돌리기
                      </button>
                    </>
                  ) : (
                    <span className={css.toastText}><Check size={18} weight="bold" aria-hidden />{news.text}</span>
                  )}
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>

        <aside className={css.side} aria-label="노트 요약">
          <Panel title={`기기, ${map} 날짜`} titleId="key-h">
            <div className={css.sideBody}>
              {keyDates.length ? (
                <ol className={css.keys}>
                  {keyDates.map((n) => (
                    <li key={n.id}>
                      <span className="num">{n.date.replace(/-/g, '.')}</span>
                      <span>{n.title}</span>
                    </li>
                  ))}
                </ol>
              ) : (
                <p className={css.since}>‘기기’나 ‘{map}’ 노트를 쓰면 여기에 모여요.</p>
              )}
              {lastMap && (
                <p className={css.since}>
                  마지막 {map} 뒤 <b className="num">{daysBetween(fromIso(lastMap.date), new Date())}</b>일 지났어요
                </p>
              )}
              <Link to="/records/trends?v=effort" className={css.toLink}>
                힘듦 흐름과 나란히 보기
                <CaretRight size={16} weight="bold" aria-hidden />
              </Link>
            </div>
          </Panel>

          {(hardest.length > 0 || helpCount.length > 0) && (
            <Panel title="상황에서 배운 것" titleId="sit-h">
              <div className={css.sideBody}>
                {hardest.length > 0 && (
                  <ul className={css.hard} aria-label="가장 힘들었던 상황">
                    {hardest.map((n) => (
                      <li key={n.id}>
                        <span>{n.title}</span>
                        <EffortValue v={n.level!} className={css.sideVal} />
                      </li>
                    ))}
                  </ul>
                )}
                {helpCount.length > 0 && (
                  <ul className={css.helps} aria-label="도움이 된 것">
                    {helpCount.map((x) => (
                      <li key={x.h}>
                        <span>{x.h}</span>
                        <span className="num">{x.n}번</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </Panel>
          )}

          <Panel title="기록 이어 보기" titleId="notes-more-h" flush>
            <div className={css.panelLines}>
              <Lines id="notes-more-list">
                <Line to="/records/report" title="병원에 보여 줄 보고서 보기" meta="A4 한 장" />
                <Line to="/records/trends" title="흐름 자세히" meta="주간 변화" />
              </Lines>
            </div>
          </Panel>
        </aside>
      </div>
    </div>
  );
}
