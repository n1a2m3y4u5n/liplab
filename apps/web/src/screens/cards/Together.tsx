import { useId, useState } from 'react';
import { Link } from 'react-router';
import { AnimatePresence, m as motion } from 'motion/react';
import { ArrowClockwise, ArrowRight, Check, PencilSimple, Plus, ShareNetwork, Trash } from '@phosphor-icons/react';
import { Button } from '../../components/ui/Button';
import { Confirm } from '../../components/ui/Confirm';
import { CopyField } from '../../components/ui/CopyField';
import { PageHead } from '../../components/ui/PageHead';
import { QrCode } from '../../components/ui/QrCode';
import { Segmented } from '../../components/ui/Segmented';
import { Switch } from '../../components/ui/Toggle';
import { EASE_OUT, enter, useCalm } from '../../components/ui/useCalm';
import { shareUrl, togetherTitle, useTogether } from '../../components/cards/useTogether';
import { makeToken, togetherActions, type Side, type TogetherLine } from '../../state/cards';
import { useProfile } from '../../state/profile';
import css from './Together.module.css';

const dateKo = (iso: string) => new Date(iso).toLocaleDateString('ko-KR', { month: 'long', day: 'numeric' });

/**
 * 나와 대화하는 법 (대화 탭, 결정 0020). 휴대폰 한 줄, PC 두 칸(1.2fr / 1fr):
 * 왼쪽 = 부르는 이름·잘 들리는 쪽, 부탁하는 말(한 줄씩 고치고 켜고 끄기, 더하기), 링크 바꾸기.
 * 오른쪽 = 받는 사람이 보는 화면을 크게(실제 받는 화면과 같은 짜임), 그 아래 보내기(QR·링크·메시지).
 * 사장님 2026-12-09 "두꺼운 글씨 아래에 작은 글씨 설명 눈에 ㅈㄴ 안들어와": 줄마다 달던 회색 출처 문장은
 * 오른쪽 '프로필' 표 하나로 줄였다(읽는 프로그램에는 출처 전체를 읽어 준다).
 */
