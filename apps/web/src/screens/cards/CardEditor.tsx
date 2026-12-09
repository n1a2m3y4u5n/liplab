import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { ArrowsClockwise, Trash } from '@phosphor-icons/react';
import { Button } from '../../components/ui/Button';
import { ChoiceList } from '../../components/ui/ChoiceList';
import { Confirm } from '../../components/ui/Confirm';
import { PageHead } from '../../components/ui/PageHead';
import { Toggle } from '../../components/ui/Toggle';
import { SITUATION_ICON } from '../../components/cards/meta';
import { useFit } from '../../components/cards/useFit';
import { useCalm } from '../../components/ui/useCalm';
import { cardActions, SITUATION_LABEL, SITUATIONS, useCards, type Situation } from '../../state/cards';
import css from './CardEditor.module.css';

/** 390×844 휴대폰에서 크게 보여 주기 무대의 크기(위아래 줄을 뺀 것). 미리 보기는 이 무대를 그대로 줄인 것이다. */
const PHONE = { w: 358, h: 640 };
const MAX_TEXT = 60;
const MAX_NOTE = 40;
const STARTERS = ['필담으로 이야기해도 될까요?', '저는 보청기를 끼고 있어요', '방금 하신 말을 한 단어만 적어 주세요'];

function Preview({ text, note, flipped }: { text: string; note: string; flipped: boolean }) {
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
                <p className={css.ptext} data-empty={empty || undefined}>{empty ? '적은 말이 여기에 가장 크게 보여요' : text}</p>
                {note.trim() && <p className={css.pnote}>{note}</p>}
              </div>
            </div>
          </div>
        </div>
      </div>
      {/* 판단은 문장 한 줄, 그림은 바늘 하나. 글자 크기 숫자(px)는 보이지 않는다(결정 0017-5) */}
      <figcaption className={css.gauge}>
        <span className={css.gaugeHead}>
          {size === null || empty ? '말을 적으면 휴대폰에서 보일 크기를 알려 줘요.' : size >= 56 ? '팔 길이 밖에서도 읽기 쉬운 크기예요.' : size >= 36 ? '가까이에서 읽기 좋은 크기예요.' : '말을 조금 줄이면 더 크게 보여요.'}
        </span>
        <span className={css.ruler} aria-hidden>
          {Array.from({ length: 13 }, (_, i) => 24 + i * 8).map((v) => <i key={v} data-major={v % 32 === 0 || undefined} />)}
          {size !== null && !empty && <b className={css.needle} style={{ left: `${Math.min(100, Math.max(0, ((size - 24) / 96) * 100))}%` }} />}
        </span>
        <span className={css.gaugeNote} aria-hidden><span>작게</span><span>크게</span></span>
      </figcaption>
    </figure>
  );
}

