// 구글 플레이에 올릴 서명된 릴리스 AAB 만들기.
//   node tools/release-android.mjs            # release/version.json 의 번호로 빌드
//   node tools/release-android.mjs --bump     # 번호를 한 칸 올리고(저장) 빌드
//   node tools/release-android.mjs --check    # 빌드 없이 준비 상태만 점검
//   node tools/release-android.mjs --apk      # AAB 와 함께 같은 키로 서명한 시험용 APK 도 만듦(에뮬레이터에서 줄인(minify) 빌드 확인용)
// 규칙·키 보관: docs/app/play-release.md. 비밀번호·키 값은 어디에도 출력하지 않는다(keystore.properties 의 '있는지'만 본다).
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { bump, checkCapConfig, checkVersion } from './release-lib.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const repo = join(root, '..', '..');
const args = new Set(process.argv.slice(2));
const JAVA_HOME = process.env.JAVA_HOME || 'D:/work/jdk/jdk-21.0.13.1+2';
const ANDROID_HOME = process.env.ANDROID_HOME || 'D:/work/android-sdk';
const OUT_DIR = process.env.LIPLAB_BUILDS_DIR || 'D:/work/liplab-app-builds';
// 업로드 키의 공개 지문(SHA-256). docs/app/google-login-setup.md 에 있는 값과 같아야 한다. 다르면 다른 키로 서명된 것.
const UPLOAD_SHA256 = '40:22:CF:87:06:BB:1A:DB:E9:3A:88:00:BD:EF:FE:4B:CA:CF:20:F4:9E:6E:97:CE:C8:08:D8:97:92:FE:7D:D5';

const fail = (msg) => { console.error(`\n[중단] ${msg}`); process.exit(1); };
const ok = (msg) => console.log(`  ✓ ${msg}`);
const isWin = process.platform === 'win32';
const bin = (name) => join(JAVA_HOME, 'bin', isWin ? `${name}.exe` : name);
const env = { ...process.env, JAVA_HOME, ANDROID_HOME, ANDROID_SDK_ROOT: ANDROID_HOME, LIPLAB_APP_BUILD: '1' };
delete env.CAP_SERVER_URL; delete env.CAP_ANDROID_SCHEME; // 개발용 값이 출시 빌드에 박히지 않게
function run(cmd, a, opts = {}) {
  const r = spawnSync(cmd, a, { cwd: opts.cwd ?? root, env, encoding: 'utf8', shell: !!opts.shell, stdio: opts.capture ? 'pipe' : 'inherit' });
  if (opts.capture) return r;
  if (r.status) fail(`${cmd} ${a.join(' ')} 가 실패했어요(코드 ${r.status}).`);
  return r;
}

console.log('플레이 릴리스 준비 점검');
// 1) 버전
const verFile = join(root, 'release', 'version.json');
let ver = JSON.parse(readFileSync(verFile, 'utf8'));
if (args.has('--bump')) { ver = bump(ver); writeFileSync(verFile, `${JSON.stringify(ver, null, 2)}\n`); console.log(`  번호를 올렸어요: versionCode ${ver.versionCode}, versionName ${ver.versionName}`); }
const minNative = parseInt(readFileSync(join(repo, 'deploy', 'home', 'min-native.txt'), 'utf8').trim(), 10);
const problems = checkVersion(ver, minNative);
if (problems.length) fail(problems.join('\n'));
ok(`versionCode ${ver.versionCode} · versionName ${ver.versionName} (OTA minNative ${minNative} 이상)`);

// 2) 도구·키(값은 보지 않고 있는지만)
if (!existsSync(bin('keytool'))) fail(`JDK 를 못 찾았어요(${JAVA_HOME}). JAVA_HOME 을 지정하세요.`);
if (!existsSync(join(ANDROID_HOME, 'platforms'))) fail(`안드로이드 SDK 를 못 찾았어요(${ANDROID_HOME}). ANDROID_HOME 을 지정하세요.`);
const ksFile = join(root, 'android', 'keystore.properties');
if (!existsSync(ksFile)) fail('android/keystore.properties 가 없어요. 업로드 키 폴더(D:/work/liplab-keys)의 같은 이름 파일을 android/ 에 복사하세요(docs/app/play-release.md 3절).');
const props = Object.fromEntries(readFileSync(ksFile, 'utf8').split(/\r?\n/).filter((l) => l.includes('=') && !l.startsWith('#')).map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim()]));
for (const k of ['storeFile', 'storePassword', 'keyAlias', 'keyPassword']) if (!props[k]) fail(`keystore.properties 에 ${k} 값이 비어 있어요.`);
if (!existsSync(props.storeFile)) fail(`업로드 키 파일이 없어요(${props.storeFile}).`);
ok('업로드 키 파일과 keystore.properties 가 있어요(값은 출력하지 않아요)');
if (!existsSync(join(root, 'android', 'local.properties'))) writeFileSync(join(root, 'android', 'local.properties'), `sdk.dir=${ANDROID_HOME}\n`);
if (args.has('--check')) { console.log('점검 끝(빌드는 하지 않았어요).'); process.exit(0); }

