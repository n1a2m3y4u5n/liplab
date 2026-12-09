import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { useSearchParams } from 'react-router';
import {
  DEFAULT_LAYERS,
  LAYER_NAMES,
  buildTrack,
  emptyParams,
  evaluate,
  type LayerName,
  type LayerSetting,
  type Mode,
  type PresetName,
} from '@liplab/avatar-motion';
import { Segmented } from '../../../components/ui/Segmented';
import { useCalm } from '../../../components/ui/useCalm';
import { useNoIndex } from '../../../components/ui/useNoIndex';
import { Curves } from './Curves';
import { Transport } from './Transport';
import { Player, type Repeat } from './player';
import { asHead, HEADS, loadDevModel, type HeadName } from './model';
import { emptyStats, type StageStatus } from './stats';
import type { CameraName } from './headScene';
import css from './AvatarLab.module.css';

// three.js lives behind this import (its own vendor chunk); the controls and curves paint without it
const Stage = lazy(async () => ({ default: (await import('./Stage')).Stage }));

const SAMPLES = [
  { label: '우유 / 유유', text: '우유 유유' },
  { label: '오 / 우', text: '오 우' },
  { label: '바다 / 파도', text: '바다 파도' },
  { label: '감사합니다', text: '감사합니다' },
  { label: '사랑해요', text: '사랑해요' },
  { label: 'ㅍ·ㅂ·ㅃ', text: '팔 발 빨' },
];
const CAMERAS: { value: CameraName; label: string }[] = [
  { value: 'front', label: '정면' },
  { value: 'side', label: '옆' },
  { value: 'mouth', label: '입 확대' },
  { value: 'tongue', label: '혀 보기' },
];
const SPEEDS = [
  { value: 1, label: '1×', aria: '보통 속도' },
  { value: 0.75, label: '0.75×', aria: '0.75배 속도' },
  { value: 0.5, label: '0.5×', aria: '0.5배 속도' },
];
const REPEATS: { value: Repeat; label: string }[] = [
  { value: 'once', label: '한 번' },
  { value: 'all', label: '전체 반복' },
  { value: 'syllable', label: '음절 반복' },
];
const STYLES: { value: PresetName; label: string }[] = [
  { value: 'clear', label: '또박또박' },
  { value: 'normal', label: '보통' },
  { value: 'fast', label: '빠른 일상' },
];
const MODES: { value: Mode; label: string }[] = [
  { value: 'lipreading', label: '독화 수업 · 머리 1°' },
  { value: 'normal', label: '일반 · 머리 3°' },
];
const LAYER_COPY: Record<LayerName, { ko: string; hint: string }> = {
  blink: { ko: '깜빡임', hint: '구 경계에만, 음절 핵 ±150ms 밖' },
  gaze: { ko: '시선', hint: '카메라 응시, 1~3° 작은 움직임' },
  head: { ko: '머리', hint: '입보다 55ms 늦은 끄덕임' },
  brow: { ko: '눈썹', hint: '구 경계, 물음 끝에서 조금' },
  breath: { ko: '호흡', hint: '쉴 때 분당 12~18회, 말 전 들숨' },
  expression: { ko: '표정', hint: '쉴 때만, 말할 땐 아래 얼굴 보호' },
};

const HEAD_OPTIONS = (Object.keys(HEADS) as HeadName[]).map((value) => ({ value, label: HEADS[value].label }));
const asCam = (v: string | null): CameraName => (v === 'side' || v === 'mouth' || v === 'tongue' ? v : 'front');
const asSpeed = (v: string | null) => (v === '0.75' ? 0.75 : v === '0.5' ? 0.5 : 1);
const asStyle = (v: string | null): PresetName => (v === 'normal' || v === 'fast' ? v : 'clear');

