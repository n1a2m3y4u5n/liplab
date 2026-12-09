import { useId, useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { m as motion, AnimatePresence } from 'motion/react';
import { enter, useCalm } from '../../components/ui/useCalm';
import { NotePencil, Trash } from '@phosphor-icons/react';
import { daysBetween, fmtIso, fromIso } from '../../lib/dates';
import { WEEKLY_GOAL } from '../../state/records';
import { WeeksStrip } from '../../components/charts/Calendar';
import { useNoteMarkers, useRecords } from '../../components/records/useRecords';
import { Button } from '../../components/ui/Button';
import { ChoiceList } from '../../components/ui/ChoiceList';
import { PageHead } from '../../components/ui/PageHead';
import { Segmented } from '../../components/ui/Segmented';
import page from '../../components/practice/page.module.css';
import { HELPS, KIND_LABEL, addNote, byDateDesc, earNotes, removeNote, type EarNote, type NoteKind } from '../../state/notes';
import css from './Notes.module.css';

const EASE = [0.22, 1, 0.36, 1] as const;
const KINDS: NoteKind[] = ['situation', 'fatigue', 'mapping', 'device'];
const LEVEL_Q: Partial<Record<NoteKind, string>> = { situation: '얼마나 어려웠나요', fatigue: '귀가 얼마나 피곤했나요' };
const LEVEL_WORD = ['', '쉬웠어요', '조금', '보통', '힘들었어요', '아주 힘들었어요'];
const fmtK = (iso: string) => { const d = fromIso(iso); return `${d.getMonth() + 1}.${String(d.getDate()).padStart(2, '0')}`; };

function Level({ v }: { v: number }) {
  return (
    <span className={css.level} role="img" aria-label={`5단계 중 ${v}`}>
      {[1, 2, 3, 4, 5].map((k) => <i key={k} data-on={k <= v || undefined} />)}
    </span>
  );
}

function NoteForm({ onDone }: { onDone: () => void }) {
  const uid = useId();
  const [kind, setKind] = useState<NoteKind>('situation');
  const [today] = useState(() => fmtIso(new Date()));
  const [date, setDate] = useState(today);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [level, setLevel] = useState<number | null>(null);
  const [helped, setHelped] = useState<string[]>([]);
  const [tried, setTried] = useState(false);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    setTried(true);
    if (!title.trim()) return;
    addNote({ kind, date, title: title.trim(), body: body.trim() || undefined, level: LEVEL_Q[kind] ? level ?? undefined : undefined, helped: kind === 'situation' && helped.length ? helped : undefined });
    onDone();
  };
  return (
    <form className={`${css.form} sq`} onSubmit={submit} aria-labelledby={`${uid}-h`}>
      <h2 id={`${uid}-h`} className={css.formH}>새 노트</h2>
      <div className={css.field}>
        <span className={css.label} aria-hidden>종류</span>
        <Segmented label="노트 종류" value={kind} onChange={setKind} options={KINDS.map((k) => ({ value: k, label: KIND_LABEL[k] }))} />
      </div>
      <div className={css.row2}>
        <label className={css.field}>
          <span className={css.label}>날짜</span>
          <input type="date" value={date} max={today} onChange={(e) => setDate(e.target.value)} className={css.input} required />
        </label>
        <label className={css.field}>
          <span className={css.label}>한 줄 제목</span>
          <input
            type="text" value={title} onChange={(e) => setTitle(e.target.value)} className={css.input} maxLength={40}
            placeholder={kind === 'situation' ? '예: 은행 창구' : kind === 'fatigue' ? '예: 저녁 모임 뒤' : kind === 'mapping' ? '예: 고음 크기 올림' : '예: 새 보청기'}
            aria-invalid={tried && !title.trim() ? true : undefined} aria-describedby={tried && !title.trim() ? `${uid}-err` : undefined}
          />
          {tried && !title.trim() && <span id={`${uid}-err`} className={css.err}>제목을 한 줄 적어 주세요.</span>}
        </label>
      </div>
      {LEVEL_Q[kind] && (
        <div className={css.field}>
          <span className={css.label} id={`${uid}-l`}>{LEVEL_Q[kind]} <small>(골라도 되고 안 골라도 돼요)</small></span>
          <div className={css.levels} role="radiogroup" aria-labelledby={`${uid}-l`}>
            {[1, 2, 3, 4, 5].map((k) => (
              <button key={k} type="button" role="radio" aria-checked={level === k} onClick={() => setLevel(level === k ? null : k)}>
                <b className="mono">{k}</b><small>{LEVEL_WORD[k]}</small>
              </button>
            ))}
          </div>
        </div>
      )}
      {kind === 'situation' && (
        <div className={css.field}>
          <ChoiceList name={`${uid}-help`} legend="도움이 된 것" showLegend multiple layout="chips" value={helped}
            choices={HELPS.map((h) => ({ value: h, label: h }))}
            onChange={(h) => setHelped(helped.includes(h) ? helped.filter((x) => x !== h) : [...helped, h])} />
        </div>
      )}
      <label className={css.field}>
        <span className={css.label}>메모 <small>(선택)</small></span>
        <textarea value={body} onChange={(e) => setBody(e.target.value)} className={css.textarea} rows={3} maxLength={300} placeholder="무엇이 들렸고, 무엇을 놓쳤나요?" />
      </label>
      <div className={css.actions}>
        <Button type="submit" variant="primary">노트 저장</Button>
        <Button variant="quiet" size="md" onClick={onDone}>취소</Button>
        <span className={css.privacy}>이 기기에만 저장돼요</span>
      </div>
    </form>
  );
}

