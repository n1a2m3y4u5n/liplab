// S7 · 문의 및 리뷰 ('도움말과 문의'에서 이름을 바꾸고 도움말 글(자주 묻는 질문)은 없앴다. 사용법 안내 howto 는 각 화면 안에 그대로 있다)
// 문의하기(기존 문의 폼) · 앱 리뷰 남기기(안드로이드 앱은 Play 스토어 앱 페이지, 웹은 의견 폼) · 내 문의 · 버전 정보(OTA: 앱 x · 화면 묶음 날짜 + 업데이트 확인)
import { isNativeApp } from '../native/native.js';
import { openStore } from '../native/version-check.js';
import { nsHead, nsRow } from './nd-settings.js';
import { versionBlock, mountVersion } from './s7-version.js';

export const nd = true;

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
  </div>`;
}

export function mount(root) {
  const offVersion = mountVersion(root);
  const onClick = (e) => { if (e.target.closest('#s7-review')) openStore(); };
  root.addEventListener('click', onClick);
  return () => { offVersion?.(); root.removeEventListener('click', onClick); };
}
