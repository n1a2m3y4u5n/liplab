import { useId, useState } from 'react';
import { motion } from 'motion/react';
import { ArrowClockwise, ChalkboardTeacher, Copy, Check, UserCircle } from '@phosphor-icons/react';
import { Button } from '../../components/ui/Button';
import { PageHead } from '../../components/ui/PageHead';
import { Toggle } from '../../components/ui/Toggle';
import { enter, useCalm } from '../../components/ui/useCalm';
import { dateKo, SEES, therapist } from './data';
import { meActions, meStore, useMe } from './meStore';
import m from './me.module.css';
import css from './Links.module.css';

export function Links() {
  const calm = useCalm();
  const uid = useId();
  const me = useMe((s) => s);
  const [copied, setCopied] = useState(false);
  const [entered, setEntered] = useState('');
  const [pending, setPending] = useState<string | null>(null);
  const [askCut, setAskCut] = useState(false);
  const code = me.linkCode.code;
  const hoursLeft = Math.max(0, 24 - Math.floor((Date.now() - new Date(me.linkCode.createdAt).getTime()) / 3600000));
  const copy = async () => {
    try { await navigator.clipboard.writeText(code); setCopied(true); window.setTimeout(() => setCopied(false), 2200); } catch { /* ignore */ }
  };

  return (
    <div className={m.page}>
      <PageHead back={{ to: '/me', label: '나' }} title="선생님·보호자 연결" lead="선생님이나 보호자와 연결하면 숙제를 받을 수 있어요. 기록은 내가 허락한 것만 함께 봐요." />

      <div className={`${m.cols} ${m.colsWide}`}>
        <div className={m.stack}>
          {me.therapistConnected ? (
            <motion.section className={m.section} aria-labelledby="t-title" {...enter(0, calm)}>
              <div className={m.sectionHead}>
                <h2 id="t-title">연결된 선생님</h2>
                <span className={m.meta}><span className="num">{dateKo(therapist.since)}</span>부터</span>
              </div>
              <div className={m.panel}>
                <div className={css.person}>
                  <span className={`${css.avatar} sq`} aria-hidden>{therapist.name.slice(0, 1)}</span>
                  <div>
                    <b>{therapist.name} 선생님</b>
                    <small>{therapist.role} · 숙제 {therapist.homework.length}개를 보냈어요</small>
                  </div>
                </div>
                <div className={css.homework}>
                  <h3>이번 주 숙제</h3>
                  <ul>
                    {therapist.homework.map((h) => (
                      <li key={h.id}>
                        <span className={css.hwText}>
                          <b>{h.title}</b>
                          <small>{h.detail} · 주 <span className="mono">{h.perWeek}</span>회 · <span className="num">{h.due}</span>까지</small>
                        </span>
                        <span className={css.hwCount}>
                          <span className={m.ticks} aria-hidden>
                            {Array.from({ length: h.perWeek }, (_, i) => <i key={i} data-on={i < h.done || undefined} />)}
                          </span>
                          <span className="mono">{h.done}/{h.perWeek}</span>
                        </span>
                      </li>
                    ))}
                  </ul>
                  <p className={m.note}>숙제는 오늘의 연습에 섞여 나와요. ‘선생님 숙제’ 표시가 붙어요.</p>
                </div>
                <div className={css.sees}>
                  <h3>선생님이 볼 수 있는 것</h3>
                  {SEES.map((s) => (
                    <Toggle
                      key={s.key}
                      checked={!!me.therapistSees[s.key]}
                      onChange={(v) => meStore.set((st) => ({ therapistSees: { ...st.therapistSees, [s.key]: v } }))}
                      label={s.label}
                      hint={s.hint}
                    />
                  ))}
                </div>
                <div className={css.cut}>
                  {!askCut ? (
                    <button type="button" className={m.linkBtn} onClick={() => setAskCut(true)}>연결 끊기</button>
                  ) : (
                    <div className={m.confirm}>
                      <p>{therapist.name} 선생님과 연결을 끊을까요? 받은 숙제는 사라지고, 내 기록은 그대로 남아요.</p>
                      <div className={m.confirmRow}>
                        <Button variant="ink" size="md" onClick={() => { meStore.set({ therapistConnected: false }); setAskCut(false); }}>연결 끊기</Button>
                        <Button variant="quiet" size="md" onClick={() => setAskCut(false)}>그대로 두기</Button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </motion.section>
          ) : (
            <motion.section className={`${m.panel} ${m.panelPad}`} {...enter(0, calm)}>
              <ChalkboardTeacher size={28} aria-hidden />
              <p><b>연결된 선생님이 없어요.</b> 언어재활사나 청능사에게 오른쪽 코드를 알려 주면 숙제를 받을 수 있어요.</p>
              <button type="button" className={m.linkBtn} onClick={() => meStore.set({ therapistConnected: true })}>예시 연결 다시 보기</button>
            </motion.section>
          )}

          <motion.section className={m.section} aria-labelledby="g-title" {...enter(1, calm)}>
            <div className={m.sectionHead}><h2 id="g-title">보호자</h2><span className={m.meta}>연결 없음</span></div>
            <div className={`${m.panel} ${m.panelPad} ${css.guardian}`}>
              <UserCircle size={28} aria-hidden />
              <p>보호자는 <b>주간 요약</b>(연습한 날, 힘듦)만 봐요. 정답률이나 녹음은 보지 않아요. 연결하려면 같은 연결 코드를 알려 주세요.</p>
            </div>
          </motion.section>
        </div>

        <motion.aside className={`${m.sticky} ${m.stack}`} aria-label="연결 코드" {...enter(1, calm)}>
          <section className={`${m.panel} ${m.panelPad}`} aria-labelledby="code-title">
            <h2 id="code-title" className={css.h2}>내 연결 코드</h2>
            <p className={`${css.code} mono`} aria-label={`연결 코드 ${code.split('').join(' ')}`}>
              {code.split('').map((ch, i) => <span key={i} className="sq">{ch}</span>)}
            </p>
            <p className={m.note}><span className="mono">{hoursLeft}</span>시간 동안, 한 번만 쓸 수 있어요. 코드를 받은 사람이 연결을 요청하면 <b>내가 허락해야</b> 이어져요.</p>
            <div className={css.codeBtns}>
              <Button variant="ink" size="md" onClick={copy} icon={copied ? <Check size={18} weight="bold" aria-hidden /> : <Copy size={18} aria-hidden />}>{copied ? '복사했어요' : '코드 복사'}</Button>
              <Button variant="quiet" size="md" onClick={meActions.newCode} icon={<ArrowClockwise size={18} weight="bold" aria-hidden />}>새 코드</Button>
            </div>
          </section>

          <section className={`${m.panel} ${m.panelPad}`} aria-labelledby="enter-title">
            <h2 id="enter-title" className={css.h2}>선생님에게 코드를 받았나요?</h2>
            <form className={css.enter} onSubmit={(e) => { e.preventDefault(); if (entered.trim().length >= 6) { setPending(entered.trim().toUpperCase()); setEntered(''); } }}>
              <label htmlFor={`${uid}-code`} className="visually-hidden">받은 코드</label>
              <input id={`${uid}-code`} className={`${m.input} mono`} value={entered} maxLength={8} autoCapitalize="characters" autoComplete="off" onChange={(e) => setEntered(e.target.value)} placeholder="받은 코드 6자리" />
              <Button type="submit" variant="secondary" size="md" disabled={entered.trim().length < 6}>연결 요청</Button>
            </form>
            {pending && <p className={m.note} aria-live="polite"><b className="mono">{pending}</b> 코드로 요청을 보냈어요. 선생님이 확인하면 여기에 보여요.</p>}
          </section>
        </motion.aside>
      </div>
    </div>
  );
}
