// 앱을 켤 때 한 번: GET /api/v1/app/version → 필수 업데이트면 막는 창, 선택이면 한 번만 알림. 오프라인·오류면 조용히 건너뜀. 앱에서만 쓴다.
import { platform } from './native.js';

export const SEEN_KEY = 'liplab.update.seen';
const PLAY_URL = 'https://play.google.com/store/apps/details?id=kr.liplab.app';

const plug = (n) => window.Capacitor?.Plugins?.[n];

export async function appVersion() {
  try { return (await plug('App').getInfo()).version || ''; } catch { return ''; }
}

/** 서버에 물어 결과를 돌려준다: { state: 'required'|'available'|'ok'|'skipped', info } */
export async function checkVersion({ origin = '', realFetch = window.fetch.bind(window), timeoutMs = 6000 } = {}) {
  const version = await appVersion();
  if (!version) return { state: 'skipped' };
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const r = await realFetch(`${origin}/api/v1/app/version?platform=${encodeURIComponent(platform() === 'ios' ? 'ios' : 'android')}&version=${encodeURIComponent(version)}`, { signal: ctl.signal, cache: 'no-store' });
    if (!r.ok) return { state: 'skipped' };
    const info = await r.json();
    return { state: info.updateRequired ? 'required' : info.updateAvailable ? 'available' : 'ok', info, version };
  } catch { return { state: 'skipped' }; } // 오프라인·시간 초과: 연습은 계속
  finally { clearTimeout(t); }
}

export function openStore(info) {
  const url = info?.updateUrl || PLAY_URL;
  const B = plug('Browser');
  if (B) return B.open({ url }).catch(() => {});
  try { location.assign(url); } catch { /* 무시 */ }
}

/** 시작 때 부른다. ui 를 주면(시험) 그걸로 창을 띄우고, 없으면 기존 물어보는 창(nd.js openAsk)을 쓴다. */
export async function runVersionCheck({ origin, realFetch, ui } = {}) {
  const res = await checkVersion({ origin, realFetch });
  if (res.state === 'skipped' || res.state === 'ok') return res;
  const ask = ui?.openAsk || (await import('../nd.js')).openAsk;
  if (res.state === 'required') {
    // 닫을 수 없는 창: 뒤로 가기·바깥 누름으로 닫혀도 다시 띄운다
    const show = () => ask({
      title: '새 버전으로 업데이트해 주세요',
      text: '이 버전은 더 쓸 수 없어요. 업데이트하면 바로 이어서 연습할 수 있어요.',
      actions: [{ label: '스토어로 가기', kind: 'main', keepOpen: true, onClick: () => openStore(res.info) }],
      onClose: () => setTimeout(show, 50),
    });
    show();
    return res;
  }
  // 선택: 같은 최신 버전은 한 번만
  let seen = ''; try { seen = localStorage.getItem(SEEN_KEY) || ''; } catch { /* 무시 */ }
  if (seen === res.info.latest) return { ...res, state: 'seen' };
  try { localStorage.setItem(SEEN_KEY, res.info.latest || ''); } catch { /* 무시 */ }
  ask({ title: '새 버전이 나왔어요', actions: [{ label: '나중에' }, { label: '업데이트', kind: 'main', onClick: () => openStore(res.info) }] });
  return res;
}
