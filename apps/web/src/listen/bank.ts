import wordsJson from '../data/listen/words.json';
import sentencesJson from '../data/listen/sentences.json';
import numbersJson from '../data/listen/numbers.json';
import { syllables } from './hangul';

/**
 * The three listening units' item banks (data/listen/*.json, text + metadata only; audio comes from the clip index).
 * Items are drafts until a speech-language reviewer signs them off (02-learning-design §10).
 */
export type UnitId = 'L4' | 'L5' | 'L7';

export type WordStep = 'w1' | 'w2' | 'w3';
export type SentenceStep = 'phrase' | 'sentence' | 'question';
export type NumberStep = 'price' | 'time' | 'number';
export type StepId = WordStep | SentenceStep | NumberStep;

export type WordItem = { kind: 'word'; id: string; step: WordStep; word: string; topic: string; alts: string[] };

export type KeySlot = { word: string; alt: string[] };
export type Reply = { text: string; says: string[] };
export type SentenceItem = {
  kind: 'sentence'; id: string; step: SentenceStep; topic: string; text: string; keys: KeySlot[]; replies?: Reply[];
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

export type Item = WordItem | SentenceItem | NumberItem;

const stepOfWord = (w: string): WordStep => (['w1', 'w2', 'w3'] as const)[Math.min(3, syllables(w).length) - 1];

export const WORDS: WordItem[] = wordsJson.items.map((x): WordItem => ({ kind: 'word', ...x, step: stepOfWord(x.word) }));
export const SENTENCES: SentenceItem[] = (sentencesJson.items as unknown as Omit<SentenceItem, 'kind'>[]).map((x) => ({ kind: 'sentence', ...x }));
export const NUMBERS: NumberItem[] = (numbersJson.items as unknown as Omit<NumberItem, 'kind'>[]).map((x) => ({ kind: 'number', ...x }));

export type StepDef = { id: StepId; label: string; short: string; lead: string };
export const STEPS: Record<UnitId, StepDef[]> = {
  L4: [
    { id: 'w1', label: '1음절', short: '한 글자', lead: '밥·방·밤처럼 소리 하나만 다른 한 글자 낱말이에요.' },
    { id: 'w2', label: '2음절', short: '두 글자', lead: '포도·파도처럼 한 글자만 다른 두 글자 낱말이에요.' },
    { id: 'w3', label: '3음절', short: '세 글자', lead: '숟가락·젓가락처럼 길어지면 앞뒤 소리가 도와줘요.' },
  ],
  L5: [
    { id: 'phrase', label: '구', short: '짧은 말', lead: '"물 좀 주세요"처럼 짧은 말에서 핵심어 하나를 찾아요.' },
    { id: 'sentence', label: '짧은 문장', short: '문장', lead: '문장 속 핵심어 한두 개를 듣고 맞는 문장을 골라요.' },
    { id: 'question', label: '질문에 답하기', short: '질문', lead: '질문을 듣고 알맞은 대답을 골라요. 의문사가 열쇠예요.' },
  ],
  L7: [
    { id: 'price', label: '가격·개수', short: '가격', lead: '만 오천 원과 오만 원, 세 개와 네 개처럼 헷갈리는 수를 들어요.' },
    { id: 'time', label: '시간·날짜', short: '시간', lead: '몇 시 몇 분, 무슨 요일인지 들어요. 시와 분은 따로 채점해요.' },
    { id: 'number', label: '번호', short: '번호', lead: '층, 승강장 번호, 진료실 번호를 들어요.' },
  ],
};

export const UNIT_TAG: Record<UnitId, string> = { L4: 'l4', L5: 'l5', L7: 'l7' };
export const UNIT_NAME: Record<UnitId, string> = { L4: '낱말', L5: '구·문장', L7: '숫자 듣기' };

export function itemsFor(unit: UnitId, step?: StepId): Item[] {
  const all: Item[] = unit === 'L4' ? WORDS : unit === 'L5' ? SENTENCES : NUMBERS;
  return step ? all.filter((x) => x.step === step) : all;
}

/** The text a clip is looked up by: the spoken word or sentence. */
export const spoken = (it: Item) => (it.kind === 'word' ? it.word : it.text);

export const isUnit = (u: string | undefined): u is UnitId => u === 'L4' || u === 'L5' || u === 'L7';

export const findItem = (id: string): Item | undefined =>
  (WORDS as Item[]).find((x) => x.id === id) ?? SENTENCES.find((x) => x.id === id) ?? NUMBERS.find((x) => x.id === id);
