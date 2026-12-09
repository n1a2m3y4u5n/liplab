import { useCallback, useEffect, useRef, useState } from 'react';
import { m as motion } from 'motion/react';
import { Armchair, ArrowClockwise, Stop, Trash } from '@phosphor-icons/react';
import { Chips } from '../../components/cards/Chips';
import { useMic } from '../../components/practice/useMic';
import { Button } from '../../components/ui/Button';
import { PageHead } from '../../components/ui/PageHead';
import { EASE_OUT, enter, useCalm } from '../../components/ui/useCalm';
import { josa } from '../../lib/josa';
import { bandDb, isJumpy, louder, rank, summarize, TAKE_MS, verdict, type Spot } from '../../place/levels';
import css from './Seat.module.css';

const MAX_SPOTS = 3;
const SCALE_DB = 15; // 막대 길이: 가장 조용한 자리는 4분의 1, +15 dB면 끝까지 찬다
const WARM_MS = 300; // 분석기의 첫 몇 장은 거의 무음이라, 그대로 두면 '들쭉날쭉한 소음'으로 잘못 잡힌다
const FRAMES = (TAKE_MS / 1000) * 20; // 20 frames a second
/** 자리 이름(결과가 어디인지 말하도록: "안쪽 자리가 가장 조용해요"). 대화 탭 도구 칸이 이 중 셋을 그린다 */
const SEAT_WORDS = ['창가', '안쪽', '문 옆', '구석', '칸막이'] as const;
/** 재는 법: 한 줄씩(결정 0020). 예전 안내 한 문장을 세 단계로 나눴다 */
const STEPS = ['휴대폰을 탁자에 같은 자세로 놓아요', '자리마다 5초 동안 말하지 않아요', '다른 자리로 옮겨서 한 번 더 재요'];

type Phase = { kind: 'idle' } | { kind: 'measuring'; id: number; name: string } | { kind: 'silent' };
type Slot =
  | { kind: 'seat'; spot: Spot; diff: number; best: boolean; live: boolean }
  | { kind: 'live'; name: string }
  | { kind: 'empty'; name: string; next: boolean };

const kindOf = (s: Spot) => (isJumpy(s.take) ? '들쭉날쭉한 소음(말소리, 그릇)' : '고른 소음(환풍기, 도로)');
const barPct = (diff: number) => Math.min(100, ((Math.max(0, diff) + 5) / (SCALE_DB + 5)) * 100);
const times = (x: number) => (x < 1.05 ? '거의 같은' : `약 ${x.toFixed(1).replace(/\.0$/, '')}배`);

