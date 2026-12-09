import { forwardRef, useEffect, useMemo, useState, type ReactNode, type Ref } from 'react';
import { AnimatePresence, m as motion } from 'motion/react';
import { ArrowClockwise, ArrowRight, Check, Ear, Play, SpeakerHigh, TextAa } from '@phosphor-icons/react';
import { Waveform } from '../../../components/Waveform';
import { Button } from '../../../components/ui/Button';
import { EASE_OUT, useCalm } from '../../../components/ui/useCalm';
import { alignPair, type DiffPos } from '../../../audio/align';
import { envelope } from '../../../audio/engine';
import { josa, ro } from '../../../lib/josa';
import type { Band } from '../../../components/Doka';
import { isSynth, itemsFor, type NumberItem, type PickItem, type SentenceItem } from '../../../listen/bank';
import { itemVoices, type Card } from '../../../listen/deck';
import { bandOfJamo, contrastOf, syllables } from '../../../listen/hangul';
import { findKey, segments } from '../../../listen/keywords';
import type { Scored } from '../../../listen/log';
import { groupName, label, reading, sylRange } from '../../../listen/numbers';
import { PICK, pickLabel } from '../../../listen/pick';
import { LING_HINT, LING_RANGE, lingOfKey } from '../../../listen/shapes';
import { fmtSnr, snrWords } from '../../../listen/snr';
import { SOUND_DEFS, soundOfKey } from '../../../listen/sounds';
import { pickDistractors } from '../../../listen/words';
import { condOf, optionSound, renderSpec, stretch, useUnitClip, voicesOf, type Playing, type UnitClip } from './audio';
import { NumberText } from './Answers';
import css from './Feedback.module.css';

type Run = (buf: AudioBuffer, o?: { rate?: number; part?: { from: number; to: number } | null; tag?: string }) => Promise<void>;
type Common = { card: Card; scored: Scored; clip: UnitClip | null; playing: Playing | null; run: Run; onNext: () => void; last: boolean };

const AGAIN = ' 이 문제는 조금 뒤에 다른 목소리로 한 번 더 나와요.';
const AGAIN_SAME = ' 이 문제는 조금 뒤에 한 번 더 나와요.';
const yeyo = (w: string) => `${w}${josa(w, '이에요', '예요')}`;

/** The shared frame: tone, title, detail, then 다음 (primary only when it was right). */
const Frame = forwardRef<HTMLButtonElement, { tone: 'correct' | 'retry'; title: ReactNode; sub?: ReactNode; children?: ReactNode; onNext: () => void; last: boolean }>(
  function Frame({ tone, title, sub, children, onNext, last }, ref) {
    const calm = useCalm();
    return (
      <motion.div
        className={css.feedback}
        data-tone={tone}
        initial={calm ? { opacity: 0 } : { opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.28, ease: EASE_OUT }}
        aria-live="polite"
      >
        <p className={css.title}>{title}</p>
        {sub && <p className={css.sub}>{sub}</p>}
        {children}
        <Button ref={ref} variant={tone === 'correct' ? 'primary' : 'secondary'} size="lg" className={css.next} onClick={onNext} icon={<ArrowRight size={20} weight="bold" aria-hidden />}>
          {last ? '결과 보기' : '다음'}
        </Button>
      </motion.div>
    );
  },
);

// ---- L4 ------------------------------------------------------------------------------------------------------------------

const POS: Record<string, DiffPos> = { 첫소리: '첫소리', 모음: '모음', 받침: '받침' };

