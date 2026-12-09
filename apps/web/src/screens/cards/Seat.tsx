import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import { m as motion } from 'motion/react';
import { Armchair, Check, Stop, Trash } from '@phosphor-icons/react';
import { useMic } from '../../components/practice/useMic';
import { Button } from '../../components/ui/Button';
import { PageHead } from '../../components/ui/PageHead';
import { radioKeys, rovingTab } from '../../components/ui/radioKeys';
import { enter, useCalm } from '../../components/ui/useCalm';
import { josa } from '../../lib/josa';
import { bandDb, isJumpy, louder, rank, summarize, TAKE_MS, verdict, type Spot } from '../../place/levels';
import css from './Seat.module.css';

const SCALE_DB = 15; // 소음 동그라미 크기: 가장 조용한 자리는 작게, +15 dB면 가장 크게
const WARM_MS = 300; // 분석기의 첫 몇 장은 거의 무음이라, 그대로 두면 '들쭉날쭉한 소음'으로 잘못 잡힌다
const FRAMES = (TAKE_MS / 1000) * 20; // 20 frames a second
/**
 * 위에서 본 방의 자리 다섯(디자이너 3차 채점 5번: 흰 기둥 셋 대신 문·창·탁자와 자리 다섯 점이 있는 방 한 장).
 * x·y는 방 안의 %(왼쪽 위가 0). 문은 왼쪽 벽 아래, 창은 위쪽 벽 오른쪽, 칸막이는 아래쪽 벽 오른쪽에 있다.
 */
const SEATS = [
  { word: '창가', x: 70, y: 21 },
  { word: '안쪽', x: 86, y: 42 },
  { word: '문 옆', x: 27, y: 75 },
  { word: '구석', x: 13, y: 21 },
  { word: '칸막이', x: 85, y: 76 },
] as const;
type Word = (typeof SEATS)[number]['word'];
const seatName = (w: string) => `${w} 자리`;
/** 재는 법: 한 줄씩(결정 0020). 예전 안내 한 문장을 세 단계로 나눴다 */
const STEPS = ['방 그림에서 잴 자리를 골라요', '휴대폰을 탁자에 같은 자세로 놓아요', '자리마다 5초 동안 말하지 않아요'];

type Phase = { kind: 'idle' } | { kind: 'measuring'; id: number; name: string } | { kind: 'silent' };

const kindOf = (s: Spot) => (isJumpy(s.take) ? '들쭉날쭉한 소음(말소리, 그릇)' : '고른 소음(환풍기, 도로)');
/** 0~1: 가장 조용한 자리에서 얼마나 더 시끄러운지(동그라미 크기) */
const noise = (diff: number) => Math.min(1, Math.max(0, diff) / SCALE_DB);
const times = (x: number) => (x < 1.05 ? '거의 같은' : `약 ${x.toFixed(1).replace(/\.0$/, '')}배`);

/**
 * 자리 고르기 (대화 탭, 결정 0020): 자리마다 말소리 높이 소음을 재서, 자리끼리 견줘 어디가 더 조용한지 알려 준다.
 * 민트 무대 하나: 결과 문장이 크게, 위에서 본 방 한 장, 재기 단추. 방 안의 자리 다섯을 눌러 '지금 잴 자리'를
 * 고르고(고른 자리만 보라), 잰 자리는 소음 동그라미(클수록 시끄러움)로, 가장 조용한 자리는 초록 체크로 보인다.
 * 둘 이상 재면 조용한 순서대로 한 줄씩. 무대 아래는 재는 법(PC는 세 칸 한 줄)·숫자로 보기·안내.
 * 절대 dB는 보이지 않는다(휴대폰으로는 잴 수 없다). 녹음하지도 보내지도 않는다.
 */
