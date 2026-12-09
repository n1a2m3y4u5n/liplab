import { describe, expect, it } from 'vitest';
import { trackFor } from '../components/lips/tracks';
import { cleanSay } from '../lips/say';
import { OTHER, PLACES, matchPlace } from './places';

describe('어디 가요: 적은 곳에 맞는 준비', () => {
  it('목록 이름은 그대로, 비슷한 곳은 가까운 준비로', () => {
    expect(matchPlace('은행')?.id).toBe('bank');
    expect(matchPlace('동네 약국')?.id).toBe('hospital');
    expect(matchPlace('주민센터')?.id).toBe('office');
    expect(matchPlace('미용실')?.id).toBe('restaurant');
    expect(matchPlace('회사 면접')?.id).toBe('meeting');
    expect(matchPlace('강의실')?.id).toBe('meeting');
    expect(matchPlace('친구 결혼식')?.id).toBe('hall');
    expect(matchPlace('집')?.id).toBe('home');
  });

  it('한 글자 이름은 그 글자만 적었을 때만 맞춘다', () => {
    expect(matchPlace('역')?.id).toBe('transit');
    expect(matchPlace('차례 기다리기')).toBeNull();
    expect(matchPlace('놀이터')).toBeNull();
    expect(matchPlace('   ')).toBeNull();
  });

  it('그곳에서 들을 말은 모두 한글이고 입모양 트랙이 만들어진다', () => {
    for (const p of [...PLACES, OTHER]) {
      expect(p.hear.length).toBeGreaterThanOrEqual(3);
      for (const w of p.hear) {
        expect(cleanSay(w)).toBe(w);
        expect(trackFor(w, 0.5).syllables.length).toBeGreaterThan(0);
      }
    }
  });
});
