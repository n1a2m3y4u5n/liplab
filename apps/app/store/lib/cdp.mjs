// 에뮬레이터 안 앱(디버그 빌드)의 웹뷰에 크롬 개발자 도구 연결(CDP)로 붙어 자바스크립트를 실행한다. 촬영용 도구라 앱 소스는 건드리지 않는다.
import { execFileSync } from 'node:child_process';

export const ADB = process.env.ADB || 'D:/work/android-sdk/platform-tools/adb.exe';
export const adb = (...a) => execFileSync(ADB, a, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const PORT = 9333;

/** 앱 웹뷰 한 쪽을 찾아 연결한다. 돌려주는 { eval(expr), close() } */
export async function connect(pkg = 'kr.liplab.app') {
  const pid = adb('shell', 'pidof', pkg).trim().split(/\s+/)[0];
  if (!pid) throw new Error(`${pkg} 가 실행 중이 아니에요`);
  adb('forward', `tcp:${PORT}`, `localabstract:webview_devtools_remote_${pid}`);
  let pages = [];
  for (let i = 0; i < 20 && !pages.length; i++) {
    try { pages = (await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()).filter((p) => p.type === 'page'); } catch { /* 아직 */ }
    if (!pages.length) await sleep(500);
  }
  if (!pages.length) throw new Error('웹뷰 페이지를 못 찾았어요(디버그 빌드인지 확인)');
  const ws = new WebSocket(pages[0].webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = () => rej(new Error('CDP 연결 실패')); });
  let id = 0; const wait = new Map();
  ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id && wait.has(d.id)) { wait.get(d.id)(d); wait.delete(d.id); } };
  const send = (method, params = {}) => new Promise((res) => { const n = ++id; wait.set(n, res); ws.send(JSON.stringify({ id: n, method, params })); });
  return {
    url: pages[0].url,
    async eval(expression) {
      const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
      if (r.result?.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description || r.result.exceptionDetails.text);
      return r.result?.result?.value;
    },
    close() { try { ws.close(); } catch { /* 이미 닫힘 */ } },
  };
}
