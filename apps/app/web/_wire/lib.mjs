// 시험 공용: 개발용 시험 소셜 로그인(고정 계정, 가입 횟수 제한을 쓰지 않음)
export async function devLogin(page, who) {
  const email = `${who}@example.test`;
  await page.evaluate(() => window.liplabAuth.startOAuth('kakao', { mode: 'login', next: '/today' }).catch(() => {}));
  await page.waitForSelector('#dev-email', { timeout: 15000 });
  await page.fill('#dev-email', email);
  await page.fill('#dev-sub', `sub-${who}`);
  await page.fill('#dev-name', `와이어-${who}`.slice(0, 30));
  await Promise.all([page.waitForNavigation({ timeout: 20000 }).catch(() => {}), page.click('button[type="submit"]')]);
  await page.waitForTimeout(2500);
  return page.evaluate(() => { const s = window.liplabAuth.getCachedSession(); return s.authenticated ? 'ok' : 'no'; }).catch(() => 'unknown');
}
export const HIDE_HOWTO = () => { document.addEventListener('DOMContentLoaded', () => { const st = document.createElement('style'); st.textContent = '#howto-root,.howto-scrim,.hwc-root{display:none !important}'; document.head.appendChild(st); }); };