export const WordFeedback = forwardRef<HTMLButtonElement, Common & { pickedClip: UnitClip | null }>(function WordFeedback(
  { card, scored, clip, playing, run, onNext, last, pickedClip }, ref,
) {
  const item = card.item.kind === 'word' ? card.item : null;
  const answer = item?.word ?? '';
  const picked = scored.kind === 'word' ? scored.picked : '';
  const ok = scored.ok;
  // what told them apart: against the pick, or (when right) against the closest other option
  const other = ok ? (card.choice.kind === 'word' ? pickDistractors({ word: answer, alts: card.choice.options }, 1)[0] : undefined) : picked;
  const c = other ? contrastOf(answer, other) : null;
  const aligned = useMemo(() => {
    if (!clip || !pickedClip) return null;
    const pos = c && answer.length === 1 ? POS[c.name] ?? null : null;
    return alignPair(clip.buf.getChannelData(0), clip.buf.sampleRate, pickedClip.buf.getChannelData(0), pickedClip.buf.sampleRate, pos, 40);
  }, [clip, pickedClip, c, answer.length]);
  const [on, setOn] = useState<'a' | 'b' | null>(null);
  const alternate = async () => {
    if (!clip || !pickedClip) return;
    for (const k of ['a', 'b', 'a', 'b'] as const) {
      setOn(k);
      await run((k === 'a' ? clip : pickedClip).buf, { rate: 0.9, tag: k });
      await new Promise((r) => setTimeout(r, 380));
    }
    setOn(null);
  };

  if (ok) {
    return (
      <Frame ref={ref} tone="correct" onNext={onNext} last={last}
        title={<>맞았어요. <b>‘{answer}’</b>{josa(answer, '이에요', '예요')}.</>}
        sub={card.retest ? '다른 목소리로도 알아들었어요.' : c ? <>{c.name} <Jamo j={c.answer} />{josa(c.answer, '을', '를')} 들었어요.</> : '비슷한 낱말 사이에서 골라냈어요.'}
      />
    );
  }
  return (
    <Frame ref={ref} tone="retry" onNext={onNext} last={last}
      title={<><b>‘{answer}’</b>{josa(answer, '이었어요', '였어요')}. ‘{picked}’{josa(picked, '을', '를')} 골랐어요.</>}
      sub={<>{c ? <>{c.name}{josa(c.name, '이', '가')} 달라요. <Jamo j={c.answer} />{josa(c.answer, '과', '와')} <Jamo j={c.other} />. </> : '두 낱말은 여러 소리가 달라요. '}{card.retest ? '' : AGAIN.trim()}</>}
    >
      {pickedClip && clip ? (
        <div className={css.compare}>
          {(['a', 'b'] as const).map((k) => (
            <div key={k} className={`${css.cmp} sq`} data-on={on === k || undefined}>
              <span className={css.cmpWord}>{k === 'a' ? answer : picked}</span>
              <span className={css.cmpTag}>{k === 'a' ? '들려준 낱말' : '고른 낱말'}</span>
              <Waveform
                env={aligned ? aligned[k].env : envelope((k === 'a' ? clip : pickedClip).buf, 40)}
                span={aligned?.[k].span}
                mark={aligned?.mark}
                markOn={on === k}
                playback={on === k && playing?.tag === k ? playing.pb : null}
                band={(c && bandOfJamo(k === 'a' ? c.answer : c.other)) || 'mid'}
                height={44}
                label={`‘${k === 'a' ? answer : picked}’ 소리의 모양`}
              />
            </div>
          ))}
          <Button variant="secondary" size="md" className={css.wide} onClick={alternate} disabled={on !== null} icon={<Ear size={20} aria-hidden />}>
            번갈아 듣기 <span className="mono">0.9×</span>
          </Button>
        </div>
      ) : (
        <p className={css.small}>‘{picked}’{josa(picked, '은', '는')} 녹음이 없어 나란히 들을 수 없어요.</p>
      )}
    </Frame>
  );
});

function Jamo({ j }: { j: string }) {
  const band = bandOfJamo(j);
  return <b className={css.jamo} data-band={band ?? undefined}>{j}</b>;
}

// ---- L5 ------------------------------------------------------------------------------------------------------------------

/** L6: what changed the sound, in plain words, and what hearing it without the change is called. */
export function condText(item: SentenceItem, snr: number | null | undefined, noise?: 'babble' | 'ssn') {
  const c = condOf(item);
  if (c === 'noise') {
    const db = snr ?? 10;
    return { tag: `소음 ${fmtSnr(db)}`, line: `${noise === 'ssn' ? '고른 잡음' : '여러 사람이 떠드는 소리'} 속에서 들었어요. ${snrWords(db)}.`, clean: '소음 없이 듣기' };
  }
  if (c === 'phone') return { tag: '전화 음질', line: '전화처럼 300~3,400 Hz만 남기고, 크고 작은 소리를 고르게 눌렀어요.', clean: '전화 없이 듣기' };
  if (c === 'pa') return { tag: '안내 방송', line: '신호음 뒤에, 넓은 곳에서 울리는 방송 스피커 소리로 들었어요.', clean: '울림 없이 듣기' };
  return null;
}

