import { useId, useState } from 'react';
import { Link } from 'react-router';
import { motion } from 'motion/react';
import { ArrowSquareOut, Plus, Trash } from '@phosphor-icons/react';
import { Button } from '../../components/ui/Button';
import { CopyField } from '../../components/ui/CopyField';
import { PageHead } from '../../components/ui/PageHead';
import { enter, useCalm } from '../../components/ui/useCalm';
import { dateKo, familyRecordings } from './data';
import { meActions, meStore, useMe, useVoiceSessions, voiceMemory } from './meStore';
import m from './me.module.css';
import css from './Family.module.css';

const STEPS = [
  { t: '링크 보내기', d: '가족에게 메시지로 링크를 보내요. 로그인은 필요 없어요.' },
  { t: '1분 안내와 동의', d: '무엇에 쓰이는지, 어떻게 지우는지 먼저 읽어요.' },
  { t: '문장 20개 녹음', d: '한 문장씩 읽어요. 약 6분, 몇 번이든 다시 녹음해요.' },
  { t: '내 연습에 나와요', d: '그 목소리로 듣기 문항이 만들어져요. 나에게만 들려요.' },
];

function Ticks({ done, total }: { done: number; total: number }) {
  return (
    <span className={m.ticks} role="img" aria-label={`문장 ${total}개 중 ${done}개 녹음`}>
      {Array.from({ length: total }, (_, i) => <i key={i} data-on={i < done || undefined} />)}
    </span>
  );
}