/** /lab/avatar — research viewer for the M2 lip-motion engine (07-ml-avatar 4.2–4.7). Not in navigation. */
export function AvatarLab() {
  useNoIndex('입모양 엔진 · LIPLAB 연구');
  const calm = useCalm();
  const [sp, setSp] = useSearchParams();
  const [text, setText] = useState(() => sp.get('text') ?? '바다 파도');
  const [style, setStyle] = useState<PresetName>(() => asStyle(sp.get('style')));
  const [speed, setSpeed] = useState(() => asSpeed(sp.get('speed')));
  const [mode, setMode] = useState<Mode>(() => (sp.get('mode') === 'normal' ? 'normal' : 'lipreading'));
  const [cam, setCam] = useState<CameraName>(() => asCam(sp.get('cam')));
  const [head, setHead] = useState<HeadName>(() => asHead(sp.get('head')));
  const [repeat, setRepeat] = useState<Repeat>('once');
  const [loopSyl, setLoopSyl] = useState(0);
  const [layers, setLayers] = useState<Record<LayerName, LayerSetting>>(() => ({ ...DEFAULT_LAYERS }));

  const track = useMemo(() => buildTrack(text, { preset: style, speed, mode, layers, seed: 1 }), [text, style, speed, mode, layers]);
  const [player] = useState(() => new Player(track));
  const playing = useSyncExternalStore(player.onState, player.isPlaying);
  useEffect(() => player.setTrack(track), [player, track]);
  useEffect(() => {
    const t = Number(sp.get('t'));
    if (t > 0) player.seek(t);
    // dev: 입모양 사진 렌더 스크립트(scripts/render-lips.mjs)가 음절 시각으로 멈춰 찍는다. 배포 빌드에는 없다
    if (import.meta.env.DEV) (window as unknown as { __avatarPlayer?: Player }).__avatarPlayer = player;
    return () => player.dispose();
    // first mount only
  }, [player]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    setSp(
      (prev) => {
        const n = new URLSearchParams(prev);
        n.set('text', text);
        n.set('cam', cam);
        if (speed !== 1) n.set('speed', String(speed));
        else n.delete('speed');
        if (style !== 'clear') n.set('style', style);
        else n.delete('style');
        if (mode !== 'lipreading') n.set('mode', mode);
        else n.delete('mode');
        n.delete('t');
        return n;
      },
      { replace: true },
    );
  }, [text, cam, speed, style, mode, setSp]);

  const changeRepeat = (r: Repeat) => {
    setRepeat(r);
    player.setRepeat(r);
    setLoopSyl(player.loopSyl);
  };
  const pickSyllable = useCallback(
    (k: number) => {
      const s = player.track.syllables[k];
      if (!s) return;
      player.pause();
      player.loopSyl = k;
      setLoopSyl(k);
      player.seek(s.nucleus[0] + 0.4 * (s.nucleus[1] - s.nucleus[0]));
    },
    [player],
  );

  // keyboard: Space play/pause, ←/→ scrub 40 ms (Shift: one syllable)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.altKey || e.ctrlKey || e.metaKey) return;
      const el = e.target as HTMLElement;
      // leave keys to controls that own them: text fields, sliders and radio groups (arrows), buttons and switches (Space)
      if (el.closest('input, textarea, select, [role="radio"], [role="slider"]')) return;
      if (e.key === ' ' && el.closest('button, [role="switch"]')) return;
      if (e.key === ' ') {
        e.preventDefault();
        player.toggle();
      } else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        e.preventDefault();
        const dir = e.key === 'ArrowRight' ? 1 : -1;
        if (e.shiftKey && player.track.syllables.length) {
          const ss = player.track.syllables;
          const now = player.t;
          const next = dir > 0 ? ss.find((s) => s.nucleus[0] > now + 0.01) : [...ss].reverse().find((s) => s.nucleus[0] < now - 0.01);
          if (next) {
            player.pause();
            player.seek(next.nucleus[0]);
          }
        } else player.nudge(dir * 0.04);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [player]);

  // model + stage
  const model = useMemo(() => loadDevModel(HEADS[head].url), [head]);
  const [status, setStatus] = useState<StageStatus>({ kind: 'loading' });
  const [modelOk, setModelOk] = useState<boolean | null>(null);
  useEffect(() => {
    let live = true;
    model.then((r) => {
      if (!live) return;
      setModelOk(r.ok);
      if (!r.ok) setStatus({ kind: r.reason });
    });
    return () => {
      live = false;
    };
  }, [model]);
  const stats = useRef(emptyStats());
  const onStatus = useCallback((s: StageStatus) => setStatus(s), []);
  const blocked = status.kind === 'missing' || status.kind === 'offline' || status.kind === 'nowebgl';
  // dev: start three and the GLB in parallel; elsewhere only once a model actually arrived
  const showStage = !blocked && (import.meta.env.DEV || modelOk === true);

  const setLayer = (name: LayerName, patch: Partial<LayerSetting>) => setLayers((l) => ({ ...l, [name]: { ...l[name], ...patch } }));

  return (
    <div className={css.page}>
      <header className={css.header}>
        <div className={css.titleBlock}>
          <h1 className={css.title}>입모양 엔진</h1>
          <p className={css.lead}>규칙과 동시조음으로 움직이는 3D 입이에요. 표의 값은 보정 전이고, 언어재활사 검수 전까지 미리보기예요.</p>
        </div>
        <Readout track={track} stats={stats} />
      </header>

      <main className={css.desk}>
        <section className={css.stageCol} aria-label="얼굴과 재생">
          <div className={css.stageBar}>
            <Segmented<CameraName> label="카메라" value={cam} options={CAMERAS} onChange={setCam} />
            {import.meta.env.DEV && (
              <Segmented<HeadName> label="두상" value={head} options={HEAD_OPTIONS} onChange={(h) => { setStatus({ kind: 'loading' }); setModelOk(null); setHead(h); }} />
            )}
          </div>
          <div className={`${css.stage} sq`} data-cam={cam}>
            {showStage && (
              <Suspense fallback={null}>
                <Stage key={head} player={player} model={model} rig={HEADS[head].rig} camera={cam} calm={calm} stats={stats} onStatus={onStatus} />
              </Suspense>
            )}
            <StageNote status={status} />
            <span className={css.badge}>미리보기 · 보정 전</span>
          </div>
          <Transport track={track} player={player} playing={playing} loopSyl={repeat === 'syllable' ? loopSyl : null} onPickSyllable={pickSyllable} />
          <div className={css.playOpts}>
            <div className={css.field}>
              <span className={css.fieldLabel} id="speed-l">속도</span>
              <Segmented<number> label="속도" value={speed} options={SPEEDS} onChange={setSpeed} />
            </div>
            <div className={css.field}>
              <span className={css.fieldLabel}>반복</span>
              <Segmented<Repeat> label="반복" value={repeat} options={REPEATS} onChange={changeRepeat} />
            </div>
          </div>
          <p className={css.keys}>
            <kbd>Space</kbd> 재생·멈춤 <kbd>←</kbd><kbd>→</kbd> 40ms 이동 <kbd>Shift</kbd>+<kbd>←</kbd><kbd>→</kbd> 음절 이동
          </p>
        </section>

        <section className={css.dataCol} aria-label="문장과 곡선">
          <form className={css.input} onSubmit={(e) => e.preventDefault()}>
            <label htmlFor="avatar-text" className={css.fieldLabel}>
              말할 문장
            </label>
            <input id="avatar-text" className={`${css.text} sq`} value={text} maxLength={40} lang="ko" autoComplete="off" spellCheck={false} onChange={(e) => setText(e.target.value)} />
            <div className={css.samples} role="group" aria-label="예시 문장">
              {SAMPLES.map((s) => (
                <button key={s.text} type="button" className={`${css.chip} sq`} aria-pressed={text === s.text} onClick={() => setText(s.text)}>
                  {s.label}
                </button>
              ))}
            </div>
          </form>
          <div className={`${css.panel} sq`}>
            <Curves track={track} player={player} />
          </div>
          <div className={css.settings}>
            <div className={css.settingsMain}>
              <div className={css.field}>
                <span className={css.fieldLabel}>말투 (JALI 턱·입술 배율)</span>
                <Segmented<PresetName> label="말투" value={style} options={STYLES} onChange={setStyle} />
              </div>
              <div className={css.field}>
                <span className={css.fieldLabel}>모드</span>
                <Segmented<Mode> label="모드" value={mode} options={MODES} onChange={setMode} />
              </div>
              <p className={css.small}>
                타이밍은 강제정렬 전 규칙값이에요. 혀와 턱은 개발 대역 두상의 한계를 그대로 보여 줘요.
              </p>
            </div>
            <fieldset className={css.layers}>
              <legend className={css.fieldLabel}>2차 움직임</legend>
              {LAYER_NAMES.map((name) => (
                <LayerRow key={name} name={name} value={layers[name]} onChange={(p) => setLayer(name, p)} />
              ))}
            </fieldset>
          </div>
        </section>
      </main>
    </div>
  );
}

