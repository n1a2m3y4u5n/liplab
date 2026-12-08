import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import fixture from '../../../api/tests/fixtures/homework_targets.json?raw';
import targetsPy from '../../../api/src/liplab_api/modules/homework/targets.py?raw';
import { LIP_LESSONS, PACKS, SPEAK_UNITS, UNITS } from '../data/curriculum';
import { LADDER } from '../session/plan';
import type { LearnerHomework } from './homework';
import type { SessionLog } from './practice';

type Mod = typeof import('./homework');
type Api = typeof import('../lib/api');
let h: Mod;
let lib: Api;
let storage: Map<string, string>;

const V = JSON.parse(fixture) as { countable: Record<string, boolean>; cases: [string, string, boolean][] };
const pyTuple = (name: string): string[] => [...(new RegExp(`${name}: Final = \\(([^)]*)\\)`).exec(targetsPy)?.[1] ?? '').matchAll(/"([^"]+)"/g)].map((x) => x[1]!);

const DAY = 86_400_000;
const at = (y: number, mo: number, d: number, hh = 10) => new Date(y, mo - 1, d, hh).getTime();
const log = (unit: string, t: number): SessionLog => ({ id: `${unit}${t}`, unit, title: 't', focus: '', startedAt: t, endedAt: t + 60_000, trials: [], effort: null });
const item = (over: Partial<LearnerHomework> = {}): LearnerHomework => ({
  id: 'h1', target: 'L3', focus: null, perWeek: 3, startOn: '2026-12-01', dueOn: '2026-12-31', note: null, state: 'open', countable: true,
  createdAt: '', updatedAt: '', linkId: 'k1', fromName: '박선영', fromRole: 'therapist', hidden: false, progress: { thisWeek: 1, total: 4, lastAt: null },
  ...over,
});

beforeEach(async () => {
  storage = new Map();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => storage.get(k) ?? null,
    setItem: (k: string, v: string) => void storage.set(k, v),
    removeItem: (k: string) => void storage.delete(k),
  });
  vi.resetModules();
  lib = await import('../lib/api');
  h = await import('./homework');
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('the same sessions count as on the server', () => {
  it.each(V.cases)('%s ← %s: %s', (target, unit, expected) => expect(h.matches(target, unit)).toBe(expected));
  it('countable targets match the fixture', () => {
    for (const [target, expected] of Object.entries(V.countable)) expect(h.countable(target), target).toBe(expected);
  });
  it('every listening ladder step belongs to exactly one unit', () => {
    for (const step of LADDER) {
      const owners = Object.entries(h.LADDER_UNITS).filter(([, steps]) => steps.includes(step.id)).map(([u]) => u);
      expect(owners, step.id).toHaveLength(1);
    }
  });
  it('the server knows every curriculum id the picker offers', () => {
    expect(pyTuple('LISTEN_UNITS')).toEqual(UNITS.map((u) => u.id));
    expect(pyTuple('SPEAK_UNITS')).toEqual(SPEAK_UNITS.map((s) => s.id));
    expect(pyTuple('LIP_LESSONS')).toEqual(LIP_LESSONS.map((l) => l.id));
    expect(pyTuple('PACKS')).toEqual(PACKS.map((p) => p.id));
  });
});

