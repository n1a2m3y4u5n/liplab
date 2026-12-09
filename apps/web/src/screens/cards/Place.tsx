import { useEffect, useId, useRef, useState, type CSSProperties, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router';
import { ArrowRight, CaretDown, Check, CornersOut, Plus } from '@phosphor-icons/react';
import { Chips } from '../../components/cards/Chips';
import { Badge } from '../../components/ui/Badge';
import { Button, ButtonLink } from '../../components/ui/Button';
import { EffortScale } from '../../components/ui/EffortScale';
import { Panel } from '../../components/ui/Panel';
import { SheetHead } from '../../components/ui/SheetHead';
import { fmtIso } from '../../lib/dates';
import { OTHER, PLACES, matchPlace, placeById, type Place as PlaceT, type PlaceId } from '../../place/places';
import { addNote } from '../../state/notes';
import { useCards } from '../../state/cards';
import { packFor } from './prep';
import css from './Place.module.css';

/** places where the seat decides how much you hear: the seat tool is one tap away from these */
const SEATED: PlaceId[] = ['restaurant', 'meeting', 'home', 'hall'];

const same = (a: string, b: string) => a.replace(/[.\s]+$/, '').trim() === b.replace(/[.\s]+$/, '').trim();

/**
 * 장소 준비 (v6 Framed Sheet, 결정 0024):
 * PC 7:5 닫힌 그리드 — 왼쪽 보여 줄 말 패널·가기 전에 할 일·다른 곳,
 * 오른쪽 들을 말 입모양·이어지는 도구 카드·다녀와서 힘듦 기록 패널.
 */
export function Place() {
  const [params] = useSearchParams();
  const typed = (params.get('to') ?? '').replace(/\s+/g, ' ').trim().slice(0, 20);
  const near = typed ? matchPlace(typed) : null;
  const place = typed ? (near ?? OTHER) : placeById(params.get('at'));
  const title = typed || place.label;
  const pack = packFor(place.id);
  const basis = typed && near && near.label !== typed ? near.label : null;

  return (
    <div className={css.page}>
      <SheetHead
        back={{ to: '/cards', label: '대화' }}
        title={title}
        summary={basis ? `‘${basis}’ 준비를 바탕으로 정리했어요.` : `${title}에 가기 전에 챙길 말과 준비를 모아 두었어요.`}
      />

      <div className={css.grid} key={`${place.id}-${title}`}>
        <div className={css.col}>
          <Panel tone="raised" title={`${title}에서 보여 줄 말`} titleId="pl-ask">
            <Ask place={place} />
          </Panel>

          <Panel title="가기 전에 할 일" titleId="pl-todo" flush>
            <ol className={css.tips}>
              {place.tips.map((t, i) => (
                <li key={t.head}>
                  <details className={css.tip}>
                    <summary>
                      <span className={`${css.tick} num`} aria-hidden>{i + 1}</span>
                      <b>{t.head}</b>
                      <CaretDown size={18} weight="bold" aria-hidden className={css.caret} />
                    </summary>
                    <p>{t.why}</p>
                  </details>
                </li>
              ))}
            </ol>
          </Panel>

          <Panel title="다른 곳" titleId="pl-other" className={css.otherNav}>
            <nav aria-label="다른 곳 목록">
              <ul className={css.others}>
                {PLACES.filter((p) => typed || p.id !== place.id).map((p) => (
                  <li key={p.id}>
                    <Link to={`/cards/place?at=${p.id}`} className={css.other} replace>{p.label}</Link>
                  </li>
                ))}
              </ul>
            </nav>
          </Panel>
        </div>

        <div className={css.col}>
          <Panel title="들을 말, 입모양으로 미리" titleId="pl-hear" flush>
            <ul className={css.hearRows}>
              {place.hear.map((w) => (
                <li key={w}>
                  <Link to={`/practice/lips/say?text=${encodeURIComponent(w)}`} className={css.hearRow} viewTransition>
                    <span>“{w}”</span>
                    <span className="visually-hidden"> 입모양 보기</span>
                    <ArrowRight size={18} weight="bold" aria-hidden className={css.hearGo} />
                  </Link>
                </li>
              ))}
            </ul>
          </Panel>

          {pack && (
            <Link to={`/practice/situations/${pack.id}`} className={css.tool} viewTransition>
              <span className={css.figs} aria-hidden>
                <span><b className="num">{pack.phrases.length}</b>문장</span>
                <span><b className="num">{pack.scenarios.length}</b>장면</span>
              </span>
              <span className={css.toolName}>
                {place.label}에서 듣게 될 말 연습
                <ArrowRight size={18} weight="bold" aria-hidden />
              </span>
              <span className="visually-hidden">: 듣기 {pack.phrases.length}문장과 되묻기 {pack.scenarios.length}장면</span>
            </Link>
          )}

          {SEATED.includes(place.id) && (
            <Link to="/cards/seat" className={css.tool} viewTransition>
              <span className={css.seats} aria-hidden>
                <span><i style={{ '--h': 0.78 } as CSSProperties} /><small>문 옆</small></span>
                <span data-best><i style={{ '--h': 0.38 } as CSSProperties} /><small>안쪽</small></span>
                <span><i style={{ '--h': 0.6 } as CSSProperties} /><small>창가</small></span>
              </span>
              <span className={css.toolName}>
                자리 고르기
                <ArrowRight size={18} weight="bold" aria-hidden />
              </span>
              <span className="visually-hidden">: 앉을 자리마다 소음을 재서 더 조용한 곳을 찾아요</span>
            </Link>
          )}

          <Panel tone="raised" title="다녀와서, 얼마나 힘들었나요?" titleId="pl-after">
            <After place={place} title={title} />
          </Panel>
        </div>
      </div>
    </div>
  );
}

/** The one request worth carrying there: shown big right away, or kept as a card. A card that already exists opens. */
function Ask({ place }: { place: PlaceT }) {
  const mine = useCards((s) => s.cards.find((c) => same(c.text, place.ask.text)));
  return (
    <div className={css.askBody}>
      <p className={css.askText}>“{place.ask.text}”</p>
      <div className={css.askActions}>
        <ButtonLink
          to={mine ? `/cards/show/${mine.id}?deck=${mine.situation}` : `/cards/show?text=${encodeURIComponent(place.ask.text)}`}
          variant="primary"
          size="lg"
          icon={<CornersOut size={18} weight="bold" aria-hidden />}
        >
          크게 보여 주기
        </ButtonLink>
        {mine ? (
          <Badge tone="positive" className={css.askMine}>
            <Check size={16} weight="bold" aria-hidden />내 카드에 있어요
          </Badge>
        ) : (
          <ButtonLink
            to={`/cards/new?situation=${place.ask.situation}&text=${encodeURIComponent(place.ask.text)}`}
            variant="secondary"
            size="lg"
            icon={<Plus size={18} weight="bold" aria-hidden />}
          >
            카드로 남기기
          </ButtonLink>
        )}
      </div>
    </div>
  );
}

/**
 * 다녀와서: 힘듦 척도(EffortScale, 1~5와 양 끝 '편해요'·'힘들어요')가 먼저 보이고,
 * 하나를 고르면 도움이 된 것·메모·남기기가 펼쳐진다.
 */
function After({ place, title }: { place: PlaceT; title: string }) {
  const uid = useId();
  const [level, setLevel] = useState<number | null>(null);
  const [helped, setHelped] = useState<string[]>([]);
  const [body, setBody] = useState('');
  const [saved, setSaved] = useState(false);
  const open = level !== null || helped.length > 0 || body.length > 0;
  const box = useRef<HTMLDivElement>(null);
  const moved = useRef(false);

  useEffect(() => {
    if (!moved.current) return;
    moved.current = false;
    const to = saved ? box.current?.querySelector<HTMLElement>('[data-focus]') : box.current?.querySelector<HTMLElement>('[role="radio"][tabindex="0"]');
    to?.focus();
  }, [saved]);

  const save = (e: FormEvent) => {
    e.preventDefault();
    addNote({ kind: 'situation', date: fmtIso(new Date()), title, level: level ?? undefined, helped: helped.length ? helped : undefined, body: body.trim() || undefined });
    moved.current = true;
    setSaved(true);
    setLevel(null); setHelped([]); setBody('');
  };

  return (
    <div ref={box}>
      {saved ? (
        <div className={css.saved} role="status">
          <p className={css.savedLine} tabIndex={-1} data-focus>내 귀 노트에 남겼어요.</p>
          <span className="visually-hidden">다음에 {title}에 갈 때 무엇이 도움이 됐는지 볼 수 있어요.</span>
          <div className={css.controls}>
            <ButtonLink to="/records/notes" variant="secondary" size="md">노트 보기</ButtonLink>
            <Button variant="quiet" size="md" onClick={() => { moved.current = true; setSaved(false); }}>하나 더 적기</Button>
          </div>
        </div>
      ) : (
        <form className={css.afterForm} onSubmit={save}>
          <EffortScale value={level} onChange={setLevel} labelledBy="pl-after" />
          {open && (
            <>
              <div className={css.helpPick}>
                <Chips
                  name={`${uid}-help`}
                  legend="도움이 된 것"
                  showLegend
                  multiple
                  options={place.helps.map((h) => ({ value: h, label: h }))}
                  value={helped}
                  onChange={(h) => setHelped(helped.includes(h) ? helped.filter((x) => x !== h) : [...helped, h])}
                />
              </div>
              <label className={css.field}>
                <span className={css.label}>메모</span>
                <textarea
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                  className={css.textarea}
                  rows={2}
                  maxLength={300}
                  placeholder="예: 창가 자리는 시끄러웠고 안쪽 칸막이가 나았음"
                />
              </label>
              <div className={css.controls}>
                <Button type="submit" variant="secondary" size="md">노트에 남기기</Button>
                <span className={css.fine}>이 기기에만 저장돼요</span>
              </div>
            </>
          )}
        </form>
      )}
    </div>
  );
}
