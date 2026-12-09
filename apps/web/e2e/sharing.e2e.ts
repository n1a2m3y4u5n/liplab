import type { Browser, BrowserContext, Page, Route } from '@playwright/test';
import { test, expect } from './fixtures';

/**
 * Therapist / guardian sharing, end to end in two browsers (a learner and a therapist) against a small stateful fake
 * of apps/api modules/sharing. The fake keeps the server's rules that the screens rely on (nothing before approval,
 * only granted scopes, a cut link is gone at once); the rules themselves are tested for real in
 * apps/api/tests/test_sharing.py. Preview runs without the API, so every /api request is answered here.
 */
type Scope = 'summary' | 'sounds' | 'sessions' | 'effort';
type FakeLink = {
  id: string; status: 'pending' | 'active'; scopes: Scope[]; viewerName: string; shownName: string | null;
  createdAt: string; approvedAt: string | null;
};
type Db = { code: { id: string; code: string; expiresAt: string } | null; links: FakeLink[]; noCsrf: string[]; views: Scope[][] };

const LEARNER = 'L1';
const CODE = 'KM7Q2X9P';
const p2 = (n: number) => String(n).padStart(2, '0');
const iso = (d: Date) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;

function sharedView(link: FakeLink) {
  const today = new Date();
  const monday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - ((today.getDay() + 6) % 7));
  const dayMinutes = [12, 0, 9, 0, 0, 0, 0];
  const has = (s: Scope) => link.scopes.includes(s);
  return {
    learner: { id: LEARNER, displayName: link.shownName ?? '학습자' },
    role: 'therapist', scopes: link.scopes, locked: [], since: link.approvedAt, generatedAt: new Date().toISOString(),
    summary: has('summary') ? {
      sessions: 2, days: 2, minutes: 21, firstAt: monday.getTime() + 9 * 3_600_000, lastAt: monday.getTime() + 2 * 86_400_000 + 10 * 3_600_000,
      today: iso(today), weeks: [{ start: iso(monday), minutes: 21, days: 2, dayMinutes }],
    } : null,
    sounds: has('sounds') ? {
      phonemes: { m: { state: 'familiar', acc: 0.92, trials: 12, shaky: false }, n: { state: 'practicing', acc: 0.58, trials: 12, shaky: true } },
      confusions: [{ pos: '첫소리', a: 'ㅁ', b: 'ㄴ', ab: 3, ba: 2, n: 5 }], listeningSessions: 2,
    } : null,
    sessions: has('sessions') ? [] : null,
    effort: has('effort') ? [] : null,
  };
}

