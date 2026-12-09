import { useCallback, useEffect, useRef, useState } from 'react';
import { m as motion } from 'motion/react';
import { Armchair, ArrowClockwise, Stop, Trash } from '@phosphor-icons/react';
import { Chips } from '../../components/cards/Chips';
import { useMic } from '../../components/practice/useMic';
import { Button } from '../../components/ui/Button';
import { PageHead } from '../../components/ui/PageHead';
import { EASE_OUT, useCalm } from '../../components/ui/useCalm';
import { josa } from '../../lib/josa';
import { bandDb, isJumpy, louder, rank, summarize, TAKE_MS, verdict, type Spot } from '../../place/levels';
import css from './Seat.module.css';

const MAX_SPOTS = 3;
const SCALE_DB = 15; // bar length: the quietest seat at a quarter, +15 dB fills the track
const WARM_MS = 300; // the analyser's first frames are near silence; they would fake a 'jumpy' noise
/** what a seat can be called, so the result says where ("안쪽 자리가 가장 조용해요"); the 대화 tab tile draws three of them */
const SEAT_WORDS = ['창가', '안쪽', '문 옆', '구석', '칸막이'] as const;

type Phase = { kind: 'idle' } | { kind: 'measuring'; id: number; name: string } | { kind: 'silent' };

const kindOf = (s: Spot) => (isJumpy(s.take) ? '들쭉날쭉한 소음(말소리, 그릇)' : '고른 소음(환풍기, 도로)');
const barPct = (diff: number) => Math.min(100, ((Math.max(0, diff) + 5) / (SCALE_DB + 5)) * 100);
const times = (x: number) => (x < 1.05 ? '거의 같은' : `약 ${x.toFixed(1).replace(/\.0$/, '')}배`);

/**
 * 자리 고르기 (대화 tab, free): measure two or three seats and see which is quieter in the speech band, relative to each
 * other. The answer comes first as one sentence; the bars are the picture; numbers wait behind '숫자로 보기'
 * (결정 0017-5). Never an absolute dB, which a phone cannot give. Nothing is recorded or sent.
 */
