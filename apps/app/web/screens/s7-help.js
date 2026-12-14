// S7 · 문의 및 리뷰 (작업 NOTI: '도움말과 문의'에서 이름을 바꾸고 도움말 글(자주 묻는 질문)은 없앴다. 사용법 안내 howto 는 각 화면 안에 그대로 있다)
// 문의하기(기존 문의 폼) · 앱 리뷰 남기기(안드로이드는 플레이 스토어 앱 페이지, 웹은 의견 폼) · 버전 정보(작업 OTA: 앱 x · 화면 묶음 날짜 + 업데이트 확인)
import { nButton } from '../nd.js';
import { isNativeApp } from '../native/native.js';
import { openStore } from '../native/version-check.js';
import { nsHead, nsRow } from './nd-settings.js';
import { devNow } from '../review.js';
import { versionBlock, mountVersion } from './s7-version.js';

export const nd = true;

const DEV = () => { try { return new URLSearchParams(location.search).get('dev') === '1' || localStorage.getItem('liplab.dev') === '1'; } catch { return false; } };
const FEEDBACK = '#/help/contact?category=suggestion&from=/settings/help';

export function render() {
  const native = isNativeApp();
  return `<div class="n-page ns-page is-near">
    ${nsHead({ title: '문의 및 리뷰' })}
    <nav class="ns-rows" aria-label="문의 및 리뷰">
      ${nsRow({ label: '문의하기', href: '#/help/contact?from=/settings/help' })}
      ${native ? nsRow({ label: '앱 리뷰 남기기', id: 's7-review' }) : nsRow({ label: '앱 리뷰 남기기', href: FEEDBACK })}
      ${nsRow({ label: '내 문의', href: '#/help/inquiries' })}
    </nav>
    ${versionBlock()}
    ${DEV() ? nButton({ label: '리뷰 요청 바로 띄우기(개발용)', id: 's7-dev' }) : ''}
  </div>`;
}

export function mount(root) {
  const offVersion = mountVersion(root);
  const onClick = async (e) => {
    if (e.target.closest('#s7-review')) { openStore(); return; }
    if (e.target.closest('#s7-dev')) {
      const r = await devNow();
      if (r.card) { location.hash = FEEDBACK; return; }
      const b = root.querySelector('#s7-dev span'); if (b) b.textContent = r.ok ? '리뷰 창을 요청했어요(뜰지는 구글이 정해요)' : '이 기기에서는 쓸 수 없어요';
    }
  };
  root.addEventListener('click', onClick);
  return () => { offVersion?.(); root.removeEventListener('click', onClick); };
}