// 3) 화면 빌드(home: API https://liplab.app, OTA 켜짐) + cap sync. 개발 서버 주소 없이.
console.log('\n화면 빌드 + cap sync (--mode home)');
run('node', ['tools/build-android.mjs', '--mode', 'home']);

// 4) AAB(+ 시험용 APK)
const gradle = join(root, 'android', isWin ? 'gradlew.bat' : 'gradlew');
const gp = [`-PappVersionCode=${ver.versionCode}`, `-PappVersionName=${ver.versionName}`];
console.log('\n릴리스 AAB 빌드');
run(gradle, ['bundleRelease', ...gp], { cwd: join(root, 'android'), shell: isWin });
if (args.has('--apk')) run(gradle, ['assembleRelease', ...gp], { cwd: join(root, 'android'), shell: isWin });
const aab = join(root, 'android', 'app', 'build', 'outputs', 'bundle', 'release', 'app-release.aab');
if (!existsSync(aab)) fail('app-release.aab 가 만들어지지 않았어요.');

// 5) 검사: 서명 확인 + 업로드 키 지문 + 출시용 설정
console.log('\n결과 검사');
const jv = run(bin('jarsigner'), ['-verify', aab], { capture: true });
if (!/jar verified/i.test(jv.stdout || '')) fail('AAB 서명 검증에 실패했어요(서명이 없거나 깨졌어요).');
ok('AAB 서명 확인(jarsigner)');
const cert = run(bin('keytool'), ['-printcert', '-jarfile', aab], { capture: true });
const sha = /SHA256:\s*([0-9A-F:]{95})/i.exec(cert.stdout || '')?.[1]?.toUpperCase();
if (!sha) fail('서명 인증서 지문을 읽지 못했어요.');
if (sha !== UPLOAD_SHA256) fail(`서명 키가 업로드 키가 아니에요(지문 ${sha}). 디버그 키로 서명됐을 수 있어요. keystore.properties 를 확인하세요.`);
ok(`서명 키 = 업로드 키(SHA-256 ${sha.slice(0, 11)}…)`);
const tmp = mkdtempSync(join(tmpdir(), 'liplab-aab-'));
try {
  run(bin('jar'), ['xf', aab, 'base/assets/capacitor.config.json'], { cwd: tmp, capture: true });
  const capFile = join(tmp, 'base', 'assets', 'capacitor.config.json');
  const capProblems = existsSync(capFile) ? checkCapConfig(JSON.parse(readFileSync(capFile, 'utf8'))) : ['AAB 안에 capacitor.config.json 이 없어요.'];
  if (capProblems.length) fail(capProblems.join('\n'));
  ok('capacitor.config: 개발 서버 주소 없음 · https 스킴');
  const assets = join(root, 'dist', 'assets');
  const js = existsSync(assets) ? readdirSync(assets).filter((f) => f.endsWith('.js')).map((f) => readFileSync(join(assets, f), 'utf8')).join('\n') : '';
  if (!js.includes('https://liplab.app')) fail('화면 묶음에 https://liplab.app 서버 주소가 없어요. --mode home 빌드인지 확인하세요.');
  if (js.includes('localhost:8799') || js.includes('liplab-dev.fly.dev')) fail('화면 묶음에 시험용 서버 주소(emu·staging)가 들어갔어요.');
  ok('화면 묶음의 서버 주소 = https://liplab.app (시험용 주소 없음)');
} finally { rmSync(tmp, { recursive: true, force: true }); }

// 6) 보관 + 요약
mkdirSync(OUT_DIR, { recursive: true });
const git = run('git', ['rev-parse', '--short', 'HEAD'], { cwd: repo, capture: true }).stdout.trim() || 'nogit';
const dest = join(OUT_DIR, `liplab-play-v${ver.versionCode}-${git}.aab`);
copyFileSync(aab, dest);
const hash = createHash('sha256').update(readFileSync(dest)).digest('hex');
console.log(`\n완료: ${dest}\n  크기 ${(statSync(dest).size / 1048576).toFixed(1)} MB · sha256 ${hash.slice(0, 16)}…`);
if (args.has('--apk')) {
  const apk = join(root, 'android', 'app', 'build', 'outputs', 'apk', 'release', 'app-release.apk');
  if (existsSync(apk)) { const d = join(OUT_DIR, `liplab-play-v${ver.versionCode}-${git}-test.apk`); copyFileSync(apk, d); console.log(`  시험용 APK: ${d}`); }
}
console.log('다음: 플레이 콘솔 > 테스트 > 비공개 테스트 > 새 버전 만들기에 이 AAB 를 올려요(docs/app/play-release.md).');
