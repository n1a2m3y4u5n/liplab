/**
 * 말하기 S5 '문장 읽기' (speaking track, sentence reading). Each sentence is read aloud and sent to the D-GOP
 * reference scorer (docs/decisions/0008). Rules for adding a sentence:
 * - Hangul syllables, spaces and . , ? ! only — no digits or Latin letters (the scorer's pronunciation labels do not
 *   read numbers out; it would refuse the sentence). apps/scorer/tests/test_jamo.py checks every text here.
 * - Short everyday sentences (≤ 16 syllables) so a reading stays well under 10 s (latency target, 07-ml-avatar §2).
 * - Practice content, not a test: nothing here is used to judge hearing or speech.
 */
export type SpeakSentence = { id: string; text: string };
export type SentenceSet = { id: string; title: string; where: string; sentences: SpeakSentence[] };

export const SENTENCE_SETS: SentenceSet[] = [
  {
    id: 'daily',
    title: '인사와 부탁',
    where: '처음 만날 때 · 다시 들을 때',
    sentences: [
      { id: 'daily.01', text: '안녕하세요.' },
      { id: 'daily.02', text: '천천히 말해 주세요.' },
      { id: 'daily.03', text: '다시 한번 말해 주시겠어요?' },
      { id: 'daily.04', text: '글로 써 주실 수 있나요?' },
      { id: 'daily.05', text: '오늘 날씨가 좋네요.' },
      { id: 'daily.06', text: '도와주셔서 고맙습니다.' },
    ],
  },
  {
    id: 'clinic',
    title: '병원과 약국',
    where: '접수 · 진료 · 약 받기',
    sentences: [
      { id: 'clinic.01', text: '예약하고 왔어요.' },
      { id: 'clinic.02', text: '머리가 아파요.' },
      { id: 'clinic.03', text: '어제부터 열이 났어요.' },
      { id: 'clinic.04', text: '이 약은 언제 먹어요?' },
      { id: 'clinic.05', text: '진료비는 어디서 내요?' },
    ],
  },
  {
    id: 'shop',
    title: '가게와 식당',
    where: '주문 · 계산',
    sentences: [
      { id: 'shop.01', text: '이거 얼마예요?' },
      { id: 'shop.02', text: '물 좀 주세요.' },
      { id: 'shop.03', text: '카드로 계산할게요.' },
      { id: 'shop.04', text: '포장해 주세요.' },
      { id: 'shop.05', text: '메뉴판 좀 보여 주세요.' },
    ],
  },
];

export const ALL_SENTENCES: SpeakSentence[] = SENTENCE_SETS.flatMap((s) => s.sentences);

/** The speaking unit this feature lives in (data/curriculum.ts S5 '낱말·문장'). */
export const SENTENCE_UNIT = {
  id: 'S5',
  title: '문장 읽기',
  what: '짧은 문장을 소리 내어 읽고, 그래프와 참고 점수를 봐요.',
  feedback: '높낮이·크기 그래프 + 참고 점수',
} as const;
