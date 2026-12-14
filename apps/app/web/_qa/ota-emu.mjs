// 작업 OTA 에뮬레이터 시험 도우미: 앱을 켜고(CDP 로 WebView 에 붙어) 화면 묶음 정보를 읽는다. 디버그 APK 에서만 된다.
//   node web/_qa/ota-emu.mjs launch            앱을 새로 켜고 4초+확인이 끝날 때까지 기다린 뒤 상태를 출력
//   node web/_qa/ota-emu.mjs bg                앱을 홈으로 보냈다가 다시 연다(다음 묶음 적용 시점) 뒤 상태 출력
//   node web/_qa/ota-emu.mjs info [shot.png]   지금 상태(+ 문의 및 리뷰/버전 정보 화면 사진)
//   node web/_qa/ota-emu.mjs check             '업데이트 확인'을 직접 누른 것과 같은 확인
import { execSync } from 'node:child_process';
const ADB = 'D:/work/android-sdk/platform-tools/adb.exe';
const sh = (c) => { try { return execSync(`${ADB} ${c}`, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim(); } catch { return ''; } };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const cmd = process.argv[2] || 'info';

// WebView 에 CDP(웹소켓)로 직접 붙는다(Node 내장 WebSocket). 디버그 APK 의 webview_devtools_remote_<pid> 소켓.
async function attach() {
  for (let i = 0; i < 40; i++) {
    const pid = sh('shell pidof kr.liplab.app');
    if (pid) {
      sh(`forward tcp:9223 localabstract:webview_devtools_remote_${pid.split(/\s+/)[0]}`);
      try {
        const list = await (await fetch('http://127.0.0.1:9223/json/list')).json();
        const page = list.find((x) => x.type === 'page' && /localhost/.test(x.url));
        if (page) {
          const ws = new WebSocket(page.webSocketDebuggerUrl); await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
          let n = 0; const waits = new Map();
          ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id && waits.has(d.id)) { waits.get(d.id)(d); waits.delete(d.id); } };
          const call = (method, params) => new Promise((r) => { n += 1; waits.set(n, r); ws.send(JSON.stringify({ id: n, method, params })); });
          const pg = { evaluate: async (fn, arg) => { const expr = `(${fn})(${JSON.stringify(arg ?? null)})`; const d = await call('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }); if (d.result?.exceptionDetails) throw new Error(d.result.exceptionDetails.text); return d.result?.result?.value; },
            waitForFunction: async (fn, _a, o = {}) => { const t0 = Date.now(); while (Date.now() - t0 < (o.timeout || 10000)) { if (await pg.evaluate(fn)) return; await wait(300); } } };
          return { b: { close: async () => ws.close() }, pg };
        }
      } catch { /* 아직 */ }
    }
    await wait(1000);
  }
  throw new Error('앱 WebView 에 못 붙었어요');
}
async function state(pg) {
  await pg.waitForFunction(() => window.LiplabOta, null, { timeout: 20000 }).catch(() => {});
  return pg.evaluate(async () => {
    const i = await window.LiplabOta?.otaInfo?.();
    let ota = null; try { ota = JSON.parse(localStorage.getItem('liplab.ota.v1')); } catch { /* 없음 */ }
    return { bundle: i?.bundle, date: i?.date, native: i?.native, build: i?.build, enabled: i?.enabled, ota };
  });
}
const launch = () => { sh('shell am force-stop kr.liplab.app'); sh('shell am start -n kr.liplab.app/.MainActivity'); };

if (cmd === 'launch') launch();
if (cmd === 'bg') { sh('shell input keyevent KEYCODE_HOME'); await wait(2500); sh('shell am start -n kr.liplab.app/.MainActivity'); await wait(3000); }
const { b, pg } = await attach();
if (cmd === 'launch') await wait(9000); // 첫 화면 → notifyAppReady → 4초 뒤 확인·받기
if (cmd === 'check') console.log('확인 결과', JSON.stringify(await pg.evaluate(() => window.LiplabOta.otaCheck({ manual: true }))));
console.log(cmd, JSON.stringify(await state(pg)));
const shot = process.argv[3];
if (shot) {
  await pg.evaluate(() => { location.hash = '#/settings/help'; }); await wait(1500);
  sh('shell screencap -p /sdcard/ota.png'); sh(`pull /sdcard/ota.png ${shot}`);
}
await b.close().catch(() => {});
process.exit(0);
