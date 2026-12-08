import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { ArrowsClockwise, Check, PushPin, Trash } from '@phosphor-icons/react';
import { Button } from '../../components/ui/Button';
import { PageHead } from '../../components/ui/PageHead';
import { Toggle } from '../../components/ui/Toggle';
import { Doka } from '../../components/Doka';
import { SITUATION_ICON, ToneMark } from '../../components/cards/meta';
import { useFit } from '../../components/cards/useFit';
import { useCalm } from '../../components/ui/useCalm';
import { cardActions, SITUATION_LABEL, SITUATIONS, TONES, useCards, type Situation, type Tone } from '../../state/cards';
import css from './CardEditor.module.css';

/** Show mode's stage on a 390×844 phone (viewport minus top/bottom bars). The preview is this stage, scaled. */
const PHONE = { w: 358, h: 640 };
const MAX_TEXT = 60;
const MAX_NOTE = 40;
const STARTERS = ['필담으로 이야기해도 될까요?', '저는 보청기를 끼고 있어요', '방금 하신 말을 한 단어만 적어 주세요'];

function Preview({ text, note, tone, situation, flipped }: { text: string; note: string; tone: Tone; situation: Situation; flipped: boolean }) {
  const outer = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const fit = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.5);
  const calm = useCalm();
  useLayoutEffect(() => {
    const el = outer.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setScale(el.clientWidth / PHONE.w));
    ro.observe(el);
    setScale(el.clientWidth / PHONE.w);
    return () => ro.disconnect();
  }, []);
  const empty = !text.trim();
  const size = useFit(box, fit, `${text}|${note}`, { min: 20, max: 240 });
  return (
    <figure className={css.preview}>
      <div className={`${css.frame} sq`} ref={outer} style={{ height: PHONE.h * scale }}>
        <div
          className={css.phone}
          style={{ width: PHONE.w, height: PHONE.h, transform: `scale(${scale})` }}
        >
          <div className={css.prot} style={{ transform: `rotate(${flipped ? 180 : 0}deg)`, transition: calm ? 'none' : undefined }}>
            <div className={css.pbox} ref={box}>
              <div className={css.pfit} ref={fit}>
                <span className={css.pmeta}><ToneMark tone={tone} size="lg" />{SITUATION_LABEL[situation]}</span>
                <p className={css.ptext} data-empty={empty || undefined}>{empty ? '적은 말이 여기에 가장 크게 보여요' : text}</p>
                {note.trim() && <p className={css.pnote}>{note}</p>}
              </div>
            </div>
          </div>
        </div>
      </div>
      <figcaption className={css.gauge}>
        <span className={css.gaugeHead}>
          휴대폰에서 글자 크기 <b className="mono">{empty || size === null ? '–' : `${size}px`}</b>
        </span>
        <span className={css.ruler} aria-hidden>
          {Array.from({ length: 13 }, (_, i) => 24 + i * 8).map((v) => <i key={v} data-major={v % 32 === 0 || undefined} />)}
          {size !== null && !empty && <b className={css.needle} style={{ left: `${Math.min(100, Math.max(0, ((size - 24) / 96) * 100))}%` }} />}
        </span>
        <span className={css.gaugeNote}>
          {size === null || empty ? '말을 적으면 크기를 재 드려요.' : size >= 56 ? '팔 길이 밖에서도 읽기 쉬운 크기예요.' : size >= 36 ? '가까이에서 읽기 좋은 크기예요.' : '말을 조금 줄이면 더 크게 보여요.'}
        </span>
      </figcaption>
    </figure>
  );
}

