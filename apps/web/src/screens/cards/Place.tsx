import { useId, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router';
import { m as motion } from 'motion/react';
import { Armchair, CaretRight, Check, CornersOut, Plus, Waveform } from '@phosphor-icons/react';
import { Chips } from '../../components/cards/Chips';
import { ButtonLink, Button } from '../../components/ui/Button';
import { PageHead } from '../../components/ui/PageHead';
import { enter, useCalm } from '../../components/ui/useCalm';
import { fmtIso } from '../../lib/dates';
import { PLACES, placeById, type Place as PlaceT, type PlaceId } from '../../place/places';
import { addNote } from '../../state/notes';
import { useCards } from '../../state/cards';
import { packFor } from './prep';
import css from './Place.module.css';

const LEVEL_WORD = ['', '쉬움', '조금', '보통', '어려움', '아주 어려움'];
/** places where the seat decides how much you hear: the seat tool is one tap away from these */
const SEATED: PlaceId[] = ['restaurant', 'meeting', 'home', 'hall'];

const same = (a: string, b: string) => a.replace(/[.\s]+$/, '').trim() === b.replace(/[.\s]+$/, '').trim();

/**
 * 장소 준비 (대화 tab, free): one place, what to do before going, the one request to show there, and a ten-second note
 * after. The title is the place itself, the same word as the tile that opened it. Seat noise is its own screen
 * (/cards/seat, 자리 고르기); a place where seats matter links to it, and 병원 links to its 상황 연습 pack.
 */
export function Place() {
  const calm = useCalm();
  const [params] = useSearchParams();
  const place = placeById(params.get('at'));
  const pack = packFor(place.id);

  return (
    <div className={css.page}>
      <PageHead back={{ to: '/cards', label: '대화' }} title={place.label} lead="가기 전에 할 일과 그곳에서 보여 줄 말이에요." />

      <div className={css.body} key={place.id}>
        <motion.section aria-labelledby="pl-todo" className={css.section} {...enter(0, calm)}>
          <h2 id="pl-todo" className={css.h2}>가기 전에 할 일</h2>
          <ol className={css.tips}>
            {place.tips.map((t) => (
              <li key={t.head}>
                <span className={css.tick} aria-hidden><Check size={18} weight="bold" /></span>
                <div><b>{t.head}</b><p>{t.why}</p></div>
              </li>
            ))}
          </ol>
          {pack && (
            <Link to="/practice/situations/hospital" className={css.go} viewTransition>
              <span className={css.goIcon} aria-hidden><Waveform size={22} /></span>
              <span className={css.goText}>
                <b>{place.label}에서 듣게 될 말 연습</b>
                <small>“{pack.phrases[0]!.text}” 같은 말 {pack.phrases.length}문장과 되묻기 {pack.scenarios.length}장면</small>
              </span>
              <CaretRight size={18} weight="bold" aria-hidden className={css.chev} />
            </Link>
          )}
          {SEATED.includes(place.id) && (
            <Link to="/cards/seat" className={css.go} viewTransition>
              <span className={css.goIcon} aria-hidden><Armchair size={22} /></span>
              <span className={css.goText}>
                <b>자리 고르기</b>
                <small>앉을 자리마다 소음을 재서 더 조용한 곳을 찾아요</small>
              </span>
              <CaretRight size={18} weight="bold" aria-hidden className={css.chev} />
            </Link>
          )}
        </motion.section>

        <motion.section aria-labelledby="pl-ask" className={css.section} {...enter(1, calm)}>
          <h2 id="pl-ask" className={css.h2}>보여 줄 말</h2>
          <Ask place={place} />
        </motion.section>

        <motion.section aria-labelledby="pl-after" className={css.section} {...enter(2, calm)}>
          <h2 id="pl-after" className={css.h2}>다녀와서</h2>
          <After place={place} />
        </motion.section>

        <nav aria-labelledby="pl-other" className={css.section}>
          <h2 id="pl-other" className={css.h2}>다른 곳</h2>
          <ul className={css.others}>
            {PLACES.filter((p) => p.id !== place.id).map((p) => (
              <li key={p.id}><Link to={`/cards/place?at=${p.id}`} className={css.other} replace>{p.label}</Link></li>
            ))}
          </ul>
        </nav>
      </div>
    </div>
  );
}

/** The one request worth carrying there: shown big right away, or kept as a card. A card that already exists opens. */
function Ask({ place }: { place: PlaceT }) {
  const mine = useCards((s) => s.cards.find((c) => same(c.text, place.ask.text)));
  return (
    <div className={css.ask}>
      <p className={css.askText}>“{place.ask.text}”</p>
      <div className={css.askActions}>
        <ButtonLink
          to={mine ? `/cards/show/${mine.id}?deck=${mine.situation}` : `/cards/show?text=${encodeURIComponent(place.ask.text)}`}
          variant="primary" size="md" icon={<CornersOut size={18} weight="bold" aria-hidden />}
        >
          크게 보여 주기
        </ButtonLink>
        {mine ? (
          <span className={css.askMine}>내 카드에 있어요</span>
        ) : (
          <Link to={`/cards/new?situation=${place.ask.situation}&text=${encodeURIComponent(place.ask.text)}`} className={css.askSave}>
            <Plus size={16} weight="bold" aria-hidden />카드로 남기기
          </Link>
        )}
      </div>
    </div>
  );
}

function After({ place }: { place: PlaceT }) {
  const uid = useId();
  const [level, setLevel] = useState<number | null>(null);
  const [helped, setHelped] = useState<string[]>([]);
  const [body, setBody] = useState('');
  const [saved, setSaved] = useState(false);

  const save = (e: FormEvent) => {
    e.preventDefault();
    addNote({ kind: 'situation', date: fmtIso(new Date()), title: place.label, level: level ?? undefined, helped: helped.length ? helped : undefined, body: body.trim() || undefined });
    setSaved(true);
    setLevel(null); setHelped([]); setBody('');
  };

  if (saved) {
    return (
      <div className={css.saved} role="status">
        <p><b>내 귀 노트에 남겼어요.</b> 다음에 같은 곳에 갈 때 무엇이 도움이 됐는지 볼 수 있어요.</p>
        <div className={css.controls}>
          <ButtonLink to="/records/notes" variant="secondary" size="md">노트 보기</ButtonLink>
          <Button variant="quiet" size="md" onClick={() => setSaved(false)}>하나 더 적기</Button>
        </div>
      </div>
    );
  }
  return (
    <form className={css.after} onSubmit={save}>
      <p className={css.lead}>{place.label}에서 어땠는지 적어 두면 다음에 같은 곳에 갈 때 도움이 돼요.</p>
      <div className={css.field}>
        <span className={css.label} id={`${uid}-l`}>얼마나 어려웠나요 <small>(선택)</small></span>
        <div className={css.levels} role="radiogroup" aria-labelledby={`${uid}-l`}>
          {[1, 2, 3, 4, 5].map((k) => (
            <button key={k} type="button" role="radio" aria-checked={level === k} onClick={() => setLevel(level === k ? null : k)}>
              <b className="num">{k}</b><small>{LEVEL_WORD[k]}</small>
            </button>
          ))}
        </div>
      </div>
      <Chips
        name={`${uid}-help`} legend="도움이 된 것" showLegend multiple
        options={place.helps.map((h) => ({ value: h, label: h }))}
        value={helped}
        onChange={(h) => setHelped(helped.includes(h) ? helped.filter((x) => x !== h) : [...helped, h])}
      />
      <label className={css.field}>
        <span className={css.label}>메모 <small>(선택)</small></span>
        <textarea value={body} onChange={(e) => setBody(e.target.value)} className={css.textarea} rows={2} maxLength={300} placeholder="예: 창가 자리는 시끄러웠고 안쪽 칸막이가 나았음" />
      </label>
      <div className={css.controls}>
        <Button type="submit" variant="secondary" size="md">노트에 남기기</Button>
        <span className={css.fine}>이 기기에만 저장돼요. <Link to="/records/notes">내 귀 노트</Link></span>
      </div>
    </form>
  );
}
