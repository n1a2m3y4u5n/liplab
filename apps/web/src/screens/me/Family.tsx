import { useId, useState } from 'react';
import { Link } from 'react-router';
import { m as motion } from 'motion/react';
import { ArrowSquareOut, Plus, Trash } from '@phosphor-icons/react';
import { Button } from '../../components/ui/Button';
import { Confirm } from '../../components/ui/Confirm';
import { CopyField } from '../../components/ui/CopyField';
import { PageHead } from '../../components/ui/PageHead';
import { TickMeter } from '../../components/ui/ProgressTicks';
import { Row, Rows } from '../../components/ui/Row';
import { enter, useCalm } from '../../components/ui/useCalm';
import { dateKo, VOICE_SENTENCES } from './data';
import { meActions, useMe, useVoiceSessions, voiceMemory } from './meStore';
import m from './me.module.css';
import css from './Family.module.css';

const TOTAL = VOICE_SENTENCES.length;
const STEPS = [
  { t: '링크 보내기', d: '로그인 없이 메시지로 보내요.' },
  { t: '1분 안내와 동의', d: '어디에 쓰고 어떻게 지우는지 먼저 읽어요.' },
  { t: `문장 ${TOTAL}개 녹음`, d: '약 6분, 몇 번이든 다시 녹음해요.' },
  { t: '내 연습에 나와요', d: '그 목소리로 듣기 문항이 생겨요. 나에게만 들려요.' },
];

