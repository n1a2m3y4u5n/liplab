import { useCallback, useEffect, useId, useState, type FormEvent } from 'react';
import { Check, NotePencil, Plus } from '@phosphor-icons/react';
import { Button } from '../../components/ui/Button';
import { Confirm } from '../../components/ui/Confirm';
import { Segmented } from '../../components/ui/Segmented';
import { TickMeter } from '../../components/ui/TickMeter';
import { homework, type HomeworkInput, type ViewerHomework } from '../../state/homework';
import { GROUP_WORD, PICKABLE, dayKo, focusIdeas, inDays, targetInfo, targetLabel } from '../../state/homeworkTargets';
import { sharingErrorText } from '../../state/sharing';
import page from '../../components/practice/page.module.css';
import rec from '../../components/records/records.module.css';
import m from './me.module.css';
import css from './SharedHomework.module.css';

const STATE_WORD = { open: '하는 중', upcoming: '시작 전', ended: '기간 끝남', declined: '이번엔 하지 않기로 함' } as const;
const WEEK = [1, 2, 3, 4, 5, 6, 7].map((n) => ({ value: n, label: String(n), aria: `일주일에 ${n}번` }));
const DEFAULT_DAYS = 27; // four weeks including today

type Load = { kind: 'loading' } | { kind: 'error'; text: string } | { kind: 'ready'; items: ViewerHomework[] };

/**
 * The viewer's side of homework on /shared/:learnerId: what I gave this learner, how far along it is (only when the
 * learner shares the summary or the session list), and a short form to give a new one. Read-only for everything else.
 */
export function SharedHomework({ learnerId, name }: { learnerId: string; name: string }) {
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const [form, setForm] = useState<null | 'new' | string>(null); // 'new' or the id being edited
  const [ask, setAsk] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      setLoad({ kind: 'ready', items: await homework.given(learnerId) });
    } catch (e) {
      setLoad({ kind: 'error', text: sharingErrorText(e) });
    }
  }, [learnerId]);
  useEffect(() => {
    void refresh();
  }, [refresh]);

  const remove = async (id: string) => {
    setError(null);
    try {
      await homework.remove(learnerId, id);
      setAsk(null);
      await refresh();
    } catch (e) {
      setError(sharingErrorText(e));
    }
  };

  const items = load.kind === 'ready' ? load.items : [];
  const editing = form && form !== 'new' ? items.find((x) => x.id === form) ?? null : null;
  return (
    <section className={`${page.card} ${rec.panel} sq`} aria-labelledby="sh-hw" data-homework>
      <div className={page.blockHead}>
        <h2 id="sh-hw" className={rec.panelH}>숙제 {items.length > 0 && <span className="mono">{items.length}</span>}</h2>
        <span className={page.meta}>{name}님 홈 화면에 보여요</span>
      </div>

      {load.kind === 'loading' && <p className={page.note} role="status">숙제를 불러오는 중이에요…</p>}
      {load.kind === 'error' && <p className={css.error} role="alert">{load.text}</p>}
      {load.kind === 'ready' && items.length === 0 && form === null && (
        <p className={page.note}>
          아직 낸 숙제가 없어요. 단원과 일주일에 몇 번 할지 정해 보내면, 학습자 홈에 ‘선생님 숙제’로 보여요. 학습자는 하지 않기로 하거나 숨길 수 있어요.
        </p>
      )}

      {items.length > 0 && (
        <ul className={css.list}>
          {items.map((hw) =>
            editing?.id === hw.id ? (
              <li key={hw.id} className={css.item}>
                <HomeworkForm learnerId={learnerId} initial={hw} onDone={async () => { setForm(null); await refresh(); }} onCancel={() => setForm(null)} />
              </li>
            ) : (
              <li key={hw.id} className={css.item} data-state={hw.state}>
                <Item hw={hw} name={name} />
                {ask === hw.id ? (
                  <Confirm label="숙제 지우기 확인" confirmLabel="숙제 지우기" onConfirm={() => void remove(hw.id)} onCancel={() => setAsk(null)}>
                    <p><b>{targetLabel(hw.target)}</b> 숙제를 지울까요? 학습자 화면에서도 바로 사라져요. 연습 기록은 그대로 남아요.</p>
                  </Confirm>
                ) : (
                  <div className={css.actions}>
                    <button type="button" className={m.linkBtn} onClick={() => setForm(hw.id)} disabled={form !== null}>고치기</button>
                    <button type="button" className={m.linkBtn} onClick={() => setAsk(hw.id)} disabled={form !== null}>지우기</button>
                  </div>
                )}
              </li>
            ),
          )}
        </ul>
      )}
      {error && <p className={css.error} role="alert">{error}</p>}

      {form === 'new' ? (
        <HomeworkForm learnerId={learnerId} onDone={async () => { setForm(null); await refresh(); }} onCancel={() => setForm(null)} />
      ) : (
        load.kind === 'ready' && form === null && (
          <div>
            <Button variant="secondary" size="md" onClick={() => setForm('new')} icon={<Plus size={18} weight="bold" aria-hidden />}>숙제 내기</Button>
          </div>
        )
      )}
    </section>
  );
}