export function Family() {
  const calm = useCalm();
  const uid = useId();
  const me = useMe((s) => s);
  const live = useVoiceSessions();
  const [who, setWho] = useState('');
  const [ask, setAsk] = useState<string | null>(null);
  const latest = me.invites[0];
  const recs = familyRecordings.filter((r) => !me.hiddenVoices.includes(r.id));

  return (
    <div className={m.page}>
      <PageHead back={{ to: '/me', label: '나' }} title="가족 목소리" lead="가족이 문장 20개를 읽어 주면, 그 목소리로 듣기 연습을 할 수 있어요. 매일 듣는 목소리라 실제 대화와 가까워요." />

      <motion.ol className={css.steps} {...enter(0, calm)}>
        {STEPS.map((s, i) => (
          <li key={s.t}>
            <span className={`${css.stepNum} mono`} aria-hidden>{String(i + 1).padStart(2, '0')}</span>
            <b>{s.t}</b>
            <span>{s.d}</span>
          </li>
        ))}
      </motion.ol>

      <div className={`${m.cols} ${m.colsWide}`}>
        <div className={m.stack}>
          <motion.section className={m.section} aria-labelledby="rec-title" {...enter(1, calm)}>
            <div className={m.sectionHead}>
              <h2 id="rec-title">녹음된 목소리</h2>
              <span className={m.meta}><span className="mono">{recs.length + live.length}</span>명</span>
            </div>
            {recs.length + live.length === 0 ? (
              <p className={m.note}>아직 없어요. 오른쪽에서 링크를 만들어 보내 보세요.</p>
            ) : (
              <ul className={`${m.rows} ${m.panel}`}>
                {live.map((v) => (
                  <li key={v.token} className={css.rec}>
                    <div className={css.recMain}>
                      <b>{v.who}</b>
                      <small>방금 이 기기에서 녹음했어요 · 새로 고치면 사라져요</small>
                      <Ticks done={v.takes.length} total={20} />
                    </div>
                    <span className={`${css.recCount} mono`}>{v.takes.length}/20</span>
                    <button type="button" className={css.iconBtn} onClick={() => voiceMemory.remove(v.token)} aria-label={`${v.who} 녹음 지우기`}><Trash size={18} aria-hidden /></button>
                  </li>
                ))}
                {recs.map((r) => (
                  <li key={r.id} className={css.rec}>
                    <div className={css.recMain}>
                      <b>{r.who}</b>
                      <small>
                        <span className="num">{dateKo(r.at)}</span> · {r.state === 'ready' ? '연습에 쓰는 중' : '녹음하는 중이에요. 이어서 할 수 있어요'}
                      </small>
                      <Ticks done={r.done} total={r.total} />
                    </div>
                    <span className={`${css.recCount} mono`}>{r.done}/{r.total}</span>
                    {ask === r.id ? (
                      <span className={css.askRow}>
                        <Button variant="ink" size="md" onClick={() => { meStore.set((s) => ({ hiddenVoices: [...s.hiddenVoices, r.id] })); setAsk(null); }}>지우기</Button>
                        <Button variant="quiet" size="md" onClick={() => setAsk(null)}>두기</Button>
                      </span>
                    ) : (
                      <button type="button" className={css.iconBtn} onClick={() => setAsk(r.id)} aria-label={`${r.who} 녹음 지우기`}><Trash size={18} aria-hidden /></button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </motion.section>

          <motion.section className={m.section} aria-labelledby="promise-title" {...enter(2, calm)}>
            <h2 id="promise-title" className={css.h2}>목소리를 이렇게 다뤄요</h2>
            <dl className={css.promise}>
              <div><dt>쓰는 곳</dt><dd>내 듣기 연습에만 써요. 다른 사람에게 들려주거나 다른 목적으로 쓰지 않아요.</dd></div>
              <div><dt>지우기</dt><dd>녹음한 사람도, 나도 언제든 지울 수 있어요. 지우면 바로 사라져요.</dd></div>
              <div><dt>표시</dt><dd>연습에서 ‘가족 목소리’로 표시해서, 기계 생성 음성과 헷갈리지 않아요.</dd></div>
            </dl>
          </motion.section>
        </div>

        <motion.aside className={`${m.sticky} ${m.section}`} aria-labelledby="invite-title" {...enter(2, calm)}>
          <div className={`${m.panel} ${m.panelPad}`}>
            <h2 id="invite-title" className={css.h2}>초대 링크 만들기</h2>
            <form className={css.inviteForm} onSubmit={(e) => { e.preventDefault(); if (who.trim()) { meActions.invite(who.trim()); setWho(''); } }}>
              <label htmlFor={`${uid}-who`} className={css.label}>누구에게 보낼까요?</label>
              <input id={`${uid}-who`} className={m.input} value={who} maxLength={12} onChange={(e) => setWho(e.target.value)} placeholder="예: 엄마, 딸 서연" />
              <Button type="submit" variant="primary" block disabled={!who.trim()} icon={<Plus size={18} weight="bold" aria-hidden />}>
                {who.trim() ? `${who.trim()}에게 보낼 링크 만들기` : '링크 만들기'}
              </Button>
            </form>
            {latest && (
              <div className={css.latest}>
                <p className={m.note}><b>{latest.who}</b>에게 보낼 링크예요</p>
                <CopyField value={`${window.location.origin}/v/${latest.token}`} label={`${latest.who}에게 보낼 링크`} display={{ dim: `${window.location.host}/v/`, strong: latest.token }} />
                <Link to={`/v/${latest.token}?who=${encodeURIComponent(latest.who)}`} className={css.preview}>가족이 보는 화면 미리 보기 <ArrowSquareOut size={16} aria-hidden /></Link>
              </div>
            )}
          </div>
          {me.invites.length > 1 && (
            <ul className={`${m.rows} ${css.pending}`} aria-label="보낸 초대">
              {me.invites.slice(1).map((i) => (
                <li key={i.id}>
                  <span><b>{i.who}</b> · <span className="num">{dateKo(i.createdAt)}</span> 보냄</span>
                  <button type="button" className={m.linkBtn} onClick={() => meActions.cancelInvite(i.id)}>링크 거두기</button>
                </li>
              ))}
            </ul>
          )}
        </motion.aside>
      </div>
    </div>
  );
}