export function Family() {
  const calm = useCalm();
  const uid = useId();
  const me = useMe((s) => s);
  const live = useVoiceSessions();
  const [who, setWho] = useState('');
  const [ask, setAsk] = useState<string | null>(null);
  const latest = me.invites[0];

  // one row per person: an invite (maybe recorded on this device) or a recording that came in by link
  const rows = [
    ...me.invites.map((i) => ({ key: i.id, who: i.who, at: i.createdAt, session: live.find((v) => v.token === i.token), invite: i })),
    ...live.filter((v) => !me.invites.some((i) => i.token === v.token)).map((v) => ({ key: v.token, who: v.who, at: v.consentAt, session: v, invite: null })),
  ];
  const remove = (r: (typeof rows)[number]) => {
    if (r.session) voiceMemory.remove(r.session.token);
    if (r.invite) meActions.cancelInvite(r.invite.id);
    setAsk(null);
  };

  return (
    <div className={m.page}>
      <PageHead back={{ to: '/me', label: '나' }} title="가족 목소리" lead={`가족이 읽어 준 문장 ${TOTAL}개로, 매일 듣는 목소리를 연습해요.`} />

      <motion.ol className={css.steps} {...enter(0, calm)}>
        {STEPS.map((s) => (
          <li key={s.t}>
            <b>{s.t}</b>
            <span>{s.d}</span>
          </li>
        ))}
      </motion.ol>

      <div className={`${m.cols} ${m.colsWide}`}>
        <div className={m.stack}>
          <motion.section className={m.section} aria-labelledby="rec-title" {...enter(1, calm)}>
            <div className={m.sectionHead}>
              <h2 id="rec-title">가족 목소리</h2>
              <span className={m.meta}><span className="mono">{rows.length}</span>명</span>
            </div>
            {rows.length === 0 ? (
              <div className={`${m.panel} ${css.empty}`}>
                <TickMeter value={0} total={TOTAL} label={`문장 ${TOTAL}칸, 아직 비어 있어요`} />
                <p className={m.note}>가족이 읽은 문장만큼 {TOTAL}칸이 채워져요.</p>
              </div>
            ) : (
              <Rows label="가족 목소리 목록" framed={false}>
                {rows.map((r) => {
                  const n = r.session?.takes.length ?? 0;
                  const state = !r.session ? '링크를 보냈어요. 아직 녹음 전이에요.' : r.session.finishedAt ? '녹음을 마쳤어요. 이 탭을 닫으면 사라져요.' : '녹음하는 중이에요. 이어서 할 수 있어요.';
                  return (
                    <Row
                      key={r.key}
                      title={r.who}
                      description={<><span className={css.line}>{state}</span><span className={`${css.line} num`}>{dateKo(r.at)}</span></>}
                      value={
                        <>
                          <TickMeter value={n} total={TOTAL} size="sm" label={`문장 ${TOTAL}개 중 ${n}개 녹음`} />
                          <span className="mono" aria-hidden>{n}/{TOTAL}</span>
                        </>
                      }
                      trailing={ask === r.key ? undefined : (
                        <button type="button" className={css.iconBtn} onClick={() => setAsk(r.key)} aria-label={`${r.who} ${r.session ? '녹음 지우기' : '링크 거두기'}`}><Trash size={18} aria-hidden /></button>
                      )}
                    />
                  );
                })}
              </Rows>
            )}
            {ask && (() => {
              const r = rows.find((x) => x.key === ask);
              if (!r) return null;
              return (
                <Confirm label={`${r.who} 지우기 확인`} confirmLabel={r.session ? '녹음 지우기' : '링크 거두기'} onConfirm={() => remove(r)} onCancel={() => setAsk(null)}>
                  <p><b>{r.who}</b>{r.session ? '의 녹음을 지울까요? 지우면 바로 사라지고 되돌릴 수 없어요.' : '에게 보낸 링크를 거둘까요? 그 링크는 더 열리지 않아요.'}</p>
                </Confirm>
              );
            })()}
          </motion.section>

          <motion.section className={m.section} aria-labelledby="promise-title" {...enter(2, calm)}>
            <h2 id="promise-title" className={css.h2}>목소리를 이렇게 다뤄요</h2>
            <dl className={css.promise}>
              <div><dt>쓰는 곳</dt><dd>내 듣기 연습에만 써요.</dd></div>
              <div><dt>지우기</dt><dd>녹음한 사람도 나도 언제든 바로 지워요.</dd></div>
              <div><dt>표시</dt><dd>‘가족 목소리’로 표시해서 기계 생성 음성과 구별해요.</dd></div>
            </dl>
          </motion.section>
        </div>

        <motion.aside className={`${m.sticky} ${m.section} ${css.invite}`} aria-labelledby="invite-title" {...enter(1, calm)}>
          <div className={`${m.panel} ${m.panelPad}`}>
            <h2 id="invite-title" className={css.h2}>초대 링크 만들기</h2>
            <form className={css.inviteForm} onSubmit={(e) => { e.preventDefault(); if (who.trim()) { meActions.invite(who.trim()); setWho(''); } }}>
              <label htmlFor={`${uid}-who`} className={css.label}>누구에게 보낼까요?</label>
              <input id={`${uid}-who`} className={m.input} value={who} maxLength={12} onChange={(e) => setWho(e.target.value)} placeholder="예: 엄마, 딸 서연" />
              <Button type="submit" className={css.make} variant={latest ? 'secondary' : 'primary'} block disabled={!who.trim()} icon={<Plus size={18} weight="bold" aria-hidden />}>
                {who.trim() ? `${who.trim()}에게 보낼 링크 만들기` : '링크 만들기'}
              </Button>
            </form>
            {latest && (
              <div className={css.latest}>
                <p className={m.note}><b>{latest.who}</b>에게 보낼 링크예요</p>
                <CopyField value={`${window.location.origin}/v/${latest.token}?who=${encodeURIComponent(latest.who)}`} label={`${latest.who}에게 보낼 링크`} display={{ dim: `${window.location.host}/v/`, strong: latest.token }} />
                <Link to={`/v/${latest.token}?who=${encodeURIComponent(latest.who)}`} className={css.preview}>가족이 보는 화면 미리 보기 <ArrowSquareOut size={16} aria-hidden /></Link>
              </div>
            )}
          </div>
        </motion.aside>
      </div>
    </div>
  );
}