describe('this week on this device', () => {
  const wed = at(2026, 12, 9, 15); // Wednesday
  const sessions = [
    log('s-j-ch', at(2026, 11, 30)), // before the start
    log('s-j-ch', at(2026, 12, 2)), // last week
    log('finals', at(2026, 12, 7)), // Monday
    log('s-j-ch', at(2026, 12, 9, 0) + 1), // just after midnight today
    log('vowels', at(2026, 12, 8)), // another unit
    log('s-j-ch', wed + DAY), // tomorrow (clock skew): not counted
  ];
  it('counts Monday (or the start) to today, on the target only', () => {
    expect(h.localThisWeek(item(), sessions, wed)).toBe(2);
    expect(h.localThisWeek(item({ startOn: '2026-12-08' }), sessions, wed)).toBe(1);
    expect(h.localThisWeek(item({ dueOn: '2026-12-07' }), sessions, wed)).toBe(1);
    expect(h.localThisWeek(item({ target: 'S3' }), sessions, wed)).toBe(0);
  });
  it('Home shows the larger of the server count and the unsynced local one', () => {
    expect(h.doneThisWeek(item({ progress: { thisWeek: 1, total: 1, lastAt: null } }), sessions, wed)).toBe(2);
    expect(h.doneThisWeek(item({ progress: { thisWeek: 5, total: 5, lastAt: null } }), sessions, wed)).toBe(5);
    expect(h.doneThisWeek(item({ progress: null }), [], wed)).toBe(0);
  });
  it('Home shows open, visible items only', () => {
    expect(h.showOnHome(item())).toBe(true);
    expect(h.showOnHome(item({ hidden: true }))).toBe(false);
    for (const state of ['upcoming', 'ended', 'declined'] as const) expect(h.showOnHome(item({ state }))).toBe(false);
  });
});

describe('cache and API', () => {
  it('the cached list belongs to the learner it was fetched for', async () => {
    vi.spyOn(lib.api, 'get').mockResolvedValue([item()]);
    await h.homework.mine('L1');
    expect(h.homeworkFor('L1')).toHaveLength(1);
    expect(h.homeworkFor('L2')).toEqual([]);
    expect(h.homeworkFor(null)).toEqual([]);
  });
  it('a decision updates the cached item', async () => {
    vi.spyOn(lib.api, 'get').mockResolvedValue([item()]);
    await h.homework.mine('L1');
    const patch = vi.spyOn(lib.api, 'patch').mockResolvedValue(item({ hidden: true }));
    await h.homework.decide('L1', 'h1', { hidden: true });
    expect(patch).toHaveBeenCalledWith('/learners/L1/homework/h1', { hidden: true });
    expect(h.homeworkFor('L1')[0]!.hidden).toBe(true);
  });
  it('giving homework is not retried (a retry could give it twice)', async () => {
    const post = vi.spyOn(lib.api, 'post').mockResolvedValue({});
    const body = { target: 'L3', perWeek: 3, dueOn: '2026-12-31' };
    await h.homework.give('L/1', body);
    expect(post).toHaveBeenCalledWith('/shared/L%2F1/homework', body, { idempotent: false });
  });
  it('a failed refresh keeps the last list (offline Home)', async () => {
    vi.spyOn(lib.api, 'get').mockResolvedValueOnce([item()]).mockRejectedValueOnce(new lib.ApiError(0, 'NETWORK'));
    await h.refreshHomework('L1');
    await h.refreshHomework('L1');
    expect(h.homeworkFor('L1')).toHaveLength(1);
  });
});

describe('targets as people read them', () => {
  it('labels, links and what a teacher can pick', async () => {
    const t = await import('./homeworkTargets');
    expect(t.targetLabel('L3')).toBe('듣기 L3 자음');
    expect(t.targetInfo('lips:closed').to).toBe('/practice/lips/closed');
    expect(t.targetInfo('S3').to).toBe('/practice/speak/S3');
    expect(t.targetInfo('pack:hospital').to).toBe('/practice/situations/hospital');
    expect(t.targetInfo('L4').to).toBe('/practice/listen/L4');
    const listen = t.PICKABLE.find((g) => g.group === 'listen')!.items.map((x) => x.id);
    expect(listen).toEqual(['L1', 'L2', 'L3', 'L4', 'L5', 'L7']); // the units the log can count
    expect(t.PICKABLE.find((g) => g.group === 'situation')!.items.every((x) => PACKS.find((p) => `pack:${p.id}` === x.id)?.ready)).toBe(true);
    expect(t.dayKo('2026-12-09')).toMatch(/12월 9일/);
    expect(t.targetInfo('nope').to).toBe('/practice');
  });
  it('no banned words in what the screens say', async () => {
    const t = await import('./homeworkTargets');
    const words = [...t.PICKABLE.flatMap((g) => g.items.map((x) => x.title)), ...Object.values(t.GROUP_WORD)].join(' ');
    expect(words).not.toMatch(/진단|치료|정확도|정상|합격/);
  });
});
