import { forwardRef, useMemo, useState, type ReactNode } from 'react';
import { AnimatePresence, m as motion } from 'motion/react';
import { ArrowClockwise, ArrowRight, Check, Ear, Play, TextAa } from '@phosphor-icons/react';
import { Waveform } from '../../../components/Waveform';
import { Button } from '../../../components/ui/Button';
import { EASE_OUT, useCalm } from '../../../components/ui/useCalm';
import { alignPair, type DiffPos } from '../../../audio/align';
import { envelope } from '../../../audio/engine';
import { josa, ro } from '../../../lib/josa';
import type { NumberItem, SentenceItem } from '../../../listen/bank';
import type { Card } from '../../../listen/deck';
import { bandOfJamo, contrastOf } from '../../../listen/hangul';
import { findKey, segments } from '../../../listen/keywords';
import type { Scored } from '../../../listen/log';
import { groupName, label, reading, sylRange } from '../../../listen/numbers';
import { pickDistractors } from '../../../listen/words';
import { stretch, type Playing, type UnitClip } from './audio';
import { NumberText } from './Answers';
import css from './Feedback.module.css';

type Run = (buf: AudioBuffer, o?: { rate?: number; part?: { from: number; to: number } | null; tag?: string }) => Promise<void>;
type Common = { card: Card; scored: Scored; clip: UnitClip | null; playing: Playing | null; run: Run; onNext: () => void; last: boolean };

const AGAIN = ' 이 문제는 조금 뒤에 다른 목소리로 한 번 더 나와요.';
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

export const SentenceFeedback = forwardRef<HTMLButtonElement, Common>(function SentenceFeedback({ card, scored, clip, playing, run, onNext, last }, ref) {
  const item = card.item as SentenceItem;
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
      sub={!score.all && !card.retest ? AGAIN.trim() : undefined}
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
    : okNames.length ? <>{okNames.join('·')}{josa(okNames[okNames.length - 1]!, '은', '는')} 맞았고, {badNames.join('·')}{josa(badNames[badNames.length - 1]!, '을', '를')} 다르게 들었어요.</>
    : <>{badNames.join('·')}{josa(badNames[badNames.length - 1]!, '을', '를')} 다르게 들었어요.</>;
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