function Item({ n }: { n: EarNote }) {
  const reduce = useCalm();
  return (
    <motion.li
      layout={!reduce} className={css.item} data-kind={n.kind}
      initial={reduce ? false : { opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.3, ease: EASE }}
    >
      <span className={`${css.date} mono`}>{fmtK(n.date)}</span>
      <span className={css.dot} aria-hidden />
      <div className={css.body}>
        <span className={css.kind}>{KIND_LABEL[n.kind]}</span>
        <div className={css.itemHead}>
          <b>{n.title}</b>
          {n.level && <Level v={n.level} />}
        </div>
        {n.body && <p>{n.body}</p>}
        {n.helped && <p className={css.helped}>도움: {n.helped.join(', ')}</p>}
      </div>
      <button type="button" className={css.del} onClick={() => removeNote(n.id)} aria-label={`${n.title} 노트 지우기`}><Trash size={16} /></button>
    </motion.li>
  );
}

export function Notes() {
  const reduce = useCalm();
  const notes = earNotes.use((s) => s.notes);
  const rec = useRecords();
  const markers = useNoteMarkers(rec.cal);
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState<NoteKind | 'all'>('all');
  const sorted = useMemo(() => [...notes].sort(byDateDesc), [notes]);
  const list = sorted.filter((n) => filter === 'all' || n.kind === filter);
  const months = useMemo(() => {
    const m = new Map<string, EarNote[]>();
    list.forEach((n) => { const k = n.date.slice(0, 7); m.set(k, [...(m.get(k) ?? []), n]); });
    return [...m.entries()];
  }, [list]);

  const keyDates = sorted.filter((n) => n.kind === 'mapping' || n.kind === 'device');
  const lastMap = sorted.find((n) => n.kind === 'mapping');
  const helpCount = HELPS.map((h) => ({ h, n: notes.filter((x) => x.helped?.includes(h)).length })).filter((x) => x.n).sort((a, b) => b.n - a.n);
  const hardest = notes.filter((n) => n.kind === 'situation' && n.level).sort((a, b) => (b.level ?? 0) - (a.level ?? 0)).slice(0, 3);

  return (
    <div className={`${page.page} ${css.page}`}>
      <PageHead
        back={{ to: '/me', label: '나' }}
        title="내 귀 노트"
        lead="기기, 조절, 힘들었던 상황을 적어 연습과 나란히 봐요."
        actions={!open && <Button variant="primary" icon={<NotePencil size={20} aria-hidden />} onClick={() => setOpen(true)}>노트 쓰기</Button>}
      />
      <div className={css.grid}>
        <div className={css.main}>
          <AnimatePresence initial={false}>
            {open && (
              <motion.div key="form" initial={reduce ? { opacity: 0 } : { opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.32, ease: EASE }} style={{ overflow: 'hidden' }}>
                <NoteForm onDone={() => setOpen(false)} />
              </motion.div>
            )}
          </AnimatePresence>

          <section className={page.block} aria-labelledby="tl-h">
            <div className={page.blockHead}>
              <h2 id="tl-h">지난 노트 {notes.length > 0 && <span className="mono">{notes.length}</span>}</h2>
            </div>
            {notes.length > 0 && (
              <ChoiceList name="note-filter" legend="종류 거르기" layout="chips" value={filter} onChange={setFilter}
                choices={(['all', ...KINDS] as const).map((k) => ({ value: k, label: k === 'all' ? '전체' : KIND_LABEL[k], count: k === 'all' ? notes.length : notes.filter((n) => n.kind === k).length }))} />
            )}
            {notes.length === 0 ? (
              <div className={css.empty}>
                <span className={css.emptyRule} aria-hidden>{Array.from({ length: 12 }, (_, i) => <i key={i} />)}</span>
                <p><b>아직 노트가 없어요.</b> 기기를 바꾼 날, 조절 받은 날, 힘들었던 상황을 한 줄씩 적어요.</p>
                <ul className={css.kinds}>
                  <li><i data-kind="device" aria-hidden />기기, 맵핑·조절 <span>연습 그래프에 세로 점선으로 표시돼요</span></li>
                  <li><i data-kind="situation" aria-hidden />상황 <span>얼마나 어려웠는지, 무엇이 도움이 됐는지</span></li>
                  <li><i data-kind="fatigue" aria-hidden />피로 <span>귀가 얼마나 피곤했는지</span></li>
                </ul>
              </div>
            ) : months.length === 0 && <p className={page.note}>이 종류의 노트는 아직 없어요.</p>}
            {months.map(([ym, ns]) => (
              <div key={ym} className={css.month}>
                <h3 className={css.monthH}>{Number(ym.slice(0, 4))}년 {Number(ym.slice(5))}월</h3>
                <ol className={css.timeline}>
                  <AnimatePresence initial={false}>{ns.map((n) => <Item key={n.id} n={n} />)}</AnimatePresence>
                </ol>
              </div>
            ))}
          </section>
        </div>

        <motion.aside className={css.side} {...enter(1, reduce)}>
          <section className={`${page.card} ${css.sideCard} sq`} aria-labelledby="ctx-h">
            <h2 id="ctx-h" className={css.sideH}>연습과 나란히</h2>
            {rec.sessions.length > 0 ? (
              <>
                <p className={page.note}>세로 점선이 기기·조절한 날이에요. 맥락으로만 봐 주세요.</p>
                <WeeksStrip weeks={rec.cal.weeks} todayIdx={rec.cal.todayIdx} goal={WEEKLY_GOAL} markers={markers} />
              </>
            ) : (
              <p className={page.note}>연습을 하면 연습한 날 옆에 기기·조절 날짜가 점선으로 놓여요.</p>
            )}
          </section>
          <section className={`${page.card} ${css.sideCard} sq`} aria-labelledby="key-h">
            <h2 id="key-h" className={css.sideH}>기기·조절 날짜</h2>
            {keyDates.length ? (
              <ol className={css.keys}>
                {keyDates.map((n) => (
                  <li key={n.id}><span className="mono">{n.date.replace(/-/g, '.')}</span><span>{n.title}</span></li>
                ))}
              </ol>
            ) : <p className={page.note}>‘기기’나 ‘맵핑·조절’ 노트를 쓰면 여기에 모여요.</p>}
            {lastMap && <p className={page.note}>마지막 조절 뒤 <b className="mono">{daysBetween(fromIso(lastMap.date), new Date())}</b>일 지났어요.</p>}
          </section>
          {(hardest.length > 0 || helpCount.length > 0) && (
            <section className={`${page.card} ${css.sideCard} sq`} aria-labelledby="sit-h">
              <h2 id="sit-h" className={css.sideH}>상황에서 배운 것</h2>
              {hardest.length > 0 && (
                <ul className={css.hard}>
                  {hardest.map((n) => <li key={n.id}><span>{n.title}</span><Level v={n.level!} /></li>)}
                </ul>
              )}
              {helpCount.length > 0 && (
                <ul className={css.helps}>
                  {helpCount.map((x) => <li key={x.h}><span>{x.h}</span><span className={css.helpTicks} role="img" aria-label={`${x.n}번`}>{Array.from({ length: x.n }, (_, i) => <i key={i} />)}</span></li>)}
                </ul>
              )}
            </section>
          )}
          <p className={page.note}>노트는 이 기기에만 있어요. 기기·조절 날짜는 <Link to="/records/report" className={css.reportLink}>병원 갈 때 보여 주기</Link> 종이에 들어가요.</p>
        </motion.aside>
      </div>
    </div>
  );
}
