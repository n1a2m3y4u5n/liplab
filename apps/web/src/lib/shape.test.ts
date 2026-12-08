import { describe, expect, it } from 'vitest';
import { arcPath, squirclePath } from './shape';

const nums = (d: string) => d.match(/-?\d+(\.\d+)?/g)!.map(Number);

describe('squirclePath', () => {
  it('is a closed path with the requested number of points, inside its bounding box', () => {
    const d = squirclePath(100, 104, 74, 68, 4.2, 48);
    expect(d.startsWith('M')).toBe(true);
    expect(d.endsWith('Z')).toBe(true);
    const v = nums(d);
    expect(v.length).toBe(48 * 2);
    for (let i = 0; i < v.length; i += 2) {
      expect(v[i]).toBeGreaterThanOrEqual(100 - 74 - 1e-6);
      expect(v[i]).toBeLessThanOrEqual(100 + 74 + 1e-6);
      expect(v[i + 1]).toBeGreaterThanOrEqual(104 - 68 - 1e-6);
      expect(v[i + 1]).toBeLessThanOrEqual(104 + 68 + 1e-6);
    }
  });
});

describe('arcPath', () => {
  it('starts and ends on the circle', () => {
    const [x1, y1, , , , , , x2, y2] = nums(arcPath(0, 0, 10, -30, 30));
    expect(Math.hypot(x1, y1)).toBeCloseTo(10, 1);
    expect(Math.hypot(x2, y2)).toBeCloseTo(10, 1);
  });
});
