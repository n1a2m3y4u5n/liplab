import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { markOpened } from '../../state/opened';
import { Camera, CameraSlash, ArrowCounterClockwise, LockSimple } from '@phosphor-icons/react';
import { Link } from 'react-router';
import { CaretLeft } from '../../components/icons/lite';
import { useLipClock } from '../../components/lips/Stage';
import { Mover } from '../../components/lips/Mover';
import { useClockTracks } from '../../components/lips/Transport';
import { momentOf } from '../../components/lips/tracks';
import sub from '../../components/practice/sub.module.css';
import { ITEMS, KIND_LABEL, CLASS_NOTE, planFor, type ItemKind, type SyllableTarget } from '../../mirror/targets';
import { bandOf } from '../../mirror/compare';
import { useMirror, type CamState, type Live } from '../../mirror/useMirror';
import type { Shape } from '../../mirror/features';
import css from './Mirror.module.css';

/**
 * 입모양 거울 (/practice/speak/mirror): the learner's own mouth, mirrored, beside the engine's target shape, and one
 * cue per syllable after each try. On-device only (src/mirror). Practice feedback, not a judgement: no score.
 * 세부 화면 틀(결정 0017): 카메라 판과 켜기 버튼이 맨 위, 고르기 칩은 한 줄 가로 스크롤, 검수·안내는 맨 아래 각주.
 * 결정 0020: 말하기 단원 화면과 같은 틀·머리(제목 2rem/PC 2.5rem, 아래 한 줄 17px 진한 글자), 글자는 15px 이상.
 */

const BLOCKED: Partial<Record<CamState, string>> = {
  denied: '카메라를 쓸 수 없어요. 주소창 왼쪽 자물쇠 모양을 눌러 카메라를 허용한 뒤 다시 시도해 주세요.',
  nocamera: '연결된 카메라를 찾지 못했어요. 카메라가 있는 기기에서 열어 주세요.',
  busy: '다른 앱이 카메라를 쓰고 있어요. 그 앱을 닫고 다시 시도해 주세요.',
  unsupported: '이 브라우저는 카메라를 지원하지 않아요. 최신 크롬, 사파리, 엣지에서 열어 주세요.',
  insecure: '보안 연결(https)에서만 카메라를 쓸 수 있어요.',
  failed: '입모양 도구를 불러오지 못했어요. 연결을 확인하고 다시 시도해 주세요.',
};

const RETRY_TEXT = {
  moving: '입이 움직였어요. 입을 다물고 2초만 가만히 있어요.',
  open: '입이 벌어져 있어요. 편하게 다물어 주세요.',
  small: '얼굴이 너무 작게 보여요. 카메라에 조금 더 가까이 와 주세요.',
  turned: '얼굴이 옆으로 돌아가 있어요. 카메라를 정면으로 봐 주세요.',
} as const;

/** Value ranges drawn on the three bars (feature units, see mirror/features.ts Shape). */
const BAR = {
  open: { label: '벌림', lo: 0, hi: 0.3 },
  spread: { label: '옆으로', lo: -0.4, hi: 0.2 },
  round: { label: '둥글게', lo: -0.2, hi: 1.2 },
} as const;
const pos = (k: keyof Shape, v: number) => Math.max(0, Math.min(100, ((v - BAR[k].lo) / (BAR[k].hi - BAR[k].lo)) * 100));

/**
 * 본보기 입: 실사 3D 얼굴(기계로 만든 입)이 고른 음절의 모음 순간에 멈춰 있다. 입술을 닫는 음절(ㅁ·ㅂ·ㅍ 앞)은 닫힌 순간.
 * 누르면 말 전체를 소리 없이 한 번 말하고, 끝나면 다시 그 순간으로 돌아온다. 예전에는 글자 'ㅏ'만 쓴 큰 칸이라
 * 따라 할 모양이 보이지 않았다(4차 채점 전 점검). 3D를 못 그리는 기기는 Mover가 한 줄로 알린다.
 */