export function Together() {
  const t = useTogether();
  const onboarded = useProfile((p) => p.onboarded);
  const calm = useCalm();
  const uid = useId();
  const [draft, setDraft] = useState('');
  const [renewAsk, setRenewAsk] = useState(false);
  const url = shareUrl(t.token);
  const on = t.lines.filter((l) => l.on);
  const canShare = typeof navigator !== 'undefined' && 'share' in navigator;

  // 하나라도 고치면 프로필에서 만든 줄을 내 목록으로 굳힌다
  const write = (fn: (lines: TogetherLine[]) => TogetherLine[]) => togetherActions.setLines(fn(t.lines.map((l) => ({ ...l }))));
  const update = (id: string, patch: Partial<TogetherLine>) => write((ls) => ls.map((l) => (l.id === id ? { ...l, ...patch } : l)));
  const add = () => {
    const text = draft.trim();
    if (!text) return;
    write((ls) => [...ls, { id: `u-${makeToken(5)}`, text, on: true, source: '내가 더한 말', auto: false }]);
    setDraft('');
  };

  return (
    <div className={css.page}>
      <PageHead back={{ to: '/cards', label: '대화' }} title="나와 대화하는 법" />

      <div className={css.grid}>
        <motion.div className={css.col} {...enter(0, calm)}>
          <div className={css.basics}>
            <div className={css.field}>
              <label htmlFor={`${uid}-name`} className={css.label}>부르는 이름</label>
              <input
                id={`${uid}-name`}
                className={`${css.input} sq`}
                defaultValue={t.name}
                maxLength={12}
                placeholder="예: 지은"
                onBlur={(e) => togetherActions.set({ name: e.target.value.trim() })}
              />
            </div>
            <div className={css.field}>
              <span className={css.label} id={`${uid}-side`}>더 잘 들리는 쪽 <span className={css.opt}>(선택)</span></span>
              <Segmented<Exclude<Side, null> | 'none'>
                label="더 잘 들리는 쪽"
                value={t.side ?? 'none'}
                onChange={(v) => togetherActions.set({ side: v === 'none' ? null : v })}
                options={[
                  { value: 'left', label: '왼쪽' },
                  { value: 'right', label: '오른쪽' },
                  { value: 'same', label: '비슷해요' },
                ]}
                size="lg"
              />
            </div>
          </div>

          <section className={css.section} aria-labelledby={`${uid}-lines`}>
            <div className={css.linesHead}>
              <h2 id={`${uid}-lines`} className={css.h2}>부탁하는 말 <span className="num">{on.length}/{t.lines.length}</span></h2>
              {t.edited ? (
                <button type="button" className={css.textBtn} onClick={togetherActions.resetToProfile}>
                  <ArrowClockwise size={18} weight="bold" aria-hidden /> 프로필에서 다시 만들기
                </button>
              ) : (
                <span className={css.auto}>{onboarded ? '프로필에 맞춰 바뀌어요' : '기본 문장이에요. 프로필을 채우면 맞춰져요'}</span>
              )}
            </div>

            <ol className={css.lines}>
              <AnimatePresence initial={false}>
                {t.lines.map((l, i) => (
                  <motion.li
                    key={l.id}
                    className={css.line}
                    data-off={!l.on || undefined}
                    layout={calm ? false : 'position'}
                    initial={calm ? { opacity: 0 } : { opacity: 0, y: -6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, transition: { duration: 0.14 } }}
                    transition={{ duration: 0.24, ease: EASE_OUT }}
                  >
                    {/* 고칠 수 있는 칸임이 늘 보이게: 글 아래 1.5px 밑줄 + 연필(접근성 3차 채점 4번: 마우스를 올리기 전엔 그냥 글이었다) */}
                    <label className={css.lineEdit}>
                      <textarea
                        className={css.lineText}
                        value={l.text}
                        rows={1}
                        aria-label={`${i + 1}번 부탁하는 말`}
                        onChange={(e) => update(l.id, { text: e.target.value })}
                      />
                      <PencilSimple size={18} weight="bold" aria-hidden className={css.pen} />
                    </label>
                    <div className={css.lineCtl}>
                      {l.auto && l.source !== '기본' && (
                        <span className={css.tag} title={`프로필의 ‘${l.source}’에서 만들었어요`}>
                          프로필<span className="visually-hidden">의 ‘{l.source}’에서 만들었어요</span>
                        </span>
                      )}
                      {!l.auto && (
                        <button type="button" className={css.iconBtn} onClick={() => write((ls) => ls.filter((x) => x.id !== l.id))} aria-label={`지우기: ${l.text}`}>
                          <Trash size={20} aria-hidden />
                        </button>
                      )}
                      <Switch checked={l.on} label={`카드에 넣기: ${l.text}`} onChange={(next) => update(l.id, { on: next })} />
                    </div>
                  </motion.li>
                ))}
              </AnimatePresence>
            </ol>

            {/* '더하기' 칸에도 보이는 이름(접근성 3차 채점 4번: 안내 글만 있어 쓰기 시작하면 무슨 칸인지 남지 않았다) */}
            <form className={css.add} onSubmit={(e) => { e.preventDefault(); add(); }}>
              <label htmlFor={`${uid}-add`} className={css.label}>부탁하는 말 더하기</label>
              <div className={css.addRow}>
              <input
                id={`${uid}-add`}
                className={`${css.input} sq`}
                value={draft}
                maxLength={60}
                onChange={(e) => setDraft(e.target.value)}
                placeholder="예: 어깨를 두드려 주세요"
              />
              <Button type="submit" variant="secondary" size="lg" icon={<Plus size={18} weight="bold" aria-hidden />} disabled={!draft.trim()}>더하기</Button>
              </div>
            </form>
          </section>

          <div className={css.renew}>
            <div className={css.renewRow}>
              <p><span className="num">{dateKo(t.tokenAt)}</span>에 만든 링크</p>
              {!renewAsk && <button type="button" className={css.textBtn} onClick={() => setRenewAsk(true)}>새 링크로 바꾸기</button>}
            </div>
            {renewAsk && (
              <Confirm label="새 링크 확인" confirmLabel="새 링크 만들기" onConfirm={() => { togetherActions.newToken(); setRenewAsk(false); }} onCancel={() => setRenewAsk(false)}>
                <p>새 링크를 만들면 <b>예전 링크는 더 열리지 않아요.</b></p>
              </Confirm>
            )}
          </div>
        </motion.div>

        <motion.div className={css.col} {...enter(1, calm)}>
          {/* 받는 사람이 보는 화면: 받는 화면(/t/…)과 같은 짜임을 그대로 작게 */}
          <section className={css.preview} aria-labelledby={`${uid}-preview`}>
            <h2 id={`${uid}-preview`} className={css.tileHead}>받는 사람이 보는 화면</h2>
            <div className={`${css.screen} sq`} aria-hidden>
              <p className={css.from}>{t.name ? `${t.name} 님이 보낸 카드예요` : '대화를 부탁하는 카드예요'}</p>
              <p className={css.screenTitle}>{togetherTitle(t.name)}</p>
              {on.length ? (
                <ol>
                  {on.map((l) => (
                    <li key={l.id}><span className={css.tick}><Check size={14} weight="bold" /></span>{l.text}</li>
                  ))}
                </ol>
              ) : (
                <p className={css.none}>켜 둔 부탁이 없어요. 왼쪽에서 하나 이상 켜 주세요.</p>
              )}
            </div>
          </section>

          <section className={css.share} aria-labelledby={`${uid}-share`}>
            <h2 id={`${uid}-share`} className={css.tileHead}>가족·동료에게 보내기</h2>
            <div className={css.shareBody}>
              <QrCode value={url} size={132} label={`함께 카드 링크 QR 코드: ${url}`} />
              <div className={css.shareMain}>
                {/* 굵은 한 줄 + 회색 문단 대신: 할 일 한 줄 + 사실 칩 둘(결정 0020 덧붙임, 전문가 3차 채점) */}
                <div className={css.qrSay}>
                  <p className={css.qrText}>가까이 있으면 카메라로 찍어요</p>
                  <ul className={css.facts}>
                    <li>로그인 없이 열려요</li>
                    <li>검색에 안 나와요</li>
                  </ul>
                </div>
                <CopyField value={url} label="함께 카드 링크" display={{ dim: '함께 카드 /t/', strong: t.token }} />{/* 주소 앞부분(호스트)은 보이지 않는다: 개발·데모 주소가 화면마다 찍혔다(디자이너 3차 채점 8번). 복사는 전체 주소 */}
              </div>
            </div>
            <div className={css.shareActions}>
              {canShare && (
                <Button variant="secondary" size="md" icon={<ShareNetwork size={18} aria-hidden />} onClick={() => navigator.share({ title: togetherTitle(t.name), url }).catch(() => {})}>
                  메시지로 보내기
                </Button>
              )}
              <Link to={`/t/${t.token}`} className={css.open}>
                받는 화면 열어 보기 <ArrowRight size={18} weight="bold" aria-hidden />{/* 앱 안 이동은 →, 밖으로 나가는 것만 ↗(결정 0022) */}
              </Link>
            </div>
          </section>
        </motion.div>
      </div>
    </div>
  );
}
