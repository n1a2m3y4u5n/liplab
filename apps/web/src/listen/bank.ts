import wordsJson from '../data/listen/words.json';
import sentencesJson from '../data/listen/sentences.json';
import numbersJson from '../data/listen/numbers.json';
import pitchJson from '../data/listen/pitch.json';
import type { Voice } from '../state/practice';
import { syllables } from './hangul';
import { shapeItems, type PitchPair } from './shapes';
import { SOUND_ITEMS, type SynthSpec } from './sounds';

/**
 * The listening units' item banks (data/listen/*.json, text + metadata only; audio comes from the clip index, or is
 * made on the device for L0 and Ling-6). Items are drafts until a speech-language reviewer signs them off
 * (02-learning-design §10).
 */
export type UnitId = 'L0' | 'L1' | 'L4' | 'L5' | 'L6' | 'L7';

export type SoundStep = 'detect' | 'identify' | 'count';
export type ShapeStep = 'syllables' | 'length' | 'pitch' | 'ling';
export type WordStep = 'w1' | 'w2' | 'w3';
export type SentenceStep = 'phrase' | 'sentence' | 'question';
/** L6 실생활: the L5 sentences, heard in babble, over a phone line, or as a public announcement. */
export type RealStep = 'noise' | 'phone' | 'pa';
export type NumberStep = 'price' | 'time' | 'number';
export type StepId = SoundStep | ShapeStep | WordStep | SentenceStep | RealStep | NumberStep;

export type WordItem = { kind: 'word'; id: string; step: WordStep; word: string; topic: string; alts: string[] };

export type KeySlot = { word: string; alt: string[] };
export type Reply = { text: string; says: string[] };
export type SentenceItem = {
  kind: 'sentence'; id: string; step: SentenceStep | RealStep; topic: string; text: string; keys: KeySlot[]; replies?: Reply[];
};

/** How a number is said: native 한·두·세, sino 일·이·삼, won 만 오천 원, day 월~일(1~7), digits 공일공 (one by one). */
export type NumberSys = 'native' | 'sino' | 'won' | 'day' | 'digits';
export type NumberGroup = {
  sys: NumberSys;
  value: number;
  /** counter after the number: 개, 시, 분, 층, 번, 호… */
  unit?: string;
  /** digits: how many digits the group has (keeps the leading 0 of 010) */
  len?: number;
  /** said as 반 (30 minutes) */
  half?: boolean;
  /** shown around the number in options ('부터', ' 방') */
  before?: string;
  after?: string;
};
export type NumberItem = {
  kind: 'number'; id: string; step: NumberStep; topic: string; text: string; ask: string; say: string; groups: NumberGroup[];
};

/** Where a pick item's sound comes from: a recorded clip (minus voices that don't fit it) or a generator. */
export type Source = { kind: 'clip'; text: string; skip?: Voice[] } | { kind: 'synth'; spec: SynthSpec };

/**
 * L0 and L1: one sound, a closed set of labelled answers (listen/pick.ts). `answer` and `pool` are option keys;
 * the deck shows the answer, `always`, and distractors (`near` first) up to `show`.
 */
export type PickItem = {
  kind: 'pick'; id: string; step: SoundStep | ShapeStep; topic: string; ask: string; src: Source;
  answer: string; pool: string[]; show: number; near?: string[]; always?: string[];
  /** keep the pool's order (1–4, 있음/없음) instead of shuffling */
  ordered?: boolean;
  /** what was played, in words, for the feedback ('포도', '가요?', '아주 작게') */
  said?: string;
  /** 높낮이: the same words the other way (question ↔ answer) */
  pair?: string;
};

export type Item = PickItem | WordItem | SentenceItem | NumberItem;

const stepOfWord = (w: string): WordStep => (['w1', 'w2', 'w3'] as const)[Math.min(3, syllables(w).length) - 1];

export const WORDS: WordItem[] = wordsJson.items.map((x): WordItem => ({ kind: 'word', ...x, step: stepOfWord(x.word) }));
export const SENTENCES: SentenceItem[] = (sentencesJson.items as unknown as Omit<SentenceItem, 'kind'>[]).map((x) => ({ kind: 'sentence', ...x }));
export const NUMBERS: NumberItem[] = (numbersJson.items as unknown as Omit<NumberItem, 'kind'>[]).map((x) => ({ kind: 'number', ...x }));

export const SOUNDS: PickItem[] = SOUND_ITEMS;
export const SHAPES: PickItem[] = shapeItems(WORDS, SENTENCES, pitchJson.items as PitchPair[]);

/** Topics that have public announcements: the 안내 방송 step keeps to them. */
export const PA_TOPICS = ['교통', '병원', '가게', '은행'];
const REAL_PREFIX: Record<RealStep, string> = { noise: 'n', phone: 't', pa: 'a' };
/** L6: every L5 phrase and sentence (not the questions, whose answer is a reply), once per sound condition. */
export const REAL: SentenceItem[] = (['noise', 'phone', 'pa'] as const).flatMap((step) =>
  SENTENCES.filter((s) => s.step !== 'question' && (step !== 'pa' || PA_TOPICS.includes(s.topic))).map((s): SentenceItem => ({
    ...s, id: `${REAL_PREFIX[step]}-${s.id}`, step,
  })),
);

