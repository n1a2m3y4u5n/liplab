import type { PickItem, SentenceItem, WordItem } from './bank';
import type { Voice } from '../state/practice';
import { syllables } from './hangul';
import type { LingId } from './sounds';

/**
 * L1 말소리의 모양: the shape of speech before its content.
 *
 * - 음절 수: the L4 words, asked "몇 음절이었나요?" (1–3 beats; the words' own recordings).
 * - 길이: a one-syllable word or a long sentence (9+ syllables) from L4/L5: "짧은 말이었나요, 긴 말이었나요?".
 * - 높낮이: the same words recorded as a question (끝이 올라감) and as an answer (끝이 내려감), data/listen/pitch.json.
 *   Only pairs that exist in the clip index are used; clips whose ending doesn't move the way the text says are skipped
 *   per voice (measured, see the json's note). No resynthesised pitch.
 * - Ling-6: 아·이·우·음·쉬·스, made on the device (formant vowels, a nasal murmur, band-passed noise), plus quiet windows:
 *   detect and identify in one answer. Needs no recordings.
 */
export type PitchPair = { id: string; topic: string; q: string; s: string; skip?: { q?: string[]; s?: string[] } };

export const SYL_KEYS = ['한음절', '두음절', '세음절'];
export const LONG_MIN = 9;
export const LING_IDS: LingId[] = ['a', 'i', 'u', 'm', 'sh', 's'];
export const LING_KEY: Record<LingId, string> = { a: '아', i: '이', u: '우', m: '음', sh: '쉬', s: '스' };
/** The usual confusions of the six-sound check: the two low ones, ㅣ/ㅜ (same first formant), the two hisses. */
const LING_NEAR: Record<LingId, LingId[]> = { a: ['u'], i: ['u'], u: ['m', 'i'], m: ['u'], sh: ['s'], s: ['sh'] };
/** Where each sound's energy sits (Hz): what the feedback names. */
export const LING_RANGE: Record<LingId, [number, number]> = { a: [700, 1300], i: [250, 3000], u: [250, 1000], m: [200, 500], sh: [2000, 4000], s: [4000, 8000] };
export const LING_HINT: Record<LingId, string> = {
  a: '입을 크게 벌린 모음이에요. 가운데 높이의 소리가 가장 커요.',
  i: '낮은 울림 위에 높은 울림이 하나 더 있어요. 높은 쪽을 놓치면 ‘우’처럼 들려요.',
  u: '낮은 울림만 있는 모음이에요. ‘음’과 자주 헷갈려요.',
  m: '입을 다물고 코로 내는 낮은 소리예요. 가장 낮은 소리라 ‘우’와 헷갈리기 쉬워요.',
  sh: '바람 소리 가운데 중간쯤 높은 소리예요. ‘스’보다 낮아요.',
  s: '여섯 소리 가운데 가장 높은 소리예요. 높은 소리가 잘 안 들리면 놓치기 쉬워요.',
};

const VOICES: Voice[] = ['f1', 'm1', 'f2', 'm2'];

export function shapeItems(words: WordItem[], sentences: SentenceItem[], pairs: PitchPair[]): PickItem[] {
  const syl = words.map((w): PickItem => {
    const n = Math.min(3, syllables(w.word).length);
    return {
      kind: 'pick', id: `y-${w.id}`, step: 'syllables', topic: '', ask: '몇 음절이었나요?', src: { kind: 'clip', text: w.word },
      answer: SYL_KEYS[n - 1]!, pool: SYL_KEYS, show: 3, ordered: true, said: w.word,
    };
  });
  const short = words.filter((w) => syllables(w.word).length === 1).map((w): PickItem => ({
    kind: 'pick', id: `n-${w.id}`, step: 'length', topic: '', ask: '짧은 말이었나요, 긴 말이었나요?', src: { kind: 'clip', text: w.word },
    answer: '짧은말', pool: ['짧은말', '긴말'], show: 2, ordered: true, said: w.word,
  }));
  const long = sentences.filter((s) => syllables(s.text).length >= LONG_MIN && s.step !== 'question').map((s): PickItem => ({
    kind: 'pick', id: `n-${s.id}`, step: 'length', topic: '', ask: '짧은 말이었나요, 긴 말이었나요?', src: { kind: 'clip', text: s.text },
    answer: '긴말', pool: ['짧은말', '긴말'], show: 2, ordered: true, said: s.text,
  }));
  const pitch = pairs.flatMap((p): PickItem[] =>
    (['q', 's'] as const).map((k) => ({
      kind: 'pick', id: `p-${p.id}${k}`, step: 'pitch', topic: '', ask: '질문이었나요, 대답이었나요?',
      src: { kind: 'clip', text: k === 'q' ? p.q : p.s, skip: (p.skip?.[k] ?? []).filter((v): v is Voice => VOICES.includes(v as Voice)) },
      answer: k === 'q' ? '질문' : '대답', pool: ['질문', '대답'], show: 2, ordered: true,
      said: k === 'q' ? p.q : `${p.s}.`, pair: k === 'q' ? p.s : p.q,
    })),
  );
  const lingPool = LING_IDS.map((l) => LING_KEY[l]);
  const ling = LING_IDS.flatMap((l, k) =>
    (['low', 'high'] as const).map((voice, j): PickItem => ({
      kind: 'pick', id: `g-${l}-${voice}`, step: 'ling', topic: '', ask: '어떤 소리였나요?',
      src: { kind: 'synth', spec: { type: 'ling', ling: l, voice, seed: 31 + k * 2 + j } },
      answer: LING_KEY[l], pool: lingPool, near: LING_NEAR[l].map((x) => LING_KEY[x]), always: ['없음'], show: 4,
    })),
  );
  // two quiet windows: '없었어요' is a real answer, not a way out
  const none = [1, 2].map((k): PickItem => ({
    kind: 'pick', id: `g-none${k}`, step: 'ling', topic: '', ask: '어떤 소리였나요?', src: { kind: 'synth', spec: { type: 'silence', seconds: 1.4 } },
    answer: '없음', pool: lingPool, always: ['없음'], show: 4,
  }));
  return [...syl, ...short, ...long, ...pitch, ...ling, ...none];
}

export const lingOfKey = (key: string): LingId | undefined => LING_IDS.find((l) => LING_KEY[l] === key);