function LayerRow({ name, value, onChange }: { name: LayerName; value: LayerSetting; onChange: (p: Partial<LayerSetting>) => void }) {
  const copy = LAYER_COPY[name];
  const [draft, setDraft] = useState(value.intensity);
  useEffect(() => setDraft(value.intensity), [value.intensity]);
  const id = `layer-${name}`;
  return (
    <div className={css.layer} data-off={!value.on || undefined}>
      <button type="button" role="switch" aria-checked={value.on} aria-labelledby={`${id}-name`} aria-describedby={`${id}-hint`} className={css.switch} onClick={() => onChange({ on: !value.on })}>
        <span className={css.knob} aria-hidden />
      </button>
      <span className={css.layerText}>
        <b id={`${id}-name`}>{copy.ko}</b>
        <small id={`${id}-hint`}>{copy.hint}</small>
      </span>
      <input
        type="range"
        className={css.mini}
        min={0}
        max={100}
        step={5}
        value={Math.round(draft * 100)}
        disabled={!value.on}
        aria-label={`${copy.ko} 세기`}
        aria-valuetext={`${Math.round(draft * 100)}%`}
        onChange={(e) => setDraft(Number(e.currentTarget.value) / 100)}
        onPointerUp={() => onChange({ intensity: draft })}
        onKeyUp={() => onChange({ intensity: draft })}
        onBlur={() => draft !== value.intensity && onChange({ intensity: draft })}
      />
      <span className={`${css.layerVal} mono`} aria-hidden>
        {value.on ? `${Math.round(draft * 100)}%` : '끔'}
      </span>
    </div>
  );
}