export function Seat() {
  const mic = useMic();
  const calm = useCalm();
  const [spots, setSpots] = useState<Spot[]>([]);
  const [phase, setPhase] = useState<Phase>({ kind: 'idle' });
  const [trace, setTrace] = useState<number[]>([]);
  const [agc, setAgc] = useState(false);
  const [word, setWord] = useState<Word | null>(null);
  const raf = useRef(0);
  const nextId = useRef(1);
  const busy = phase.kind === 'measuring';
  const blocked = mic.state === 'denied' || mic.state === 'unsupported' || mic.state === 'error';

  useEffect(() => () => cancelAnimationFrame(raf.current), []);

  const measure = useCallback(async (target: Spot | undefined, name: string) => {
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
  const spotOf = (w: string) => spots.find((s) => s.name === seatName(w));
  // 고른 자리가 없으면 아직 안 잰 첫 자리를 골라 둔다(전문가 채점 2026-12-09: 아무것도 안 골라져 있어 꼭 골라야 하는지 몰랐다).
  // 다 쟀으면 첫 자리(다시 재기)
  const pick: Word = word ?? SEATS.find((s) => !spotOf(s.word))?.word ?? SEATS[0].word;
  const pickSpot = spotOf(pick);
  const liveId = phase.kind === 'measuring' ? phase.id : null;
  const left = Math.max(0, Math.ceil((TAKE_MS / 1000) * (1 - trace.length / FRAMES)));
  const progress = Math.min(1, trace.length / FRAMES);
  const pickIndex = SEATS.findIndex((s) => s.word === pick);

  return (
    <div className={css.page}>
      <PageHead back={{ to: '/cards', label: '대화' }} title="자리 고르기" />

      <div className={css.grid}>
        {/* 무대: 결과 한 문장이 먼저, 위에서 본 방이 그 그림. 휴대폰은 한 줄(결과 → 방 → 순서 → 재기),
            PC는 무대 안 두 칸(왼쪽 결과·순서·재기, 오른쪽 방) */}
        <motion.section className={css.stage} data-busy={busy || undefined} aria-label="자리별 소음" {...enter(0, calm)}>
          <div className={css.stageText}>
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

            {ranked.length > 1 && (
              <ol className={css.rankList} aria-label="조용한 순서">
                {ranked.map((s, i) => (
                  <li key={s.id} data-best={(i === 0 && !near) || undefined}>
                    <b className="num" aria-hidden>{i + 1}</b>
                    <span className={css.rankName}>{s.name}</span>
                    <span className={css.rankWords}>{i === 0 ? (near ? '거의 같아요' : '가장 조용해요') : louder(s.diff).words}</span>
                  </li>
                ))}
              </ol>
            )}

            <div className={css.act}>
              <div className={css.controls}>
                {busy ? (
                  <Button variant="secondary" size="lg" onClick={stop} icon={<Stop size={18} weight="fill" aria-hidden />}>멈추기</Button>
                ) : (
                  <Button variant="primary" size="lg" onClick={() => measure(pickSpot, seatName(pick))} disabled={blocked} icon={<Armchair size={22} aria-hidden />}>
                    {pickSpot ? `${seatName(pick)} 다시 재기` : `${seatName(pick)} 재기`}
                  </Button>
                )}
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
          </div>

          <div className={css.stageMap}>
            {/* 위에서 본 방: 벽·문·창·탁자·칸막이는 그림, 자리 다섯은 '지금 잴 자리' 라디오 */}
            <div className={css.room}>
              <span className={css.window} aria-hidden />
              <span className={`${css.tag} ${css.windowTag}`} aria-hidden>창</span>
              <span className={css.doorGap} aria-hidden />
              <span className={css.doorLeaf} aria-hidden />
              <span className={`${css.tag} ${css.doorTag}`} aria-hidden>문</span>
              <span className={css.table} aria-hidden><span>탁자</span></span>
              <span className={css.partition} aria-hidden />
              <div className={css.seats} role="radiogroup" aria-label="지금 잴 자리" onKeyDown={radioKeys}>
                {SEATS.map((s, i) => {
                  const spot = spotOf(s.word);
                  const r = spot ? ranked.find((x) => x.id === spot.id) : undefined;
                  const live = spot ? spot.id === liveId : busy && phase.kind === 'measuring' && phase.name === seatName(s.word);
                  const best = !!r && ranked.length > 1 && ranked[0]!.id === r.id && !near;
                  const on = s.word === pick;
                  const said = live ? '재는 중' : r ? (ranked.length > 1 ? (best ? '가장 조용해요' : louder(r.diff).words) : '쟀어요') : '아직 안 쟀어요';
                  return (
                    <button
                      key={s.word}
                      type="button"
                      role="radio"
                      aria-checked={on}
                      aria-label={`${seatName(s.word)}, ${said}`}
                      tabIndex={busy ? -1 : rovingTab(on, i, pickIndex >= 0)}
                      disabled={busy}
                      className={css.seat}
                      data-measured={(!!r && !live) || undefined}
                      data-best={best || undefined}
                      data-live={live || undefined}
                      style={{ left: `${s.x}%`, top: `${s.y}%`, '--noise': r && ranked.length > 1 ? noise(r.diff) : 0.35, '--p': live ? progress : 0 } as CSSProperties}
                      onClick={() => setWord(s.word)}
                    >
                      {r && !live && <span className={css.halo} aria-hidden />}
                      <span className={css.dot} aria-hidden>
                        {best ? <Check size={22} weight="bold" /> : <Armchair size={22} weight={on ? 'fill' : 'regular'} />}
                      </span>
                      <span className={css.seatWord} aria-hidden>{s.word}</span>
                    </button>
                  );
                })}
              </div>
            </div>
            {!busy && (
              <p className={css.legend}>
                {spots.length ? '잰 자리의 동그라미가 클수록 시끄러워요' : '방 그림에서 잴 자리를 눌러 골라요'}
              </p>
            )}
          </div>
        </motion.section>

        <motion.div className={css.side} {...enter(1, calm)}>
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
                      <span>{i === 0 ? '기준(가장 조용한 자리)' : `귀에는 ${times(l.sounds)} 크기로 들려요`} · {kindOf(s)}</span>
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

