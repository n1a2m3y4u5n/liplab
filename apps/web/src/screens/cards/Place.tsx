import { useCallback, useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router';
import { AnimatePresence, m as motion } from 'motion/react';
import { Armchair, ArrowClockwise, Bus, Chalkboard, ForkKnife, Hospital, HouseLine, MicrophoneStage, Plus, Stop, Trash, type Icon } from '@phosphor-icons/react';
import { useMic } from '../../components/practice/useMic';
import { ButtonLink, Button } from '../../components/ui/Button';
import { ChoiceList } from '../../components/ui/ChoiceList';
import { PageHead } from '../../components/ui/PageHead';
import { EASE_OUT, enter, useCalm } from '../../components/ui/useCalm';
import { fmtIso } from '../../lib/dates';
import { PLACES, placeById, type PlaceId } from '../../place/places';
import { bandDb, isJumpy, louder, rank, summarize, TAKE_MS, verdict, type Spot } from '../../place/levels';
import { addNote } from '../../state/notes';
import css from './Place.module.css';

const ICON: Record<PlaceId, Icon> = { restaurant: ForkKnife, meeting: Chalkboard, counter: Hospital, transit: Bus, home: HouseLine, hall: MicrophoneStage };
const MAX_SPOTS = 3;
const SCALE_DB = 15; // bar axis: 0..15 dB louder than the quietest seat
const WARM_MS = 300; // the analyser's first frames are near silence; they would fake a 'jumpy' noise
const LEVEL_WORD = ['', '쉬웠어요', '조금', '보통', '힘들었어요', '아주 힘들었어요'];

/**
 * 자리 고르기 (cards tab, free). Before: four things to do for the kind of place, one request ready as a card. There:
 * measure two or three seats and see which is quieter in the speech band, relative to each other (never as an
 * absolute dB, which a phone cannot give). After: a ten-second note into 내 귀 노트. Nothing is recorded or sent.
 */
export function Place() {
  const calm = useCalm();
  const [params, setParams] = useSearchParams();
  const place = placeById(params.get('at'));
  const pick = (id: PlaceId) => setParams((p) => { p.set('at', id); return p; }, { replace: true });

  return (
    <div className={css.page}>
      <PageHead
        back={{ to: '/cards', label: '카드' }}
        title="자리 고르기"
        lead="가는 곳에 맞춰 준비하고, 앉을 자리 두세 곳의 소음을 휴대폰으로 비교해요."
      />
      <div className={css.layout}>
        <div className={css.main}>
          <motion.section aria-labelledby="pl-where" className={css.section} {...enter(0, calm)}>
            <h2 id="pl-where" className={css.h2}>어디 가세요?</h2>
            <div className={css.places} role="radiogroup" aria-label="장소">
              {PLACES.map((p) => {
                const I = ICON[p.id];
                return (
                  <button key={p.id} type="button" role="radio" aria-checked={p.id === place.id} className={css.place} onClick={() => pick(p.id)}>
                    <I size={22} aria-hidden weight={p.id === place.id ? 'fill' : 'regular'} />
                    <span>{p.label}</span>
                  </button>
                );
              })}
            </div>
            <AnimatePresence mode="wait" initial={false}>
              <motion.div key={place.id} initial={calm ? false : { opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.22, ease: EASE_OUT }}>
                <ol className={css.tips}>
                  {place.tips.map((t, i) => (
                    <li key={t.head}>
                      <span className={`${css.num} mono`} aria-hidden>{String(i + 1).padStart(2, '0')}</span>
                      <div><b>{t.head}</b><p>{t.why}</p></div>
                    </li>
                  ))}
                </ol>
                <div className={css.ask}>
                  <span className={css.askText}>“{place.ask.text}”</span>
                  <ButtonLink to={`/cards/new?situation=${place.ask.situation}&text=${encodeURIComponent(place.ask.text)}`} variant="secondary" size="md" icon={<Plus size={18} weight="bold" aria-hidden />}>
                    카드로 만들기
                  </ButtonLink>
                </div>
              </motion.div>
            </AnimatePresence>
          </motion.section>

          <motion.section aria-labelledby="pl-seat" className={css.section} {...enter(1, calm)}>
            <h2 id="pl-seat" className={css.h2}><Armchair size={22} aria-hidden /> 자리 소음 비교</h2>
            <Seats />
          </motion.section>

          <motion.section aria-labelledby="pl-after" className={css.section} {...enter(2, calm)}>
            <h2 id="pl-after" className={css.h2}>다녀와서</h2>
            <After placeLabel={place.label} helps={place.helps} />
          </motion.section>
        </div>

        <aside className={css.aside} aria-label="자리 고르기 도움말">
          <section className={css.note}>
            <h2>왜 자리일까요</h2>
            <p>보청기나 인공와우를 쓰면 말소리가 주변 소음보다 꽤 커야 알아듣기 쉬워요. 같은 식당 안에서도 자리에 따라 소음이 몇 dB씩 달라서, 앉는 곳만 바꿔도 대화가 수월해질 수 있어요.</p>
          </section>
          <section className={css.note}>
            <h2>이렇게 재요</h2>
            <ol>
              <li>휴대폰을 탁자에 화면이 위로 오게 놓아요. 자리마다 같은 자세로 재요.</li>
              <li>재는 5초 동안은 말하지 않아요.</li>
              <li>두세 자리를 재면 가장 조용한 곳을 알려 줘요.</li>
            </ol>
          </section>
          <p className={css.fine}>
            휴대폰 마이크는 기기마다 달라서 소음의 크기(데시벨) 자체는 보여 주지 않아요. 같은 휴대폰으로 잰 자리끼리 차이만 비교해요. 말소리 높이(250~4000Hz)의 소음만 셉니다. 소리는 녹음하지도 보내지도 않아요. 청력검사가 아니에요.
          </p>
        </aside>
      </div>
    </div>
  );
}

type Phase = { kind: 'idle' } | { kind: 'measuring'; id: number; t0: number } | { kind: 'silent' };

function Seats() {
  const mic = useMic();
  const calm = useCalm();
  const [spots, setSpots] = useState<Spot[]>([]);
  const [phase, setPhase] = useState<Phase>({ kind: 'idle' });
  const [trace, setTrace] = useState<number[]>([]);
  const [agc, setAgc] = useState(false);
  const raf = useRef(0);
  const nextId = useRef(1);
  const busy = phase.kind === 'measuring';
  const blocked = mic.state === 'denied' || mic.state === 'unsupported' || mic.state === 'error';

  useEffect(() => () => cancelAnimationFrame(raf.current), []);

  const measure = useCallback(async (replace?: number) => {
    if (!(await mic.start())) return;
    const g = mic.graph();
    if (!g) return;
    const track = (g.source as MediaStreamAudioSourceNode).mediaStream?.getAudioTracks?.()[0];
    setAgc(track?.getSettings?.().autoGainControl === true);
    const an = g.ctx.createAnalyser();
    an.fftSize = 2048;
    an.smoothingTimeConstant = 0;
    g.source.connect(an);
    const spec = new Float32Array(an.frequencyBinCount);
    const sr = g.ctx.sampleRate;
    const dbs: number[] = [];
    const id = replace ?? nextId.current++;
    const t0 = performance.now();
    let last = 0;
    setPhase({ kind: 'measuring', id, t0 });
    setTrace([]);
    const tick = (now: number) => {
      if (now - t0 >= WARM_MS && now - last >= 50) { // 20 frames a second, after the warm-up
        last = now;
        an.getFloatFrequencyData(spec);
        dbs.push(bandDb(spec, sr));
        if (!calm || dbs.length % 4 === 0) setTrace(dbs.slice(-100));
      }
      if (now - t0 < TAKE_MS + WARM_MS) { raf.current = requestAnimationFrame(tick); return; }
      an.disconnect();
      const take = summarize(dbs);
      if (!take || take.leq < -110) { setPhase({ kind: 'silent' }); return; }
      setSpots((xs) => {
        const name = xs.find((s) => s.id === id)?.name ?? `자리 ${id}`;
        return [...xs.filter((s) => s.id !== id), { id, name, take }].sort((a, b) => a.id - b.id);
      });
      setPhase({ kind: 'idle' });
    };
    raf.current = requestAnimationFrame(tick);
  }, [calm, mic]);

  const stop = () => { cancelAnimationFrame(raf.current); setPhase({ kind: 'idle' }); };
  const clear = () => { setSpots([]); nextId.current = 1; mic.stop(); };
  const ranked = rank(spots);
  const v = verdict(spots);
  const nextName = `자리 ${nextId.current}`;

  return (
    <div className={css.seats}>
      {spots.length === 0 && !busy && (
        <p className={css.lead}>앉을 만한 자리에서 한 곳씩 5초 동안 재요. 두 곳 이상 재면 어디가 더 조용한지 알려 줘요.</p>
      )}
      {spots.length === 0 && !busy && (
        // the empty instrument: where the seats will line up, so the result has a place before the first take
        <ol className={css.bars} aria-hidden>
          {Array.from({ length: MAX_SPOTS }, (_, i) => (
            <li key={i} className={css.bar} data-empty>
              <span className={css.barName}>{`자리 ${i + 1}`}</span>
              <span className={css.track} />
              <span className={`${css.barVal} mono`}>—</span>
            </li>
          ))}
        </ol>
      )}
      {ranked.length > 0 && (
        <ol className={css.bars} aria-label="자리별 소음, 가장 조용한 자리 기준">
          {ranked.map((s, i) => {
            const l = louder(s.diff);
            return (
              <motion.li key={s.id} layout={!calm} className={css.bar} data-best={(i === 0 && ranked.length > 1) || undefined}>
                <span className={css.barName}>{s.name}{i === 0 && ranked.length > 1 && <small>가장 조용</small>}</span>
                <span className={css.track} aria-hidden>
                  <motion.i initial={false} animate={{ width: `${Math.max(2, Math.min(100, (s.diff / SCALE_DB) * 100))}%` }} transition={{ duration: calm ? 0 : 0.4, ease: EASE_OUT }} />
                  {[3, 6, 10].map((d) => <em key={d} style={{ left: `${(d / SCALE_DB) * 100}%` }} />)}
                </span>
                <span className={`${css.barVal} mono`}>{ranked.length > 1 ? (i === 0 ? '기준' : `+${l.db} dB`) : '—'}</span>
                <span className={css.barWords}>
                  {ranked.length > 1 && i > 0 ? l.words : ranked.length > 1 ? '여기를 기준으로 비교해요' : '한 곳을 더 재 보세요'}
                  {' · '}{isJumpy(s.take) ? '들쭉날쭉한 소음(말소리·그릇)' : '고른 소음(환풍기·도로)'}
                </span>
                <button type="button" className={css.redo} onClick={() => measure(s.id)} disabled={busy} aria-label={`${s.name} 다시 재기`}>
                  <ArrowClockwise size={18} aria-hidden />
                </button>
              </motion.li>
            );
          })}
        </ol>
      )}
      {(ranked.length > 1 || (spots.length === 0 && !busy)) && (
        <div className={css.axis} aria-hidden>
          <span className={css.axisTrack}>
            {[0, 3, 6, 10].map((d) => <i key={d} style={{ left: `${(d / SCALE_DB) * 100}%` }}>{d === 0 ? '0' : `+${d}`}</i>)}
          </span>
          <span className={css.axisUnit}>dB</span>
        </div>
      )}

      <div className={css.live} aria-live="polite">
        {busy ? (
          <div className={css.measuring}>
            <Trace values={trace} />
            <span className={css.count}>
              <b>{phase.kind === 'measuring' ? (spots.find((s) => s.id === phase.id)?.name ?? `자리 ${phase.id}`) : ''}</b> 재는 중 · 말하지 않아요
            </span>
          </div>
        ) : v ? (
          <motion.div key={v.head + spots.length} initial={calm ? false : { opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }}>
            <p className={css.verdict}>{v.head}</p>
            <p className={css.sub}>{v.sub}</p>
          </motion.div>
        ) : phase.kind === 'silent' ? (
          <p className={css.sub} role="alert">소리가 들어오지 않았어요. 마이크를 가리고 있지 않은지 보고 다시 재 주세요.</p>
        ) : null}
      </div>

      <div className={css.controls}>
        {busy ? (
          <Button variant="secondary" size="md" onClick={stop} icon={<Stop size={18} weight="fill" aria-hidden />}>멈추기</Button>
        ) : spots.length < MAX_SPOTS ? (
          <Button variant="primary" size="md" onClick={() => measure()} disabled={blocked} icon={<Armchair size={20} aria-hidden />}>
            {`${nextName} 재기`}
          </Button>
        ) : null}
        {spots.length > 0 && !busy && (
          <Button variant="quiet" size="md" onClick={clear} icon={<Trash size={18} aria-hidden />}>모두 지우기</Button>
        )}
      </div>
      {blocked && (
        <p className={css.sub} role="alert">
          {mic.state === 'denied' ? '마이크 권한이 꺼져 있어요. 브라우저 주소창 옆 설정에서 마이크를 허용해 주세요.' : '이 기기에서는 마이크를 쓸 수 없어요. 위의 요령만으로도 자리를 고를 수 있어요.'}
        </p>
      )}
      {agc && <p className={css.fine}>이 기기는 마이크 크기를 자동으로 맞춰서 자리끼리 차이가 실제보다 작게 나올 수 있어요.</p>}
    </div>
  );
}

/** The last five seconds of speech-band level as a line, scaled to its own range (absolute values mean nothing here). */
function Trace({ values }: { values: number[] }) {
  const w = 240, h = 48;
  if (values.length < 2) return <svg className={css.trace} viewBox={`0 0 ${w} ${h}`} aria-hidden />;
  const sorted = [...values].sort((a, b) => a - b);
  const lo = sorted[Math.floor(sorted.length * 0.05)]! - 6, hi = sorted[Math.ceil(sorted.length * 0.95) - 1]! + 6;
  const y = (d: number) => Math.max(1, Math.min(h - 1, h - ((d - lo) / (hi - lo)) * h));
  const pts = values.map((d, i) => `${((i / 99) * w).toFixed(1)},${y(d).toFixed(1)}`).join(' ');
  return (
    <svg className={css.trace} viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" aria-hidden>
      <polyline points={pts} />
      <line x1={(values.length / 99) * w} x2={(values.length / 99) * w} y1={0} y2={h} />
    </svg>
  );
}

function After({ placeLabel, helps }: { placeLabel: string; helps: string[] }) {
  const uid = useId();
  const [level, setLevel] = useState<number | null>(null);
  const [helped, setHelped] = useState<string[]>([]);
  const [body, setBody] = useState('');
  const [saved, setSaved] = useState(false);
  useEffect(() => { setHelped([]); }, [placeLabel]);

  const save = (e: FormEvent) => {
    e.preventDefault();
    addNote({ kind: 'situation', date: fmtIso(new Date()), title: placeLabel, level: level ?? undefined, helped: helped.length ? helped : undefined, body: body.trim() || undefined });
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
      <p className={css.lead}>{placeLabel}에서 어땠는지 10초만 적어 두면, 다음에 같은 곳에 갈 때 도움이 돼요.</p>
      <div className={css.field}>
        <span className={css.label} id={`${uid}-l`}>얼마나 어려웠나요 <small>(골라도 되고 안 골라도 돼요)</small></span>
        <div className={css.levels} role="radiogroup" aria-labelledby={`${uid}-l`}>
          {[1, 2, 3, 4, 5].map((k) => (
            <button key={k} type="button" role="radio" aria-checked={level === k} onClick={() => setLevel(level === k ? null : k)}>
              <b className="mono">{k}</b><small>{LEVEL_WORD[k]}</small>
            </button>
          ))}
        </div>
      </div>
      <ChoiceList name={`${uid}-help`} legend="도움이 된 것" showLegend multiple layout="chips" value={helped}
        choices={helps.map((h) => ({ value: h, label: h }))}
        onChange={(h) => setHelped(helped.includes(h) ? helped.filter((x) => x !== h) : [...helped, h])} />
      <label className={css.field}>
        <span className={css.label}>메모 <small>(선택)</small></span>
        <textarea value={body} onChange={(e) => setBody(e.target.value)} className={css.textarea} rows={2} maxLength={300} placeholder="예: 창가 자리는 시끄러웠고 안쪽 칸막이가 나았음" />
      </label>
      <div className={css.controls}>
        <Button type="submit" variant="primary" size="md">노트에 남기기</Button>
        <span className={css.fine}>이 기기에만 저장돼요 · <Link to="/records/notes">내 귀 노트</Link></span>
      </div>
    </form>
  );
}