export function CardEditor() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const nav = useNavigate();
  const existing = useCards((s) => (id ? s.cards.find((c) => c.id === id) : undefined));
  const isNew = !id;
  const qSituation = params.get('situation') as Situation | null;
  const [text, setText] = useState(existing?.text ?? params.get('text') ?? '');
  const [note, setNote] = useState(existing?.note ?? '');
  const [situation, setSituation] = useState<Situation>(existing?.situation ?? (qSituation && qSituation in SITUATION_LABEL ? qSituation : 'general'));
  const [tone, setTone] = useState<Tone>(existing?.tone ?? 'ink');
  const [pinned, setPinned] = useState(existing?.pinned ?? false);
  const [flipped, setFlipped] = useState(false);
  const [error, setError] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const textRef = useRef<HTMLTextAreaElement>(null);
  const uid = useId();

  useEffect(() => { if (isNew) textRef.current?.focus(); }, [isNew]);

  if (id && !existing) {
    return (
      <div className={css.page}>
        <PageHead back={{ to: '/cards', label: '카드' }} title="이 카드를 찾지 못했어요" lead="지웠거나 다른 기기에서 만든 카드일 수 있어요." />
        <Doka state="retry" size={88} />
      </div>
    );
  }

  const save = () => {
    const t = text.trim();
    if (!t) {
      setError('카드에 보여 줄 말을 적어 주세요.');
      textRef.current?.focus();
      return;
    }
    const saved = cardActions.save({ id: existing?.id, text: t, note: note.trim() || null, situation, tone, pinned });
    nav('/cards', { state: { saved }, viewTransition: true });
  };

  return (
    <div className={css.page}>
      <PageHead
        back={{ to: '/cards', label: '카드' }}
        title={isNew ? '새 카드 만들기' : '카드 고치기'}
        lead={isNew ? '내 상황에 맞는 말을 적어요. 짧을수록 더 크게 보여요.' : existing?.custom ? '내가 만든 카드예요.' : '기본 카드도 내 말투로 고칠 수 있어요.'}
      />

      <form className={css.layout} onSubmit={(e) => { e.preventDefault(); save(); }} noValidate>
        <div className={css.form}>
          <div className={css.field}>
            <label htmlFor={`${uid}-text`} className={css.label}>
              보여 줄 말 <span className={`${css.counter} mono`} data-near={text.length > MAX_TEXT - 10 || undefined}>{text.length}/{MAX_TEXT}</span>
            </label>
            <textarea
              id={`${uid}-text`}
              ref={textRef}
              className={`${css.textarea} sq`}
              value={text}
              maxLength={MAX_TEXT}
              rows={3}
              onChange={(e) => { setText(e.target.value); setError(''); }}
              placeholder="예: 천천히 한 번 더 말씀해 주세요"
              aria-invalid={!!error || undefined}
              aria-describedby={error ? `${uid}-err` : undefined}
            />
            {error && <p id={`${uid}-err`} className={css.error}>{error}</p>}
            {isNew && !text && (
              <div className={css.starters} aria-label="이런 말로 시작해 보세요">
                {STARTERS.map((s) => (
                  <button key={s} type="button" className={`${css.starter} sq`} onClick={() => setText(s)}>{s}</button>
                ))}
              </div>
            )}
          </div>

          <div className={css.previewPhone}>
            <Preview text={text} note={note} tone={tone} situation={situation} flipped={flipped} />
          </div>

          <div className={css.field}>
            <label htmlFor={`${uid}-note`} className={css.label}>
              덧붙이는 말 <small>(선택)</small> <span className={`${css.counter} mono`}>{note.length}/{MAX_NOTE}</span>
            </label>
            <input
              id={`${uid}-note`}
              className={`${css.input} sq`}
              value={note}
              maxLength={MAX_NOTE}
              onChange={(e) => setNote(e.target.value)}
              placeholder="예: 잘 듣지 못해서 그래요"
            />
          </div>

          <fieldset className={css.set}>
            <legend className={css.label}>상황</legend>
            <div className={css.situations}>
              {SITUATIONS.map((s) => {
                const Icon = SITUATION_ICON[s.key];
                return (
                  <label key={s.key} className={`${css.sit} sq`} data-on={situation === s.key || undefined}>
                    <input type="radio" name={`${uid}-sit`} value={s.key} checked={situation === s.key} onChange={() => setSituation(s.key)} className="visually-hidden" />
                    <Icon size={20} aria-hidden />
                    {s.label}
                  </label>
                );
              })}
            </div>
          </fieldset>

          <fieldset className={css.set}>
            <legend className={css.label}>색 띠 <small>목록에서 빨리 찾는 표시예요</small></legend>
            <div className={css.tones}>
              {TONES.map((t) => (
                <label key={t.key} className={`${css.tone} sq`} data-on={tone === t.key || undefined}>
                  <input type="radio" name={`${uid}-tone`} value={t.key} checked={tone === t.key} onChange={() => setTone(t.key)} className="visually-hidden" />
                  <ToneMark tone={t.key} size="lg" />
                  <span>{t.label}</span>
                  {tone === t.key && <Check size={16} weight="bold" aria-hidden className={css.toneCheck} />}
                </label>
              ))}
            </div>
          </fieldset>

          <div className={`${css.pinRow} sq`}>
            <Toggle checked={pinned} onChange={setPinned} icon={<PushPin size={20} weight={pinned ? 'fill' : 'regular'} />} label="맨 위에 고정" hint="카드 탭을 열면 가장 먼저 보여요" />
          </div>

          <div className={css.actions}>
            <Button type="submit" variant="primary">{isNew ? '카드 저장하기' : '고친 내용 저장하기'}</Button>
            <Link to="/cards" className={css.cancel}>저장하지 않고 나가기</Link>
          </div>

          {!isNew && existing && (
            <div className={css.danger}>
              {!confirmDelete ? (
                <button type="button" className={css.deleteBtn} onClick={() => setConfirmDelete(true)}>
                  <Trash size={18} aria-hidden /> 이 카드 지우기
                </button>
              ) : (
                <div className={`${css.confirm} sq`} role="group" aria-label="카드 지우기 확인">
                  <p><b>‘{existing.text}’</b> 카드를 지울까요?{existing.custom ? ' 지우면 되돌릴 수 없어요.' : ' 기본 카드는 목록 아래에서 다시 받을 수 있어요.'}</p>
                  <div className={css.confirmRow}>
                    <Button variant="ink" size="md" onClick={() => { cardActions.remove(existing.id); nav('/cards', { replace: true }); }}>지우기</Button>
                    <Button variant="quiet" size="md" onClick={() => setConfirmDelete(false)} autoFocus>그대로 두기</Button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        <aside className={css.side} aria-label="미리 보기">
          <div className={css.sideHead}>
            <h2>보여 줄 때 모습</h2>
            <button type="button" className={css.flipBtn} aria-pressed={flipped} onClick={() => setFlipped((f) => !f)}>
              <ArrowsClockwise size={18} weight="bold" aria-hidden />
              {flipped ? '내 쪽으로' : '상대 쪽으로'}
            </button>
          </div>
          <Preview text={text} note={note} tone={tone} situation={situation} flipped={flipped} />
        </aside>
      </form>
    </div>
  );
}
