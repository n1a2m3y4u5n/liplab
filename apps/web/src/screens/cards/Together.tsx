import { useId, useState } from 'react';
import { Link } from 'react-router';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowClockwise, ArrowSquareOut, Plus, ShareNetwork, Trash } from '@phosphor-icons/react';
import { Button } from '../../components/ui/Button';
import { CopyField } from '../../components/ui/CopyField';
import { PageHead } from '../../components/ui/PageHead';
import { QrCode } from '../../components/ui/QrCode';
import { Segmented } from '../../components/ui/Segmented';
import { EASE_OUT, enter, useCalm } from '../../components/ui/useCalm';
import { shareUrl, useTogether } from '../../components/cards/useTogether';
import { makeToken, togetherActions, type Side, type TogetherLine } from '../../state/cards';
import { useProfile } from '../../state/profile';
import css from './Together.module.css';

const dateKo = (iso: string) => new Date(iso).toLocaleDateString('ko-KR', { month: 'long', day: 'numeric' });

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

  // any edit freezes the generated lines into the user's own list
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
      <PageHead
        back={{ to: '/cards', label: '카드' }}
        title="나와 대화하는 법"
        lead="가족이나 동료에게 보내는 카드예요. 프로필을 보고 만들었고, 내 말로 고칠 수 있어요."
      />

      <div className={css.quick}>
        <CopyField value={url} label="함께 카드 링크" display={{ dim: `${window.location.host}/t/`, strong: t.token }} />
        <p>받는 사람은 로그인 없이 봐요. QR 코드와 미리 보기는 아래에 있어요.</p>
      </div>

      <div className={css.layout}>
        <motion.section className={css.editor} aria-labelledby={`${uid}-lines`} {...enter(0, calm)}>
          <div className={css.basics}>
            <div className={css.field}>
              <label htmlFor={`${uid}-name`} className={css.label}>부르는 이름</label>
              <input
                id={`${uid}-name`}
                className={`${css.input} sq`}
                defaultValue={t.name}
                maxLength={12}
                onBlur={(e) => togetherActions.set({ name: e.target.value.trim() })}
              />
            </div>
            <div className={css.field}>
              <span className={css.label} id={`${uid}-side`}>더 잘 들리는 쪽 <small>(선택)</small></span>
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

          <div className={css.linesHead}>
            <h2 id={`${uid}-lines`}>부탁하는 말 <span className="mono">{on.length}/{t.lines.length}</span></h2>
            {t.edited ? (
              <button type="button" className={css.reset} onClick={togetherActions.resetToProfile}>
                <ArrowClockwise size={16} weight="bold" aria-hidden /> 프로필에서 다시 만들기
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
                  <span className={`${css.num} mono`} aria-hidden>{String(i + 1).padStart(2, '0')}</span>
                  <div className={css.lineBody}>
                    <textarea
                      className={css.lineText}
                      value={l.text}
                      rows={1}
                      aria-label={`${i + 1}번 부탁하는 말`}
                      onChange={(e) => update(l.id, { text: e.target.value })}
                    />
                    <small className={css.source}>{l.auto ? `프로필 · ${l.source}` : l.source}</small>
                  </div>
                  <div className={css.lineCtl}>
                    {!l.auto && (
                      <button type="button" className={css.iconBtn} onClick={() => write((ls) => ls.filter((x) => x.id !== l.id))} aria-label={`지우기: ${l.text}`}>
                        <Trash size={18} aria-hidden />
                      </button>
                    )}
                    <button
                      type="button"
                      role="switch"
                      aria-checked={l.on}
                      aria-label={`카드에 넣기: ${l.text}`}
                      className={css.mini}
                      onClick={() => update(l.id, { on: !l.on })}
                    >
                      <span />
                    </button>
                  </div>
                </motion.li>
              ))}
            </AnimatePresence>
          </ol>

          <form className={css.add} onSubmit={(e) => { e.preventDefault(); add(); }}>
            <label htmlFor={`${uid}-add`} className="visually-hidden">부탁하는 말 더하기</label>
            <input
              id={`${uid}-add`}
              className={`${css.input} sq`}
              value={draft}
              maxLength={60}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="예: 어깨를 두드려 불러 주세요"
            />
            <Button type="submit" variant="secondary" size="md" icon={<Plus size={18} weight="bold" aria-hidden />} disabled={!draft.trim()}>더하기</Button>
          </form>
        </motion.section>

        <motion.aside className={css.share} aria-label="보내기" {...enter(1, calm)}>
          <h2 className={css.shareTitle}>받는 사람이 보는 화면</h2>
          <div className={`${css.mini2} sq`} aria-hidden>
            <p className={css.miniFrom}>{t.name} 님이 보낸 카드</p>
            <p className={css.miniTitle}>{t.name} 님과 대화하는 법</p>
            <ol>
              {on.slice(0, 4).map((l, i) => <li key={l.id}><span className="mono">{String(i + 1).padStart(2, '0')}</span>{l.text}</li>)}
              {on.length > 4 && <li className={css.more}><span className="mono">··</span>{on.length - 4}개 더</li>}
            </ol>
          </div>

          <div className={css.asideCopy}>
            <CopyField value={url} label="함께 카드 링크" display={{ dim: `${window.location.host}/t/`, strong: t.token }} />
          </div>

          <div className={css.qrRow}>
            <QrCode value={url} size={148} label={`함께 카드 링크 QR 코드: ${url}`} />
            <p>
              <b>가까이 있으면</b>
              휴대폰 카메라로 찍으면 열려요. 로그인은 필요 없고, 검색에는 나오지 않아요.
            </p>
          </div>

          <div className={css.shareActions}>
            {canShare && (
              <Button variant="primary" size="md" icon={<ShareNetwork size={18} aria-hidden />} onClick={() => navigator.share({ title: `${t.name} 님과 대화하는 법`, url }).catch(() => {})}>
                메시지로 보내기
              </Button>
            )}
            <Link to={`/t/${t.token}`} className={css.open}>
              받는 화면 열어 보기 <ArrowSquareOut size={16} aria-hidden />
            </Link>
          </div>

          <div className={css.renew}>
            <p className={css.meta}><span className="num">{dateKo(t.tokenAt)}</span>에 만든 링크</p>
            {!renewAsk ? (
              <button type="button" className={css.reset} onClick={() => setRenewAsk(true)}>새 링크로 바꾸기</button>
            ) : (
              <div className={`${css.confirm} sq`} role="group" aria-label="새 링크 확인">
                <p>새 링크를 만들면 예전 링크는 더 열리지 않아요.</p>
                <div>
                  <Button variant="ink" size="md" onClick={() => { togetherActions.newToken(); setRenewAsk(false); }}>새 링크 만들기</Button>
                  <Button variant="quiet" size="md" onClick={() => setRenewAsk(false)}>그대로 두기</Button>
                </div>
              </div>
            )}
          </div>
        </motion.aside>
      </div>
    </div>
  );
}
