import { useId, useState } from 'react';
import { AnimatePresence, m as motion } from 'motion/react';
import { ArrowClockwise, ArrowRight, Check, PencilSimple, Plus, ShareNetwork, Trash } from '@phosphor-icons/react';
import { Badge } from '../../components/ui/Badge';
import { Button, ButtonLink } from '../../components/ui/Button';
import { Confirm } from '../../components/ui/Confirm';
import { CopyField } from '../../components/ui/CopyField';
import { Panel } from '../../components/ui/Panel';
import { QrCode } from '../../components/ui/QrCode';
import { Segmented } from '../../components/ui/Segmented';
import { SheetHead } from '../../components/ui/SheetHead';
import { Switch } from '../../components/ui/Toggle';
import { EASE_OUT, useCalm } from '../../components/ui/useCalm';
import { shareUrl, togetherTitle, useTogether } from '../../components/cards/useTogether';
import { makeToken, togetherActions, type Side, type TogetherLine } from '../../state/cards';
import { useProfile } from '../../state/profile';
import css from './Together.module.css';

const dateKo = (iso: string) => new Date(iso).toLocaleDateString('ko-KR', { month: 'long', day: 'numeric' });

/**
 * 나와 대화하는 법 (v6 Framed Sheet, 결정 0024):
 * PC 7:5 닫힌 그리드 — 왼쪽 기본 정보·부탁하는 말 목록·링크 바꾸기 패널,
 * 오른쪽 받는 사람이 보는 화면 미리 보기·QR/링크 보내기 패널.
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
      <SheetHead
        back={{ to: '/cards', label: '대화' }}
        title="나와 대화하는 법"
        summary="가족이나 동료에게 미리 보여 줄 부탁 카드를 만들고 링크로 보내요."
      />

      <div className={css.grid}>
        <div className={css.col}>
          <Panel title="기본 정보" titleId={`${uid}-basics`}>
            <div className={css.basics}>
              <div className={css.field}>
                <label htmlFor={`${uid}-name`} className={css.label}>부르는 이름</label>
                <input
                  id={`${uid}-name`}
                  className={css.input}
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
          </Panel>

          <Panel
            title={<>부탁하는 말 <span className={`${css.headCount} num`}>{on.length}/{t.lines.length}</span></>}
            titleId={`${uid}-lines`}
            meta={!t.edited ? (onboarded ? '프로필에 맞춰 바뀌어요' : '기본 문장이에요') : undefined}
            action={
              t.edited ? (
                <button type="button" className={css.textBtn} onClick={togetherActions.resetToProfile}>
                  <ArrowClockwise size={16} weight="bold" aria-hidden /> 프로필에서 다시 만들기
                </button>
              ) : undefined
            }
            flush
          >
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
                    <label className={css.lineEdit}>
                      <textarea
                        className={css.lineText}
                        value={l.text}
                        rows={1}
                        aria-label={`${i + 1}번 부탁하는 말`}
                        onChange={(e) => update(l.id, { text: e.target.value })}
                      />
                      <PencilSimple size={16} weight="bold" aria-hidden className={css.pen} />
                    </label>
                    <div className={css.lineCtl}>
                      {l.auto && l.source !== '기본' && (
                        <Badge tone={l.on ? 'accent' : 'neutral'} className={css.tag}>
                          프로필<span className="visually-hidden">의 ‘{l.source}’에서 만들었어요</span>
                        </Badge>
                      )}
                      {!l.auto && (
                        <button type="button" className={css.iconBtn} onClick={() => write((ls) => ls.filter((x) => x.id !== l.id))} aria-label={`지우기: ${l.text}`}>
                          <Trash size={18} aria-hidden />
                        </button>
                      )}
                      <Switch checked={l.on} label={`카드에 넣기: ${l.text}`} onChange={(next) => update(l.id, { on: next })} />
                    </div>
                  </motion.li>
                ))}
              </AnimatePresence>
            </ol>

            <form className={css.add} onSubmit={(e) => { e.preventDefault(); add(); }}>
              <label htmlFor={`${uid}-add`} className={css.label}>부탁하는 말 더하기</label>
              <div className={css.addRow}>
                <input
                  id={`${uid}-add`}
                  className={css.input}
                  value={draft}
                  maxLength={60}
                  onChange={(e) => setDraft(e.target.value)}
                  placeholder="예: 어깨를 두드려 주세요"
                />
                <Button type="submit" variant="secondary" size="lg" icon={<Plus size={18} weight="bold" aria-hidden />} disabled={!draft.trim()}>더하기</Button>
              </div>
            </form>
          </Panel>

          <Panel className={css.renew}>
            <div className={css.renewRow}>
              <p><span className="num">{dateKo(t.tokenAt)}</span>에 만든 링크</p>
              {!renewAsk && (
                <button type="button" className={css.textBtn} onClick={() => setRenewAsk(true)}>새 링크로 바꾸기</button>
              )}
            </div>
            {renewAsk && (
              <div className={css.renewConfirm}>
                <Confirm
                  label="새 링크 확인"
                  confirmLabel="새 링크 만들기"
                  onConfirm={() => { togetherActions.newToken(); setRenewAsk(false); }}
                  onCancel={() => setRenewAsk(false)}
                >
                  <p>새 링크를 만들면 <b>예전 링크는 더 열리지 않아요.</b></p>
                </Confirm>
              </div>
            )}
          </Panel>
        </div>

        <div className={css.col}>
          <Panel tone="raised" title="받는 사람이 보는 화면" titleId={`${uid}-preview`}>
            <div className={css.screen} aria-hidden>
              <p className={css.from}>{t.name ? `${t.name} 님이 보낸 카드예요` : '대화를 부탁하는 카드예요'}</p>
              <p className={css.screenTitle}>{togetherTitle(t.name)}</p>
              {on.length ? (
                <ol>
                  {on.map((l) => (
                    <li key={l.id}>
                      <span className={css.tick}><Check size={14} weight="bold" /></span>
                      <span>{l.text}</span>
                    </li>
                  ))}
                </ol>
              ) : (
                <p className={css.none}>켜 둔 부탁이 없어요. 왼쪽에서 하나 이상 켜 주세요.</p>
              )}
            </div>
          </Panel>

          <Panel title="가족·동료에게 보내기" titleId={`${uid}-share`}>
            <div className={css.share}>
              <div className={css.shareBody}>
                <QrCode value={url} size={128} label={`함께 카드 링크 QR 코드: ${url}`} />
                <div className={css.shareMain}>
                  <div className={css.qrSay}>
                    <p className={css.qrText}>가까이 있으면 카메라로 찍어요</p>
                    <ul className={css.facts}>
                      <li><Badge tone="neutral">로그인 없이 열려요</Badge></li>
                      <li><Badge tone="neutral">검색에 안 나와요</Badge></li>
                    </ul>
                  </div>
                  <CopyField value={url} label="함께 카드 링크" display={{ dim: '함께 카드 /t/', strong: t.token }} />
                </div>
              </div>
              <div className={css.shareActions}>
                <ButtonLink
                  to={`/t/${t.token}`}
                  variant="secondary"
                  size="md"
                  iconEnd={<ArrowRight size={18} weight="bold" aria-hidden />}
                >
                  받는 화면 열어 보기
                </ButtonLink>
                {canShare && (
                  <Button
                    variant="secondary"
                    size="md"
                    icon={<ShareNetwork size={18} aria-hidden />}
                    onClick={() => navigator.share({ title: togetherTitle(t.name), url }).catch(() => {})}
                  >
                    메시지로 보내기
                  </Button>
                )}
              </div>
            </div>
          </Panel>
        </div>
      </div>
    </div>
  );
}
