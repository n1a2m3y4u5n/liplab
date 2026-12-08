import type { Browser, BrowserContext, Page, Route } from '@playwright/test';
import { test, expect } from './fixtures';

/**
 * Homework end to end, in two browsers: a therapist (already linked, with the learner's 연습 기록과 정답률 shared) gives
 * practice from /shared/:learnerId; the learner sees it on Home and on /me/links, declines, takes it back, hides it;
 * the therapist edits and removes it. A small stateful fake of apps/api modules/homework answers both; the rules
 * themselves (who may give, what counts, who sees progress) are tested for real in apps/api/tests/test_homework.py.
 */
type Scope = 'summary' | 'sounds' | 'sessions' | 'effort';
type Hw = {
  id: string; target: string; focus: string | null; perWeek: number; startOn: string; dueOn: string; note: string | null;
  declined: boolean; hidden: boolean; createdAt: string; updatedAt: string;
};
type Db = { scopes: Scope[]; items: Hw[]; noCsrf: string[]; sent: Record<string, unknown>[] };

const LEARNER = 'L1';
const LINK = 'link-1';
const p2 = (n: number) => String(n).padStart(2, '0');
const iso = (d: Date) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
const COUNTABLE = /^(L[1-57]|lips:.+)$/;

function stateOf(h: Hw) {
  const today = iso(new Date());
  if (h.declined) return 'declined';
  if (today < h.startOn) return 'upcoming';
  if (today > h.dueOn) return 'ended';
  return 'open';
}
/** The server has two synced L3 sessions, one of them this week. */
const progressOf = (h: Hw) => (COUNTABLE.test(h.target) ? { thisWeek: h.target === 'L3' ? 1 : 0, total: h.target === 'L3' ? 2 : 0, lastAt: Date.now() - 3_600_000 } : null);
const base = (h: Hw) => ({
  id: h.id, target: h.target, focus: h.focus, perWeek: h.perWeek, startOn: h.startOn, dueOn: h.dueOn, note: h.note,
  state: stateOf(h), countable: COUNTABLE.test(h.target), createdAt: h.createdAt, updatedAt: h.updatedAt,
});

