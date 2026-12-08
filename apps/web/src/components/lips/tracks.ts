import { buildTrack, evaluate, segmentAt, type Params, type Segment, type Track } from '@liplab/avatar-motion';

/**
 * Engine tracks for the 2D mouth. Built once per (text, speed) and kept: a track is ~10 KB and takes ~1 ms to build.
 * Speed is the engine's own stretch (07-ml-avatar 4.6: 0.5× slows the speech, blinks and breathing keep their pace).
 * Lipreading mode: head rotation capped at 1°, brows softened.
 */
const cache = new Map<string, Track>();
export const SEED = 7;

export function trackFor(text: string, speed = 1): Track {
  const key = `${text}|${speed}`;
  let tr = cache.get(key);
  if (!tr) {
    tr = buildTrack(text, { preset: 'clear', speed, seed: SEED, mode: 'lipreading' });
    if (cache.size > 80) cache.delete(cache.keys().next().value!);
    cache.set(key, tr);
  }
  return tr;
}

/** The frame that best shows a segment: closure middle for ㅁㅂㅍ, 55 % into a vowel, the middle otherwise. */
export function momentOf(s: Segment): number {
  if (s.role === 'nucleus') return s.start + 0.55 * (s.end - s.start);
  return (s.start + s.end) / 2;
}

/** Params at the moment that defines `jamo` inside `word` (first match; glides by their symbol j / w). */
export function stillParams(word: string, jamo: string): Params {
  const tr = trackFor(word, 1);
  const s = tr.segments.find((x) => x.sym === jamo && x.syl >= 0) ?? tr.segments.find((x) => x.role === 'nucleus');
  return evaluate(tr, s ? momentOf(s) : tr.duration / 2);
}

/** The moment to stop on when stepping to syllable `k`: its vowel plateau. */
export function syllableMoment(tr: Track, k: number): number {
  const y = tr.syllables[k];
  if (!y) return 0;
  const [a, b] = y.nucleus;
  return a + 0.6 * (b - a);
}

/** What the learner is looking at during a segment, in plain words (null in rests and pauses). */
const VOWEL_NOTE: Record<string, string> = {
  ㅏ: '턱이 크게 내려가요',
  ㅓ: 'ㅏ보다 덜 벌려요',
  ㅗ: '입술을 앞으로 내밀어요',
  ㅜ: '작고 둥글게 모여요',
  ㅡ: '옆으로 평평하게',
  ㅣ: '입꼬리가 옆으로 가요',
  ㅔ: '조금 벌리고 옆으로',
  ㅐ: '조금 벌리고 옆으로',
};
export function segmentNote(s: Segment | undefined): string | null {
  if (!s || s.syl < 0) return null;
  switch (s.cls) {
    case 'bilabial':
      return s.role === 'coda' ? '입술을 닫은 채 끝나요' : '입술이 닫혀요';
    case 'aspiration':
      return s.sym === 'ㅍʰ' ? '입술이 떨어지고 바람이 먼저 나와요' : '바람이 나와요';
    case 'alveolar':
    case 'liquid':
      return '혀끝이 윗니 뒤에 닿아요';
    case 'sibilant':
    case 'affricate':
      return '이가 가까이 보여요';
    case 'velar':
    case 'glottal':
      return '입 안쪽이라 보이지 않아요';
    case 'glide':
      return s.sym === 'j' ? 'ㅣ처럼 옆으로 시작해요' : s.sym === 'w' ? 'ㅜ처럼 둥글게 시작해요' : 'ㅡ처럼 시작해요';
    case 'vowel':
      return VOWEL_NOTE[s.sym] ?? null;
    default:
      return null;
  }
}

/** The jamo shown for a segment (aspiration releases show as their consonant). */
export const segmentJamo = (s: Segment | undefined) => (s && s.syl >= 0 ? (s.sym === 'j' ? 'ㅣ' : s.sym === 'w' ? 'ㅜ' : s.sym === 'ɰ' ? 'ㅡ' : s.sym.replace('ʰ', '')) : null);

export { segmentAt };
