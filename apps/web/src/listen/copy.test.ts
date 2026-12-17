/// <reference types="node" /> // vitest 5부터 node 타입을 따라 끌고 오지 않아 시험 파일에서 직접 부른다
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { NOT_CARE, NOT_CARE_PHRASE } from './notice';

/**
 * Wording rules for the listening units (02-learning-design §10, repo CLAUDE.md): listening practice never claims to
 * diagnose or treat, never calls a wrong answer wrong in red words, and labels every clip as a machine voice.
 */
const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = join(HERE, '..');
const DIRS = [HERE, join(SRC, 'screens/practice/units'), join(SRC, 'data/listen')];
const FILES = DIRS.filter(existsSync).flatMap((d) =>
  readdirSync(d).filter((f) => /\.(ts|tsx|css|json)$/.test(f) && !f.endsWith('.test.ts')).map((f) => join(d, f)),
);
/** 오늘의 듣기 연습(사다리)과 그 마침 화면도 같은 말 규칙을 따른다 */
const SESSION_DIR = join(SRC, 'session');
const PRACTICE = [
  ...['screens/Session.tsx', 'screens/Session.module.css', 'screens/Done.tsx', 'screens/Done.module.css'].map((f) => join(SRC, f)),
  ...readdirSync(SESSION_DIR).filter((f) => /\.tsx?$/.test(f) && !f.includes('.test.')).map((f) => join(SESSION_DIR, f)),
];
const BANNED = ['진단', '치료', '청력 개선', '청력이 좋아', '정상', '틀렸어요', '실패', '정확도', '합격', '불합격'];
const read = (f: string) => readFileSync(f, 'utf8');
/** 허용하는 것은 고지 문구 하나뿐: '진단·치료하지 않아요'(listen/notice). 그 밖의 '진단'·'치료'는 모두 막는다 */
const withoutNotice = (text: string) => text.split(NOT_CARE_PHRASE).join('');

describe('listening unit wording', () => {
  it('has files to check', () => {
    expect(FILES.length).toBeGreaterThan(5);
  });

  it('단원 파일, 연습·마침 화면, 연습 코드 어디에도 금지어가 없다', () => {
    for (const f of [...FILES, ...PRACTICE]) {
      const text = withoutNotice(readFileSync(f, 'utf8'));
      for (const w of BANNED) expect(text.includes(w), `${w} in ${f}`).toBe(false);
    }
  });

  it('의료 낱말은 고지 문구 그대로일 때만 허용하고, 그 문구는 하지 않는다는 말이다', () => {
    expect(NOT_CARE_PHRASE).toBe('진단·치료하지 않아요');
    expect(NOT_CARE).toContain(NOT_CARE_PHRASE);
    // 문구를 조금이라도 바꾸면(예: '진단합니다', '치료 효과') 허용 밖이라 위 시험이 잡는다
    for (const bad of ['진단해요', '치료 효과', '진단·치료해요']) {
      expect(BANNED.some((w) => withoutNotice(bad).includes(w)), bad).toBe(true);
    }
  });

  it('연습 화면과 마침 화면에 고지가 한 줄로 있다', () => {
    for (const f of ['screens/Session.tsx', 'screens/Done.tsx']) {
      const text = read(join(SRC, f));
      expect(text, f).toContain("import { NOT_CARE } from '../listen/notice'");
      expect(text, f).toMatch(/<p className=\{css\.notice\}>\{NOT_CARE\}<\/p>/);
    }
  });

  it('no exclamation marks in what the learner reads', () => {
    for (const f of FILES.filter((x) => x.endsWith('.tsx') || x.endsWith('.json'))) {
      const strings = readFileSync(f, 'utf8').match(/[가-힣][^'"`<>{}]*!/g) ?? [];
      expect(strings, f).toEqual([]);
    }
  });

  it('every screen that plays a clip says it is a machine voice', () => {
    const screens = FILES.filter((f) => f.endsWith('.tsx') && /Practice|Pad/.test(f));
    expect(screens.length).toBeGreaterThan(0);
    expect(screens.some((f) => readFileSync(f, 'utf8').includes('기계 생성 음성'))).toBe(true);
  });

  it('a level is never a hearing test: 청력검사 is only ever said to be not one', () => {
    for (const f of FILES) {
      const text = read(f);
      const all = text.match(/청력\s?검사/g) ?? [];
      const denied = text.match(/청력검사가 아니에요/g) ?? [];
      expect(all.length, f).toBe(denied.length);
    }
    // the screens where a sound is played quieter, or a noise is set against speech, say so
    const home = read(join(SRC, 'screens/practice/units/UnitHome.tsx'));
    for (const u of ['L0', 'L1', 'L6']) expect(home, u).toMatch(new RegExp(`${u}: '[^']*청력검사가 아니에요`));
  });

  it('every sound made on the device is labelled as made, wherever it plays', () => {
    const practice = read(join(SRC, 'screens/practice/units/UnitPractice.tsx'));
    expect(practice).toContain("isSynth(it)) return '기계로 만든 소리'");
    expect(practice).toMatch(/L0: '소리는 모두 기계로 만든 소리예요/);
    expect(practice).toMatch(/L1: '[^']*여섯 소리는 기계로 만든 소리예요/); // Ling-6, said in plain words on screen
    const home = read(join(SRC, 'screens/practice/units/UnitHome.tsx'));
    expect(home).toMatch(/L0: '소리는 모두 기계로 만든 소리예요/);
    expect(home).toMatch(/L1: '[^']*기계로 만든 소리예요/);
    // L6 changes recorded machine voices: still said to be machine voices, with what was done to them
    expect(practice).toContain('기계 생성 음성, ${VOICE_NAME');
  });

  it('no red: wrong answers use the calm retry tone', () => {
    for (const f of FILES.filter((x) => x.endsWith('.css'))) {
      const css = readFileSync(f, 'utf8');
      expect(css, f).not.toMatch(/--(red|error|danger|wrong)\b/);
      expect(css, f).not.toMatch(/#[0-9a-f]{3,8}\b/i); // tokens only
    }
  });
});
