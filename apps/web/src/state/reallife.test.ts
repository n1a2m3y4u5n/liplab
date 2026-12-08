import { describe, expect, it } from 'vitest';
import { dueInfo, INTERVAL_DAYS, lastFor, suggestedSituation, type CheckIn } from './reallife';

const at = (daysAgo: number, now = new Date('2026-12-09T09:00:00Z')) => new Date(now.getTime() - daysAgo * 864e5).toISOString();

describe('실생활 체크 scheduling', () => {
  const now = new Date('2026-12-09T09:00:00Z');
  it('is due immediately when nothing has been recorded (baseline)', () => {
    expect(dueInfo([], now)).toEqual({ due: true, next: null });
  });
  it(`is not due again until ${INTERVAL_DAYS} days have passed`, () => {
    const e: CheckIn[] = [{ at: at(INTERVAL_DAYS - 1), situation: 'meeting', rating: 3 }];
    expect(dueInfo(e, now).due).toBe(false);
    const e2: CheckIn[] = [{ at: at(INTERVAL_DAYS), situation: 'meeting', rating: 3 }];
    expect(dueInfo(e2, now).due).toBe(true);
  });
  it('uses the latest entry of the given situation', () => {
    const e: CheckIn[] = [
      { at: at(30), situation: 'phone', rating: 2 },
      { at: at(20), situation: 'meeting', rating: 3 },
      { at: at(5), situation: 'phone', rating: 4 },
    ];
    expect(lastFor(e, 'phone')?.rating).toBe(4);
    expect(lastFor(e, 'meeting')?.rating).toBe(3);
    expect(lastFor(e)?.situation).toBe('phone');
  });
  it('suggests a situation from onboarding goals', () => {
    expect(suggestedSituation(['phone', 'meeting'])).toBe('meeting');
    expect(suggestedSituation(['noise'])).toBe('noise');
    expect(suggestedSituation([])).toBe('family');
  });
});