function TargetFace({ text, k }: { text: string; k: number }) {
  const { clock, playing } = useLipClock('mirror');
  const [track] = useClockTracks(clock, [text], 1);
  const moment = useMemo(() => {
    const segs = track!.segments.filter((s) => s.syl === k);
    const nuc = segs.find((s) => s.role === 'nucleus');
    return nuc ? momentOf(nuc) : track!.duration / 2;
  }, [track, k]);
  useLayoutEffect(() => {
    if (!playing) clock.seek(moment);
  }, [clock, moment, playing]);
  return (
    <Mover
      clock={clock}
      track={track!}
      size="fill"
      label={`본보기 입모양 ‘${track!.syllables[k]?.text ?? text}’, 눌러서 ‘${text}’ 말하기`}
      onTap={() => {
        if (playing) return;
        clock.seek(0);
        clock.play();
      }}
    />
  );
}

function Bars({ mine, target }: { mine: Shape | null; target: SyllableTarget }) {
  return (
    <dl className={css.bars} aria-label="내 입모양과 본보기">
      {(Object.keys(BAR) as (keyof Shape)[]).map((k) => {
        const [lo, hi] = bandOf(target, k);
        const a = pos(k, lo);
        const b = pos(k, hi);
        return (
          <div key={k} className={css.bar}>
            <dt>{BAR[k].label}</dt>
            <dd>
              <span className={css.track}>
                <i className={css.band} style={{ left: `${a}%`, width: `${Math.max(2, b - a)}%` }} />
                {mine && <i className={css.dot} style={{ left: `${pos(k, mine[k])}%` }} />}
              </span>
            </dd>
          </div>
        );
      })}
    </dl>
  );
}

function statusLine(state: CamState, live: Live, leftPage: boolean): string {
  if (state === 'idle') return leftPage ? '화면을 벗어나서 카메라를 껐어요.' : '카메라가 꺼져 있어요.';
  if (state === 'asking') return '카메라를 써도 되는지 묻고 있어요.';
  if (state === 'loading') return '입모양 도구를 준비하고 있어요. 처음 한 번은 15MB쯤 받아요.';
  if (state !== 'running') return '';
  if (live.lost) return '얼굴을 찾고 있어요. 얼굴이 화면 가운데 오게 하고, 밝은 곳에서 해 주세요.';
  if (live.phase === 'calibrating') return live.retry ? RETRY_TEXT[live.retry] : '입을 편하게 다물고 2초만 카메라를 봐 주세요.';
  if (live.turned) return '카메라를 정면으로 봐 주세요.';
  if (live.attempting) return '보고 있어요…';
  return '본보기처럼 입모양을 만들어 보세요. 끝나면 입을 다물어요.';
}

