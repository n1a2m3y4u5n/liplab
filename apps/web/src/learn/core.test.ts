import { describe, expect, it } from 'vitest';
import { LIP_LESSONS } from '../data/curriculum';
import { LADDER } from '../session/plan';
import { LADDER_LEVEL, LISTEN_LEVELS, doneWord, lipsTrack, speakTrack, talkTrack } from './core';

const DAY = 86_400_000;
const T0 = Date.UTC(2026, 11, 1, 9);

describe('진도 숫자의 이름', () => {
  it('상황 대화만 해 본 수업, 나머지는 익숙해진 수업', () => {
    expect(doneWord('listen')).toBe('익숙해진 수업');
    expect(doneWord('lips')).toBe('익숙해진 수업');
    expect(doneWord('speak')).toBe('익숙해진 수업');
    expect(doneWord('talk')).toBe('해 본 수업');
    expect(talkTrack({}).word).toBe('해 본 수업');
  });
});

describe('독화 트랙', () => {
  it('처음이면 1단계, 다음은 첫 수업 보기', () => {
    const t = lipsTrack([], {});
    expect(t.at).toBe(0);
    expect(t.next?.to).toBe(`/practice/lips/${LIP_LESSONS[0]!.id}`);
    expect(t.levels).toHaveLength(3);
    expect(t.levels[2]!.soon).toBe(true);
    // 진도는 2단계 고르기에서 익숙해진 것만 센다. 1단계 '봤어요'는 따로, 문장 읽기(곧 열림)는 넣지 않는다
    expect(t.total).toBe(LIP_LESSONS.length);
    expect(t.done).toBe(0);
    expect(t.levels[0]!.word).toBe('본 수업');
    expect(t.levels[0]!.tally).toBe(false);
  });
  it('수업을 다 보면 2단계, 다음은 첫 고르기. 보기만 해서는 진도가 오르지 않는다', () => {
    const played = Object.fromEntries(LIP_LESSONS.map((l) => [l.id, 1]));
    const t = lipsTrack([], played);
    expect(t.at).toBe(1);
    expect(t.next?.to).toBe(`/practice/lips/${LIP_LESSONS[0]!.id}/practice`);
    expect(t.levels[0]!.done).toBe(LIP_LESSONS.length);
    expect(t.levels[0]!.items[0]!.value).toBe('봤어요');
    expect(t.done).toBe(0);
  });
  it('하던 고르기(연습 중)가 있으면 새 수업보다 그것을 먼저 이어 간다', () => {
    const at = Date.UTC(2026, 11, 1, 9);
    const trials = Array.from({ length: 3 }, (_, i) => ({
      at: at + i * 1000, contrast: 'x', options: ['오', '우'], answer: '오', picked: '오', correct: true, retest: false, hinted: false, ms: 900, voice: 'f1' as const,
    }));
    const t = lipsTrack([{ id: 's1', unit: 'lips:round', title: 't', focus: 'f', startedAt: at, endedAt: at + 60_000, trials, effort: null }], {});
    expect(t.at).toBe(0); // 아직 안 본 입모양 수업이 남아 있어도
    expect(t.next?.to).toBe('/practice/lips/round/practice');
  });
});

describe('말하기 트랙: 판정 기록(다른 날 두 번 알맞게)으로 센다', () => {
  const twice = [T0, T0 + DAY];
  it('처음이면 목소리부터. 입모양 거울(판정 없는 도구)은 진도에 넣지 않는다', () => {
    const t = speakTrack({});
    expect(t.at).toBe(0);
    expect(t.next?.key).toBe('speak:S1');
    expect(t.total).toBe(5);
    const mirror = t.levels.flatMap((l) => l.items).find((i) => i.key === 'speak:mirror')!;
    expect(mirror.counts).toBe(false);
  });
  it('한 날만 해냈으면 해낸 날 1/2, 익숙해지지 않는다', () => {
    const t = speakTrack({ S1: [T0] });
    const s1 = t.levels[0]!.items[0]!;
    expect(s1.state).toBe('doing');
    expect(s1.value).toBe('해낸 날 1/2');
    expect(t.done).toBe(0);
    expect(t.next?.key).toBe('speak:S1');
  });
  it('앞 묶음이 다 익숙해지면 다음 묶음', () => {
    const t = speakTrack({ S1: twice, S2: twice });
    expect(t.done).toBe(2);
    expect(t.at).toBe(1);
    expect(t.next?.key).toBe('speak:S3');
    expect(t.levels[0]!.items[0]!.value).toBe('익숙해요');
  });
  it('다 익숙하면 첫 수업으로 돌아가 다시 한다', () => {
    const all = Object.fromEntries(['S1', 'S2', 'S3', 'S4', 'S5'].map((id) => [id, twice]));
    const t = speakTrack(all);
    expect(t.done).toBe(t.total);
    expect(t.next?.key).toBe('speak:S1');
  });
});

describe('상황 대화 트랙', () => {
  it('병원·은행·회의·전화가 열려 있고, 병원을 하면 은행으로 넘어감', () => {
    const t = talkTrack({});
    expect(t.next?.to).toBe('/practice/situations/hospital');
    expect(t.at).toBe(0);
    expect(t.total).toBe(4);
    expect(t.levels[1]!.soon).toBe(false);
    const after = talkTrack({ 'talk:hospital': 1 });
    expect(after.done).toBe(1);
    expect(after.next?.to).toBe('/practice/situations/bank');
    expect(after.at).toBe(1);
  });
  it('3단계 여러 사람과 전화가 열려 있다: 회의를 먼저, 그다음 전화(인공와우 사용자 3차 채점 5번)', () => {
    const l3 = talkTrack({}).levels[2]!;
    expect(l3.soon).toBe(false);
    expect(l3.items.map((i) => i.to)).toEqual(['/practice/situations/meeting', '/practice/situations/phone']);
    expect(l3.items.every((i) => i.state !== 'soon' && i.counts)).toBe(true);
    const t = talkTrack({ 'talk:hospital': 1, 'talk:bank': 1 });
    expect(t.at).toBe(2);
    expect(t.next?.to).toBe('/practice/situations/meeting');
    expect(talkTrack({ 'talk:hospital': 1, 'talk:bank': 1, 'talk:meeting': 1 }).next?.to).toBe('/practice/situations/phone');
  });
});

describe('듣기 단계', () => {
  it('사다리 단계마다 듣기 단계가 하나씩 있다', () => {
    for (const s of LADDER) {
      const at = LADDER_LEVEL[s.id];
      expect(at, s.id).toBeTypeOf('number');
      expect(LISTEN_LEVELS[at!], s.id).toBeDefined();
    }
  });
  it('단원 L0~L7이 한 번씩 들어 있다', () => {
    const units = LISTEN_LEVELS.flatMap((l) => l.units).sort();
    expect(units).toEqual(['L0', 'L1', 'L2', 'L3', 'L4', 'L5', 'L6', 'L7']);
  });
});
