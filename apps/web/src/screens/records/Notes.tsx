import { useId, useMemo, useState, type FormEvent } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { enter, useCalm } from '../../components/ui/useCalm';
import { NotePencil, Trash } from '@phosphor-icons/react';
import { START, TODAY, TODAY_IDX, WEEK_LIST, daysBetween, fmtIso } from '../../data/history';
import { learner } from '../../data/mock';
import { WeeksStrip } from '../../components/charts/Calendar';
import { PageHead } from '../../components/ui/PageHead';
import page from '../../components/practice/page.module.css';
import { HELPS, KIND_LABEL, addNote, byDateDesc, earNotes, removeNote, type EarNote, type NoteKind } from './notesStore';
import css from './Notes.module.css';

const EASE = [0.22, 1, 0.36, 1] as const;
const LEVEL_Q: Partial<Record<NoteKind, string>> = { situation: '얼마나 어려웠나요', fatigue: '귀가 얼마나 피곤했나요' };
const LEVEL_WORD = ['', '쉬웠어요', '조금', '보통', '힘들었어요', '아주 힘들었어요'];
const toDate = (iso: string) => { const [y, m, d] = iso.split('-').map(Number); return new Date(y, m - 1, d); };
const fmtK = (iso: string) => { const d = toDate(iso); return `${d.getMonth() + 1}.${String(d.getDate()).padStart(2, '0')}`; };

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
  const [date, setDate] = useState(fmtIso(TODAY));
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
        <span className={css.label} id={`${uid}-k`}>종류</span>
        <div className={page.seg} role="radiogroup" aria-labelledby={`${uid}-k`}>
          {(['situation', 'fatigue', 'mapping', 'device'] as NoteKind[]).map((k) => (
            <button key={k} type="button" role="radio" aria-checked={kind === k} onClick={() => setKind(k)}>{KIND_LABEL[k]}</button>
          ))}
        </div>
      </div>
      <div className={css.row2}>
        <label className={css.field}>
          <span className={css.label}>날짜</span>
          <input type="date" value={date} max={fmtIso(TODAY)} onChange={(e) => setDate(e.target.value)} className={css.input} required />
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
          <span className={css.label} id={`${uid}-h2`}>도움이 된 것</span>
          <div className={css.chips} role="group" aria-labelledby={`${uid}-h2`}>
            {HELPS.map((h) => (
              <button key={h} type="button" aria-pressed={helped.includes(h)} onClick={() => setHelped(helped.includes(h) ? helped.filter((x) => x !== h) : [...helped, h])}>{h}</button>
            ))}
          </div>
        </div>
      )}
      <label className={css.field}>
        <span className={css.label}>메모 <small>(선택)</small></span>
        <textarea value={body} onChange={(e) => setBody(e.target.value)} className={css.textarea} rows={3} maxLength={300} placeholder="무엇이 들렸고, 무엇을 놓쳤나요?" />
      </label>
      <div className={css.actions}>
        <button type="submit" className={page.primary}>저장</button>
        <button type="button" className={page.secondary} onClick={onDone}>취소</button>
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
        <div className={css.itemHead}>
          <span className={css.kind}>{KIND_LABEL[n.kind]}</span>
          <b>{n.title}</b>
          {n.level && <Level v={n.level} />}
        </div>
        {n.body && <p>{n.body}</p>}
        {n.helped && <p className={css.helped}>도움: {n.helped.join(' · ')}</p>}
      </div>
      <button type="button" className={css.del} onClick={() => removeNote(n.id)} aria-label={`${n.title} 노트 지우기`}><Trash size={16} /></button>
    </motion.li>
  );
}

export function Notes() {
  const reduce = useCalm();
  const notes = earNotes.use((s) => s.notes);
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
  const markers = keyDates
    .map((n) => ({ idx: daysBetween(START, toDate(n.date)), label: n.kind === 'mapping' ? '조절' : '기기' }))
    .filter((m) => m.idx >= 0 && m.idx <= TODAY_IDX);
  const helpCount = HELPS.map((h) => ({ h, n: notes.filter((x) => x.helped?.includes(h)).length })).filter((x) => x.n).sort((a, b) => b.n - a.n);
  const hardest = notes.filter((n) => n.kind === 'situation' && n.level).sort((a, b) => (b.level ?? 0) - (a.level ?? 0)).slice(0, 3);

  return (
    <div className={page.page}>
      <PageHead
        back={{ to: '/records', label: '기록' }}
        title="내 귀 노트"
        lead="기기, 조절, 힘들었던 상황을 적어 두면 연습 기록과 나란히 볼 수 있어요."
        actions={!open && <button type="button" className={page.primary} onClick={() => setOpen(true)}><NotePencil size={20} aria-hidden />노트 쓰기</button>}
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
              <h2 id="tl-h">지난 기록</h2>
              <div className={page.seg} role="radiogroup" aria-label="종류 거르기">
                {(['all', 'situation', 'fatigue', 'mapping', 'device'] as const).map((k) => (
                  <button key={k} type="button" role="radio" aria-checked={filter === k} onClick={() => setFilter(k)}>{k === 'all' ? '전체' : KIND_LABEL[k]}</button>
                ))}
              </div>
            </div>
            {months.length === 0 && <p className={page.note}>이 종류의 노트는 아직 없어요.</p>}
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
            <p className={page.note}>세로 점선이 기기·조절 날짜예요. 원인이라고 단정하지 않고 맥락으로만 보여 줘요.</p>
            <WeeksStrip weeks={WEEK_LIST} todayIdx={TODAY_IDX} goal={learner.weeklyGoal} markers={markers} />
          </section>
          <section className={`${page.card} ${css.sideCard} sq`} aria-labelledby="key-h">
            <h2 id="key-h" className={css.sideH}>기기·조절 날짜</h2>
            <ol className={css.keys}>
              {keyDates.map((n) => (
                <li key={n.id}><span className="mono">{n.date.replace(/-/g, '.')}</span><span>{n.title}</span></li>
              ))}
            </ol>
            {lastMap && <p className={page.note}>마지막 조절 뒤 <b className="mono">{daysBetween(toDate(lastMap.date), TODAY)}</b>일 지났어요.</p>}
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
          <p className={page.note}>노트는 이 기기에만 저장되고, ‘병원 갈 때 보여 주기’에 기기·조절 날짜만 들어가요.</p>
        </motion.aside>
      </div>
    </div>
  );
}