/**
 * 카드 만들기·고치기 (결정 0020). 휴대폰 한 줄, PC 두 칸(1.2fr / 1fr): 왼쪽 = 보여 줄 말(옅은 보라 큰 면, 큰 글),
 * 덧붙이는 말, 상황, 맨 위에 고정, 저장. 오른쪽 = 하늘 면에 휴대폰에서 보일 모습과 글자 크기 판단 한 줄.
 * 제목 아래 회색 설명은 두지 않는다(짧을수록 크게 보인다는 것은 오른쪽 판단 줄이 말한다).
 */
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
        <PageHead back={{ to: '/cards/all', label: '모든 카드' }} title="이 카드를 찾지 못했어요" />
        <p className={css.missing}>지웠거나 다른 기기에서 만든 카드일 수 있어요.</p>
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
    const saved = cardActions.save({ id: existing?.id, text: t, note: note.trim() || null, situation, pinned });
    nav('/cards/all', { state: { saved }, viewTransition: true });
  };

  return (
    <div className={css.page}>
      <PageHead
        back={isNew ? { to: '/cards', label: '대화' } : { to: '/cards/all', label: '모든 카드' }}
        title={isNew ? '새 카드 만들기' : '카드 고치기'}
      />

      <form className={css.grid} onSubmit={(e) => { e.preventDefault(); save(); }} noValidate>
        <div className={css.form}>
          {/* 보여 줄 말: 옅은 보라 큰 면, 적는 말이 곧 크게 보인다(대화의 보여 줄 말 판과 같은 짜임) */}
          <div className={css.say} data-invalid={!!error || undefined}>
            <label htmlFor={`${uid}-text`} className={css.sayHead}>
              <span>보여 줄 말</span>
              <span className={`${css.counter} num`} data-near={text.length > MAX_TEXT - 10 || undefined}>{text.length}/{MAX_TEXT}</span>
            </label>
            <textarea
              id={`${uid}-text`}
              ref={textRef}
              className={css.textarea}
              value={text}
              maxLength={MAX_TEXT}
              rows={2}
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
            {text.trim() ? (
              <Preview text={text} note={note} flipped={false} />
            ) : (
              <p className={css.previewEmpty}>적은 말이 여기에 가장 크게 보여요</p>
            )}
          </div>

          <div className={css.field}>
            <label htmlFor={`${uid}-note`} className={css.label}>
              <span>덧붙이는 말 <span className={css.opt}>(선택)</span></span>
              <span className={`${css.counter} num`}>{note.length}/{MAX_NOTE}</span>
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

          <ChoiceList<Situation>
            name={`${uid}-sit`}
            legend="상황"
            showLegend
            layout="grid"
            columns={3}
            look="lines"
            value={situation}
            onChange={setSituation}
            choices={SITUATIONS.map((s) => {
              const Icon = SITUATION_ICON[s.key];
              return { value: s.key, label: s.label, art: <Icon size={22} /> };
            })}
          />

          <div className={css.pinRow}>
            <Toggle checked={pinned} onChange={setPinned} label="맨 위에 고정" />
          </div>

          <div className={css.actions}>
            <Button type="submit" variant="primary">{isNew ? '카드 저장하기' : '고친 내용 저장하기'}</Button>
            <Link to={isNew ? '/cards' : '/cards/all'} className={css.cancel}>저장하지 않고 나가기</Link>
          </div>

          {!isNew && existing && (
            <div className={css.danger}>
              {!confirmDelete ? (
                <button type="button" className={css.deleteBtn} onClick={() => setConfirmDelete(true)}>
                  <Trash size={20} aria-hidden /> 이 카드 지우기
                </button>
              ) : (
                <Confirm
                  label="카드 지우기 확인"
                  confirmLabel="지우기"
                  onConfirm={() => { cardActions.remove(existing.id); nav('/cards/all', { replace: true }); }}
                  onCancel={() => setConfirmDelete(false)}
                >
                  <p><b>‘{existing.text}’</b> 카드를 지울까요?{existing.custom ? ' 지우면 되돌릴 수 없어요.' : ' 기본 카드는 고치기 모드에서 다시 받을 수 있어요.'}</p>
                </Confirm>
              )}
            </div>
          )}
        </div>

        {/* PC: 하늘 면에 휴대폰에서 보일 모습 그대로, 상대 쪽으로 돌려 볼 수 있다 */}
        <aside className={css.side} aria-labelledby={`${uid}-pv`}>
          <div className={css.sideHead}>
            <h2 id={`${uid}-pv`}>보여 줄 때 모습</h2>
            <button type="button" className={css.flipBtn} onClick={() => setFlipped((f) => !f)} aria-pressed={flipped}>
              <ArrowsClockwise size={18} weight="bold" aria-hidden />
              {flipped ? '내 쪽으로 돌리기' : '상대 쪽으로 돌려 보기'}
            </button>
          </div>
          <Preview text={text} note={note} flipped={flipped} />
        </aside>
      </form>
    </div>
  );
}
