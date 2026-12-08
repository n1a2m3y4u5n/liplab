/**
 * Lipreading lesson content beyond the lesson cards in data/curriculum.ts (LIP_LESSONS): what the mouth says in the
 * viewer, which pairs to compare side by side, and the practice sets. Whether two options look the same is never
 * written here by hand; visemes.ts `looksSame` decides it, so the deck, the log and the progress view agree.
 *
 * Sets go from visibly different look classes (between) to the lesson's own contrasts (within). Context items give a
 * short cue that settles sounds the lips cannot (말/발/팔: '사람이 타는 동물').
 */
export type LipPair = { a: string; b: string; note: string };
export type ContextItem = { options: string[]; answer: string; cue: string };
export type LipContent = {
  /** what the mouth can say in the viewer (first = default) */
  words: string[];
  /** the moment that defines each jamo's still shape: a word and which jamo in it (`from`: a glide's start, drawn dashed) */
  still: Record<string, { word: string; jamo: string; from?: string }>;
  /** side-by-side comparisons */
  pairs: LipPair[];
  practice: { between: string[][]; within: string[][]; context?: ContextItem[] };
  /** what the comparison should teach when two sounds look the same */
  same?: string;
};

export const LIP_CONTENT: Record<string, LipContent> = {
  closed: {
    words: ['바다', '엄마', '아파요', '마', '바', '파'],
    still: { ㅁ: { word: '마', jamo: 'ㅁ' }, ㅂ: { word: '바', jamo: 'ㅂ' }, ㅍ: { word: '파', jamo: 'ㅍ' } },
    pairs: [
      { a: '바', b: '마', note: '둘 다 입술이 한 번 닫혀요. 입만 보고는 같아요.' },
      { a: '바', b: '파', note: 'ㅍ은 입술이 떨어진 뒤 바람이 먼저 나와서 모음이 조금 늦게 와요. 아주 작은 차이예요.' },
      { a: '바', b: '다', note: 'ㅂ은 입술이 닫히고, ㄷ은 입술이 열린 채 혀끝이 윗니 뒤에 닿아요.' },
    ],
    practice: {
      between: [['바', '아', '사'], ['마', '나'], ['파', '하', '다'], ['아빠', '아까'], ['보', '오']],
      within: [['마', '바', '파'], ['모', '보', '포']],
      context: [{ options: ['말', '발', '팔'], answer: '말', cue: '사람이 타는 동물' }],
    },
    same: '입술이 닫히는 소리는 입만 보고는 같아요. 떨어지는 순간을 보고, 앞뒤 말로 알아요.',
  },
  round: {
    words: ['우유', '오이', '오', '우', '유'],
    still: { ㅗ: { word: '오', jamo: 'ㅗ' }, ㅜ: { word: '우', jamo: 'ㅜ' }, ㅠ: { word: '유', jamo: 'ㅜ', from: 'j' } },
    pairs: [
      { a: '오', b: '우', note: 'ㅗ는 입술을 더 앞으로 내밀고 입 안이 넓어요. ㅜ는 더 작고 더 둥글어요. 옆모습에서 잘 보여요.' },
      { a: '우', b: '유', note: 'ㅠ는 ㅣ처럼 옆으로 편 입에서 시작해 ㅜ로 모여요. 시작 모양을 봐요.' },
      { a: '오', b: '아', note: 'ㅏ는 턱이 내려가고 입술이 모이지 않아요.' },
    ],
    practice: {
      between: [['오', '아'], ['우', '이'], ['구', '기'], ['모', '미']],
      within: [['오', '우'], ['우', '유'], ['고', '구'], ['오이', '우유']],
    },
  },
  spread: {
    words: ['이', '으', '에', '애', '김치'],
    still: { ㅣ: { word: '이', jamo: 'ㅣ' }, ㅡ: { word: '으', jamo: 'ㅡ' }, ㅔ: { word: '에', jamo: 'ㅔ' }, ㅐ: { word: '애', jamo: 'ㅐ' } },
    pairs: [
      { a: '이', b: '으', note: 'ㅣ는 입꼬리가 더 옆으로 가고 윗니가 보여요. ㅡ는 덜 펴져요.' },
      { a: '이', b: '에', note: 'ㅔ는 ㅣ보다 턱이 조금 더 내려가요.' },
      { a: '에', b: '애', note: '둘은 입모양이 같아요. 말할 때도 거의 같게 소리 나요.' },
    ],
    practice: {
      between: [['이', '우'], ['이', '아'], ['비', '부'], ['시', '소']],
      within: [['이', '으'], ['이', '에'], ['비', '베'], ['에', '애']],
    },
    same: 'ㅔ와 ㅐ는 입모양이 같아요. 앞뒤 말로 알아요.',
  },
  open: {
    words: ['아', '어', '가방', '나무'],
    still: { ㅏ: { word: '아', jamo: 'ㅏ' }, ㅓ: { word: '어', jamo: 'ㅓ' } },
    pairs: [
      { a: '아', b: '어', note: 'ㅏ가 턱이 더 내려가요. ㅓ는 덜 벌리고 입술이 살짝 앞으로 나와요.' },
      { a: '아', b: '이', note: 'ㅏ는 위아래로, ㅣ는 옆으로 벌려요.' },
    ],
    practice: {
      between: [['아', '이'], ['아', '우'], ['바', '비'], ['가', '구']],
      within: [['아', '어'], ['가', '거'], ['나', '너'], ['마', '머']],
    },
  },
  teeth: {
    words: ['사', '자', '차', '감사', '시소'],
    still: { ㅅ: { word: '사', jamo: 'ㅅ' }, ㅈ: { word: '자', jamo: 'ㅈ' }, ㅊ: { word: '차', jamo: 'ㅊ' } },
    pairs: [
      { a: '사', b: '자', note: '이가 가까이 보이는 건 같아요. ㅈ은 입술이 아주 조금 앞으로 나와요.' },
      { a: '사', b: '바', note: 'ㅅ은 이 사이가 살짝 보이고, ㅂ은 입술이 닫혀요.' },
    ],
    practice: {
      between: [['사', '바'], ['수', '무'], ['시', '비'], ['자', '마'], ['초', '포']],
      within: [['사', '자', '차'], ['소', '조', '초']],
      context: [{ options: ['차', '자', '사'], answer: '차', cue: '길에서 타고 다니는 것' }],
    },
    same: 'ㅅ·ㅈ·ㅊ은 입으로 비슷해요. 소리와 앞뒤 말이 함께 필요해요.',
  },
  hidden: {
    words: ['가', '카', '하', '아', '고기'],
    still: { ㄱ: { word: '가', jamo: 'ㄱ' }, ㅋ: { word: '카', jamo: 'ㅋ' }, ㅎ: { word: '하', jamo: 'ㅎ' }, ㅇ: { word: '앙', jamo: 'ㅇ' } },
    pairs: [
      { a: '가', b: '아', note: 'ㄱ은 혀 뒤쪽에서 나서 입술에 드러나지 않아요. 입만 보고는 같아요.' },
      { a: '가', b: '하', note: 'ㅎ은 목에서 바람이 나와요. 입모양은 뒤 모음을 따라가요.' },
      { a: '가', b: '바', note: 'ㅂ은 입술이 닫혀서 보여요. ㄱ은 보이지 않아요.' },
    ],
    practice: {
      between: [['가', '바'], ['고', '보'], ['하', '마'], ['아', '사'], ['기', '비']],
      within: [['가', '카', '하', '아'], ['고', '코', '호', '오']],
      context: [{ options: ['공', '콩'], answer: '콩', cue: '밥에 넣어 먹는 작은 알' }],
    },
    same: 'ㄱ·ㅋ·ㅎ·ㅇ은 입으로 보이지 않아요. 이건 입모양의 한계예요. 소리와 앞뒤 말이 알려 줘요.',
  },
};

/** Lesson id → the look class it teaches (progress). */
export const LESSON_CLASS = { closed: 'lips', round: 'round', spread: 'spread', open: 'open', teeth: 'teeth', hidden: 'hidden' } as const;
export type LessonId = keyof typeof LESSON_CLASS;
export const LESSON_IDS = Object.keys(LESSON_CLASS) as LessonId[];
