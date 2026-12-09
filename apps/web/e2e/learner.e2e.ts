import { test, expect } from './fixtures.ts';
import type { Page } from '@playwright/test';

/** An onboarded learner (band 2 unless given), optionally with practice history, seeded before the app boots. */
async function seed(page: Page, band: number, sessions: unknown[] = []) {
  await page.addInitScript(([b, s]) => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    const profile = {
      onboarded: true, label: null, comm: 'speech', device: 'ha-both', ciActivated: null, onset: 'postlingual', memory: 'yes', selfRating: 3,
      audiogram: null, healthConsent: false, reading: 'fluent', isChild: false, goals: ['family'], minutes: 10,
      check: { doneAt: null, route: 'speaker', detected: 6, discrimination: 0.8, words: null, dinSrt: null }, band: b,
    };
    localStorage.setItem('liplab.profile.v1', JSON.stringify(profile));
    localStorage.setItem('liplab.practice.v1', JSON.stringify({ sessions: s }));
  }, [band, sessions] as const);
}

function session(minutesAgo: number) {
  const end = Date.now() - minutesAgo * 60_000;
  const start = end - 9 * 60_000;
  const sets = [['사', '자', '차'], ['소', '조', '초']];
  const trials = Array.from({ length: 12 }, (_, i) => {
    const options = sets[i % 2]!;
    const answer = options[i % 3]!;
    const miss = i % 4 === 0;
    return { at: start + i * 30_000, contrast: 'ㅅ·ㅈ·ㅊ', options, answer, picked: miss ? options[(i + 1) % 3]! : answer, correct: !miss, retest: false, hinted: false, ms: 1100, voice: i % 2 ? 'm1' : 'f1' };
  });
  return { id: `e2e${minutesAgo}`, unit: 's-j-ch', title: '첫소리 ㅅ · ㅈ · ㅊ 구별', focus: 'ㅅ·ㅈ·ㅊ', startedAt: start, endedAt: end, trials, effort: null };
}

test('home: the today card follows the profile, with designed empty states', async ({ page }) => {
  await seed(page, 2);
  await page.goto('/');
  // 결정 0023: 인사 한 줄 → 제목(오늘 추천) → 까닭 → 재료 판 하나 → 주 단추 → '다른 연습'·'이번 주' 줄 목록
  await expect(page.locator('h1')).toHaveText('큰 모음 구별');
  const stage = page.getByRole('region', { name: '듣기 미리보기' });
  await expect(stage).toContainText('듣기 2단계');
  await expect(page.getByText('처음 오셨네요')).toBeVisible();
  await expect(stage.getByRole('button', { name: /‘[가-힣]’ 들어 보기/ }).first()).toBeVisible(); // 재료 판: 들어 볼 수 있는 실제 소리
  await expect(page.getByRole('link', { name: /첫 연습 5분 시작/ })).toHaveAttribute('href', '/session/today');
  // 추천 종류(듣기)를 뺀 나머지 세 종류가 '다른 연습' 줄에 선다
  const more = page.locator('section[aria-labelledby="today-more"]');
  await expect(more.getByRole('link')).toHaveCount(3);
  await expect(more.getByRole('link', { name: /^듣기/ })).toHaveCount(0);
  await expect(page.locator('section[aria-labelledby="today-week"]').getByRole('link', { name: /^연습한 날/ })).toContainText('0일, 0분');
});

test('eyes-first learners see the visual tools first', async ({ page }) => {
  await seed(page, 0);
  await page.goto('/');
  // 시작점 0(결정 0018·0023): 추천이 눈으로 하는 독화, 이유는 '눈으로 먼저'. 듣기는 '다른 연습' 줄에서 한 번 눌러 연다
  const stage = page.getByRole('region', { name: '독화 미리보기' });
  await expect(stage).toContainText('독화 1단계');
  await expect(page.getByText(/‘눈으로 먼저’/)).toBeVisible();
  await expect(page.getByRole('link', { name: / 보기$/ })).toHaveAttribute('href', /^\/practice\/lips\/[a-z]+$/);
  await expect(page.getByRole('link', { name: /연습 \d+분 시작/ })).toHaveCount(0); // listening is not the main action
  const more = page.locator('section[aria-labelledby="today-more"]');
  await expect(more.getByRole('link', { name: /^듣기/ })).toHaveAttribute('href', '/practice?track=listen');
});

