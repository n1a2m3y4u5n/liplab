import { describe, expect, it } from 'vitest';
import { PACKS } from '../../data/curriculum';
import { STARTER_CARDS } from '../../state/cards';
import { packFor } from '../cards/prep';
import { MEETING_CARD_IDS, PHONE_CARD_IDS, SCENES, choicesFor, partsOf } from './scenes';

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
    it(`${s.title}: 새로 담는 카드는 그 장면의 묶음으로 간다`, () => {
      expect(s.situation).toBe(s.id);
    });
  }
});

describe('3단계 여러 사람과 전화(인공와우 사용자 3차 채점 5번)', () => {
  const textOf = (id: string) => STARTER_CARDS.find((c) => c.id === id)!.text;
  it('회의: 날짜를 바꾸는 말 두 문장이 들어 있고, 되묻기 하나는 둘 중 하나로 묻기가 답이다', () => {
    const m = SCENES.meeting;
    const texts = m.phrases.map((p) => p.text);
    expect(texts).toContain('이번 건 금요일까지 가능할까요?');
    expect(texts).toContain('회의를 2시에서 3시로 옮길게요.');
    const either = m.scenarios.filter((x) => x.options[x.best]!.kind === 'either');
    expect(either.map((x) => x.options[x.best]!.text)).toEqual(['금요일이요, 목요일이요?']);
  });
  it('회의 카드는 모든 카드의 회의 4장을 글자 그대로 쓴다', () => {
    for (const id of MEETING_CARD_IDS) {
      expect(STARTER_CARDS.find((c) => c.id === id)?.situation).toBe('meeting');
      expect(SCENES.meeting.cards).toContain(textOf(id));
    }
  });
  it('전화: 입이 안 보이는 곳이라 call, 카드는 모든 카드의 전화 4장', () => {
    expect(SCENES.phone.call).toBe(true);
    expect(SCENES.meeting.call).toBeFalsy();
    for (const id of PHONE_CARD_IDS) {
      expect(STARTER_CARDS.find((c) => c.id === id)?.situation).toBe('phone');
      expect(SCENES.phone.cards).toContain(textOf(id));
    }
  });
  it('장소 준비 회의·수업은 회의 수업으로 잇는다', () => {
    expect(packFor('meeting')?.id).toBe('meeting');
    expect(packFor('hospital')?.id).toBe('hospital');
    expect(packFor('restaurant')).toBeNull();
  });
});
