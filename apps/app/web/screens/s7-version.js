// 나 화면 맨 아래 버전 한 줄 (작업 OTA): '앱 1.0.0 · 화면 묶음 12월 14일' + 앱에서만 '업데이트 확인'.
// 예전에는 '문의 및 리뷰' 안의 '버전 정보' 칸이었다. 중간 화면을 없애면서 나 화면 맨 아래로 올라왔다.
// 웹에서는 '웹 버전'만 보인다.
import { isNativeApp } from '../native/native.js';
import { otaInfo, otaCheck } from '../native/ota.js';

const MSG = {
  latest: '지금 최신 화면이에요',
  downloaded: '새 화면을 받았어요. 앱을 닫았다 열면 바뀌어요',
  later: '와이파이에서 받을게요',
  offline: '인터넷이 연결되면 다시 확인해요',
  'need-apk': '이 업데이트는 앱을 새로 받아야 해요',
  bad: '확인하지 못했어요. 나중에 다시 해 볼게요',
  failed: '받지 못했어요. 나중에 다시 해 볼게요',
  off: '',
};

export const versionLine = () => `<footer class="ns-version" aria-label="버전"><p class="n-t-sub n-c-sub" id="s7-ver" role="status">${isNativeApp() ? '확인하고 있어요' : '웹 버전이에요. 새로 고치면 최신 화면이에요'}</p>${isNativeApp() ? '<button type="button" class="ns-small" id="s7-ota">업데이트 확인</button><p class="n-t-sub n-c-sub" id="s7-ver-msg" role="status"></p>' : ''}</footer>`;

export function mountVersion(root) {
  if (!isNativeApp()) return () => {};
  let alive = true;
  const paint = async () => {
    const i = await otaInfo();
    const el = root.querySelector('#s7-ver'); if (!alive || !el) return;
    el.textContent = `앱 ${i.native || '-'}${i.date ? ` · 화면 묶음 ${i.date}` : ''}`;
  };
  paint();
  const onClick = async (e) => {
    const b = e.target.closest('#s7-ota'); if (!b) return;
    const msg = root.querySelector('#s7-ver-msg');
    b.disabled = true; msg.textContent = '확인하고 있어요';
    const r = await otaCheck({ manual: true });
    if (!alive) return;
    msg.textContent = r.state === 'off' ? '이 앱은 화면을 따로 업데이트하지 않아요' : (MSG[r.state] ?? '');
    b.disabled = false; paint();
  };
  root.addEventListener('click', onClick);
  return () => { alive = false; root.removeEventListener('click', onClick); };
}
