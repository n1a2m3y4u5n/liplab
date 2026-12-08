import { useState } from 'react';
import { Link } from 'react-router';
import { CaretRight, Check, NotePencil } from '@phosphor-icons/react';
import { TickMeter } from '../../components/ui/TickMeter';
import { doneThisWeek, homework, type LearnerHomework } from '../../state/homework';
import { dayKo, targetInfo, targetLabel } from '../../state/homeworkTargets';
import { usePractice } from '../../state/practice';
import { sharingErrorText } from '../../state/sharing';
import page from '../../components/practice/page.module.css';
import m from './me.module.css';
import css from './LinkHomework.module.css';

const ORDER = { open: 0, upcoming: 1, declined: 2, ended: 3 } as const;
const STATE_WORD = { open: '하는 중', upcoming: '시작 전', ended: '기간 끝남', declined: '하지 않기로 함' } as const;

/**
 * Inside a '함께 보는 사람' card: the homework this person gave. The learner decides: "이번엔 하지 않을게요" (the
 * teacher sees it) or "내 화면에서 숨기기" (nobody is told). Both can be taken back.
 */
export function LinkHomework({ items, learnerId, viewerName, onChange }: {
  items: LearnerHomework[]; learnerId: string; viewerName: string; onChange: () => Promise<void>;
}) {
  const sessions = usePractice((s) => s.sessions);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  if (!items.length) return null;

  const decide = async (hw: LearnerHomework, body: { declined?: boolean; hidden?: boolean }) => {
    setBusy(hw.id);
    setError(null);
    try {
      await homework.decide(learnerId, hw.id, body);
      await onChange();
    } catch (e) {
      setError(sharingErrorText(e));
    } finally {
      setBusy(null);
    }
  };
  const sorted = [...items].sort((a, b) => ORDER[a.state] - ORDER[b.state] || a.dueOn.localeCompare(b.dueOn));

  return (
    <div className={css.block} data-link-homework>
      <h3 className={css.h3}>{viewerName}님이 낸 숙제 <span className="mono">{items.length}</span></h3>
      <ul className={css.list}>
        {sorted.map((hw) => {
          const info = targetInfo(hw.target);
          const done = doneThisWeek(hw, sessions);
          return (
            <li key={hw.id} className={css.item} data-state={hw.state} data-hidden={hw.hidden || undefined}>
              <div className={css.head}>
                {hw.state === 'open' && !hw.hidden ? (
                  <Link to={info.to} className={css.title}>{targetLabel(hw.target)}<CaretRight size={14} weight="bold" aria-hidden /></Link>
                ) : (
                  <b className={css.title}>{targetLabel(hw.target)}</b>
                )}
                {hw.state !== 'open' && <span className={page.badge} data-tone="quiet">{STATE_WORD[hw.state]}</span>}
                {hw.hidden && <span className={page.badge} data-tone="quiet">내 화면에서 숨김</span>}
              </div>
              <p className={css.meta}>
                {hw.focus && <><b>{hw.focus}</b> · </>}주 <span className="mono">{hw.perWeek}</span>번 · <span className="num">{dayKo(hw.dueOn)}</span>까지
              </p>
              {hw.countable && hw.state === 'open' && (
                <p className={css.progress}>
                  <TickMeter value={Math.min(done, hw.perWeek)} total={hw.perWeek} size="sm" label={`이번 주 ${hw.perWeek}번 중 ${done}번 했어요`} />
                  <span>이번 주 <b className="mono">{done}</b>/{hw.perWeek}번{done >= hw.perWeek && <Check size={14} weight="bold" aria-hidden />}</span>
                </p>
              )}
              {hw.note && <p className={css.note}><NotePencil size={16} aria-hidden /><span>{hw.note}</span></p>}
              <div className={css.actions}>
                {hw.state === 'declined' ? (
                  <button type="button" className={m.linkBtn} disabled={busy === hw.id} onClick={() => void decide(hw, { declined: false })}>다시 할게요</button>
                ) : hw.state !== 'ended' && (
                  <button type="button" className={m.linkBtn} disabled={busy === hw.id} onClick={() => void decide(hw, { declined: true })}>이번엔 하지 않을게요</button>
                )}
                <button type="button" className={m.linkBtn} disabled={busy === hw.id} onClick={() => void decide(hw, { hidden: !hw.hidden })}>
                  {hw.hidden ? '다시 보이기' : '내 화면에서 숨기기'}
                </button>
              </div>
            </li>
          );
        })}
      </ul>
      {error && <p className={css.error} role="alert">{error}</p>}
      <p className={m.note}>하지 않기로 하면 {viewerName}님에게 그렇게 보여요. 숨기기는 내 화면에서만 빠지고, 알리지 않아요.</p>
    </div>
  );
}
