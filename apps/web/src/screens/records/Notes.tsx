import { useId, useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { m as motion, AnimatePresence } from 'motion/react';
import { enter, useCalm } from '../../components/ui/useCalm';
import { CaretRight, Check, NotePencil, Trash } from '@phosphor-icons/react';
import { radioKeys, rovingTab } from '../../components/ui/radioKeys';
import { daysBetween, fmtIso, fromIso } from '../../lib/dates';
import { Button } from '../../components/ui/Button';
import { ChoiceList } from '../../components/ui/ChoiceList';
import { Segmented } from '../../components/ui/Segmented';
import { HELPS, addNote, byDateDesc, earNotes, removeNote, type EarNote, type NoteKind } from '../../state/notes';
import { useProfile } from '../../state/profile';
import { isCI } from '../../components/onboarding/labels';
import { Head } from './parts';
import rec from './Records.module.css';
import css from './Notes.module.css';

const EASE = [0.22, 1, 0.36, 1] as const;
const KINDS: NoteKind[] = ['situation', 'fatigue', 'mapping', 'device'];
/**
 * 화면에 보이는 이름: 쉬운 한 낱말(결정 0017 §5, 가운뎃점 없이). 보청기는 '조절', 인공와우는 늘 쓰는 말인 '맵핑'
 * (인공와우 사용자 채점 2026-12-09: 인공와우여도 '조절'로 보였다).
 */
const KIND_LABEL: Record<NoteKind, string> = { situation: '상황', fatigue: '피로', mapping: '조절', device: '기기' };
function useKindLabel(): Record<NoteKind, string> {
  const ci = isCI(useProfile((p) => p.device));
  return ci ? { ...KIND_LABEL, mapping: '맵핑' } : KIND_LABEL;
}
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
  const labels = useKindLabel();
  const ci = labels.mapping === '맵핑';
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
        <Segmented label="노트 종류" value={kind} onChange={setKind} options={KINDS.map((k) => ({ value: k, label: labels[k] }))} />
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
            placeholder={kind === 'situation' ? '예: 은행 창구' : kind === 'fatigue' ? '예: 저녁 모임 뒤' : kind === 'mapping' ? (ci ? '예: 3차 맵핑' : '예: 고음 크기 올림') : '예: 새 보청기'}
            aria-invalid={tried && !title.trim() ? true : undefined} aria-describedby={tried && !title.trim() ? `${uid}-err` : undefined}
          />
          {tried && !title.trim() && <span id={`${uid}-err`} className={css.err}>제목을 한 줄 적어 주세요.</span>}
        </label>
      </div>
      {LEVEL_Q[kind] && (
        <div className={css.field}>
          <span className={css.label} id={`${uid}-l`}>{LEVEL_Q[kind]} <small>(골라도 되고 안 골라도 돼요)</small></span>
          <div className={css.levels} role="radiogroup" aria-labelledby={`${uid}-l`} onKeyDown={radioKeys}>
            {[1, 2, 3, 4, 5].map((k, i) => (
              <button key={k} type="button" role="radio" aria-checked={level === k} tabIndex={rovingTab(level === k, i, level !== null)} aria-label={`${k}, ${LEVEL_WORD[k]}`} onClick={() => setLevel(k)}>
                <b className="num">{k}</b>
              </button>
            ))}
          </div>
          <p className={css.levelEnds} aria-hidden><span>{LEVEL_WORD[1]}</span>{level && <b>{level}. {LEVEL_WORD[level]}</b>}<span>{LEVEL_WORD[5]}</span></p>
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
  const labels = useKindLabel();
  return (
    <motion.li
      layout={!reduce} className={css.item} data-kind={n.kind}
      initial={reduce ? false : { opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.3, ease: EASE }}
    >
      <span className={`${css.date} num`}>{fmtK(n.date)}</span>
      <span className={css.dot} aria-hidden />
      {/* 제목 한 줄 → 내가 적은 메모는 옅은 면 안에 진한 글씨(설명이 아니라 내 말) → 종류·어려움·도움이 된 것은 칩.
          굵은 제목 뒤에 회색 메모를 잇던 것(결정 0020 덧붙임 금지 꼴)을 고쳤다(전문가 3차 채점 2026-12-09) */}
      <div className={css.body}>
        <p className={css.title}>{n.title}</p>
        {n.body && <p className={css.memo}>{n.body}</p>}
        <div className={css.meta}>
          <span className={css.kind}><span className="visually-hidden">종류 </span>{labels[n.kind]}</span>
          {n.level && <Level v={n.level} />}
          {n.helped && (
            <>
              <span className="visually-hidden">도움이 된 것: </span>
              {n.helped.map((h) => <span key={h} className={css.helped}><Check size={14} weight="bold" aria-hidden />{h}</span>)}
            </>
          )}
        </div>
      </div>
      <button type="button" className={css.del} onClick={() => removeNote(n.id)} aria-label={`${n.title} 노트 지우기`}><Trash size={18} /></button>
    </motion.li>
  );
}

/**
 * 내 귀 노트(결정 0017): 머리 옆에 뜬 버튼 대신 내용 맨 위에 '노트 쓰기' 하나, 아래로 지난 노트. 연습 그래프는 흐름 자세히에
 * 이미 있으니 여기서는 다시 그리지 않고 한 줄로 보낸다.
 */
export function Notes() {
  const reduce = useCalm();
  const map = useKindLabel().mapping;
  const notes = earNotes.use((s) => s.notes);
  const [open, setOpen] = useState(false);
  const sorted = useMemo(() => [...notes].sort(byDateDesc), [notes]);
  const months = useMemo(() => {
    const m = new Map<string, EarNote[]>();
    sorted.forEach((n) => { const k = n.date.slice(0, 7); m.set(k, [...(m.get(k) ?? []), n]); });
    return [...m.entries()];
  }, [sorted]);

  const keyDates = sorted.filter((n) => n.kind === 'mapping' || n.kind === 'device');
  const lastMap = sorted.find((n) => n.kind === 'mapping');
  const helpCount = HELPS.map((h) => ({ h, n: notes.filter((x) => x.helped?.includes(h)).length })).filter((x) => x.n).sort((a, b) => b.n - a.n);
  const hardest = notes.filter((n) => n.kind === 'situation' && n.level).sort((a, b) => (b.level ?? 0) - (a.level ?? 0)).slice(0, 3);

  return (
    <div className={rec.page}>
      <Head back={{ to: '/me', label: '나' }} title="내 귀 노트" line={`기기를 바꾼 날, ${map} 받은 날, 힘들었던 상황을 한 줄씩 적어요.`} />
      <div className={css.grid}>
        <div className={css.main}>
          <AnimatePresence initial={false} mode="wait">
            {open ? (
              <motion.div key="form" initial={reduce ? { opacity: 0 } : { opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.32, ease: EASE }} style={{ overflow: 'hidden' }}>
                <NoteForm onDone={() => setOpen(false)} />
              </motion.div>
            ) : (
              <motion.div key="write" className={css.write} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.16 }}>
                <Button variant="primary" icon={<NotePencil size={20} aria-hidden />} onClick={() => setOpen(true)}>노트 쓰기</Button>
              </motion.div>
            )}
          </AnimatePresence>

          <section className={rec.section} aria-labelledby="tl-h">
            <div className={rec.secHead}>
              <h2 id="tl-h">지난 노트</h2>
              {notes.length > 0 && <span><span className="num">{notes.length}</span>개</span>}
            </div>
            {notes.length === 0 ? (
              <div className={css.empty}>
                <p><b>아직 노트가 없어요.</b> 이런 날을 한 줄씩 적어요.</p>
                <ul className={css.kinds}>
                  <li><i data-kind="device" aria-hidden /><p><b>기기, {map}</b> 흐름 자세히의 힘듦 그래프에 점선으로 보여요</p></li>
                  <li><i data-kind="situation" aria-hidden /><p><b>상황</b> 얼마나 어려웠는지, 무엇이 도움이 됐는지</p></li>
                  <li><i data-kind="fatigue" aria-hidden /><p><b>피로</b> 귀가 얼마나 피곤했는지</p></li>
                </ul>
              </div>
            ) : months.map(([ym, ns]) => (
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
          <section className={rec.section} aria-labelledby="key-h">
            <div className={rec.secHead}><h2 id="key-h">기기, {map} 날짜</h2></div>
            {keyDates.length ? (
              <ol className={css.keys}>
                {keyDates.map((n) => (
                  <li key={n.id}><span className="num">{n.date.replace(/-/g, '.')}</span><span>{n.title}</span></li>
                ))}
              </ol>
            ) : <p className={rec.note}>‘기기’나 ‘{map}’ 노트를 쓰면 여기에 모여요.</p>}
            {lastMap && <p className={rec.note}>마지막 {map} 뒤 <b className="num">{daysBetween(fromIso(lastMap.date), new Date())}</b>일 지났어요.</p>}
            <Link to="/records/trends?v=effort" className={css.toTrend}>힘듦 흐름과 나란히 보기<CaretRight size={16} weight="bold" aria-hidden /></Link>
          </section>
          {(hardest.length > 0 || helpCount.length > 0) && (
            <section className={rec.section} aria-labelledby="sit-h">
              <div className={rec.secHead}><h2 id="sit-h">상황에서 배운 것</h2></div>
              {hardest.length > 0 && (
                <ul className={css.hard} aria-label="가장 어려웠던 상황">
                  {hardest.map((n) => <li key={n.id}><span>{n.title}</span><Level v={n.level!} /></li>)}
                </ul>
              )}
              {helpCount.length > 0 && (
                <ul className={css.helps} aria-label="도움이 된 것">
                  {helpCount.map((x) => <li key={x.h}><span>{x.h}</span><span className="num">{x.n}번</span></li>)}
                </ul>
              )}
            </section>
          )}
          <p className={rec.note}>노트는 이 기기에만 있어요. 기기, {map} 날짜는 <Link to="/records/report" className={css.reportLink}>병원에 보여 줄 보고서</Link>에도 들어가요.</p>
        </motion.aside>
      </div>
    </div>
  );
}
