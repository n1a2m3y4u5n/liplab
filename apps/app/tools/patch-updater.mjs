// 화면 묶음 업데이트 플러그인(@capgo/capacitor-updater 7.53, MPL-2.0)의 안드로이드 코드 한 줄을 바꾼다. build-android.mjs 가 cap sync 전에 부른다.
// 이유: 새 묶음이 '준비됨'을 못 보내면 이전 묶음으로 되돌리는데, 새 묶음을 처음 켤 때는 기다리는 시간이 30초로 못 박혀 있어(설정으로 못 줄임)
//       깨진 묶음이면 30~40초 동안 앱이 멈춘 것처럼 보였다. 12초로 줄인다(시작 화면 로고는 그동안 보임). 플러그인 버전이 바뀌어 줄을 못 찾으면 실패시킨다.
// 바꾼 내용은 MPL-2.0 에 따라 이 파일에 그대로 남는다(소스 공개). 이미 바꿨으면 아무것도 안 한다.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
export const PENDING_MS = 12000;
const file = join(root, 'node_modules/@capgo/capacitor-updater/android/src/main/java/ee/forgr/capacitor_updater/CapacitorUpdaterPlugin.java');
if (!existsSync(file)) { console.log('OTA 플러그인이 없어 건너뜀'); process.exit(0); }
const src = readFileSync(file, 'utf8');
const re = /PENDING_BUNDLE_APP_READY_MIN_TIMEOUT_MS = (\d+)L;/;
const m = re.exec(src);
if (!m) { console.error('PENDING_BUNDLE_APP_READY_MIN_TIMEOUT_MS 를 못 찾았어요: 플러그인 버전이 바뀐 것 같아요. tools/patch-updater.mjs 를 확인하세요'); process.exit(1); }
if (Number(m[1]) === PENDING_MS) { console.log('OTA 플러그인: 이미 12초'); process.exit(0); }
writeFileSync(file, src.replace(re, `PENDING_BUNDLE_APP_READY_MIN_TIMEOUT_MS = ${PENDING_MS}L;`));
console.log(`OTA 플러그인: 새 묶음 대기 ${m[1]}ms → ${PENDING_MS}ms`);