function StageNote({ status }: { status: StageStatus }) {
  if (status.kind === 'ready') return null;
  const copy =
    status.kind === 'loading'
      ? { title: '얼굴 모델을 불러오는 중이에요', body: '곡선과 자모는 먼저 볼 수 있어요.' }
      : status.kind === 'missing'
        ? {
            title: '개발 모델이 없어요',
            body: import.meta.env.DEV
              ? '개발 대역 두상 파일을 찾지 못했어요. LIPLAB_DEV_MODEL_DIR 폴더에 realistic_face.glb가 있는지 확인해 주세요. 곡선과 타이밍은 그대로 볼 수 있어요.'
              : '3D 얼굴은 개발 서버에서만 보여요. 곡선과 타이밍은 그대로 볼 수 있어요.',
          }
        : status.kind === 'offline'
          ? { title: '인터넷이 끊겼어요', body: '연결되면 새로 불러와 주세요. 곡선은 그대로 볼 수 있어요.' }
          : status.kind === 'nowebgl'
            ? { title: '이 브라우저에서는 3D를 그릴 수 없어요', body: '곡선과 타이밍은 그대로 볼 수 있어요.' }
            : { title: '얼굴을 그리다 멈췄어요', body: status.message };
  return (
    <div className={css.note} role={status.kind === 'loading' ? 'status' : undefined} data-kind={status.kind}>
      <svg className={css.noteMark} viewBox="0 0 48 48" aria-hidden>
        <path d="M10 26c4 6 9 9 14 9s10-3 14-9" />
        <path d="M10 26c4-3 9-4 14-4s10 1 14 4" />
        {Array.from({ length: 9 }, (_, i) => (
          <line key={i} x1={8 + i * 4} x2={8 + i * 4} y1={42} y2={i % 4 === 0 ? 36 : 39} />
        ))}
      </svg>
      <b>{copy.title}</b>
      <span>{copy.body}</span>
    </div>
  );
}

/** Dev numbers: first frame, frame CPU cost, evaluate() cost (micro-benchmark per track), fps, mesh size. */
function Readout({ track, stats }: { track: ReturnType<typeof buildTrack>; stats: React.MutableRefObject<ReturnType<typeof emptyStats>> }) {
  const [, force] = useState(0);
  const evalUs = useMemo(() => {
    const out = emptyParams();
    const n = 4000;
    const t0 = performance.now();
    for (let i = 0; i < n; i++) evaluate(track, (i / n) * track.duration, out);
    return ((performance.now() - t0) / n) * 1000;
  }, [track]);
  const bytes = JSON.stringify(track).length;
  useEffect(() => {
    const id = window.setInterval(() => force((x) => x + 1), 500);
    return () => window.clearInterval(id);
  }, []);
  const s = stats.current;
  const rows: [string, string][] = [
    ['첫 화면', s.firstFrameAt ? `${(s.firstFrameAt / 1000).toFixed(2)}초` : '—'],
    ['프레임', s.frameMs ? `${s.frameMs.toFixed(2)}ms` : '—'],
    ['평가', `${evalUs < 1 ? evalUs.toFixed(2) : evalUs.toFixed(1)}µs`],
    ['fps', s.fps ? String(s.fps) : '—'],
    ['곡선', `${(bytes / 1024).toFixed(1)}KB`],
    ['삼각형', s.triangles ? `${(s.triangles / 1000).toFixed(1)}k` : '—'],
  ];
  return (
    <dl className={css.readout} aria-label="개발 측정값">
      {rows.map(([k, v]) => (
        <div key={k}>
          <dt>{k}</dt>
          <dd className="mono">{v}</dd>
        </div>
      ))}
    </dl>
  );
}