test('practice needs setup first; a set-up learner goes straight in', async ({ page }) => {
  await page.goto('/session/today');
  await expect(page).toHaveURL(/\/welcome\?from=practice$/);
  await expect(page.getByText('연습은 답에 맞춰 골라요. 먼저 2분만 물어볼게요')).toBeVisible();
  // 결정 0018: 기능 이름은 당사자가 아는 말로. 첫 화면 '립랩에서 하는 일'의 예전 '입모양 보기'는 '독화'
  const jobs = page.getByRole('region', { name: '립랩에서 하는 일' });
  await expect(jobs.getByRole('listitem').filter({ has: page.getByText('독화', { exact: true }) })).toContainText('소리 없이 말하는 입을 보고 알아들어요');
  await expect(jobs.getByText('입모양 보기')).toHaveCount(0);
  await seed(page, 3);
  await page.goto('/session/today');
  await expect(page.locator('h1').first()).toHaveText(/어느 소리였어요/);
});

test('done and home read the same practice log', async ({ page }) => {
  await seed(page, 3, [session(30)]);
  await page.goto('/session/today/done');
  // one sentence for the result, the day's letters drawn big above it, the map one tap away
  await expect(page.locator('h1')).toHaveText(/^오늘 소리 12번 중 9번 구별했어요$/);
  await expect(page.getByRole('list', { name: /^(새로 익숙해진|오늘 들은) 소리 [ㅅㅈㅊ]/ })).toBeVisible();
  await expect(page.getByText(/^높은 소리 구별, /)).toBeVisible(); // an older log's title is read with today's ladder name
  await expect(page.getByText(/로 들린 적이/)).toBeVisible();
  await expect(page.getByRole('link', { name: '소리 지도에서 보기' })).toHaveAttribute('href', '/records/map');
  // effort is five bars; a hard day offers to shorten tomorrow, and home follows (critique r2 P2)
  await page.getByRole('radio', { name: '4', exact: true }).click(); // 공용 힘듦 척도 1~5(양 끝 '편해요'·'힘들어요')
  await expect(page.getByText(/알려 줘서 고마워요/)).toBeVisible();
  await page.getByRole('button', { name: '내일부터 5분으로 줄이기' }).click();
  await expect(page.getByRole('status')).toContainText('바꿨어요');

  await page.goto('/');
  // 30분 전에 9분을 했고 목표가 5분으로 줄었다: 인사는 매듭부터(학습과학 3차 채점)
  await expect(page.getByText('오늘 목표를 채웠어요', { exact: true })).toBeVisible();
  // the days of this week are said once, in 이번 주 (no second pill in the header)
  await expect(page.locator('section[aria-labelledby="today-week"]').getByRole('link', { name: /^연습한 날/ })).toContainText('1일');
  await expect(page.getByText(/^이번 주 \d+일$/)).toHaveCount(0);
  // 오늘 9분을 했고 목표가 5분으로 줄었으니, 시작 단추는 매듭을 짓고 '5분 더'를 권한다
  // 단추는 수업 이름 + '5분 더', 정말 5분만 연다(?min=5)
  await expect(page.getByRole('link', { name: /\S+ 5분 더 하기/ })).toHaveAttribute('href', '/session/today?min=5');
  await expect(page.getByText(/다시 들을 짝/)).toBeVisible();
});

// the +15 dB start is a unit test (plan.test.ts); Home says it in words and keeps dB for the item screen (critique r2 P1-7)
test('band 4 practises the core in noise, described without dB on Home', async ({ page }) => {
  await seed(page, 4);
  await page.goto('/');
  // 3·4단계 새 학습자는 자음의 첫 자리 '방식 구별'부터(언어재활사 2차 채점 2026-12-09)
  const title = page.getByRole('heading', { level: 1, name: /^잡음 속 소리 내는 방식 구별$/ });
  const start = page.getByRole('link', { name: /분 시작/ });
  await expect(title).toBeVisible();
  await expect(start).toBeVisible();
  // the map axis may say dB; Home must not
  await expect(page.locator('main')).not.toContainText('dB');
});
