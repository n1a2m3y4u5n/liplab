import { describe, expect, it } from 'vitest';
import { NUMBERS, type NumberItem } from './bank';
import { groupName, groupScore, label, logReading, native, near, numberOptions, parseEntry, reading, show, sino, sylRange } from './numbers';
import { rng } from './rand';

const byId = (id: string) => NUMBERS.find((x) => x.id === id)!;
const LOG = /^[가-힣]{1,4}$/;

describe('L7 readings', () => {
  it('reads sino numbers the way they are said', () => {
    expect([1, 10, 15, 50, 302, 516, 1500, 3000, 10000, 15000, 50000, 150000].map(sino)).toEqual([
      '일', '십', '십오', '오십', '삼백이', '오백십육', '천오백', '삼천', '만', '만오천', '오만', '십오만',
    ]);
    expect(sino(-1)).toBe('지하일');
  });

  it('reads native numbers in their counter forms', () => {
    expect([1, 2, 3, 4, 6, 7, 10, 11, 12, 20, 30].map(native)).toEqual(['한', '두', '세', '네', '여섯', '일곱', '열', '열한', '열두', '스무', '서른']);
  });

  it('shows numbers in digits with their counters', () => {
    expect(show({ sys: 'won', value: 15000 }, 15000)).toBe('15,000원');
    expect(show({ sys: 'sino', value: -1, unit: '층' }, -1)).toBe('지하 1층');
    expect(show({ sys: 'day', value: 2 }, 2)).toBe('화요일');
    expect(label(byId('n2-04'), [6, 50])).toBe('6시 50분');
    expect(label(byId('n2-08'), [2, 30])).toBe('2시 반');
    expect(label(byId('n2-08'), [2, 0])).toBe('2시');
    expect(label(byId('n2-06'), [10, 12])).toBe('10시부터 12시까지');
    expect(label(byId('n2-21'), [3, 30])).toBe('하루 3번, 30분 전');
    expect(label(byId('n3-03'), [2, 3])).toBe('2층 3번 방');
    expect(label(byId('n3-16'), [10, 2345, 6789])).toBe('010-2345-6789');
  });

  it('reads digit groups one by one, keeping a leading 0', () => {
    expect(reading({ sys: 'digits', value: 10, len: 3 }, 10)).toBe('공일공');
  });
});

describe('L7 near misses', () => {
  it('knows what a number is easily heard as', () => {
    expect(near({ sys: 'sino', value: 50, unit: '분' })).toEqual([15, 40]);
    expect(near({ sys: 'sino', value: 15, unit: '분' })).toEqual([50, 19, 14, 5]);
    expect(near({ sys: 'won', value: 15000 })).toEqual([50000, 150000, 1500, 5000]);
    expect(near({ sys: 'won', value: 50000 })[0]).toBe(15000);
    expect(near({ sys: 'native', value: 3, unit: '개' })).toEqual([4, 2, 13]);
    expect(near({ sys: 'native', value: 2, unit: '시' })).toEqual([12, 3]); // 20시 is out of range for 시
    expect(near({ sys: 'sino', value: -1, unit: '층' })).toEqual([1, -7, -2, -8]);
    expect(near({ sys: 'day', value: 4 })).toEqual([5, 3]);
    expect(near({ sys: 'sino', value: 30, unit: '분', half: true })).toEqual([0]);
  });

  it('builds options that each change one group, taking groups in turn', () => {
    const it = byId('n2-04');
    const c = numberOptions(it, rng(1));
    expect(c.options).toHaveLength(4);
    expect(c.options[c.answer]!.label).toBe('6시 50분');
    for (const o of c.options) expect(o.values.filter((v, i) => v !== it.groups[i]!.value).length).toBeLessThanOrEqual(1);
    expect(new Set(c.options.map((o) => o.values[0])).size).toBeGreaterThan(1);
    expect(new Set(c.options.map((o) => o.values[1])).size).toBeGreaterThan(1);
  });

  it('never offers a range that starts where it ends', () => {
    for (const seed of [1, 2, 3, 4]) {
      for (const o of numberOptions(byId('n2-06'), rng(seed)).options) expect(o.values[0]).not.toBe(o.values[1]);
    }
  });

  it('scores each group, naming a near miss as one', () => {
    const it = byId('n2-04');
    const s = groupScore(it, [6, 15]);
    expect(s).toMatchObject({ hit: 1, total: 2, all: false });
    expect(s.groups[0]).toMatchObject({ ok: true });
    expect(s.groups[1]).toMatchObject({ ok: false, near: true, said: 50, heard: 15 });
    expect(groupScore(it, [6, 33]).groups[1]).toMatchObject({ ok: false, near: false });
    expect(groupScore(it, [6, null]).groups[1]).toMatchObject({ ok: false, near: false, heard: null });
    expect(groupName(it, 0)).toBe('시');
    expect(groupName(it, 1)).toBe('분');
    expect(groupName(byId('n2-06'), 0)).toBe('시작');
    expect(groupName(byId('n3-03'), 1)).toBe('방 번호');
  });

  it('turns keypad text into values', () => {
    const floor = { sys: 'sino', value: -1, unit: '층' } as const;
    expect(parseEntry(floor, '1', true)).toBe(-1);
    expect(parseEntry(floor, '2')).toBe(2);
    expect(parseEntry(floor, '')).toBeNull();
    expect(parseEntry({ sys: 'sino', value: 30, unit: '분', half: true }, '')).toBe(0); // 정각
    expect(parseEntry({ sys: 'digits', value: 10, len: 3 }, '010')).toBe(10);
    expect(parseEntry({ sys: 'digits', value: 10, len: 3 }, '01')).toBeNull();
    expect(parseEntry({ sys: 'won', value: 15000 }, '15,000')).toBe(15000);
  });

  describe('the bank', () => {
    it('the replay part is inside every text', () => {
      for (const n of NUMBERS) expect(sylRange(n.text, n.say), n.id).not.toBeNull();
    });

    it('every answer and every near miss fits the practice log, and options are 2–4 and distinct', () => {
      for (const n of NUMBERS as NumberItem[]) {
        for (const g of n.groups) {
          expect(reading(g, g.value), `${n.id} ${g.value}`).toMatch(LOG);
          for (const v of near(g)) expect(logReading(g, v), `${n.id} ${v}`).toMatch(LOG);
          expect(near(g).length, `${n.id} has a near value`).toBeGreaterThan(0);
        }
        for (const seed of [1, 2, 3]) {
          const c = numberOptions(n, rng(seed));
          expect(c.options.length, n.id).toBeGreaterThanOrEqual(2);
          expect(c.options.length, n.id).toBeLessThanOrEqual(4);
          expect(new Set(c.options.map((o) => o.label)).size, n.id).toBe(c.options.length);
          expect(c.options[c.answer]!.values, n.id).toEqual(n.groups.map((g) => g.value));
        }
      }
    });
  });
});
