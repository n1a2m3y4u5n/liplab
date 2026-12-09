import { useId, useState, type CSSProperties, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router';
import { m as motion } from 'motion/react';
import { ArrowUpRight, Check, CornersOut, Plus } from '@phosphor-icons/react';
import { radioKeys, rovingTab } from '../../components/ui/radioKeys';
import { Chips } from '../../components/cards/Chips';
import { ButtonLink, Button } from '../../components/ui/Button';
import { PageHead } from '../../components/ui/PageHead';
import { enter, useCalm } from '../../components/ui/useCalm';
import { fmtIso } from '../../lib/dates';
import { OTHER, PLACES, matchPlace, placeById, type Place as PlaceT, type PlaceId } from '../../place/places';
import { addNote } from '../../state/notes';
import { useCards } from '../../state/cards';
import { packFor } from './prep';
import css from './Place.module.css';

const LEVEL_WORD = ['', '쉬움', '조금', '보통', '어려움', '아주 어려움'];
/** places where the seat decides how much you hear: the seat tool is one tap away from these */
const SEATED: PlaceId[] = ['restaurant', 'meeting', 'home', 'hall'];

const same = (a: string, b: string) => a.replace(/[.\s]+$/, '').trim() === b.replace(/[.\s]+$/, '').trim();

/**
 * 장소 준비 (대화 탭, 결정 0020). 제목은 그곳 이름. 휴대폰은 한 줄로, PC는 두 칸으로 꽉 차게:
 * 왼쪽 = 보여 줄 말(큰 면) + 가기 전에 할 일(할 일과 까닭을 한 문단으로), 오른쪽 = 들을 말 입모양 + 이어지는 도구 +
 * 다녀와서 + 다른 곳. 사장님 2026-12-09 "두꺼운 글씨 아래에 작은 글씨 설명 눈에 ㅈㄴ 안들어와", "꽉 차는 디자인".
 */
export function Place() {
  const calm = useCalm();
  const [params] = useSearchParams();
  // 적은 곳(?to=약국): 가까운 준비가 있으면 그 준비를, 없으면 어디서나 통하는 준비를 그 이름으로 보인다
  const typed = (params.get('to') ?? '').replace(/\s+/g, ' ').trim().slice(0, 20);
  const near = typed ? matchPlace(typed) : null;
  const place = typed ? (near ?? OTHER) : placeById(params.get('at'));
  const title = typed || place.label;
  const pack = packFor(place.id);
  const basis = typed && near && near.label !== typed ? near.label : null;

  return (
    <div className={css.page}>
      <PageHead back={{ to: '/cards', label: '대화' }} title={title} />
      {basis && <p className={css.basis}>‘{basis}’ 준비를 바탕으로</p>}

      <div className={css.grid} key={`${place.id}-${title}`}>
        <div className={css.col}>
          <motion.section aria-labelledby="pl-ask" className={css.ask} {...enter(0, calm)}>
            <h2 id="pl-ask" className={css.tileHead}>{title}에서 보여 줄 말</h2>
            <Ask place={place} />
          </motion.section>

          <motion.section aria-labelledby="pl-todo" className={css.section} {...enter(1, calm)}>
            <h2 id="pl-todo" className={css.h2}>가기 전에 할 일</h2>
            <ol className={css.tips}>
              {place.tips.map((t, i) => (
                <li key={t.head}>
                  {/* 순서 숫자(체크 표시는 '이미 한 일'로 읽혔다, 전문가 채점 2026-12-09) */}
                  <span className={css.tick} aria-hidden>{i + 1}</span>
                  {/* 할 일과 까닭을 한 문단으로: 굵은 할 일, 이어서 같은 크기의 까닭 */}
                  <p><b>{t.head}</b> {t.why}</p>
                </li>
              ))}
            </ol>
          </motion.section>
        </div>

        <div className={css.col}>
          <motion.section aria-labelledby="pl-hear" className={css.hear} {...enter(2, calm)}>
            <h2 id="pl-hear" className={css.tileHead}>들을 말, 입모양으로 미리</h2>
            <ul className={css.hearRows}>
              {place.hear.map((w) => (
                <li key={w}>
                  <Link to={`/practice/lips/say?text=${encodeURIComponent(w)}`} className={css.hearRow} viewTransition>
                    <span>“{w}”</span>
                    <span className="visually-hidden"> 입모양 보기</span>
                    <ArrowUpRight size={20} weight="bold" aria-hidden className={css.hearGo} />
                  </Link>
                </li>
              ))}
            </ul>
          </motion.section>

          {pack && (
            <motion.div {...enter(3, calm)}>
              <Link to="/practice/situations/hospital" className={css.tool} data-tone="peach" viewTransition>
                <span className={css.figs} aria-hidden>
                  <span><b className="num">{pack.phrases.length}</b>문장</span>
                  <span><b className="num">{pack.scenarios.length}</b>장면</span>
                </span>
                <span className={css.toolName}>{place.label}에서 듣게 될 말 연습</span>
                <span className="visually-hidden">: 듣기 {pack.phrases.length}문장과 되묻기 {pack.scenarios.length}장면</span>
              </Link>
            </motion.div>
          )}
          {SEATED.includes(place.id) && (
            <motion.div {...enter(3, calm)}>
              <Link to="/cards/seat" className={css.tool} data-tone="mint" viewTransition>
                <span className={css.seats} aria-hidden>
                  <span><i style={{ '--h': 0.78 } as CSSProperties} /><small>문 옆</small></span>
                  <span data-best><i style={{ '--h': 0.38 } as CSSProperties} /><small>안쪽</small></span>
                  <span><i style={{ '--h': 0.6 } as CSSProperties} /><small>창가</small></span>
                </span>
                <span className={css.toolName}>자리 고르기</span>
                <span className="visually-hidden">: 앉을 자리마다 소음을 재서 더 조용한 곳을 찾아요</span>
              </Link>
            </motion.div>
          )}

          <motion.section aria-labelledby="pl-after" className={css.after} {...enter(4, calm)}>
            <h2 id="pl-after" className={css.tileHead}>다녀와서, 얼마나 어려웠나요?</h2>
            <After place={place} title={title} />
          </motion.section>

          <nav aria-labelledby="pl-other" className={css.section}>
            <h2 id="pl-other" className={css.h2}>다른 곳</h2>
            <ul className={css.others}>
              {PLACES.filter((p) => typed || p.id !== place.id).map((p) => (
                <li key={p.id}><Link to={`/cards/place?at=${p.id}`} className={css.other} replace>{p.label}</Link></li>
              ))}
            </ul>
          </nav>
        </div>
      </div>
    </div>
  );
}

/** The one request worth carrying there: shown big right away, or kept as a card. A card that already exists opens. */
function Ask({ place }: { place: PlaceT }) {
  const mine = useCards((s) => s.cards.find((c) => same(c.text, place.ask.text)));
  return (
    <>
      <p className={css.askText}>“{place.ask.text}”</p>
      <div className={css.askActions}>
        <ButtonLink
          to={mine ? `/cards/show/${mine.id}?deck=${mine.situation}` : `/cards/show?text=${encodeURIComponent(place.ask.text)}`}
          variant="primary" size="lg" icon={<CornersOut size={20} weight="bold" aria-hidden />}
        >
          크게 보여 주기
        </ButtonLink>
        {mine ? (
          <span className={css.askMine}><Check size={18} weight="bold" aria-hidden />내 카드에 있어요</span>
        ) : (
          <Link to={`/cards/new?situation=${place.ask.situation}&text=${encodeURIComponent(place.ask.text)}`} className={css.askSave}>
            <Plus size={18} weight="bold" aria-hidden />카드로 남기기
          </Link>
        )}
      </div>
    </>
  );
}

/** 다녀와서: 어려움 다섯 칸이 먼저 보이고, 하나를 고르면 도움이 된 것·메모·남기기가 펼쳐진다 */
function After({ place, title }: { place: PlaceT; title: string }) {
  const uid = useId();
  const [level, setLevel] = useState<number | null>(null);
  const [helped, setHelped] = useState<string[]>([]);
  const [body, setBody] = useState('');
  const [saved, setSaved] = useState(false);
  const open = level !== null || helped.length > 0 || body.length > 0;

  const save = (e: FormEvent) => {
    e.preventDefault();
    addNote({ kind: 'situation', date: fmtIso(new Date()), title, level: level ?? undefined, helped: helped.length ? helped : undefined, body: body.trim() || undefined });
    setSaved(true);
    setLevel(null); setHelped([]); setBody('');
  };

  if (saved) {
    return (
      <div className={css.saved} role="status">
        <p><b>내 귀 노트에 남겼어요.</b> 다음에 {title}에 갈 때 무엇이 도움이 됐는지 볼 수 있어요.</p>
        <div className={css.controls}>
          <ButtonLink to="/records/notes" variant="secondary" size="md">노트 보기</ButtonLink>
          <Button variant="quiet" size="md" onClick={() => setSaved(false)}>하나 더 적기</Button>
        </div>
      </div>
    );
  }
  return (
    <form className={css.afterForm} onSubmit={save}>
      <div className={css.levels} role="radiogroup" aria-labelledby="pl-after" onKeyDown={radioKeys}>
        {[1, 2, 3, 4, 5].map((k, i) => (
          <button key={k} type="button" role="radio" aria-checked={level === k} tabIndex={rovingTab(level === k, i, level !== null)} onClick={() => setLevel(k)}>
            <b className="num">{k}</b><span>{LEVEL_WORD[k]}</span>
          </button>
        ))}
      </div>
      {open && (
        <>
          <Chips
            name={`${uid}-help`} legend="도움이 된 것" showLegend multiple
            options={place.helps.map((h) => ({ value: h, label: h }))}
            value={helped}
            onChange={(h) => setHelped(helped.includes(h) ? helped.filter((x) => x !== h) : [...helped, h])}
          />
          <label className={css.field}>
            <span className={css.label}>메모</span>
            <textarea value={body} onChange={(e) => setBody(e.target.value)} className={css.textarea} rows={2} maxLength={300} placeholder="예: 창가 자리는 시끄러웠고 안쪽 칸막이가 나았음" />
          </label>
          <div className={css.controls}>
            <Button type="submit" variant="secondary" size="md">노트에 남기기</Button>
            <span className={css.fine}>이 기기에만 저장돼요</span>
          </div>
        </>
      )}
    </form>
  );
}