/** One fake server, two callers: the learner's account owns L1, the therapist's owns no learner. */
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
    const linkFor = (l: FakeLink) => ({
      id: l.id, role: 'therapist', status: l.status, scopes: l.scopes, createdAt: l.createdAt, approvedAt: l.approvedAt,
      learnerId: l.status === 'active' ? LEARNER : null, learnerName: l.status === 'active' ? (l.shownName ?? '학습자') : null,
    });

    if (method === 'GET' && path === '/auth/session') return json(200, { user: { id: who, kind: who === 'learner' ? 'self' : 'therapist', status: 'active' }, csrfToken: `csrf-${who}` });
    if (method === 'GET' && path === '/learners') return json(200, who === 'learner' ? [{ id: LEARNER, kind: 'self', displayName: '나' }] : []);
    if (method === 'GET' && /\/practice-log/.test(path)) return json(200, { items: [], nextCursor: null, hasMore: false });
    if (method === 'GET' && /\/homework$/.test(path)) return json(200, []); // e2e/homework.e2e.ts covers homework
    // Every account may view others; only the therapist here has asked to.
    if (method === 'GET' && path === '/shared') return json(200, who === 'therapist' ? db.links.map(linkFor) : []);

    if (who === 'learner' && path.startsWith(`/learners/${LEARNER}/`)) {
      const rest = path.slice(`/learners/${LEARNER}`.length);
      if (method === 'GET' && rest === '/sharing') {
        return json(200, {
          learnerKind: 'self', code: db.code && { id: db.code.id, expiresAt: db.code.expiresAt },
          links: db.links.map((l) => ({ ...l, role: 'therapist', viewerEmailHint: 's•••@example.com' })),
        });
      }
      if (method === 'POST' && rest === '/link-codes') {
        db.code = { id: 'code-1', code: CODE, expiresAt: new Date(Date.now() + 24 * 3_600_000).toISOString() };
        return json(201, db.code);
      }
      const m = /^\/links\/([^/]+)(\/approve)?$/.exec(rest);
      const link = m && db.links.find((l) => l.id === m[1]);
      if (m && !link) return problem(404, 'NOT_FOUND');
      if (link && method === 'POST' && m![2]) {
        const b = body();
        Object.assign(link, { status: 'active', scopes: b.scopes, shownName: b.shownName ?? null, approvedAt: new Date().toISOString() });
        return json(200, { ...link, role: 'therapist', viewerEmailHint: 's•••@example.com' });
      }
      if (link && method === 'PATCH') {
        link.scopes = body().scopes as Scope[];
        return json(200, { ...link, role: 'therapist', viewerEmailHint: 's•••@example.com' });
      }
      if (link && method === 'DELETE') {
        db.links = db.links.filter((l) => l !== link);
        return json(204);
      }
    }

    if (who === 'therapist') {
      if (method === 'POST' && path === '/shared/redeem') {
        const b = body();
        if (!db.code || b.code !== db.code.code) return problem(400, 'LINK_CODE_INVALID');
        db.code = null; // single use
        const link: FakeLink = { id: 'link-1', status: 'pending', scopes: [], viewerName: String(b.name), shownName: null, createdAt: new Date().toISOString(), approvedAt: null };
        db.links.push(link);
        return json(201, linkFor(link));
      }
      if (method === 'GET' && path === `/shared/${LEARNER}`) {
        const link = db.links.find((l) => l.status === 'active');
        if (!link) return problem(404, 'NOT_FOUND');
        db.views.push([...link.scopes]);
        return json(200, sharedView(link));
      }
    }
    return problem(404, 'NOT_FOUND');
  });
}

async function signedInAs(browser: Browser, viewport: { width: number; height: number } | null, learnerId: string | null): Promise<BrowserContext> {
  const ctx = await browser.newContext({ locale: 'ko-KR', viewport: viewport ?? { width: 1280, height: 800 } });
  await ctx.addInitScript((id) => localStorage.setItem('liplab.auth.v1', JSON.stringify({ signedIn: true, learnerId: id })), learnerId);
  return ctx;
}