export function Seat() {
  const mic = useMic();
  const calm = useCalm();
  const [spots, setSpots] = useState<Spot[]>([]);
  const [phase, setPhase] = useState<Phase>({ kind: 'idle' });
  const [trace, setTrace] = useState<number[]>([]);
  const [agc, setAgc] = useState(false);
  const [word, setWord] = useState<string | null>(null);
  const raf = useRef(0);
  const nextId = useRef(1);
  const busy = phase.kind === 'measuring';
  const blocked = mic.state === 'denied' || mic.state === 'unsupported' || mic.state === 'error';

  useEffect(() => () => cancelAnimationFrame(raf.current), []);

  const measure = useCallback(async (target?: Spot) => {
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
    const id = target?.id ?? nextId.current++;
    const name = target?.name ?? (word ? `${word} 자리` : `자리 ${id}`);
    const t0 = performance.now();
    let last = 0;
    setPhase({ kind: 'measuring', id, name });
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
      setSpots((xs) => [...xs.filter((s) => s.id !== id), { id, name, take }].sort((a, b) => a.id - b.id));
      setWord(null);
      setPhase({ kind: 'idle' });
    };
    raf.current = requestAnimationFrame(tick);
  }, [calm, mic, word]);

  const stop = () => { cancelAnimationFrame(raf.current); setPhase({ kind: 'idle' }); };
  const clear = () => { setSpots([]); setWord(null); nextId.current = 1; mic.stop(); };
  const ranked = rank(spots);
  const v = verdict(spots);
  const second = ranked[1];
  const near = second ? louder(second.diff).db < 3 : false;
  const nextName = word ? `${word} 자리` : `자리 ${nextId.current}`;
  const used = new Set(spots.map((s) => s.name));

  return (
    <div className={css.page}>
      <PageHead
        back={{ to: '/cards', label: '대화' }}
        title="자리 고르기"
        lead="같은 곳에서도 자리마다 소음이 달라요. 자리마다 5초씩 재서 더 조용한 곳을 찾아요."
      />

      <div className={css.body}>
        {/* the answer first: one sentence, then the bars as its picture */}
        <div className={css.answer} aria-live="polite">
          {busy && phase.kind === 'measuring' ? (
            <div className={css.measuring}>
              <p className={css.verdict}>{phase.name} 재는 중이에요</p>
              <p className={css.sub}>잠깐 말하지 않아요.</p>
              <Trace values={trace} />
            </div>
          ) : v && second ? (
            <motion.div key={v.head + spots.length} initial={calm ? false : { opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }}>
              <p className={css.verdict}>{v.head}</p>
              <p className={css.sub}>{near ? v.sub : `${second.name}${josa(second.name, '은', '는')} ${louder(second.diff).words}.`}</p>
            </motion.div>
          ) : spots.length === 1 ? (
            <div>
              <p className={css.verdict}>{spots[0]!.name}{josa(spots[0]!.name, '을', '를')} 쟀어요</p>
              <p className={css.sub}>한 곳을 더 재면 어디가 더 조용한지 알려 줘요.</p>
            </div>
          ) : phase.kind === 'silent' ? (
            <p className={css.sub} role="alert">소리가 들어오지 않았어요. 마이크를 가리고 있지 않은지 보고 다시 재 주세요.</p>
          ) : null}
        </div>

        {ranked.length > 0 ? (
          <ol className={css.bars} aria-label="자리별 소음, 가장 조용한 자리부터">
            {ranked.map((s, i) => {
              const best = i === 0 && ranked.length > 1;
              return (
                <motion.li key={s.id} layout={!calm} className={css.bar} data-best={best || undefined}>
                  <span className={css.barName}>{s.name}</span>
                  <span className={css.track} aria-hidden>
                    <motion.i initial={false} animate={{ width: `${ranked.length > 1 ? barPct(s.diff) : 25}%` }} transition={{ duration: calm ? 0 : 0.4, ease: EASE_OUT }} />
                  </span>
                  <span className={css.barWords}>
                    {ranked.length > 1 ? (best ? '가장 조용해요' : louder(s.diff).words) : '비교할 자리를 하나 더 재요'}
                    {', '}{kindOf(s)}
                  </span>
                  <button type="button" className={css.redo} onClick={() => measure(s)} disabled={busy} aria-label={`${s.name} 다시 재기`}>
                    <ArrowClockwise size={18} aria-hidden />
                  </button>
                </motion.li>
              );
            })}
          </ol>
        ) : !busy && (
          // the empty instrument: where the seats will line up, so the result has a place before the first take
          <ol className={css.bars} aria-hidden>
            {Array.from({ length: MAX_SPOTS }, (_, i) => (
              <li key={i} className={css.bar} data-empty>
                <span className={css.barName}>{`자리 ${i + 1}`}</span>
                <span className={css.track} />
              </li>
            ))}
          </ol>
        )}

        {!busy && spots.length < MAX_SPOTS && (
          <Chips
            name="seat-word" legend="지금 잴 자리" showLegend
            options={SEAT_WORDS.map((w) => ({ value: w, label: w, disabled: used.has(`${w} 자리`) }))}
            value={word}
            onChange={(w) => setWord(w === word ? null : w)}
          />
        )}

        <div className={css.go}>
          {!busy && spots.length < MAX_SPOTS && (
            <p className={css.how}>휴대폰을 탁자에 같은 자세로 놓고, 자리마다 5초 동안 말하지 않고 재요.</p>
          )}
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
              {mic.state === 'denied' ? '마이크 권한이 꺼져 있어요. 브라우저 주소창 옆 설정에서 마이크를 허용해 주세요.' : '이 기기에서는 마이크를 쓸 수 없어요. 벽을 등지고 소음에서 먼 자리를 고르면 돼요.'}
            </p>
          )}
        </div>

        {ranked.length > 1 && (
          <details className={css.numbers}>
            <summary>숫자로 보기</summary>
            <ul>
              {ranked.map((s, i) => {
                const l = louder(s.diff);
                return (
                  <li key={s.id}>
                    <b>{s.name}</b>
                    <span>{i === 0 ? '기준(가장 조용한 자리)' : `+${l.db} dB, 귀에는 ${times(l.sounds)} 크기로 들려요`}</span>
                  </li>
                );
              })}
            </ul>
            <p>말소리 높이(250~4000Hz)의 소음만 재요. 휴대폰 마이크로는 정확한 소리 크기를 잴 수 없어서, 같은 휴대폰으로 잰 자리끼리 차이만 봐요.</p>
          </details>
        )}

        <p className={css.fine}>
          녹음하지도 보내지도 않아요. 청력검사가 아니에요.
          {agc && ' 이 기기는 마이크 크기를 자동으로 맞춰서 자리끼리 차이가 실제보다 작게 나올 수 있어요.'}
        </p>
      </div>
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