/**
 * 자리 고르기 (대화 탭, 결정 0020): 두세 자리의 말소리 높이 소음을 재서, 자리끼리 견줘 어디가 더 조용한지 알려 준다.
 * 화면 왼쪽(휴대폰은 위)은 민트 무대 하나: 결과 문장이 크게, 그 아래 자리마다 세로 소음 막대(가장 조용한 자리 보라).
 * 재는 동안은 같은 무대에 남은 초와 소리 선이 뜬다. 오른쪽은 고르기·재기 단추·재는 법·숫자로 보기·안내.
 * 절대 dB는 보이지 않는다(휴대폰으로는 잴 수 없다). 녹음하지도 보내지도 않는다.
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

  const measure = useCallback(async (target?: Spot, fresh?: string) => {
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
    const name = target?.name ?? fresh ?? `자리 ${id}`;
    const t0 = performance.now();
    let last = 0;
    setPhase({ kind: 'measuring', id, name });
    setTrace([]);
    const tick = (now: number) => {
      if (now - t0 >= WARM_MS && now - last >= 50) { // 데우기가 끝난 뒤 1초에 20장
        last = now;
        an.getFloatFrequencyData(spec);
        dbs.push(bandDb(spec, sr));
        if (!calm || dbs.length % 4 === 0) setTrace(dbs.slice(-FRAMES));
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
  }, [calm, mic]);

  const stop = () => { cancelAnimationFrame(raf.current); setPhase({ kind: 'idle' }); };
  const clear = () => { setSpots([]); setWord(null); nextId.current = 1; mic.stop(); };
  const ranked = rank(spots);
  const v = verdict(spots);
  const second = ranked[1];
  const near = second ? louder(second.diff).db < 3 : false;
  const used = new Set(spots.map((s) => s.name));
  // 고른 자리가 없으면 아직 안 잰 첫 자리를 골라 둔다(전문가 채점 2026-12-09: 아무것도 안 골라져 있어 꼭 골라야 하는지 몰랐다)
  const free = SEAT_WORDS.filter((w) => !used.has(`${w} 자리`));
  const pick = word && free.includes(word as (typeof SEAT_WORDS)[number]) ? word : free[0] ?? null;
  const nextName = pick ? `${pick} 자리` : `자리 ${nextId.current}`;
  const after = free.filter((w) => w !== pick);
  const liveId = phase.kind === 'measuring' ? phase.id : null;
  const left = Math.max(0, Math.ceil((TAKE_MS / 1000) * (1 - trace.length / FRAMES)));
  const progress = Math.min(1, trace.length / FRAMES);

  // 무대의 세 칸: 잰 자리(잰 순서대로), 지금 재는 자리, 남은 빈칸(다음 칸에는 고른 이름)
  const slots: Slot[] = spots.map((s) => {
    const i = ranked.findIndex((r) => r.id === s.id);
    return { kind: 'seat', spot: s, diff: ranked[i]!.diff, best: i === 0 && ranked.length > 1, live: s.id === liveId };
  });
  if (liveId !== null && !spots.some((s) => s.id === liveId) && phase.kind === 'measuring') slots.push({ kind: 'live', name: phase.name });
  // 빈칸 이름: 다음 칸은 고른 자리, 그 뒤는 아직 안 잰 자리 이름 순서
  const names = [...after];
  for (let k = 0; slots.length < MAX_SPOTS; k++) {
    const first = k === 0 && !busy;
    const later = first ? undefined : names.shift();
    slots.push({ kind: 'empty', name: first ? nextName : later ? `${later} 자리` : `자리 ${nextId.current + k}`, next: first });
  }

  return (
    <div className={css.page}>
      <PageHead back={{ to: '/cards', label: '대화' }} title="자리 고르기" />

      <div className={css.grid}>
        {/* 무대: 결과 한 문장이 먼저, 막대가 그 그림 */}
        <motion.section className={css.stage} data-busy={busy || undefined} aria-label="자리별 소음" {...enter(0, calm)}>
          <div className={css.answer} aria-live="polite">
            {busy && phase.kind === 'measuring' ? (
              <>
                <div className={css.liveHead}>
                  <p className={css.verdict}>{phase.name} 재는 중이에요</p>
                  <p className={css.count} aria-hidden><b className="num">{left}</b>초</p>
                </div>
                <p className={css.sub}>잠깐 말하지 않아요.</p>
              </>
            ) : v && second ? (
              <motion.div key={v.head + spots.length} initial={calm ? false : { opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }}>
                <p className={css.verdict}>{v.head}</p>
                <p className={css.sub}>{near ? v.sub : `${second.name}${josa(second.name, '은', '는')} ${louder(second.diff).words}.`}</p>
              </motion.div>
            ) : spots.length === 1 ? (
              <>
                <p className={css.verdict}>{spots[0]!.name}{josa(spots[0]!.name, '을', '를')} 쟀어요</p>
                <p className={css.sub}>한 곳을 더 재면 어디가 더 조용한지 알려 줘요.</p>
              </>
            ) : phase.kind === 'silent' ? (
              <p className={css.sub} role="alert">소리가 들어오지 않았어요. 마이크를 가리고 있지 않은지 보고 다시 재 주세요.</p>
            ) : (
              <>
                <p className={css.verdict}>자리마다 5초씩 재서 더 조용한 곳을 찾아요</p>
                <p className={css.sub}>같은 곳에서도 자리마다 소음이 달라요.</p>
              </>
            )}
          </div>

          {busy && <Trace values={trace} />}

          <ol className={css.seats}>
            {slots.map((s, i) => {
              if (s.kind === 'empty') {
                return (
                  <li key={`e${i}`} className={css.seat} data-empty data-next={s.next || undefined} aria-hidden>
                    {/* 아직 안 잰 자리: 빈 점선 상자 대신 의자 하나가 놓인 기둥(잰 뒤에는 그 자리 소음 막대가 이 기둥을 채운다) */}
                    <span className={css.track}><Armchair className={css.chair} size={44} weight={s.next ? 'fill' : 'duotone'} /></span>
                    <span className={css.seatName}>{s.name}</span>
                    <span className={css.seatWords}>{s.next ? '다음에 잴 자리' : '아직'}</span>
                  </li>
                );
              }
              if (s.kind === 'live') {
                return (
                  <li key="live" className={css.seat} data-live>
                    <span className={css.track} aria-hidden><i style={{ height: `${progress * 100}%` }} /></span>
                    <span className={css.seatName}>{s.name}</span>
                    <span className={css.seatWords}>재는 중</span>
                  </li>
                );
              }
              const { spot, diff, best, live } = s;
              const words = live ? '다시 재는 중' : ranked.length > 1 ? (best ? '가장 조용해요' : louder(diff).words) : '비교할 자리를 하나 더 재요';
              return (
                <motion.li key={spot.id} layout={!calm} className={css.seat} data-best={(best && !live) || undefined} data-live={live || undefined}>
                  <span className={css.track} aria-hidden>
                    <motion.i
                      initial={false}
                      animate={{ height: `${live ? progress * 100 : ranked.length > 1 ? barPct(diff) : 25}%` }}
                      transition={{ duration: calm || live ? 0 : 0.5, ease: EASE_OUT }}
                    />
                  </span>
                  <span className={css.seatName}>{spot.name}</span>
                  <span className={css.seatWords}>{words}</span>
                  <span className={css.seatKind}>{kindOf(spot)}</span>
                  <button type="button" className={css.redo} onClick={() => measure(spot)} disabled={busy} aria-label={`${spot.name} 다시 재기`}>
                    <ArrowClockwise size={18} weight="bold" aria-hidden />
                    <span aria-hidden>다시</span>
                  </button>
                </motion.li>
              );
            })}
          </ol>
        </motion.section>

        <motion.div className={css.side} {...enter(1, calm)}>
          <div className={css.act}>
            {!busy && spots.length < MAX_SPOTS && (
              <Chips
                name="seat-word" legend="지금 잴 자리" showLegend
                options={SEAT_WORDS.map((w) => ({ value: w, label: w, disabled: used.has(`${w} 자리`) }))}
                value={pick}
                onChange={(w) => setWord(w)}
              />
            )}

            {!busy && spots.length >= MAX_SPOTS && <p className={css.full}>세 자리를 다 쟀어요. 다시 재려면 막대 아래 ‘다시’를 눌러요.</p>}
            <div className={css.controls}>
              {busy ? (
                <Button variant="secondary" size="lg" onClick={stop} icon={<Stop size={18} weight="fill" aria-hidden />}>멈추기</Button>
              ) : spots.length < MAX_SPOTS ? (
                <Button variant="primary" size="lg" onClick={() => measure(undefined, pick ? nextName : undefined)} disabled={blocked} icon={<Armchair size={22} aria-hidden />}>
                  {`${nextName} 재기`}
                </Button>
              ) : null}
              {spots.length > 0 && !busy && (
                <Button variant="quiet" size="lg" onClick={clear} icon={<Trash size={18} aria-hidden />}>모두 지우기</Button>
              )}
            </div>
            {blocked && (
              <p className={css.blocked} role="alert">
                {mic.state === 'denied' ? '마이크 권한이 꺼져 있어요. 브라우저 주소창 옆 설정에서 마이크를 허용해 주세요.' : '이 기기에서는 마이크를 쓸 수 없어요. 벽을 등지고 소음에서 먼 자리를 고르면 돼요.'}
              </p>
            )}
          </div>

          <section className={css.section} aria-labelledby="seat-how">
            <h2 id="seat-how" className={css.h2}>재는 법</h2>
            <ol className={css.steps}>
              {STEPS.map((t, i) => (
                <li key={t}><b className="num" aria-hidden>{i + 1}</b>{t}</li>
              ))}
            </ol>
          </section>

          {ranked.length > 1 && (
            <details className={css.numbers}>
              <summary>숫자로 보기</summary>
              <ul>
                {ranked.map((s, i) => {
                  const l = louder(s.diff);
                  return (
                    <li key={s.id}>
                      <b>{s.name}</b>
                      <span>{i === 0 ? '기준(가장 조용한 자리)' : `귀에는 ${times(l.sounds)} 크기로 들려요`}</span>
                    </li>
                  );
                })}
              </ul>
              <p>말소리와 같은 높이의 소음만 재요. 휴대폰 마이크로는 정확한 소리 크기를 잴 수 없어서, 같은 휴대폰으로 잰 자리끼리 차이만 봐요.</p>
            </details>
          )}

          <p className={css.fine}>
            녹음하지도 보내지도 않아요. 청력검사가 아니에요.
            {agc && ' 이 기기는 마이크 크기를 자동으로 맞춰서 자리끼리 차이가 실제보다 작게 나올 수 있어요.'}
          </p>
        </motion.div>
      </div>
    </div>
  );
}

/** 마지막 5초의 말소리 높이 소음을 선 하나로. 자기 범위에 맞춰 그린다(여기서 절대값은 뜻이 없다). */
function Trace({ values }: { values: number[] }) {
  const w = 240, h = 48;
  if (values.length < 2) return <svg className={css.trace} viewBox={`0 0 ${w} ${h}`} aria-hidden />;
  const sorted = [...values].sort((a, b) => a - b);
  const lo = sorted[Math.floor(sorted.length * 0.05)]! - 6, hi = sorted[Math.ceil(sorted.length * 0.95) - 1]! + 6;
  const y = (d: number) => Math.max(1, Math.min(h - 1, h - ((d - lo) / (hi - lo)) * h));
  const pts = values.map((d, i) => `${((i / (FRAMES - 1)) * w).toFixed(1)},${y(d).toFixed(1)}`).join(' ');
  const x = (values.length / (FRAMES - 1)) * w;
  return (
    <svg className={css.trace} viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" aria-hidden>
      <polyline points={pts} />
      <line x1={x} x2={x} y1={0} y2={h} />
    </svg>
  );
}
