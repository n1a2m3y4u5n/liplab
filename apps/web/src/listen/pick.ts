import type { Band } from '../components/Doka';
import type { PickItem } from './bank';
import { shuffle } from './rand';

/**
 * The answers of the 'pick' units (L0 생활 소리, L1 말소리의 모양): a closed set of labelled choices. Every option has a
 * `key` that goes into the practice log as-is, so it follows the log's rule (1–4 Hangul syllables, no spaces); what the
 * learner reads is `label` (+ `sub`). Options never change their meaning between units: '없음' is "no sound" in both.
 */
export type PickOption = {
  key: string;
  label: string;
  /** a second line: the sound written out (딩동), or what to listen for (끝이 올라가요) */
  sub?: string;
  /** colour of the sound's band, for sounds with one (Ling-6) */
  band?: Band;
  /** drawn beside the label: beats (counts, syllables), the end of a pitch line, a long or short bar */
  glyph?: { dots: number } | { arrow: 'up' | 'down' } | { bar: 'short' | 'long' };
};

const o = (key: string, label: string, rest: Omit<PickOption, 'key' | 'label'> = {}): PickOption => ({ key, label, ...rest });

export const PICK: Record<string, PickOption> = Object.fromEntries(
  [
    // L0 있음·없음 (and Ling-6's "no sound")
    o('있음', '있었어요'),
    o('없음', '없었어요'),
    // L0 무슨 소리
    o('초인종', '초인종', { sub: '딩동' }),
    o('전화벨', '전화벨', { sub: '따르릉' }),
    o('레인지', '전자레인지', { sub: '땡' }),
    o('알람', '알람', { sub: '삐삐삐삐' }),
    o('주전자', '주전자', { sub: '삐—' }),
    o('물끓음', '물 끓는 소리', { sub: '보글보글' }),
    o('노크', '문 두드림', { sub: '똑똑똑' }),
    o('경적', '자동차 경적', { sub: '빵빵' }),
    // L0 소리 수·길이
    o('한번', '한 번', { glyph: { dots: 1 } }),
    o('두번', '두 번', { glyph: { dots: 2 } }),
    o('세번', '세 번', { glyph: { dots: 3 } }),
    o('네번', '네 번', { glyph: { dots: 4 } }),
    o('짧게', '짧게', { glyph: { bar: 'short' } }),
    o('길게', '길게', { glyph: { bar: 'long' } }),
    // L1 음절 수 · 길이 · 높낮이
    o('한음절', '한 음절', { glyph: { dots: 1 } }),
    o('두음절', '두 음절', { glyph: { dots: 2 } }),
    o('세음절', '세 음절', { glyph: { dots: 3 } }),
    o('짧은말', '짧은 말', { sub: '낱말 하나', glyph: { bar: 'short' } }),
    o('긴말', '긴 말', { sub: '문장', glyph: { bar: 'long' } }),
    o('질문', '질문', { sub: '끝이 올라가요', glyph: { arrow: 'up' } }),
    o('대답', '대답', { sub: '끝이 내려가요', glyph: { arrow: 'down' } }),
    // L1 Ling-6
    o('아', '아', { band: 'mid' }),
    o('이', '이', { band: 'mid' }),
    o('우', '우', { band: 'low' }),
    o('음', '음', { band: 'low' }),
    o('쉬', '쉬', { band: 'mid' }),
    o('스', '스', { band: 'high' }),
  ].map((x) => [x.key, x]),
);

export const pickLabel = (key: string) => PICK[key]?.label ?? key;

export type PickChoice = { options: string[]; answer: number };

/**
 * The options for one showing: the answer, the keys the item always offers, then distractors (`near` ones first: the
 * sounds most often confused with it), up to `show`. Ordered sets (counts, 있음/없음) keep their natural order; the rest
 * are shuffled, with an 'always' key (Ling-6's 없음) kept last.
 */
export function pickOptions(it: Pick<PickItem, 'answer' | 'pool' | 'show' | 'near' | 'always' | 'ordered'>, r: () => number): PickChoice {
  const always = it.always ?? [];
  const fixed = new Set([it.answer, ...always]);
  const room = Math.max(0, it.show - fixed.size);
  const near = shuffle((it.near ?? []).filter((k) => !fixed.has(k) && it.pool.includes(k)), r);
  const rest = shuffle(it.pool.filter((k) => !fixed.has(k) && !near.includes(k)), r);
  // one near neighbour, then the others at random (a second near one only when nothing else is left)
  const pick = [...near.slice(0, 1), ...rest, ...near.slice(1)].slice(0, room);
  let options: string[];
  if (it.ordered) options = it.pool.filter((k) => fixed.has(k) || pick.includes(k));
  else options = [...shuffle([it.answer, ...pick].filter((k) => !always.includes(k)), r), ...always];
  return { options, answer: options.indexOf(it.answer) };
}