export const SentenceFeedback = forwardRef<HTMLButtonElement, Common & { snr?: number | null }>(function SentenceFeedback({ card, scored, clip, playing, run, onNext, last, snr }, ref) {
  const item = card.item as SentenceItem;
  const cond = condText(item, snr, clip?.noise);
  if (scored.kind !== 'sentence' || card.choice.kind !== 'sentence') return null;
  const { score } = scored;
  const said = card.choice.options[card.choice.answer]!;
  const question = item.step === 'question';
  const keyParts = item.keys.map((k) => {
    const span = findKey(item.text, k.word);
    return clip && span ? stretch(clip, span.syl) : null;
  });
  const playKeys = async () => {
    if (!clip) return;
    for (const [k, part] of keyParts.entries()) {
      if (!part) continue;
      await run(clip.buf, { part, tag: `k${k}` });
      await new Promise((r) => setTimeout(r, 260));
    }
  };
  const n = score.total;
  const title = score.all
    ? question ? <>맞았어요. <b>‘{said.text}’</b>{josa(said.text, '이', '가')} 알맞은 대답이에요.</> : n === 1 ? <>맞았어요. 핵심어 <b>‘{item.keys[0]!.word}’</b>{josa(item.keys[0]!.word, '을', '를')} 들었어요.</> : <>맞았어요. 핵심어 <span className="mono">{n}</span>개를 모두 들었어요.</>
    : score.hit > 0 ? <>핵심어 <span className="mono">{n}</span>개 중 <span className="mono">{score.hit}</span>개를 들었어요.</>
    : n === 1 ? <>핵심어를 다르게 들었어요.</> : <>핵심어 <span className="mono">{n}</span>개를 다르게 들었어요.</>;
  return (
    <Frame ref={ref} tone={score.all ? 'correct' : 'retry'} onNext={onNext} last={last} title={title}
      sub={cond || (!score.all && !card.retest) ? <>{cond?.line}{!score.all && !card.retest ? (cond ? AGAIN : AGAIN.trim()) : ''}</> : undefined}
    >
      <figure className={css.said}>
        <figcaption>{question ? '들려준 질문' : '들려준 말'}</figcaption>
        <blockquote>
          {segments(item.text, item.keys.map((k) => k.word)).map((s, i) =>
            s.key === null ? <span key={i}>{s.text}</span> : <mark key={i} className={css.key} data-ok={score.slots[s.key]!.ok || undefined}>{s.text}</mark>,
          )}
        </blockquote>
        {question && !score.all && <p className={css.small}>알맞은 대답: ‘{said.text}’</p>}
      </figure>
      <ul className={css.chips} aria-label="핵심어">
        {score.slots.map((s, k) => (
          <li key={k}>
            <button type="button" className={css.chip} data-ok={s.ok || undefined} data-on={playing?.tag === `k${k}` || undefined} onClick={() => clip && keyParts[k] && run(clip.buf, { part: keyParts[k], tag: `k${k}` })} disabled={!keyParts[k]}>
              <Play size={14} weight="fill" aria-hidden />
              <b>{s.word}</b>
              {s.ok ? <Check size={16} weight="bold" aria-label="들었어요" /> : <span className={css.heard}><ArrowClockwise size={14} weight="bold" aria-hidden />{s.heard}<span className="visually-hidden">{ro(s.heard)} 들었어요</span></span>}
            </button>
          </li>
        ))}
      </ul>
      <div className={css.actions}>
        <Button variant="secondary" size="md" onClick={playKeys} disabled={!clip || keyParts.every((p) => !p) || !!playing} icon={<Ear size={20} aria-hidden />}>
          핵심어만 다시 듣기
        </Button>
        {cond && clip?.clean && (
          <Button variant="quiet" size="md" onClick={() => clip.clean && run(clip.clean, { tag: 'clean' })} disabled={!!playing} icon={<SpeakerHigh size={20} aria-hidden />}>
            {cond.clean}
          </Button>
        )}
      </div>
    </Frame>
  );
});

// ---- L7 ------------------------------------------------------------------------------------------------------------------

