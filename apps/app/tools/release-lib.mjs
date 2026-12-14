// 플레이 릴리스 버전 규칙(순수 함수). 스크립트: tools/release-android.mjs, 규칙: docs/app/play-release.md
//  - versionCode: 정수. 플레이에 올릴 때마다 +1(한 번 올린 번호는 다시 못 씀). OTA 의 minNative(deploy/home/min-native.txt)와 같은 번호 체계.
//  - versionName: 사람이 보는 이름 `1.0.<versionCode>`(앱 안 '버전 정보'에 보임).
//  - versionCode 는 minNative 이상이어야 한다. 미만이면 그 앱은 어떤 화면 묶음도 받지 못한다(OTA 가 '앱을 새로 받아야 해요'로 막음).

export const MAX_VERSION_CODE = 2100000000; // 플레이 상한

export function nameFor(code) { return `1.0.${code}`; }

/** 올려도 되는 버전인지. 문제가 있으면 글 목록, 없으면 빈 배열 */
export function checkVersion({ versionCode, versionName }, minNative) {
  const problems = [];
  if (!Number.isInteger(versionCode) || versionCode < 1) problems.push('versionCode 는 1 이상의 정수여야 해요.');
  else if (versionCode > MAX_VERSION_CODE) problems.push('versionCode 가 플레이 상한(2100000000)을 넘어요.');
  if (typeof versionName !== 'string' || !/^\d+\.\d+\.\d+$/.test(versionName)) problems.push('versionName 은 1.0.3 같은 모양이어야 해요.');
  if (Number.isInteger(minNative) && Number.isInteger(versionCode) && versionCode < minNative) {
    problems.push(`versionCode(${versionCode})가 OTA minNative(${minNative})보다 작아요. 이 앱은 화면 묶음 업데이트를 못 받아요.`);
  }
  return problems;
}

export function bump(v) {
  const versionCode = v.versionCode + 1;
  return { ...v, versionCode, versionName: nameFor(versionCode) };
}

/** capacitor.config.json(AAB 안)이 출시용인지: 개발 서버 주소가 박혀 있으면 안 되고 https 스킴이어야 한다 */
export function checkCapConfig(cfg) {
  const problems = [];
  if (cfg?.server?.url) problems.push('capacitor.config 에 개발 서버 주소(server.url)가 박혀 있어요. CAP_SERVER_URL 을 비우고 다시 sync 하세요.');
  if (cfg?.server?.androidScheme && cfg.server.androidScheme !== 'https') problems.push('androidScheme 이 https 가 아니에요(CAP_ANDROID_SCHEME 을 비우세요).');
  if (cfg?.server?.cleartext) problems.push('cleartext(http 허용)가 켜져 있어요.');
  return problems;
}
