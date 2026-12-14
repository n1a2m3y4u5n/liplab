// 이용약관·개인정보 처리방침·로그인 전 문의는 앱 껍데기(메뉴·탭) 없는 서버 페이지(/terms·/privacy·/contact)로 새 탭에서 연다.
// 웹: 같은 주소의 경로. 앱(Capacitor): 앱 화면은 https://localhost 라서 서버 주소를 붙인다(운영 빌드에서 비어 있으면 liplab.app).
// 앱에서는 native/boot.js 가 a[data-external] 누름을 받아 앱 안 브라우저(Custom Tab)로 연다.
import { API_ORIGIN } from './native/config.js';

export const SITE = 'https://liplab.app';
const isNative = () => { try { return !!window.Capacitor?.isNativePlatform?.(); } catch { return false; } };

/** 서버의 공개 페이지 주소 */
export function publicUrl(path) {
  if (!isNative()) return path;
  const origin = (window.LIPLAB_API_ORIGIN || API_ORIGIN || SITE).replace(/\/+$/, '');
  return origin + path;
}
export const termsUrl = () => publicUrl('/terms');
export const privacyUrl = () => publicUrl('/privacy');
/** 로그인 전 문의. category: account·usage·bug·suggestion·other */
export const contactUrl = (category = 'account') => publicUrl(`/contact?category=${encodeURIComponent(category)}`);
/** <a> 에 붙일 새 탭 속성 */
export const NEW_TAB = { target: '_blank', rel: 'noopener', 'data-external': true };

/** 건강정보(청각 관련 정보) 별도 동의 창의 글. 개인정보 보호법 제23조·제22조 제6항: 다른 동의와 나눠, 목적·항목·보유 기간·거부할 권리와
 *  거부해도 불이익이 없다는 것을 알린 뒤 받는다. 처리방침 제4조(/privacy#sensitive)와 같은 내용이어야 한다. */
export const HEALTH_CONSENT_POINTS = [
  ['모으는 것', '쓰는 기기, 인공와우 켠 날, 들리지 않게 된 시기, 소리 기억 정도, 평소 듣기 정도, 이야기하는 방법, 듣기 힘든 순간, 청력 검사표 숫자, 소리 체크 결과'],
  ['쓰는 곳', '연습 시작점과 난이도를 고르는 데만 써요.'],
  ['보관', '동의를 끄거나 탈퇴할 때까지 서버에 암호화해 둬요.'],
  ['동의하지 않으면', '연습은 모두 할 수 있어요. 이 정보는 이 기기에만 남아요.'],
];
const escHtml = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
/** 동의 창(openAsk/nsAsk 의 body)에 넣는 목록 */
export const healthConsentBody = () => `<dl class="n-win__facts">${HEALTH_CONSENT_POINTS.map(([k, v]) => `<div><dt>${escHtml(k)}</dt><dd>${escHtml(v)}</dd></div>`).join('')}</dl>`;