export const NumberFeedback = forwardRef<HTMLButtonElement, Common>(function NumberFeedback({ card, scored, clip, playing, run, onNext, last }, ref) {
  const item = card.item as NumberItem;
  const [text, setText] = useState(false);
  if (scored.kind !== 'number') return null;
  const { score, heard } = scored;
  const said = item.groups.map((g) => g.value);
  const part = clip ? stretch(clip, sylRange(item.text, item.say)) : null;
  const names = item.groups.map((_, i) => groupName(item, i));
  const one = item.groups.length === 1;
  const blank = heard.some((h) => h === null);
  const okNames = names.filter((_, i) => score.groups[i]!.ok);
  const badNames = names.filter((_, i) => !score.groups[i]!.ok);
  const nearOne = score.groups.findIndex((g) => g.near);
  const title = score.all ? <>맞았어요. <b>{yeyo(label(item, said))}</b>.</>
    : one ? <><b>‘{label(item, said)}’</b>{josa(label(item, said), '이었어요', '였어요')}. {heard[0] === null ? '칸을 비워 두었어요.' : <>‘{label(item, heard as number[])}’{ro(label(item, heard as number[]))} 들었어요.</>}</>
    : okNames.length ? <>{okNames.join(', ')}{josa(okNames[okNames.length - 1]!, '은', '는')} 맞았고, {badNames.join(', ')}{josa(badNames[badNames.length - 1]!, '을', '를')} 다르게 들었어요.</>
    : <>{badNames.join(', ')}{josa(badNames[badNames.length - 1]!, '을', '를')} 다르게 들었어요.</>;
  const g = nearOne >= 0 ? item.groups[nearOne]! : null;
  const nearLine = g && heard[nearOne] != null ? <>‘{reading(g, g.value)}’{josa(reading(g, g.value), '과', '와')} ‘{reading(g, heard[nearOne]!)}’{josa(reading(g, heard[nearOne]!), '은', '는')} 소리가 비슷해서 자주 헷갈려요.</> : null;
  return (
    <Frame ref={ref} tone={score.all ? 'correct' : 'retry'} onNext={onNext} last={last} title={title}
      sub={!score.all ? <>{nearLine}{blank && !one ? ' 비워 둔 칸이 있어요.' : ''}{card.retest ? '' : AGAIN}</> : undefined}
    >
      {!one && (
        <ul className={css.groups} aria-label="묶음별 결과">
          {score.groups.map((s, i) => (
            <li key={i} className={css.group} data-ok={s.ok || undefined}>
              <span className={css.groupName}>{names[i]}</span>
              <span className={css.groupVal}><NumberText item={{ groups: [item.groups[i]!] }} values={[s.said]} size="sm" /></span>
              {s.ok ? <Check size={18} weight="bold" aria-label="맞았어요" /> : (
                <span className={css.heard}>
                  <ArrowClockwise size={14} weight="bold" aria-hidden />
                  {s.heard === null ? '빈칸' : <NumberText item={{ groups: [item.groups[i]!] }} values={[s.heard]} size="sm" />}
                  {s.near && <em className={css.near}>비슷한 소리</em>}
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
      <div className={css.actions}>
        <Button variant="secondary" size="md" onClick={() => clip && part && run(clip.buf, { part, tag: 'say' })} disabled={!part || !!playing} icon={<Ear size={20} aria-hidden />}>
          숫자 부분만 다시 듣기
        </Button>
        <Button variant="quiet" size="md" onClick={() => setText((t) => !t)} aria-expanded={text} icon={<TextAa size={20} aria-hidden />}>
          {text ? '문장 접기' : '문장 보기'}
        </Button>
      </div>
      <AnimatePresence initial={false}>
        {text && (
          <motion.figure className={css.said} initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.24, ease: EASE_OUT }}>
            <figcaption>들려준 말</figcaption>
            <blockquote>
              {(() => {
                const at = item.text.indexOf(item.say);
                return <>{item.text.slice(0, at)}<mark className={css.key} data-ok="">{item.say}</mark>{item.text.slice(at + item.say.length)}</>;
              })()}
            </blockquote>
          </motion.figure>
        )}
      </AnimatePresence>
    </Frame>
  );
});

// ---- L0, L1: labelled picks ------------------------------------------------------------------------------------------

type PickProps = Common & { fref: Ref<HTMLButtonElement>; item: PickItem; answer: string; picked: string; again: string };

/** L0 and L1: what the sound was, and something to hear or see that tells it apart. One frame per step. */
export const PickFeedback = forwardRef<HTMLButtonElement, Common>(function PickFeedback(props, ref) {
  const { card, scored } = props;
  if (card.item.kind !== 'pick' || scored.kind !== 'pick' || card.choice.kind !== 'pick') return null;
  const item = card.item;
  const picked = card.choice.options[scored.picked] ?? '';
  const again = card.retest ? '' : isSynth(item) ? AGAIN_SAME.trim() : AGAIN.trim();
  const p: PickProps = { ...props, fref: ref, item, answer: item.answer, picked, again };
  switch (item.step) {
    case 'detect': return <DetectFeedback {...p} />;
    case 'identify': return <IdentifyFeedback {...p} />;
    case 'count': return <CountFeedback {...p} />;
    case 'syllables': return <SyllableFeedback {...p} />;
    case 'length': return <LengthFeedback {...p} />;
    case 'pitch': return <PitchFeedback {...p} />;
    case 'ling': return <LingFeedback {...p} />;
  }
});

const L = (k: string) => pickLabel(k);
const eul = (w: string) => `${w}${josa(w, '을', '를')}`;
const specOf = (it: PickItem) => (it.src.kind === 'synth' ? it.src.spec : null);
const tailOf = (ok: boolean, again: string) => (ok || !again ? '' : ` ${again}`);

function DetectFeedback({ fref, item, answer, scored, run, playing, onNext, last, again }: PickProps) {
  const spec = specOf(item);
  const sound = spec?.type === 'sound' ? spec.sound : null;
  const name = sound ? L(SOUND_DEFS[sound].key) : '';
  const db = spec?.type === 'sound' ? -(spec.gainDb ?? 0) : 0;
  const [loud, setLoud] = useState<AudioBuffer | null>(null);
  const playLoud = async () => {
    if (spec?.type !== 'sound') return;
    const buf = loud ?? (await renderSpec({ ...spec, gainDb: 0 }));
    setLoud(buf);
    await run(buf, { tag: 'loud' });
  };
  if (answer === '없음') {
    return (
      <Frame ref={fref} tone={scored.ok ? 'correct' : 'retry'} onNext={onNext} last={last}
        title={scored.ok ? '맞았어요. 이번엔 소리가 없었어요.' : '이번엔 소리가 없었어요.'}
        sub={<>아무 소리도 들려주지 않았어요. 소리가 없는 문제도 섞여 있어요.{tailOf(scored.ok, again)}</>}
      />
    );
  }
  return (
    <Frame ref={fref} tone={scored.ok ? 'correct' : 'retry'} onNext={onNext} last={last}
      title={scored.ok ? <>맞았어요. <b>{name}</b> 소리가 있었어요.</> : <><b>{name}</b> 소리가 있었어요.</>}
      sub={<>다른 문제보다 <span className="mono">{db}</span> dB 작게 들려줬어요. 들리는 크기는 기기 볼륨에 따라 달라요.{tailOf(scored.ok, again)}</>}
    >
      <div className={css.actions}>
        <Button variant="secondary" size="md" onClick={playLoud} disabled={!!playing} icon={<SpeakerHigh size={20} aria-hidden />}>
          같은 소리 크게 듣기
        </Button>
      </div>
    </Frame>
  );
}

/** Two sounds side by side (what played, what was picked), and a button that plays them in turn. */
function Compare({ a, b, run, playing, bands }: {
  a: { name: string; tag: string; buf: AudioBuffer | null }; b: { name: string; tag: string; buf: AudioBuffer | null };
  run: Run; playing: Playing | null; bands?: [Band, Band];
}) {
  const [on, setOn] = useState<'a' | 'b' | null>(null);
  const alternate = async () => {
    if (!a.buf || !b.buf) return;
    for (const k of ['a', 'b', 'a', 'b'] as const) {
      setOn(k);
      await run((k === 'a' ? a : b).buf!, { tag: k });
      await new Promise((r) => setTimeout(r, 380));
    }
    setOn(null);
  };
  return (
    <div className={css.compare}>
      {(['a', 'b'] as const).map((k, i) => {
        const x = k === 'a' ? a : b;
        return (
          <div key={k} className={`${css.cmp} sq`} data-stack="" data-on={on === k || undefined}>
            <span className={css.cmpWord}>{x.name}</span>
            <span className={css.cmpTag}>{x.tag}</span>
            <Waveform env={x.buf ? envelope(x.buf, 40) : null} playback={on === k && playing?.tag === k ? playing.pb : null} band={bands?.[i] ?? 'mid'} height={44} label={`${x.name} 소리의 모양`} />
          </div>
        );
      })}
      <Button variant="secondary" size="md" className={css.wide} onClick={alternate} disabled={on !== null || !a.buf || !b.buf} icon={<Ear size={20} aria-hidden />}>
        번갈아 듣기
      </Button>
    </div>
  );
}

/** The picked option's own sound, made on the device with the same seed. */
function useOptionSound(card: Card, key: string, want: boolean) {
  const [buf, setBuf] = useState<AudioBuffer | null>(null);
  useEffect(() => {
    if (!want) return;
    let live = true;
    optionSound(card, key).then((b) => live && setBuf(b)).catch(() => undefined);
    return () => {
      live = false;
    };
  }, [card, key, want]);
  return buf;
}

function IdentifyFeedback({ fref, card, answer, picked, scored, clip, run, playing, onNext, last, again }: PickProps) {
  const pickedBuf = useOptionSound(card, picked, !scored.ok);
  const a = soundOfKey(answer);
  const b = soundOfKey(picked);
  if (scored.ok) {
    return (
      <Frame ref={fref} tone="correct" onNext={onNext} last={last}
        title={<>맞았어요. <b>{L(answer)}</b> 소리예요.</>}
        sub={a ? SOUND_DEFS[a].cue : undefined}
      />
    );
  }
  return (
    <Frame ref={fref} tone="retry" onNext={onNext} last={last}
      title={<><b>{L(answer)}</b> 소리였어요. {eul(L(picked))} 골랐어요.</>}
      sub={again || undefined}
    >
      <dl className={css.cues}>
        {[a, b].map((s) => s && (
          <div key={s}><dt>{L(SOUND_DEFS[s].key)}</dt><dd>{SOUND_DEFS[s].cue}</dd></div>
        ))}
      </dl>
      <Compare run={run} playing={playing}
        a={{ name: L(answer), tag: '들려준 소리', buf: clip?.buf ?? null }}
        b={{ name: L(picked), tag: '고른 소리', buf: pickedBuf }}
      />
    </Frame>
  );
}

function CountFeedback({ fref, item, answer, picked, scored, onNext, last, again }: PickProps) {
  const spec = specOf(item);
  const length = answer === '길게' || answer === '짧게';
  const knocks = spec?.type === 'knocks';
  const verb = knocks ? '두드렸어요' : '울렸어요';
  const n = ['한번', '두번', '세번', '네번'].indexOf(answer) + 1;
  const m = ['한번', '두번', '세번', '네번'].indexOf(picked) + 1;
  const why = m && m < n ? ' 소리 사이가 짧으면 붙어서 하나로 들리기 쉬워요.' : m > n ? ' 울림이 길게 남으면 한 번 더 난 것처럼 들릴 수 있어요.' : '';
  const title = scored.ok
    ? <>맞았어요. <b>{L(answer)}</b> {verb}.</>
    : <><b>{L(answer)}</b> {verb}. {eul(L(picked))} 골랐어요.</>;
  const sub = length
    ? answer === '길게'
      ? <>한 번에 <span className="mono">1.1</span>초 동안 이어졌어요. 소리 모양에서 막대가 길게 이어져요.</>
      : <><span className="mono">0.2</span>초만 울렸어요. 소리 모양에서 막대 몇 개뿐이에요.</>
    : <>소리 모양의 덩어리 <span className="mono">{n}</span>개가 {knocks ? '두드린 소리' : '삐 소리'} <span className="mono">{n}</span>번이에요.{scored.ok ? '' : why}</>;
  return <Frame ref={fref} tone={scored.ok ? 'correct' : 'retry'} onNext={onNext} last={last} title={title} sub={<>{sub}{tailOf(scored.ok, again)}</>} />;
}

function SyllableFeedback({ fref, item, answer, picked, scored, clip, run, playing, onNext, last, again }: PickProps) {
  const word = item.said ?? '';
  const syl = syllables(word);
  const parts = syl.map((_, i) => (clip ? stretch(clip, [i, i + 1]) : null));
  const playAll = async () => {
    if (!clip) return;
    for (const [i, part] of parts.entries()) {
      if (!part) continue;
      await run(clip.buf, { part, tag: `s${i}` });
      await new Promise((r) => setTimeout(r, 300));
    }
  };
  return (
    <Frame ref={fref} tone={scored.ok ? 'correct' : 'retry'} onNext={onNext} last={last}
      title={scored.ok ? <>맞았어요. ‘{word}’{josa(word, '은', '는')} <b>{L(answer)}</b>이에요.</> : <>‘{word}’, <b>{L(answer)}</b>이었어요. {eul(L(picked))} 골랐어요.</>}
      sub={<>음절마다 모음이 하나씩 있어서, 소리가 음절 수만큼 부풀어요.{tailOf(scored.ok, again)}</>}
    >
      <ul className={css.chips} aria-label="음절">
        {syl.map((s, i) => (
          <li key={i}>
            <button type="button" className={css.chip} data-on={playing?.tag === `s${i}` || undefined} onClick={() => clip && parts[i] && run(clip.buf, { part: parts[i], tag: `s${i}` })} disabled={!parts[i]}>
              <Play size={14} weight="fill" aria-hidden />
              <b>{s}</b>
            </button>
          </li>
        ))}
      </ul>
      {syl.length > 1 && (
        <div className={css.actions}>
          <Button variant="secondary" size="md" onClick={playAll} disabled={!clip || parts.every((x) => !x) || !!playing} icon={<Ear size={20} aria-hidden />}>
            한 음절씩 듣기
          </Button>
        </div>
      )}
    </Frame>
  );
}

function LengthFeedback({ fref, item, answer, picked, scored, clip, onNext, last, again }: PickProps) {
  const text = item.said ?? '';
  return (
    <Frame ref={fref} tone={scored.ok ? 'correct' : 'retry'} onNext={onNext} last={last}
      title={scored.ok ? <>맞았어요. <b>{L(answer)}</b>이었어요.</> : <><b>{L(answer)}</b>이었어요. {eul(L(picked))} 골랐어요.</>}
      sub={<>{answer === '짧은말' ? '낱말 하나는 1초가 채 안 돼요.' : '문장은 덩어리가 여러 개 이어지고, 중간에 짧게 쉬기도 해요.'}{tailOf(scored.ok, again)}</>}
    >
      <figure className={css.said}>
        <figcaption>들려준 말{clip && <>, <span className="mono">{clip.dur.toFixed(1)}</span>초</>}</figcaption>
        <blockquote>{text}</blockquote>
      </figure>
    </Frame>
  );
}

type Contour = { t: number; st: number | null }[];
/** Pitch over time (semitones around the clip's middle), measured on the device; null while it is being measured. */
function useContour(buf: AudioBuffer | null) {
  const [c, setC] = useState<Contour | null>(null);
  useEffect(() => {
    setC(null);
    if (!buf) return;
    let live = true;
    import('../../../speak/take').then(({ analyseTake }) => live && setC(analyseTake(buf.getChannelData(0), buf.sampleRate).points)).catch(() => undefined);
    return () => {
      live = false;
    };
  }, [buf]);
  return c;
}

/** A pitch line in ink: drawn where the voice is clear, broken where it isn't. The last 0.3 s (말끝) is drawn thicker. */
function PitchLine({ contour, dur, label }: { contour: Contour | null; dur: number; label: string }) {
  const W = 240, H = 56, pad = 6;
  const voiced = (contour ?? []).filter((p): p is { t: number; st: number } => p.st !== null);
  const x = (t: number) => pad + (t / Math.max(dur, 0.3)) * (W - pad * 2);
  const y = (st: number) => H / 2 - Math.max(-8, Math.min(8, st)) * ((H / 2 - pad) / 8);
  const segs: { t: number; st: number }[][] = [];
  voiced.forEach((p, i) => {
    if (i === 0 || p.t - voiced[i - 1]!.t > 0.06) segs.push([p]);
    else segs[segs.length - 1]!.push(p);
  });
  const d = (s: { t: number; st: number }[]) => s.map((p, i) => `${i ? 'L' : 'M'}${x(p.t).toFixed(1)} ${y(p.st).toFixed(1)}`).join('');
  const endT = voiced.length ? voiced[voiced.length - 1]!.t - 0.3 : 0;
  return (
    <svg className={css.pitch} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label={label}>
      <line x1={pad} x2={W - pad} y1={H / 2} y2={H / 2} className={css.pitchMid} />
      {segs.map((s, i) => <path key={i} d={d(s)} className={css.pitchLine} />)}
      {segs.length > 0 && <path d={d(voiced.filter((p) => p.t >= endT))} className={css.pitchEnd} />}
    </svg>
  );
}

function PitchFeedback({ fref, item, answer, picked, scored, clip, run, onNext, last, again }: PickProps) {
  const partnerItem = useMemo(() => itemsFor('L1', 'pitch').find((x) => x.kind === 'pick' && x.src.kind === 'clip' && x.src.text === item.pair), [item.pair]);
  const pv = partnerItem ? itemVoices(partnerItem, voicesOf) : [];
  const voice = clip && pv.includes(clip.voice) ? clip.voice : pv[0] ?? null;
  const { clip: partner } = useUnitClip(item.pair ?? null, voice, 40);
  const mine = useContour(clip?.buf ?? null);
  const theirs = useContour(partner?.buf ?? null);
  const q = answer === '질문';
  const said = item.said ?? '';
  const other = partnerItem?.kind === 'pick' ? partnerItem.said ?? '' : '';
  const [on, setOn] = useState<'a' | 'b' | null>(null);
  const alternate = async () => {
    if (!clip || !partner) return;
    for (const k of ['a', 'b', 'a', 'b'] as const) {
      setOn(k);
      await run((k === 'a' ? clip : partner).buf, { tag: k });
      await new Promise((r) => setTimeout(r, 420));
    }
    setOn(null);
  };
  const rows = [
    { k: 'a' as const, text: said, tag: q ? '질문' : '대답', c: mine, dur: clip?.dur ?? 1 },
    { k: 'b' as const, text: other, tag: q ? '대답' : '질문', c: theirs, dur: partner?.dur ?? 1 },
  ];
  return (
    <Frame ref={fref} tone={scored.ok ? 'correct' : 'retry'} onNext={onNext} last={last}
      title={scored.ok ? <>맞았어요. <b>{L(answer)}</b>이었어요. 끝이 {q ? '올라가요' : '내려가요'}.</> : <><b>{L(answer)}</b>이었어요. {eul(L(picked))} 골랐어요.</>}
      sub={<>같은 말도 끝을 올리면 질문, 내리면 대답이 돼요.{tailOf(scored.ok, again)}</>}
    >
      <div className={css.compare} data-rows="">
        {rows.map((r) => (
          <div key={r.k} className={`${css.cmp} sq`} data-stack="" data-on={on === r.k || undefined}>
            <span className={css.cmpWord}>{r.text}</span>
            <span className={css.cmpTag}>{r.k === 'a' ? `들려준 ${r.tag}` : `같은 말, ${r.tag}`}</span>
            <PitchLine contour={r.c} dur={r.dur} label={`‘${r.text}’의 높낮이: 끝이 ${r.tag === '질문' ? '올라가요' : '내려가요'}`} />
          </div>
        ))}
        <Button variant="secondary" size="md" className={css.wide} onClick={alternate} disabled={!clip || !partner || on !== null} icon={<Ear size={20} aria-hidden />}>
          번갈아 듣기
        </Button>
      </div>
      <p className={css.small}>선은 목소리의 높낮이를 기기에서 잰 거예요. 굵은 부분이 말끝이에요.</p>
    </Frame>
  );
}

const TICKS = [250, 500, 1000, 2000, 4000, 8000];
const fx = (hz: number) => (Math.log2(hz / 125) / Math.log2(8000 / 125)) * 100;
const khz = (hz: number) => (hz >= 1000 ? `${hz / 1000}k` : String(hz));

/** Where a sound sits from low to high (125 Hz – 8 kHz, the frequency axis of a hearing chart). */
function FreqRuler({ marks }: { marks: { key: string; range: [number, number]; band: Band; tag: string }[] }) {
  return (
    <figure className={css.ruler}>
      <figcaption><span>낮은 소리</span><span>높은 소리 (Hz)</span></figcaption>
      <div className={css.rulerTrack}>
        {marks.map((m, i) => (
          <span key={m.key} className={css.rulerBand} data-band={m.band} data-row={i} style={{ left: `${fx(m.range[0])}%`, width: `${fx(m.range[1]) - fx(m.range[0])}%` }}>
            <b>{m.key}</b><span className="visually-hidden"> {m.tag}, {m.range[0]}~{m.range[1]} Hz</span>
          </span>
        ))}
      </div>
      <div className={css.rulerTicks} aria-hidden>
        {TICKS.map((t) => <span key={t} style={{ left: `${fx(t)}%` }}>{khz(t)}</span>)}
      </div>
    </figure>
  );
}

function LingFeedback({ fref, card, answer, picked, scored, clip, run, playing, onNext, last, again }: PickProps) {
  const a = lingOfKey(answer);
  const b = lingOfKey(picked);
  const pickedBuf = useOptionSound(card, picked, !scored.ok && !!a && !!b);
  if (!a) {
    return (
      <Frame ref={fref} tone={scored.ok ? 'correct' : 'retry'} onNext={onNext} last={last}
        title={scored.ok ? '맞았어요. 이번엔 소리가 없었어요.' : <>이번엔 소리가 없었어요. ‘{picked}’{josa(picked, '을', '를')} 골랐어요.</>}
        sub={<>아무 소리도 들려주지 않았어요. 소리가 없는 문제도 섞여 있어요.{tailOf(scored.ok, again)}</>}
      />
    );
  }
  const band = (k: string): Band => PICK[k]?.band ?? 'mid';
  const marks = [{ key: answer, range: LING_RANGE[a], band: band(answer), tag: '들려준 소리' }, ...(b && b !== a ? [{ key: picked, range: LING_RANGE[b], band: band(picked), tag: '고른 소리' }] : [])];
  return (
    <Frame ref={fref} tone={scored.ok ? 'correct' : 'retry'} onNext={onNext} last={last}
      title={scored.ok ? <>맞았어요. <b>‘{answer}’</b> 소리예요.</> : b ? <><b>‘{answer}’</b>{josa(answer, '이었어요', '였어요')}. ‘{picked}’{josa(picked, '을', '를')} 골랐어요.</> : <><b>‘{answer}’</b> 소리가 있었어요.</>}
      sub={<>{LING_HINT[a]}{tailOf(scored.ok, again)}</>}
    >
      <FreqRuler marks={marks} />
      {!scored.ok && b && b !== a && (
        <Compare run={run} playing={playing} bands={[band(answer), band(picked)]}
          a={{ name: `‘${answer}’`, tag: '들려준 소리', buf: clip?.buf ?? null }}
          b={{ name: `‘${picked}’`, tag: '고른 소리', buf: pickedBuf }}
        />
      )}
    </Frame>
  );
}
