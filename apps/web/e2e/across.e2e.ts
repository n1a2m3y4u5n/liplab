import { expect, test, type Page } from '@playwright/test';

/**
 * 마주 보고 글로의 상대 말 받아 적기(결정 0021). 실제 인식기는 시험 브라우저에 꾸러미가 없어서, 같은 모양의 가짜 인식기로
 * 흐름을 본다: 기기 안 인식을 고를 수 없는 브라우저는 단추가 없고, 되는 브라우저는 받아 적은 낱말을 눌러 다시 부탁한다.
 */
async function fakeRecognizer(page: Page, opts: { local: boolean; status?: string }) {
  await page.addInitScript(({ local, status }) => {
    class FakeSR {
      onresult: ((e: unknown) => void) | null = null;
      onend: (() => void) | null = null;
      processLocally = false;
      start() {
        setTimeout(() => this.onresult?.({ resultIndex: 0, results: [
          Object.assign([{ transcript: '접수하시고 저쪽 의자에서' }], { isFinal: true }),
          Object.assign([{ transcript: ' 기다리세요' }], { isFinal: false }),
        ] }), 30);
      }
      stop() { this.onend?.(); }
      abort() {}
    }
    const C = FakeSR as unknown as Record<string, unknown> & { prototype: Record<string, unknown> };
    if (local) {
      C.available = async () => status;
      C.install = async () => true;
      C.prototype.processLocally = false;
    } else {
      delete C.prototype.processLocally;
    }
    const w = window as unknown as Record<string, unknown>;
    w.SpeechRecognition = FakeSR;
    w.webkitSpeechRecognition = FakeSR;
  }, opts);
}

test('기기 안 인식을 고를 수 없으면 받아 적기 단추가 없다', async ({ page }) => {
  await fakeRecognizer(page, { local: false });
  await page.goto('/cards/across');
  await expect(page.getByRole('heading', { name: '마주 보고 글로' })).toBeVisible();
  await expect(page.getByRole('button', { name: '상대 말 글로 보기' })).toHaveCount(0);
});

test('상대 말을 받아 적고, 틀린 낱말을 눌러 그 부분만 다시 부탁한다', async ({ page }) => {
  await fakeRecognizer(page, { local: true, status: 'available' });
  await page.goto('/cards/across');
  await page.getByRole('button', { name: '상대 말 글로 보기' }).click();
  await expect(page.getByRole('button', { name: /듣는 중/ })).toBeVisible();
  await expect(page.getByText('기다리세요')).toBeVisible();
  await page.getByRole('button', { name: '‘의자에서’ 다시 부탁하기' }).click();
  await expect(page.getByLabel('내가 쓴 말')).toContainText('‘의자에서’ 부분만 다시 말씀해 주세요');
  await page.getByRole('button', { name: /듣는 중/ }).click();
  await expect(page.getByRole('button', { name: '상대 말 글로 보기' })).toBeVisible();
});

test('인식 꾸러미가 없으면 먼저 준비 단추가 뜬다', async ({ page }) => {
  await fakeRecognizer(page, { local: true, status: 'downloadable' });
  await page.goto('/cards/across');
  await page.getByRole('button', { name: '상대 말 글로 보기' }).click();
  await expect(page.getByRole('button', { name: '상대 말 받아 적기 준비' })).toBeVisible();
  await expect(page.getByText('한 번만 받아요 · 약 60MB')).toBeVisible();
  await page.getByRole('button', { name: '상대 말 받아 적기 준비' }).click();
  await expect(page.getByRole('button', { name: '상대 말 글로 보기' })).toBeVisible();
});