export type StepDef = { id: StepId; label: string; short: string; lead: string };
export const STEPS: Record<UnitId, StepDef[]> = {
  L0: [
    { id: 'detect', label: '있음·없음', short: '있음·없음', lead: '아주 작은 소리가 났는지, 아무 소리도 없었는지 골라요.' },
    { id: 'identify', label: '무슨 소리', short: '무슨 소리', lead: '초인종, 전화벨, 물 끓는 소리처럼 집 안팎의 소리를 알아맞혀요.' },
    { id: 'count', label: '소리 수·길이', short: '수·길이', lead: '삐 소리나 두드리는 소리가 몇 번 났는지, 길었는지 짧았는지 들어요.' },
  ],
  L1: [
    { id: 'syllables', label: '음절 수', short: '음절 수', lead: '무슨 말인지 몰라도 괜찮아요. 소리가 몇 번 솟았는지 세어요.' },
    { id: 'length', label: '길이', short: '길이', lead: '낱말 하나처럼 짧은 말인지, 문장처럼 긴 말인지 들어요.' },
    { id: 'pitch', label: '높낮이', short: '높낮이', lead: '같은 말이라도 끝이 올라가면 질문, 내려가면 대답이에요.' },
    { id: 'ling', label: 'Ling-6', short: 'Ling-6', lead: '아, 이, 우, 음, 쉬, 스 여섯 소리가 들리는지, 서로 구별되는지 살펴봐요.' },
  ],
  L4: [
    { id: 'w1', label: '1음절', short: '한 글자', lead: '밥, 방, 밤처럼 소리 하나만 다른 한 글자 낱말이에요.' },
    { id: 'w2', label: '2음절', short: '두 글자', lead: '포도, 파도처럼 한 글자만 다른 두 글자 낱말이에요.' },
    { id: 'w3', label: '3음절', short: '세 글자', lead: '숟가락, 젓가락처럼 길어지면 앞뒤 소리가 도와줘요.' },
  ],
  L5: [
    { id: 'phrase', label: '구', short: '짧은 말', lead: '"물 좀 주세요"처럼 짧은 말에서 핵심어 하나를 찾아요.' },
    { id: 'sentence', label: '짧은 문장', short: '문장', lead: '문장 속 핵심어 한두 개를 듣고 맞는 문장을 골라요.' },
    { id: 'question', label: '질문에 답하기', short: '질문', lead: '질문을 듣고 알맞은 대답을 골라요. 의문사가 열쇠예요.' },
  ],
  L6: [
    { id: 'noise', label: '소음', short: '소음', lead: '여러 사람이 떠드는 소리 속에서 문장을 들어요. 맞히면 소음이 조금씩 커져요.' },
    { id: 'phone', label: '전화 음질', short: '전화', lead: '전화처럼 높은 소리와 낮은 소리를 잘라 낸 목소리로 들어요.' },
    { id: 'pa', label: '안내 방송', short: '방송', lead: '역이나 병원 안내 방송처럼 울리는 소리로 들어요. 신호음이 먼저 나와요.' },
  ],
  L7: [
    { id: 'price', label: '가격·개수', short: '가격', lead: '만 오천 원과 오만 원, 세 개와 네 개처럼 헷갈리는 수를 들어요.' },
    { id: 'time', label: '시간·날짜', short: '시간', lead: '몇 시 몇 분, 무슨 요일인지 들어요. 시와 분은 따로 채점해요.' },
    { id: 'number', label: '번호', short: '번호', lead: '층, 승강장 번호, 진료실 번호를 들어요.' },
  ],
};

export const UNIT_IDS = Object.keys(STEPS) as UnitId[];
export const UNIT_TAG: Record<UnitId, string> = { L0: 'l0', L1: 'l1', L4: 'l4', L5: 'l5', L6: 'l6', L7: 'l7' };
export const UNIT_NAME: Record<UnitId, string> = { L0: '생활 소리', L1: '말소리의 모양', L4: '낱말', L5: '구와 문장', L6: '실생활', L7: '숫자 듣기' };

const BANK: Record<UnitId, Item[]> = { L0: SOUNDS, L1: SHAPES, L4: WORDS, L5: SENTENCES, L6: REAL, L7: NUMBERS };

export function itemsFor(unit: UnitId, step?: StepId): Item[] {
  const all = BANK[unit];
  return step ? all.filter((x) => x.step === step) : all;
}

/** The text a clip is looked up by (the spoken word or sentence), or null for a sound made on the device. */
export const textOf = (it: Item): string | null =>
  it.kind === 'word' ? it.word : it.kind === 'pick' ? (it.src.kind === 'clip' ? it.src.text : null) : it.text;
/** The spoken text of a clip item ('' for a sound made on the device). */
export const spoken = (it: Item) => textOf(it) ?? '';
/** Made on the device: plays in every build, no recording needed. */
export const isSynth = (it: Item) => it.kind === 'pick' && it.src.kind === 'synth';

export const isUnit = (u: string | undefined): u is UnitId => !!u && (UNIT_IDS as string[]).includes(u);

/** An item by id. L6 ids carry their condition ('n-s-01'), so they never collide with the L5 sentence they reuse. */
export const findItem = (id: string): Item | undefined => UNIT_IDS.map((u) => BANK[u].find((x) => x.id === id)).find(Boolean);
