// 플레이 스토어 스크린샷 촬영(안드로이드 에뮬레이터 1대, 실제 앱 화면). 자세한 순서는 apps/app/store/README.md
//   node apps/app/store/shoot-play.mjs clock                 기기 시계를 '지난 금요일 저녁'으로 맞춘다(이번 주 4일 연습 모양이 나오게). 시드보다 먼저.
//   node apps/app/store/shoot-play.mjs shoot [phone|tab7|tab10|all] [--only=04-today,...]
//   node apps/app/store/shoot-play.mjs reset                 화면 크기·밀도·데모 상태 표시줄을 원래대로
// 화면 크기는 에뮬레이터 하나로 흉내 낸다(wm size / wm density): 휴대폰 1080x1920 · 7인치 1200x1920 · 10인치 1600x2560. 실제 태블릿이 아니라 같은 픽셀 크기·비슷한 dp 폭이다.
import { mkdirSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { connect, adb, sleep, ADB } from './lib/cdp.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const PKG = 'kr.liplab.app';
const arg = (k, d) => (process.argv.find((a) => a.startsWith(`--${k}=`)) || '').slice(k.length + 3) || d;
const [cmd = 'shoot', which = 'all'] = process.argv.slice(2).filter((a) => !a.startsWith('--'));

const PROFILES = {
  phone: { size: '1080x1920', density: 340, dir: 'phone' },
  tab7: { size: '1200x1920', density: 290, dir: 'tab7' }, // 약 690dp 폭: 600dp 이상이라 태블릿 배치, 입 모양 문제의 보기 4칸이 한 화면에 들어옴
  tab10: { size: '1600x2560', density: 340, dir: 'tab10' }, // 약 750dp 폭
};
// hash: 화면 주소(딥링크는 ? 를 못 쓰므로 CDP 로 해시를 바꾼다) · wait: 'face' 면 3D 얼굴이 준비될 때까지 · scroll: 화면 높이에 대한 비율 · scrollToText: 그 글자가 든 단추가 위쪽에 오게 · click: 누를 선택자
const PHONE = [
  { name: '01-listen', hash: '#/practice/listen?unit=L4&pair=L4-0', ms: 5000 },
  { name: '02-lipread', hash: '#/practice/lipread', wait: 'face', ms: 3000 },
  { name: '03-speak', hash: '#/practice/speak', wait: 'face', ms: 2500 }, // 처음 상태(점수 숫자 없음). ?show=done 은 샘플 점수가 떠서 쓰지 않는다
  { name: '04-today', hash: '#/today', ms: 4500 },
  { name: '05-records', hash: '#/records', ms: 4500 },
  { name: '06-review', hash: '#/practice/review', ms: 4000 },
  { name: '07-cards', hash: '#/cards', ms: 4000, click: '[data-place="hospital"]' }, // 병원 카드 3장이 한 화면에 다 보이게
  { name: '08-play', hash: '#/play', ms: 4500 },
];
const TABLET = [
  { name: '01-listen', hash: '#/practice/listen?unit=L3&pair=L3-4', ms: 5000 }, // 보기 2개 짝: 태블릿 한 화면에 다 들어옴
  { name: '02-lipread', hash: '#/practice/lipread', wait: 'face', ms: 3000 },
  { name: '03-today', hash: '#/today', ms: 4500 },
  { name: '04-records', hash: '#/records', ms: 4500 },
];
const SHOTS = { phone: PHONE, tab7: TABLET, tab10: TABLET };

const dm = (...a) => adb('shell', 'am', 'broadcast', '-a', 'com.android.systemui.demo', '-e', 'command', ...a);
function demoBars() {
  adb('shell', 'settings', 'put', 'global', 'sysui_demo_allowed', '1');
  dm('exit'); dm('enter');
  dm('clock', '-e', 'hhmm', '1200');
  dm('battery', '-e', 'level', '100', '-e', 'plugged', 'false');
  dm('network', '-e', 'wifi', 'show', '-e', 'level', '4', '-e', 'fully', 'true');
  dm('network', '-e', 'mobile', 'hide'); dm('network', '-e', 'nosim', 'hide'); // 모바일 신호·'3G' 표시 없음, 와이파이만
  dm('notifications', '-e', 'visible', 'false');
}
const png = () => execFileSync(ADB, ['exec-out', 'screencap', '-p'], { maxBuffer: 256 * 1024 * 1024 });
const pngSize = (b) => [b.readUInt32BE(16), b.readUInt32BE(20)];

/** 촬영 전 준비: 오늘 연습 짝 고정, 시작 로딩 화면 건너뛰기. (상태 표시줄 글자색은 앱이 LIGHT 로 이미 맞춰 둠: native.js setupChrome) */
async function prep(c) {
  await c.eval(`(async () => {
    try { localStorage.setItem('liplab.learner.pin', JSON.stringify({ id: 'L4-0', at: Date.now() })); sessionStorage.setItem('liplab.loaded', '1'); } catch (e) {}
    return 1; })()`);
}
async function waitFace(c, ms = 90000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    const s = await c.eval(`(() => { const b = document.querySelector('.n-facebox'); return b ? (b.classList.contains('is-ready') ? 'ready' : b.classList.contains('is-fail') ? 'fail' : 'wait') : 'none'; })()`);
    if (s === 'ready') return true;
    if (s === 'fail') throw new Error('3D 얼굴을 못 불러왔어요(개발용 파일 서버 emu-proxy 의 DEV_MODEL_DIR 확인)');
    await sleep(1000);
  }
  throw new Error('3D 얼굴이 시간 안에 준비되지 않았어요');
}