function Item({ hw, name }: { hw: ViewerHomework; name: string }) {
  const p = hw.progress;
  const done = p ? Math.min(p.thisWeek, hw.perWeek) : 0;
  return (
    <>
      <div className={css.head}>
        <b className={css.title}>{targetLabel(hw.target)}</b>
        <span className={page.badge} data-tone={hw.state === 'open' ? undefined : 'quiet'}>{STATE_WORD[hw.state]}</span>
      </div>
      <p className={css.meta}>
        {hw.focus && <><span className={css.focus}>{hw.focus}</span> · </>}
        주 <span className="mono">{hw.perWeek}</span>번 · <span className="num">{dayKo(hw.startOn)}</span> ~ <span className="num">{dayKo(hw.dueOn)}</span>
      </p>
      {hw.state === 'declined' ? (
        <p className={page.note}>{name}님이 이번에는 하지 않기로 했어요. 고쳐서 다시 제안하거나 지울 수 있어요.</p>
      ) : !hw.countable ? (
        <p className={page.note}>{GROUP_WORD[targetInfo(hw.target).group]} 연습은 기록에 남지 않아서 횟수를 세지 않아요.</p>
      ) : p ? (
        <div className={css.progress}>
          <TickMeter value={done} total={hw.perWeek} size="sm" label={`이번 주 ${hw.perWeek}번 중 ${p.thisWeek}번 했어요`} />
          <span>
            이번 주 <b className="mono">{p.thisWeek}</b>/{hw.perWeek}번{p.thisWeek >= hw.perWeek && <Check size={14} weight="bold" aria-hidden />}
            <small> · 모두 <span className="mono">{p.total}</span>번</small>
          </span>
        </div>
      ) : (
        <p className={page.note}>횟수는 {name}님이 ‘연습한 날과 시간’이나 ‘연습 기록과 정답률’을 보여 줄 때 보여요.</p>
      )}
      {hw.note && <p className={css.note}><NotePencil size={16} aria-hidden /><span>{hw.note}</span></p>}
    </>
  );
}

function HomeworkForm({ learnerId, initial, onDone, onCancel }: {
  learnerId: string; initial?: ViewerHomework; onDone: () => Promise<void>; onCancel: () => void;
}) {
  const uid = useId();
  const [target, setTarget] = useState(initial?.target ?? PICKABLE[0]!.items[0]!.id);
  const [focus, setFocus] = useState(initial?.focus ?? '');
  const [perWeek, setPerWeek] = useState(initial?.perWeek ?? 3);
  const [due, setDue] = useState(initial?.dueOn ?? inDays(DEFAULT_DAYS));
  const [note, setNote] = useState(initial?.note ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ideas = focusIdeas(target);
  const info = targetInfo(target);
  const today = inDays(0);
  const ok = !!target && !!due && due >= (initial ? initial.startOn : today) && !busy;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!ok) return;
    setBusy(true);
    setError(null);
    const body: HomeworkInput = { target, perWeek, dueOn: due, focus: focus.trim() || null, note: note.trim() || null };
    try {
      if (initial) await homework.change(learnerId, initial.id, body);
      else await homework.give(learnerId, body);
      await onDone();
    } catch (err) {
      setError(sharingErrorText(err));
      setBusy(false);
    }
  };

  return (
    <form className={css.form} onSubmit={submit} aria-label={initial ? '숙제 고치기' : '숙제 내기'}>
      <div className={css.field}>
        <label htmlFor={`${uid}-t`} className={css.label}>무엇을 연습할까요</label>
        <select id={`${uid}-t`} className={`${m.input} ${css.select}`} value={target} onChange={(e) => { setTarget(e.target.value); setFocus(''); }}>
          {PICKABLE.map((g) => (
            <optgroup key={g.group} label={GROUP_WORD[g.group]}>
              {g.items.map((t) => <option key={t.id} value={t.id}>{t.group === 'situation' ? t.title : `${t.code} ${t.title}`}</option>)}
            </optgroup>
          ))}
        </select>
        {!info.countable && <small className={css.hint}>이 연습은 기록에 남지 않아서 횟수를 세지 않아요. 학습자 홈에는 그대로 보여요.</small>}
      </div>
      <div className={css.field}>
        <label htmlFor={`${uid}-f`} className={css.label}>집중할 소리 <small>(선택)</small></label>
        <input id={`${uid}-f`} className={m.input} value={focus} maxLength={20} autoComplete="off" list={ideas.length ? `${uid}-fl` : undefined}
          onChange={(e) => setFocus(e.target.value)} placeholder={ideas[0] ? `예: ${ideas[0]}` : '예: ㅅ / ㅈ'} />
        {ideas.length > 0 && <datalist id={`${uid}-fl`}>{ideas.map((x) => <option key={x} value={x} />)}</datalist>}
      </div>
      <div className={css.row2}>
        <div className={css.field}>
          <span className={css.label} id={`${uid}-w`}>일주일에 몇 번</span>
          <Segmented<number> label="일주일에 몇 번" value={perWeek} options={WEEK} onChange={setPerWeek} />
        </div>
        <div className={css.field}>
          <label htmlFor={`${uid}-d`} className={css.label}>언제까지</label>
          <input id={`${uid}-d`} type="date" className={`${m.input} num`} value={due} min={initial ? initial.startOn : today}
            onChange={(e) => setDue(e.target.value)} />
        </div>
      </div>
      <div className={css.field}>
        <label htmlFor={`${uid}-n`} className={css.label}>한마디 <small>(선택)</small></label>
        <textarea id={`${uid}-n`} className={css.textarea} rows={2} maxLength={200} value={note} onChange={(e) => setNote(e.target.value)}
          placeholder="예: 저녁에 조용한 방에서 5분씩 해 보세요." />
      </div>
      {error && <p className={css.error} role="alert">{error}</p>}
      <div className={css.actions}>
        <Button type="submit" variant="primary" size="md" disabled={!ok}>{busy ? '보내는 중…' : initial ? '고친 내용 저장' : '숙제 보내기'}</Button>
        <Button variant="quiet" size="md" onClick={onCancel} disabled={busy}>취소</Button>
      </div>
    </form>
  );
}
