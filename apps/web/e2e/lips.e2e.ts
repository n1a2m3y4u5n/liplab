import { test, expect } from './fixtures.ts';
import type { Page } from '@playwright/test';

/** An onboarded learner with no practice yet, seeded before the app boots (same pattern as learner.e2e.ts). */
async function seed(page: Page) {
  await page.addInitScript(() => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    const profile = {
      onboarded: true, label: null, comm: 'speech', device: 'ha-both', ciActivated: null, onset: 'postlingual', memory: 'yes', selfRating: 3,
      audiogram: null, healthConsent: false, reading: 'fluent', isChild: false, goals: ['family'], minutes: 10,
      check: { doneAt: null, route: 'speaker', detected: 6, discrimination: 0.8, words: null, dinSrt: null }, band: 2,
    };
    localStorage.setItem('liplab.profile.v1', JSON.stringify(profile));
    localStorage.setItem('liplab.practice.v1', JSON.stringify({ sessions: [] }));
    localStorage.removeItem('liplab.lips.v1');
  });
}

const VOICES = ['f1', 'm1', 'f2', 'm2', 'm3'];
const HANGUL = /^[가-힣]{1,4}$/;

test('lips: watch a lesson, practise lips-only to the end, the log is saved and the list shows it', async ({ page }) => {
  test.setTimeout(120_000);
  await seed(page);

  // the list: six lessons, nothing seen yet. 결정 0018: 예전 수업 목록 주소는 학습 탭 독화로 넘어가고, 수업 6개는 1단계 '입모양 익히기'에 있다
  await page.goto('/practice/lips');
  await expect(page).toHaveURL(/\/practice\?track=lips$/);
  await expect(page.getByRole('tab', { name: /^독화/ })).toHaveAttribute('aria-selected', 'true');
  const look = page.getByRole('button', { name: /^1단계 입모양 익히기/ });
  await expect(look).toHaveAttribute('aria-expanded', 'true'); // only the current step starts open
  await expect(look).toContainText('0/6');
  const list = page.locator(`#${await look.getAttribute('aria-controls')}`);
  await expect(list.getByRole('listitem')).toHaveCount(6);
  const first = list.getByRole('link', { name: /입술이 닫히는 소리/ });
  // the first lesson not seen yet is the recommendation. 진도는 글자로(2026-12-09): 처음인 수업 여섯은 화면에 비워 두고 읽기 프로그램에만 '처음'
  await expect(first).toContainText('추천');
  await expect(list.getByRole('link').filter({ hasText: '처음' })).toHaveCount(6);

  // a lesson (decision 0020): title, one face, the note for the chosen letter, letter and word chips, one primary button.
  // The review status is a footnote, never a pill under the title; no dev toggle on a learner screen.
  await first.click();
  await expect(page.getByRole('heading', { level: 1, name: '입술이 닫히는 소리' })).toBeVisible();
  await expect(page.getByRole('link', { name: '독화', exact: true })).toHaveAttribute('href', '/practice?track=lips');
  await expect(page.locator('img[src*="lips/"]')).toHaveCount(0); // 입 캡처 사진은 쓰지 않는다(큰 글자 칸으로 대신)
  await expect(page.getByText(/언어재활사 검수 전/)).toHaveCount(1);
  await expect(page.getByText(/개발용|개발 서버/)).toHaveCount(0);
  // '글자마다 입모양': 얼굴이 고른 글자의 순간에 멈춰 선다(시험 브라우저는 3D가 없어 그림 없이 한 줄, 칸은 눌러서 말하기 단추)
  const shapes = page.getByRole('region', { name: '글자마다 입모양' });
  await expect(shapes.getByRole('button', { name: /^‘ㅁ’ 입모양, 눌러서/ })).toBeVisible();
  const letters = page.getByRole('radiogroup', { name: '볼 글자' });
  await expect(letters.getByRole('radio')).toHaveCount(3);
  await letters.getByRole('radio', { name: 'ㅍ' }).click();
  await expect(letters.getByRole('radio', { name: 'ㅍ' })).toHaveAttribute('aria-checked', 'true');
  await expect(shapes.getByRole('button', { name: /^‘ㅍ’ 입모양, 눌러서 ‘.+’ 말하기$/ })).toBeVisible();

  // 결정 0020: 얼굴은 하나. 글자를 고른 채 '보기'를 누르면 그 글자의 예를 한 번 말한다
  const viewer = page.locator('#viewer');
  await viewer.getByRole('button', { name: '보기', exact: true }).click();
  await expect(viewer.locator('[data-s="now"]').first()).toBeAttached({ timeout: 5_000 });
  // 낱말을 고르면 같은 얼굴이 그 낱말을 말하고(음절이 말하는 대로 표시), 글자 고르기는 풀린다. 천천히는 한 번 누르면 된다
  const words = page.getByRole('radiogroup', { name: '볼 낱말' });
  await expect(words.getByRole('radio', { name: '마', exact: true })).toHaveCount(0); // 글자 칩과 겹치는 한 글자 예는 낱말 줄에 없다
  await words.getByRole('radio', { name: '바다', exact: true }).click();
  await expect(words.getByRole('radio', { name: '바다', exact: true })).toHaveAttribute('aria-checked', 'true');
  await expect(letters.getByRole('radio', { checked: true })).toHaveCount(0);
  await expect(viewer.getByRole('button', { name: '‘바다’를 말하는 입' })).toBeVisible();
  await expect(viewer.locator('[data-s="now"]').first()).toBeAttached({ timeout: 5_000 });
  await expect(viewer.getByRole('button', { name: '다시 보기', exact: true })).toBeVisible({ timeout: 15_000 });
  await viewer.getByRole('button', { name: '다시 보기', exact: true }).click();
  await expect(viewer.getByRole('button', { name: '멈추기', exact: true })).toBeVisible();
  await viewer.getByRole('radio', { name: '천천히' }).click();
  await expect(viewer.getByRole('radio', { name: '천천히' })).toHaveAttribute('aria-checked', 'true');

  // the still shapes and the side-by-side comparison moved to their own screen, one link away
  await page.getByRole('link', { name: /멈춰서 입모양 견주기/ }).first().click();
  await expect(page.getByRole('heading', { level: 1, name: '멈춰서 입모양 견주기' })).toBeVisible();
  await expect(page.getByRole('heading', { level: 2, name: '한 모양씩' })).toBeVisible();
  await expect(page.getByRole('heading', { level: 2, name: '나란히 비교' })).toBeVisible();
  await expect(page.locator('img[src*="lips/"]')).toHaveCount(0);
  // 한 모양씩: 글자 줄 버튼(aria-pressed)으로 고르면 얼굴이 그 글자의 순간에 선다
  const still = page.getByRole('region', { name: '한 모양씩' });
  const pickM = still.getByRole('button', { name: '‘ㅁ’ 입모양을 얼굴에 보이기' });
  const pickB = still.getByRole('button', { name: '‘ㅂ’ 입모양을 얼굴에 보이기' });
  await expect(pickM).toHaveAttribute('aria-pressed', 'true');
  await expect(pickB).toHaveAttribute('aria-pressed', 'false');
  await pickB.click();
  await expect(pickB).toHaveAttribute('aria-pressed', 'true');
  await expect(pickM).toHaveAttribute('aria-pressed', 'false');
  await expect(still.getByRole('button', { name: /^‘ㅂ’ 입모양, 눌러서/ })).toBeVisible();
  // a shape's '움직임 보기' goes back to the lesson with that word moving
  await page.getByRole('link', { name: /‘바’ 움직임 보기/ }).click();
  await expect(page).toHaveURL(/\/practice\/lips\/closed\?w=/);
  await expect(page.getByRole('radiogroup', { name: '볼 낱말' }).getByRole('radio', { name: '바', exact: true })).toHaveAttribute('aria-checked', 'true');

  // practice: the one primary button says what it is and how long
  await page.getByRole('link', { name: /입만 보고 골라 보기 \d+문제/ }).click();
  await expect(page).toHaveURL(/\/practice\/lips\/closed\/practice$/);
  // the practice starts at once with the defaults (no intro, no 시작하기); the honest line sits above the question
  await expect(page.getByRole('button', { name: '시작하기' })).toHaveCount(0);
  await expect(page.getByRole('heading', { level: 1, name: '입모양을 보고 골라 주세요' })).toBeVisible();
  await expect(page.getByText('입모양만으로 연습해요.')).toBeVisible();
  // the settings live behind the gear: a modal sheet that Esc closes, focus back on the gear
  const gear = page.getByRole('button', { name: '연습 설정' });
  await gear.click();
  const sheet = page.getByRole('dialog', { name: '연습 설정' });
  await expect(sheet).toBeVisible();
  await expect(sheet.getByText('입으로 같은 짝은 점수에 넣지 않고, 왜 같은지 보여 줘요.')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(sheet).toHaveCount(0);
  await expect(gear).toBeFocused();

  let items = 0;
  for (; items < 20; items++) {
    const opt1 = page.locator('button[data-key="1"]');
    await expect(opt1).toBeEnabled({ timeout: 15_000 }); // answers open after the mouth has said the word once
    await opt1.click();
    const feedback = page.locator('[aria-live="polite"][data-tone]');
    await expect(feedback).toBeVisible();
    const done = page.getByRole('button', { name: '결과 보기' });
    if (await done.count()) {
      await done.click();
      break;
    }
    await page.getByRole('button', { name: '다음', exact: true }).click();
  }
  expect(items).toBeGreaterThanOrEqual(7);

  // the lips completion panel (not the listening Done screen)
  await expect(page.getByRole('heading', { level: 1, name: '연습을 마쳤어요' })).toBeVisible();
  await expect(page.getByRole('img', { name: /점수에 넣은 \d+문제 중 \d+개 맞았어요/ })).toBeVisible();
  await expect(page.getByRole('heading', { level: 2 })).toHaveCount(1); // exactly one next step

  // the log: one lips session in the shared practice store, every trial in the shape the API accepts
  const sessions = await page.evaluate(() => JSON.parse(localStorage.getItem('liplab.practice.v1') ?? '{}').sessions);
  expect(sessions).toHaveLength(1);
  const log = sessions[0];
  expect(log.unit).toBe('lips:closed');
  expect(log.focus).toBe('ㅁ·ㅂ·ㅍ');
  expect(log.trials.length).toBe(items + 1);
  for (const t of log.trials) {
    expect(t.options.length).toBeGreaterThanOrEqual(2);
    expect(t.options.length).toBeLessThanOrEqual(4);
    for (const o of t.options) expect(o).toMatch(HANGUL);
    expect(t.options).toContain(t.answer);
    expect(t.correct).toBe(t.picked === t.answer);
    expect(VOICES).toContain(t.voice);
    expect(t.hinted).toBe(false); // lips-only: no sound was played
    expect(t.contrast.length).toBeLessThanOrEqual(40);
  }

  // back to the list: lesson 1 is now being practised, from the real log.
  // 결정 0018: 1단계(보기)에는 '봤어요', 2단계 '입만 보고 고르기'(눌러서 펼침)에는 하던 수업.
  // 하던 수업은 새 수업보다 먼저 권하므로(2026-12-09) 추천 칸에 선다
  await page.goto('/practice?track=lips');
  const seen = page.locator(`#${await look.getAttribute('aria-controls')}`);
  await expect(seen.getByRole('link', { name: /입술이 닫히는 소리/ })).toContainText('봤어요');
  const read = page.getByRole('button', { name: /^2단계 입만 보고 고르기/ });
  await expect(read).toHaveAttribute('aria-expanded', 'false');
  await read.click();
  await expect(read).toHaveAttribute('aria-expanded', 'true');
  const practised = page.locator(`#${await read.getAttribute('aria-controls')}`).getByRole('link', { name: /입술이 닫히는 소리 고르기/ });
  await expect(practised).toHaveAttribute('href', '/practice/lips/closed/practice');
  await expect(practised).toHaveAttribute('data-next', 'true');
  await expect(practised).toContainText('추천');
});

test('lips: the practice keeps the mouth moving in reduced motion, slowed by default', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await seed(page);
  await page.goto('/practice/lips/round/practice');
  // no intro: the first item is already there, slowed
  await expect(page.getByRole('radio', { name: '천천히 0.5배' })).toHaveAttribute('aria-checked', 'true');
  // the mouth still plays (the answers open only after it has moved through the word)
  await expect(page.locator('button[data-key="1"]')).toBeEnabled({ timeout: 15_000 });
});