async function setClock() {
  // 지난 금요일(오늘이 금·토·일이면 이번 주 금요일) 저녁 6시 20분. 기기 시계만 바꾼다(에뮬레이터 전용, adb root 필요)
  const now = new Date(); const dow = (now.getDay() + 6) % 7; // 월=0
  const back = dow >= 4 ? dow - 4 : dow + 3;
  const f = new Date(now.getFullYear(), now.getMonth(), now.getDate() - back, 18, 20, 0);
  const p = (n) => String(n).padStart(2, '0');
  try { execFileSync(ADB, ['root']); } catch { /* 이미 root */ }
  await sleep(2500);
  const proxy = arg('proxy', ''); // adb root 가 연결을 다시 만들면 앱→PC 길(adb reverse)이 지워지므로 다시 건다: --proxy=<emu-proxy 포트>
  if (proxy) adb('reverse', 'tcp:8799', `tcp:${proxy}`);
  adb('shell', 'settings', 'put', 'global', 'auto_time', '0');
  adb('shell', `date ${p(f.getMonth() + 1)}${p(f.getDate())}${p(f.getHours())}${p(f.getMinutes())}${f.getFullYear()}.00`);
  adb('shell', 'settings', 'put', 'global', 'auto_time_zone', '0');
  adb('shell', 'setprop', 'persist.sys.timezone', 'Asia/Seoul');
  console.log('기기 시계:', adb('shell', 'date').trim());
}

async function shootProfile(name, only) {
  const prof = PROFILES[name];
  const out = join(here, 'screenshots', prof.dir); mkdirSync(out, { recursive: true });
  adb('shell', 'wm', 'size', prof.size); adb('shell', 'wm', 'density', String(prof.density));
  adb('shell', 'svc', 'power', 'stayon', 'true'); adb('shell', 'input', 'keyevent', 'KEYCODE_WAKEUP');
  await sleep(4000);
  demoBars();
  adb('shell', 'pm', 'grant', PKG, 'android.permission.RECORD_AUDIO');
  adb('shell', 'am', 'start', '-n', `${PKG}/.MainActivity`);
  await sleep(5000);
  const c = await connect(PKG);
  await prep(c);
  for (const shot of SHOTS[name]) {
    if (only.length && !only.includes(shot.name)) continue;
    await c.eval(`window.scrollTo(0, 0); location.hash = ${JSON.stringify(shot.hash)}; 1`);
    await sleep(shot.ms ?? 4000);
    if (shot.wait === 'face') await waitFace(c);
    await sleep(shot.wait === 'face' ? 2500 : 300);
    if (shot.click) { await c.eval(`document.querySelector(${JSON.stringify(shot.click)})?.click(); 1`); await sleep(1200); }
    if (shot.scrollToText) { await c.eval(`(() => { const b = [...document.querySelectorAll('button, a')].find((x) => x.textContent.includes(${JSON.stringify(shot.scrollToText)})); if (b) window.scrollTo(0, Math.max(0, b.getBoundingClientRect().top + scrollY - 2)); return 1; })()`); await sleep(800); }
    if (shot.scroll) { await c.eval(`window.scrollTo(0, Math.round(innerHeight * ${shot.scroll})); 1`); await sleep(800); }
    await prep(c); // 화면 전환 중 상태 표시줄 글자색이 되돌아갔을 수 있어 한 번 더
    await sleep(400);
    const buf = png();
    const [w, h] = pngSize(buf);
    writeFileSync(join(out, `${shot.name}.png`), buf);
    console.log(`${name}/${shot.name}.png  ${w}x${h}`);
  }
  c.close();
}

async function reset() {
  try { dm('exit'); } catch { /* 이미 끝남 */ }
  adb('shell', 'wm', 'size', 'reset'); adb('shell', 'wm', 'density', 'reset');
  adb('shell', 'svc', 'power', 'stayon', 'false');
  console.log('화면 크기·밀도·상태 표시줄을 되돌렸어요');
}

if (cmd === 'clock') await setClock();
else if (cmd === 'reset') await reset();
else if (cmd === 'shoot') {
  const only = (arg('only', '') || '').split(',').filter(Boolean);
  const names = which === 'all' ? ['phone', 'tab7', 'tab10'] : [which];
  for (const n of names) { if (!PROFILES[n]) throw new Error(`알 수 없는 종류: ${n}`); await shootProfile(n, only); }
  if (!only.length || true) console.log('끝. 되돌리려면: node apps/app/store/shoot-play.mjs reset');
} else console.log('사용: clock | shoot [phone|tab7|tab10|all] [--only=이름,…] | reset');
