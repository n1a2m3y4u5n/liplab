// "처음 쓸 때 받기" 화면 부분. 기존 물어보는 창(nd.js openAsk)과 알림(components.js toast), 토큰 색만 쓴다. 앱에서만 불린다.
import { onAssetProgress } from './assets.js';

const mb = (n) => `${Math.max(1, Math.round(n / 1048576))}MB`;
const FACE_ROUTE = /^#\/(practice\/(lipread|speak|situation|my-situation)|play|story|rank)/;
let win = null;
let hideTimer = 0;

async function mods() {
  const [nd, comp] = await Promise.all([import('../nd.js'), import('../components.js')]);
  return { openAsk: nd.openAsk, toast: comp.toast };
}

const BAR = 'height:var(--s-2,8px);border-radius:999px;background:var(--c-line-soft);overflow:hidden';
const FILL = 'height:100%;width:0;background:var(--c-brand);transition:width .2s ease-out';

function setPercent(p) {
  const fill = win?.win?.querySelector('[data-asset-fill]');
  const num = win?.win?.querySelector('[data-asset-num]');
  if (fill) fill.style.width = `${p}%`;
  if (num) num.textContent = `${p}%`;
  const bar = win?.win?.querySelector('[role="progressbar"]');
  if (bar) bar.setAttribute('aria-valuenow', String(p));
}

export function installAssetUi() {
  onAssetProgress(async (s) => {
    // 3D 얼굴처럼 큰 것만 창을 띄운다(음성 조각은 조용히)
    // 3D 얼굴이 실제로 필요한 화면에 있을 때만 창을 띄운다(앱을 켤 때 화면 코드가 미리 부르는 것·미리 받기는 조용히)
    const big = s.kinds.includes('model') && s.interactive && FACE_ROUTE.test(location.hash);
    if (s.active && big) {
      clearTimeout(hideTimer);
      if (!win) {
        const { openAsk } = await mods();
        if (win) return;
        win = openAsk({
          title: '3D 얼굴을 받고 있어요',
          body: `<div style="display:grid;gap:12px;padding:8px 0"><div role="progressbar" aria-label="3D 얼굴 받는 중" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0" style="${BAR}"><div data-asset-fill style="${FILL}"></div></div><p class="num" data-asset-num aria-live="off" style="margin:0;font-size:var(--t-lg);color:var(--c-ink);font-variant-numeric:tabular-nums">0%</p></div>`,
          actions: [],
          onClose: () => { win = null; },
        });
      }
      setPercent(s.percent);
    } else if (!s.active && win) {
      setPercent(100);
      hideTimer = setTimeout(() => { win?.close?.(); win = null; }, 350);
    }
  });
}

export const assetUi = {
  /** 와이파이가 아닐 때 큰 파일: 받을지 묻는다 → true/false */
  askCellular(entry) {
    return new Promise(async (resolve) => {
      const { openAsk } = await mods();
      let answered = false;
      const done = (v) => { if (!answered) { answered = true; resolve(v); } };
      openAsk({
        title: `${mb(entry.size)}를 데이터로 받을까요?`,
        actions: [{ label: '나중에', onClick: () => done(false) }, { label: '받기', kind: 'main', onClick: () => done(true) }],
        onClose: () => done(false),
      });
    });
  },
  async notifyNoSpace() { const { toast } = await mods(); toast('저장 공간이 부족해요. 공간을 비운 뒤 다시 열어 주세요', { icon: 'warning', duration: 5000 }); },
  async notifyFailed() { const { toast } = await mods(); toast('받지 못했어요. 연결을 확인하고 다시 열어 주세요', { icon: 'warning', duration: 4000 }); },
};