async function serve(page: Page, who: 'learner' | 'therapist', db: Db) {
  await page.route('**/api/**', async (route: Route) => {
    const req = route.request();
    const method = req.method();
    const path = new URL(req.url()).pathname.replace(/^\/api\/v1/, '');
    const json = (status: number, body?: unknown) =>
      route.fulfill(body === undefined ? { status } : { status, contentType: 'application/json', body: JSON.stringify(body) });
    const problem = (status: number, code: string) =>
      route.fulfill({ status, contentType: 'application/problem+json', body: JSON.stringify({ type: 'about:blank', title: code, status, code }) });
    if (method !== 'GET' && !req.headers()['x-csrf-token']) db.noCsrf.push(`${method} ${path}`);
    const body = () => (req.postDataJSON() ?? {}) as Record<string, unknown>;
    const now = new Date().toISOString();
    const shared = db.scopes.includes('sessions'); // per-target counts need 'sessions' (security review L2)
    const link = {
      id: LINK, role: 'therapist', status: 'active', scopes: db.scopes, viewerName: '박선영 언어재활사', shownName: '김민수',
      createdAt: now, approvedAt: now, viewerEmailHint: 's•••@example.com',
    };

    if (method === 'GET' && path === '/auth/session') return json(200, { user: { id: who, kind: who === 'learner' ? 'self' : 'therapist', status: 'active' }, csrfToken: `csrf-${who}` });
    if (method === 'GET' && path === '/learners') return json(200, who === 'learner' ? [{ id: LEARNER, kind: 'self', displayName: '나' }] : []);
    if (method === 'GET' && /\/practice-log/.test(path)) return json(200, { items: [], nextCursor: null, hasMore: false });
    if (method === 'GET' && path === '/shared') {
      return json(200, who === 'therapist' ? [{ id: LINK, role: 'therapist', status: 'active', scopes: db.scopes, createdAt: now, approvedAt: now, learnerId: LEARNER, learnerName: '김민수' }] : []);
    }

    if (who === 'learner') {
      if (method === 'GET' && path === `/learners/${LEARNER}/sharing`) return json(200, { learnerKind: 'self', code: null, links: [link] });
      if (method === 'GET' && path === `/learners/${LEARNER}/homework`) {
        return json(200, db.items.map((h) => ({ ...base(h), linkId: LINK, fromName: link.viewerName, fromRole: 'therapist', hidden: h.hidden, progress: progressOf(h) })));
      }
      const m = /^\/learners\/L1\/homework\/([^/]+)$/.exec(path);
      const h = m && db.items.find((x) => x.id === m[1]);
      if (h && method === 'PATCH') {
        const b = body();
        db.sent.push({ who, ...b });
        if (typeof b.declined === 'boolean') h.declined = b.declined;
        if (typeof b.hidden === 'boolean') h.hidden = b.hidden;
        return json(200, { ...base(h), linkId: LINK, fromName: link.viewerName, fromRole: 'therapist', hidden: h.hidden, progress: progressOf(h) });
      }
    }

    if (who === 'therapist') {
      const viewerOut = (h: Hw) => ({ ...base(h), progress: shared ? progressOf(h) : null, progressShared: shared });
      if (method === 'GET' && path === `/shared/${LEARNER}`) {
        const today = new Date();
        const monday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - ((today.getDay() + 6) % 7));
        return json(200, {
          learner: { id: LEARNER, displayName: '김민수' }, role: 'therapist', scopes: db.scopes, locked: [], since: now, generatedAt: now,
          summary: db.scopes.includes('summary') ? {
            sessions: 2, days: 2, minutes: 21, firstAt: monday.getTime() + 9 * 3_600_000, lastAt: Date.now() - 3_600_000,
            today: iso(today), weeks: [{ start: iso(monday), minutes: 21, days: 2, dayMinutes: [12, 0, 9, 0, 0, 0, 0] }],
          } : null,
          sounds: null, sessions: db.scopes.includes('sessions') ? [] : null, effort: db.scopes.includes('effort') ? [] : null,
        });
      }
      if (method === 'GET' && path === `/shared/${LEARNER}/homework`) return json(200, db.items.map(viewerOut));
      if (method === 'POST' && path === `/shared/${LEARNER}/homework`) {
        const b = body();
        db.sent.push({ who, ...b });
        const h: Hw = {
          id: `hw-${db.items.length + 1}`, target: String(b.target), focus: (b.focus as string | null) ?? null, perWeek: Number(b.perWeek),
          startOn: (b.startOn as string | undefined) ?? iso(new Date()), dueOn: String(b.dueOn), note: (b.note as string | null) ?? null,
          declined: false, hidden: false, createdAt: now, updatedAt: now,
        };
        db.items.push(h);
        return json(201, viewerOut(h));
      }
      const m = /^\/shared\/L1\/homework\/([^/]+)$/.exec(path);
      const h = m && db.items.find((x) => x.id === m[1]);
      if (m && !h) return problem(404, 'NOT_FOUND');
      if (h && method === 'PATCH') {
        const b = body();
        db.sent.push({ who, ...b });
        Object.assign(h, b, { updatedAt: now });
        return json(200, viewerOut(h));
      }
      if (h && method === 'DELETE') {
        db.items = db.items.filter((x) => x !== h);
        return json(204);
      }
    }
    return problem(404, 'NOT_FOUND');
  });
}

