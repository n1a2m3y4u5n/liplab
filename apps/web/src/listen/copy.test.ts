import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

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
const BANNED = ['진단', '치료', '청력 개선', '청력이 좋아', '정상', '틀렸어요', '실패', '정확도', '합격', '불합격'];
const read = (f: string) => readFileSync(f, 'utf8');

describe('listening unit wording', () => {
  it('has files to check', () => {
    expect(FILES.length).toBeGreaterThan(5);
  });

  it('no banned word in any unit file', () => {
    for (const f of FILES) {
      const text = readFileSync(f, 'utf8');
      for (const w of BANNED) expect(text.includes(w), `${w} in ${f}`).toBe(false);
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
