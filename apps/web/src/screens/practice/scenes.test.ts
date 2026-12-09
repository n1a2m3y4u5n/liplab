import { describe, expect, it } from 'vitest';
import { PACKS } from '../../data/curriculum';
import { SCENES, choicesFor, partsOf } from './scenes';

describe('상황 대화 수업 자료', () => {
  for (const s of Object.values(SCENES)) {
    it(`${s.title}: 보기 셋은 서로 다르고, 정답 하나만 문장 안에 있다`, () => {
      s.phrases.forEach((p, i) => {
        const c = choicesFor(s, i);
        expect(c).toHaveLength(3);
        expect(new Set(c).size).toBe(3);
        expect(c.filter((k) => p.text.includes(k))).toEqual([p.key]);
      });
    });
    it(`${s.title}: 꼭 잡을 말은 문장 안에 있고, 칸은 셋, 되묻기 장면은 셋`, () => {
      s.phrases.forEach((p) => expect(p.text).toContain(p.key));
      expect(partsOf(s)).toHaveLength(3);
      expect(s.scenarios).toHaveLength(3);
      s.scenarios.forEach((x) => {
        expect(x.heard).toContain(null);
        expect(x.options[x.best]).toBeTruthy();
      });
    });
    it(`${s.title}: 열린 수업으로 표시돼 있다(숙제 고르기와 같은 목록)`, () => {
      expect(PACKS.find((p) => p.id === s.id)?.ready).toBe(true);
    });
  }
});
