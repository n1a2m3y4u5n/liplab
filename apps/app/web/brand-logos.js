// 회사 로그인 단추의 공식 로고(카카오·네이버·구글). 모양과 색은 각 사가 배포하는 자료를 그대로 옮겼다. 손으로 다듬지 않는다.
// 단추 규칙(nd-first.css .nf-social)도 같은 자료를 따른다. 로고는 왼쪽, 글자는 가운데, 세 단추의 높이와 모서리는 같다.
//
// 카카오: 카카오 로그인 디자인 가이드, 리소스 다운로드의 '카카오 로그인 버튼'(kakao_login) 심볼.
//   https://developers.kakao.com/docs/latest/ko/kakaologin/design-guide
//   말풍선 심볼은 #000000, 바탕은 #FEE500, 글자는 #000000 85%(rgba(0,0,0,0.85)).
// 네이버: 네이버 로그인 BI 가이드, 리소스의 '네이버 로그인 버튼' N 로고.
//   https://developers.naver.com/docs/login/bi/bi.md
//   바탕은 #03C75A, N과 글자는 #FFFFFF.
// 구글: Sign in with Google Branding Guidelines, signin-assets.zip의 표준 'G' 로고(4색).
//   https://developers.google.com/identity/branding-guidelines
//   바탕은 #FFFFFF, 1px #747775 테두리, 글자는 #1F1F1F. G의 색은 #4285F4 #34A853 #FBBC05 #EA4335.

const svg = (box, body, w = 20) => `<svg class="nf-co-logo" viewBox="${box}" width="${w}" height="${w}" aria-hidden="true" focusable="false">${body}</svg>`;

export const BRAND_LOGO = {
  kakao: svg('0 0 18 18', '<path fill="#000000" fill-rule="evenodd" clip-rule="evenodd" d="M9 0.6C4.029 0.6 0 3.713 0 7.552c0 2.388 1.558 4.493 3.932 5.745l-0.999 3.648c-0.088 0.322 0.28 0.579 0.563 0.392l4.377-2.889c0.37 0.036 0.745 0.057 1.127 0.057 4.97 0 9-3.113 9-6.953C18 3.713 13.97 0.6 9 0.6"/>'),
  naver: svg('0 0 16 16', '<path fill="#FFFFFF" d="M10.849 8.556 4.917 0H0v16h5.151V7.444L11.083 16H16V0h-5.151z"/>', 16),
  google: svg('0 0 48 48', '<path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/>'),
};