test('sharing: code → request → approve two scopes → the viewer sees only those → cut, and the view is gone', async ({ browser, page, viewport }) => {
  test.setTimeout(60_000);
  const db: Db = { code: null, links: [], noCsrf: [], views: [] };
  const learnerCtx = await signedInAs(browser, viewport, LEARNER);
  const learner = await learnerCtx.newPage();
  const therapist = page; // the fixture page: its console is checked for errors too
  await therapist.addInitScript(() => localStorage.setItem('liplab.auth.v1', JSON.stringify({ signedIn: true, learnerId: null })));
  await serve(learner, 'learner', db);
  await serve(therapist, 'therapist', db);

  // 1. The learner makes a one-time code.
  await learner.goto('/me/links');
  await expect(learner.locator('h1')).toHaveText('선생님·보호자 연결');
  await expect(learner.getByText('함께 보는 선생님·보호자가 없어요.')).toBeVisible();
  await learner.getByRole('button', { name: '연결 코드 만들기' }).click();
  await expect(learner.locator('[data-code]')).toHaveAttribute('data-code', CODE);
  // 연결 방법 안내에도 같은 문장이 있어서, 코드 칸 안의 안내만 본다
  await expect(learner.getByRole('region', { name: '내 연결 코드' }).getByText(/시간 동안, 한 번만 쓸 수 있어요/)).toBeVisible();

  // 2. The therapist enters it (typed loosely) and sends a request. Nothing is visible yet.
  await therapist.goto('/me/links');
  await expect(therapist.getByText('아직 함께 보는 학습자가 없어요.')).toBeVisible();
  await therapist.getByLabel('받은 코드').fill(`${CODE.slice(0, 4).toLowerCase()}-${CODE.slice(4)}`);
  await therapist.getByLabel('학습자에게 보일 내 이름').fill('박선영 언어재활사');
  await therapist.getByRole('button', { name: '연결 요청' }).click();
  await expect(therapist.getByText(/요청을 보냈어요/)).toBeVisible();
  await expect(therapist.getByText('허락을 기다리는 요청')).toBeVisible();
  await therapist.goto(`/shared/${LEARNER}`);
  await expect(therapist.getByText('지금 볼 수 있는 기록이 없어요.')).toBeVisible();

  // 3. The learner sees the request and approves only 연습한 날과 시간 + 내 소리 지도, under a chosen name.
  await learner.reload();
  const request = learner.locator('[data-link-status="pending"]');
  await expect(request.getByText('박선영 언어재활사').first()).toBeVisible();
  await expect(request.getByText(/허락하기 전에는 아무것도 보이지 않아요/)).toBeVisible();
  for (const name of ['연습 기록과 정답률', '힘듦 평정']) {
    const sw = request.getByRole('switch', { name: new RegExp(name) });
    await expect(sw).toHaveAttribute('aria-checked', 'true');
    await sw.click();
    await expect(sw).toHaveAttribute('aria-checked', 'false');
  }
  await request.getByLabel(/에게 보일 내 이름/).fill('김민수');
  await request.getByRole('button', { name: '허락하고 연결' }).click();
  const active = learner.locator('[data-link-status="active"]');
  await expect(active).toBeVisible();
  await expect(active.getByText(/김민수/)).toBeVisible();
  expect(db.links[0]).toMatchObject({ status: 'active', scopes: ['summary', 'sounds'], shownName: '김민수' });

  // 4. The therapist opens the learner: only the two granted parts are there.
  await therapist.goto('/me/links');
  await therapist.getByRole('link', { name: /김민수/ }).click();
  await expect(therapist).toHaveURL(new RegExp(`/shared/${LEARNER}$`));
  await expect(therapist.locator('h1')).toHaveText('김민수님의 연습 기록');
  await expect(therapist.getByRole('heading', { name: '연습한 날과 시간' })).toBeVisible();
  await expect(therapist.getByRole('heading', { name: '소리 지도' })).toBeVisible();
  await expect(therapist.getByRole('heading', { name: /^연습 기록/ })).toHaveCount(0);
  await expect(therapist.getByRole('heading', { name: '힘듦', exact: true })).toHaveCount(0);
  const strip = therapist.getByRole('list', { name: '학습자가 허락한 것' });
  await expect(strip.locator('li', { hasText: '연습 기록과 정답률' })).toContainText('허락하지 않았어요');
  await expect(strip.locator('li', { hasText: '내 소리 지도' })).toContainText('보여요');
  expect(db.views.at(-1)).toEqual(['summary', 'sounds']);

  // 5. The learner cuts the link; the therapist's next look finds nothing.
  await active.getByRole('button', { name: '연결 끊기' }).click();
  await learner.getByRole('group', { name: '연결 끊기 확인' }).getByRole('button', { name: '연결 끊기' }).click();
  await expect(learner.getByText('함께 보는 선생님·보호자가 없어요.')).toBeVisible();
  expect(db.links).toEqual([]);
  await therapist.reload();
  await expect(therapist.getByText('지금 볼 수 있는 기록이 없어요.')).toBeVisible();
  await expect(therapist.getByRole('heading', { name: '소리 지도' })).toHaveCount(0);

  // Every change went out with the CSRF header (cookie session).
  expect(db.noCsrf).toEqual([]);
  await learnerCtx.close();
});

test('sharing: signed out or no server is said plainly, with a way forward', async ({ page }) => {
  await page.route('**/api/**', (r) => r.abort('connectionrefused'));
  await page.goto('/me/links');
  await expect(page.getByText('연결은 로그인한 뒤에 쓸 수 있어요.')).toBeVisible();
  await expect(page.getByRole('link', { name: '로그인' })).toHaveAttribute('href', '/me/account?mode=login');
  await expect(page.getByRole('heading', { name: '연결은 이렇게 돼요' })).toBeVisible();

  await page.evaluate(() => localStorage.setItem('liplab.auth.v1', JSON.stringify({ signedIn: true, learnerId: 'L1' })));
  await page.reload();
  await expect(page.getByText('서버에 연결하지 못했어요.')).toBeVisible();
  await expect(page.getByRole('button', { name: '다시 불러오기' })).toBeVisible();
});