export function Mirror() {
  useEffect(() => markOpened('speak:mirror'), []);
  const [itemText, setItemText] = useState(ITEMS[0]!.text);
  const plan = useMemo(() => planFor(itemText), [itemText]);
  const [sylPick, setSylPick] = useState(0);
  const video = useRef<HTMLVideoElement>(null);
  const overlay = useRef<HTMLCanvasElement>(null);
  const m = useMirror(plan, video, overlay);
  const syl = plan.syllables[Math.min(sylPick, plan.syllables.length - 1)]!;
  const results = m.result?.results ?? null;
  const on = m.state === 'asking' || m.state === 'loading' || m.state === 'running';
  const blocked = BLOCKED[m.state];
  const groups = (['vowel', 'lips', 'word'] as ItemKind[]).map((k) => ({ k, items: ITEMS.filter((i) => i.kind === k) }));

  const pick = (text: string) => {
    setItemText(text);
    setSylPick(0);
  };

  return (
    <div className={css.page}>
      <div className={css.inner}>
        <header className={css.head}>
          <Link to="/practice?track=speak" className={css.back} viewTransition>
            <CaretLeft size={18} weight="bold" aria-hidden />
            말하기
          </Link>
          <h1 className={css.title}>입모양 거울</h1>
          <p className={css.lead}>카메라로 내 입을 보며 본보기 입모양을 따라 해요.</p>
        </header>

        <div className={css.grid}>
          {/* 맨 위: 카메라 판과 켜기 버튼(결정 0017, 할 일 하나가 첫 화면에) */}
          <section className={css.mirror} aria-label="내 입모양 (거울)">
            <div className={css.stage} data-on={on || undefined}>
              <video ref={video} className={css.video} playsInline muted aria-hidden />
              <canvas ref={overlay} className={css.overlay} aria-hidden />
              {!on && <p className={css.stageHint}>카메라를 켜면 여기에 내 입과 입술 선이 보여요</p>}
              {m.state === 'running' && m.live.phase === 'calibrating' && (
                <span className={css.progress} style={{ width: `${Math.round(m.live.progress * 100)}%` }} aria-hidden />
              )}
            </div>
            <div className={css.controls}>
              {on ? (
                <>
                  {m.state === 'running' && m.live.phase === 'live' && (
                    <button type="button" className={sub.quietBtn} onClick={m.recalibrate}>
                      <ArrowCounterClockwise size={18} weight="bold" aria-hidden />
                      다시 맞추기
                    </button>
                  )}
                  <button type="button" className={sub.quietBtn} onClick={m.stop}>
                    <CameraSlash size={18} weight="bold" aria-hidden />
                    카메라 끄기
                  </button>
                </>
              ) : (
                <button type="button" className={`${sub.cta} ${css.camBtn}`} onClick={m.start}>
                  <Camera size={20} weight="fill" aria-hidden />
                  {blocked ? '다시 시도' : '카메라 켜기'}
                </button>
              )}
              <p className={css.status} role="status">{statusLine(m.state, m.live, m.leftPage)}</p>
            </div>
            <p className={css.privacy}><LockSimple size={18} weight="bold" aria-hidden />영상은 이 기기 안에서만 쓰고 저장하지 않아요</p>
            {blocked && <p className={css.blocked}>{blocked}</p>}
            {m.state === 'running' && m.live.slow && (
              <p className={css.blocked}>이 기기에서는 화면이 느리게 움직여요. 다른 탭이나 앱을 닫으면 나아져요.</p>
            )}
          </section>

          <section className={css.target} aria-labelledby="target-h">
            <h2 id="target-h" className="visually-hidden">본보기</h2>
            {/* 고를 입모양: 한 줄 가로 스크롤. 묶음 이름은 칩 사이의 작은 글자 */}
            <nav className={css.items} aria-label="연습할 입모양">
              {groups.map(({ k, items }) => (
                <div key={k} className={css.group} role="group" aria-label={KIND_LABEL[k]}>
                  <span className={css.groupLabel} aria-hidden>{KIND_LABEL[k]}</span>
                  {items.map((it) => (
                    <button key={it.text} type="button" className={css.item} aria-pressed={it.text === itemText} onClick={() => pick(it.text)}>
                      {it.text}
                    </button>
                  ))}
                </div>
              ))}
            </nav>
            <div className={css.targetHead}>
              <p className={css.targetWord} lang="ko">{plan.text}</p>
              <span className={css.targetNote}>{CLASS_NOTE[syl.closeBefore ? 'ㅁ' : syl.cls]}</span>
            </div>
            {plan.syllables.length > 1 && (
              <div className={css.syls} role="group" aria-label="음절">
                {plan.syllables.map((s, i) => (
                  <button key={i} type="button" className={css.syl} aria-pressed={i === sylPick} onClick={() => setSylPick(i)}>
                    {s.text}
                  </button>
                ))}
              </div>
            )}
            <div className={css.drawing}>
              <TargetFace text={plan.text} k={Math.min(sylPick, plan.syllables.length - 1)} />
            </div>
            <Bars mine={m.state === 'running' && m.live.phase === 'live' && !m.live.turned ? m.live.shape : null} target={syl} />
            <div className={css.result} aria-live="polite">
              {m.result && !results && <p className={sub.note}>입모양이 거의 움직이지 않았어요. 조금 더 크게 해 보세요.</p>}
              {results && (
                <ol className={css.cues}>
                  {results.map((r, i) => (
                    <li key={`${m.result!.id}-${i}`} data-similar={r.cue.key === 'similar' || undefined}>
                      <b>{r.target.text}</b>
                      <span>{r.cue.text}</span>
                    </li>
                  ))}
                </ol>
              )}
            </div>
          </section>
        </div>

        <p className={css.foot}>입모양만 비교하고, 소리나 발음을 판정하지 않아요. ㅁ, ㅂ, ㅍ은 입으로 같게 보여서 입술이 닫히는지는 낱말 가운데에서만 봐요.</p>
      </div>
    </div>
  );
}