async function learnerContext(browser: Browser, viewport: { width: number; height: number } | null): Promise<BrowserContext> {
  const ctx = await browser.newContext({ locale: 'ko-KR', viewport: viewport ?? { width: 1280, height: 800 } });
  await ctx.addInitScript(() => {
    localStorage.setItem('liplab.auth.v1', JSON.stringify({ signedIn: true, learnerId: 'L1' }));
    localStorage.setItem('liplab.profile.v1', JSON.stringify({ onboarded: true, minutes: 10, band: 3, goals: [], audiogram: null }));
  });
  return ctx;
}

test('homework: the therapist gives L3 → the learner sees it on Home and in links → declines, takes it back, hides → the therapist edits and removes', async ({ browser, page, viewport }) => {
  test.setTimeout(90_000);
  const db: Db = { scopes: ['summary', 'sessions'], items: [], noCsrf: [], sent: [] };
  const learnerCtx = await learnerContext(browser, viewport);
  const learner = await learnerCtx.newPage();
  const therapist = page;
  await therapist.addInitScript(() => localStorage.setItem('liplab.auth.v1', JSON.stringify({ signedIn: true, learnerId: null })));
  await serve(learner, 'learner', db);
  await serve(therapist, 'therapist', db);

  // 1. No homework yet: Home has no homework card.
  await learner.goto('/');
  await expect(learner.locator('main h1, main h2').first()).toBeVisible();
  await expect(learner.locator('[data-home-homework]')).toHaveCount(0);

  // 2. The therapist gives L3 자음, 3 times a week, with a sound pair and a note.
  await therapist.goto(`/shared/${LEARNER}`);
  const panel = therapist.locator('[data-homework]');
  await expect(panel.getByText(/아직 낸 숙제가 없어요/)).toBeVisible();
  await panel.getByRole('button', { name: '숙제 내기' }).click();
  const form = panel.getByRole('form', { name: '숙제 내기' });
  await form.getByLabel('무엇을 연습할까요').selectOption('L3');
  await form.getByLabel(/집중할 소리/).fill('ㅅ / ㅈ');
  await expect(form.getByRole('radio', { name: '일주일에 3번' })).toHaveAttribute('aria-checked', 'true');
  await form.getByLabel(/한마디/).fill('저녁에 5분씩 해 보세요.');
  await form.getByRole('button', { name: '숙제 보내기' }).click();
  const given = panel.locator('li[data-state="open"]');
  await expect(given.getByText('듣기 L3 자음')).toBeVisible();
  await expect(given.getByText('하는 중')).toBeVisible();
  await expect(given.getByRole('img', { name: '이번 주 3번 중 1번 했어요' })).toBeVisible();
  await expect(given.getByText('저녁에 5분씩 해 보세요.')).toBeVisible();
  expect(db.sent.at(-1)).toMatchObject({ who: 'therapist', target: 'L3', perWeek: 3, focus: 'ㅅ / ㅈ', note: '저녁에 5분씩 해 보세요.' });

  // 3. The learner's Home shows it calmly, with this week's count and a way straight into L3.
  await learner.reload();
  const card = learner.locator('[data-home-homework]');
  await expect(card.getByRole('heading', { name: '선생님 숙제' })).toBeVisible();
  const row = card.getByRole('link', { name: /자음, ㅅ \/ ㅈ\. 이번 주 3번 중 1번 했어요/ });
  await expect(row).toBeVisible();
  await expect(card.getByText('1/3')).toBeVisible();
  await row.click();
  await expect(learner).toHaveURL(/\/practice\/listen\/L3$/);

  // 4. In 함께 보는 사람, the learner declines it: gone from Home, and the therapist sees the decision.
  await learner.goto('/me/links');
  const mine = learner.locator('[data-link-homework]');
  await expect(mine.getByRole('heading', { name: /박선영 언어재활사님이 낸 숙제/ })).toBeVisible();
  await expect(mine.getByRole('link', { name: /듣기 L3 자음/ })).toHaveAttribute('href', '/practice/listen/L3');
  await mine.getByRole('button', { name: '이번엔 하지 않을게요' }).click();
  await expect(mine.getByText('하지 않기로 함')).toBeVisible();
  await therapist.reload();
  await expect(panel.locator('li[data-state="declined"]').getByText(/이번에는 하지 않기로 했어요/)).toBeVisible();
  await learner.goto('/');
  await expect(learner.locator('main')).toBeVisible();
  await expect(learner.locator('[data-home-homework]')).toHaveCount(0);

  // 5. Takes it back, then hides it: hidden is private (the therapist still sees 하는 중).
  await learner.goto('/me/links');
  await mine.getByRole('button', { name: '다시 할게요' }).click();
  await expect(mine.getByRole('button', { name: '이번엔 하지 않을게요' })).toBeVisible();
  await mine.getByRole('button', { name: '내 화면에서 숨기기' }).click();
  await expect(mine.getByText('내 화면에서 숨김')).toBeVisible();
  await therapist.reload();
  await expect(panel.locator('li[data-state="open"]').getByText('하는 중')).toBeVisible();
  await learner.goto('/');
  await expect(learner.locator('main')).toBeVisible();
  await expect(learner.locator('[data-home-homework]')).toHaveCount(0);
  await learner.goto('/me/links');
  await mine.getByRole('button', { name: '다시 보이기' }).click();
  await expect(mine.getByRole('button', { name: '내 화면에서 숨기기' })).toBeVisible();

  // 6. The therapist edits it to 5 times a week and clears the note; the learner's Home follows.
  await panel.getByRole('button', { name: '고치기' }).click();
  const edit = panel.getByRole('form', { name: '숙제 고치기' });
  await edit.getByRole('radio', { name: '일주일에 5번' }).click();
  await edit.getByLabel(/한마디/).fill('');
  await edit.getByRole('button', { name: '고친 내용 저장' }).click();
  await expect(panel.getByRole('img', { name: '이번 주 5번 중 1번 했어요' })).toBeVisible();
  await expect(panel.getByText('저녁에 5분씩 해 보세요.')).toHaveCount(0);
  expect(db.sent.at(-1)).toMatchObject({ who: 'therapist', perWeek: 5, note: null });
  await learner.goto('/');
  await expect(learner.locator('[data-home-homework]').getByText('1/5')).toBeVisible();

  // 7. Removed: gone on both sides.
  await panel.getByRole('button', { name: '지우기' }).click();
  await panel.getByRole('group', { name: '숙제 지우기 확인' }).getByRole('button', { name: '숙제 지우기' }).click();
  await expect(panel.getByText(/아직 낸 숙제가 없어요/)).toBeVisible();
  await learner.reload();
  await expect(learner.locator('main')).toBeVisible();
  await expect(learner.locator('[data-home-homework]')).toHaveCount(0);

  expect(db.noCsrf).toEqual([]);
  await learnerCtx.close();
});

test('homework: without 연습 기록, the teacher sees the homework and its state, not the count', async ({ page }) => {
  const now = new Date();
  const db: Db = {
    scopes: ['summary', 'effort'], noCsrf: [], sent: [],
    items: [{ id: 'hw-1', target: 'lips:closed', focus: null, perWeek: 2, startOn: iso(now), dueOn: iso(new Date(now.getTime() + 13 * 86_400_000)), note: null, declined: false, hidden: false, createdAt: now.toISOString(), updatedAt: now.toISOString() }],
  };
  await page.addInitScript(() => localStorage.setItem('liplab.auth.v1', JSON.stringify({ signedIn: true, learnerId: null })));
  await serve(page, 'therapist', db);
  await page.goto(`/shared/${LEARNER}`);
  const item = page.locator('[data-homework] li[data-state="open"]');
  await expect(item.getByText(/입모양 입1/)).toBeVisible();
  await expect(item.getByText('하는 중')).toBeVisible();
  await expect(item.getByText(/횟수는 김민수님이/)).toBeVisible();
  await expect(item.getByRole('img', { name: /이번 주/ })).toHaveCount(0);
});
