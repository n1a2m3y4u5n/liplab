/// <reference types="node" /> // vitest 5부터 node 타입을 따라 끌고 오지 않아 시험 파일에서 직접 부른다
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import * as copy from './copy';

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = join(HERE, '..');
const FILES = [
  ...readdirSync(HERE).filter((f) => /\.(ts|tsx|css)$/.test(f) && !f.endsWith('.test.ts')).map((f) => join(HERE, f)),
  join(SRC, 'screens/practice/Speak.tsx'),
  join(SRC, 'screens/practice/Speak.module.css'),
  join(SRC, 'data/speakSentences.ts'),
];
const BANNED = ['AI 발음 평가', '정확도', '정상', '합격', '틀렸어요', '진단', '치료'];

describe('참고 점수 wording (07-ml-avatar §2)', () => {
  it('keeps the three §2 lines verbatim', () => {
    expect(copy.FIXED_EXPLANATION).toBe(
      '이 점수는 앱의 음성 인식이 목표 문장을 얼마나 비슷하게 알아들었는지 보여 주는 참고값이에요. 발음이 맞는지, 말하기 능력이나 청력을 판정하지 않아요.',
    );
    expect(copy.LOW_COPY).toBe('이번에는 앱이 알아듣기 어려웠어요. 주변 소리나 마이크 거리 때문일 수도 있어요.');
    expect(copy.ABSTAIN_COPY).toBe('이번 녹음은 점수를 드리기 어려워요. 높낮이·크기 그래프를 참고해 주세요.');
    expect(copy.SCORE_NAME).toBe('참고 점수');
    expect(copy.BAND_COPY.low.headline).toBe(copy.LOW_COPY);
  });

  it('no banned word in any speaking file', () => {
    for (const f of FILES) {
      const text = readFileSync(f, 'utf8');
      for (const w of BANNED) expect(text.includes(w), `${w} in ${f}`).toBe(false);
    }
  });

  it('no number or percentage reaches the learner card', () => {
    const card = readFileSync(join(HERE, 'ReferenceCard.tsx'), 'utf8');
    expect(card).not.toMatch(/therapist\.(raw|display|mdc95)/);
    expect(card).not.toMatch(/%/);
    const strings = Object.values(copy).map((v) => (typeof v === 'string' ? v : JSON.stringify(v)));
    for (const s of strings) expect(s).not.toMatch(/\d+\s*(%|점)/);
  });

  it('no red: speaking styles use ink, never an error palette', () => {
    for (const f of FILES.filter((x) => x.endsWith('.css'))) {
      const css = readFileSync(f, 'utf8');
      expect(css).not.toMatch(/--(red|error|danger|wrong)\b/);
      expect(css).not.toMatch(/#(f00|ff0000)\b/i);
    }
    const card = readFileSync(join(HERE, 'ReferenceCard.module.css'), 'utf8');
    expect(card).not.toMatch(/coral|retry/);
  });
});
