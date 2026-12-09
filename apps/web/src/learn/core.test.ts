import { describe, expect, it } from 'vitest';
import { LIP_LESSONS } from '../data/curriculum';
import { LADDER } from '../session/plan';
import { LADDER_LEVEL, LISTEN_LEVELS, lipsTrack, speakTrack, talkTrack } from './core';

describe('독화 트랙', () => {
  it('처음이면 1단계, 다음은 첫 수업 보기', () => {
    const t = lipsTrack([], {});
    expect(t.at).toBe(0);
    expect(t.next?.to).toBe(`/practice/lips/${LIP_LESSONS[0]!.id}`);
    expect(t.levels).toHaveLength(3);
    expect(t.levels[2]!.soon).toBe(true);
    // 수업 보기 6 + 고르기 6, 문장 읽기(곧 열림)는 진도에 넣지 않는다
    expect(t.total).toBe(LIP_LESSONS.length * 2);
    expect(t.done).toBe(0);
  });
  it('수업을 다 보면 2단계, 다음은 첫 고르기', () => {
    const played = Object.fromEntries(LIP_LESSONS.map((l) => [l.id, 1]));
    const t = lipsTrack([], played);
    expect(t.at).toBe(1);
    expect(t.next?.to).toBe(`/practice/lips/${LIP_LESSONS[0]!.id}/practice`);
    expect(t.levels[0]!.done).toBe(LIP_LESSONS.length);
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

describe('말하기 트랙', () => {
  it('처음이면 목소리부터', () => {
    const t = speakTrack({});
    expect(t.at).toBe(0);
    expect(t.next?.key).toBe('speak:S1');
    expect(t.total).toBe(6);
  });
  it('앞 묶음을 다 해 보면 다음 묶음', () => {
    const t = speakTrack({ 'speak:S1': 1, 'speak:S2': 1 });
    expect(t.at).toBe(1);
    expect(t.next?.key).toBe('speak:S3');
  });
  it('다 해 봤으면 마지막 묶음에 선다', () => {
    const all = Object.fromEntries(['S1', 'S2', 'S3', 'S4', 'mirror', 'S5'].map((id) => [`speak:${id}`, 1]));
    const t = speakTrack(all);
    expect(t.at).toBe(t.levels.length - 1);
    expect(t.done).toBe(t.total);
  });
});

describe('상황 대화 트랙', () => {
  it('병원과 은행이 열려 있고, 병원을 하면 은행으로 넘어감', () => {
    const t = talkTrack({});
    expect(t.next?.to).toBe('/practice/situations/hospital');
    expect(t.at).toBe(0);
    expect(t.total).toBe(2);
    expect(t.levels[1]!.soon).toBe(false);
    expect(t.levels[2]!.soon).toBe(true);
    const after = talkTrack({ 'talk:hospital': 1 });
    expect(after.done).toBe(1);
    expect(after.next?.to).toBe('/practice/situations/bank');
    expect(after.at).toBe(1);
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
