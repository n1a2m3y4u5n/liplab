// 화면 묶음 실시간 업데이트(OTA) — 설치한 앱을 다시 깔지 않고 화면(웹 묶음)만 바꾼다. 작업 OTA.
// 자체 서버만 쓴다(외부 유료 서비스·계정 없음): 오픈소스 @capgo/capacitor-updater(MPL-2.0)를 수동 모드로 쓰고, 플러그인의
// 자동 확인·통계는 capacitor.config.ts 에서 끈다(autoUpdate off, statsUrl 빈 값).
//
// 흐름: 앱이 켜지고 첫 화면이 그려지면 notifyAppReady(→ 새 묶음이 켜지지 않으면 플러그인이 이전 묶음으로 자동 되돌림)
//   → 와이파이 기다림 없이 조용히 latest.json 확인 → 서명 검사(ECDSA P-256) → 최소 네이티브 확인 → 묶음 받기(sha256 확인은 플러그인)
//   → next(): 앱이 백그라운드로 갔다가 돌아올 때(다음 실행) 적용. 학습 중 화면이 갑자기 바뀌지 않는다.
// 판단(decide)·서명 검사(verifyLatest)는 순수 함수라 ota.test.mjs 로 시험한다.
import { isNativeApp } from './native.js';

export const OTA_BASE = typeof __OTA_BASE__ !== 'undefined' ? __OTA_BASE__ : '';
export const OTA_PUBKEY = typeof __OTA_PUBKEY__ !== 'undefined' ? __OTA_PUBKEY__ : '';
export const BUILD_ID = typeof __BUILD_ID__ !== 'undefined' ? __BUILD_ID__ : 'dev';
const ALLOW_HTTP = typeof __OTA_HTTP__ !== 'undefined' ? __OTA_HTTP__ : false; // 에뮬레이터 시험용(localhost 만)
export const BIG_BYTES = 1_000_000; // 와이파이가 아니면 이보다 큰 묶음은 다음에
const KEY = 'liplab.ota.v1';
const plug = (n) => window.Capacitor?.Plugins?.[n];

/* ───────── 순수: base64 · 서명 · 판단 ───────── */
const b64 = (s) => Uint8Array.from(atob(String(s).replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const utf8 = (bytes) => new TextDecoder().decode(bytes);

/** latest.json({payload: base64(JSON), sig: base64(r||s)}) 의 서명을 공개키(SPKI base64)로 검사하고 payload 를 돌려준다. 틀리면 null */
export async function verifyLatest(latest, pubKeyB64, subtle = globalThis.crypto?.subtle) {
  try {
    if (!subtle || !pubKeyB64 || !latest?.payload || !latest?.sig) return null;
    const key = await subtle.importKey('spki', b64(pubKeyB64), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
    const data = b64(latest.payload);
    const ok = await subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, b64(latest.sig), data);
    if (!ok) return null;
    const p = JSON.parse(utf8(data));
    return p && p.v === 1 ? p : null;
  } catch { return null; }
}

const isHttps = (u) => /^https:\/\//i.test(u);
const isLocalHttp = (u) => /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?\//i.test(u);
const originOf = (u) => { try { return new URL(u).origin; } catch { return ''; } };

/**
 * 받을지 말지. ctx: {current(지금 묶음 식별자), nativeBuild(설치된 앱의 빌드 번호), failed[], base, allowHttp, wifi, manual}
 * 돌려주는 값: {action:'skip'|'download'|'defer'|'need-apk'|'reject', reason}
 */
export function decide(p, ctx) {
  if (!p || typeof p.version !== 'string' || !p.url || !/^[0-9a-f]{64}$/.test(p.sha256 || '')) return { action: 'reject', reason: 'shape' };
  const urlOk = isHttps(p.url) || (ctx.allowHttp && isLocalHttp(p.url));
  if (!urlOk) return { action: 'reject', reason: 'not-https' };
  if (originOf(p.url) !== originOf(ctx.base)) return { action: 'reject', reason: 'other-origin' }; // 우리 서버 밖 주소는 안 받는다
  if (p.version === ctx.current) return { action: 'skip', reason: 'latest' };
  if ((ctx.failed || []).includes(p.version)) return { action: 'skip', reason: 'failed-before' };
  if (Number(p.minNative || 0) > Number(ctx.nativeBuild || 0)) return { action: 'need-apk', reason: 'min-native' };
  if (!ctx.wifi && Number(p.size || 0) > BIG_BYTES) return { action: 'defer', reason: 'cellular-big' };
  return { action: 'download', reason: '' };
}

/** 묶음 식별자 → '12월 14일'. 형식: YYYY.MM.DD.HHMM-커밋 */
/** 새 묶음이 켜지지 못하고 되돌아왔을 때 상태 갱신(순수): 처음엔 '다음에 한 번 더', 두 번째에 포기(failed). 느린 폰에서 정상 묶음이 한 번 늦었다고 영영 못 받지 않게 */
export function afterRollback(st, version) {
  const rb = { ...(st.rb || {}), [version]: ((st.rb || {})[version] || 0) + 1 };
  const failed = rb[version] >= ROLLBACK_RETRIES ? [...new Set([...(st.failed || []), version])].slice(-10) : (st.failed || []);
  return { ...st, rb, failed };
}

export function bundleDate(id) {
  const m = /^(\d{4})\.(\d{2})\.(\d{2})/.exec(String(id || ''));
  return m ? `${Number(m[2])}월 ${Number(m[3])}일` : '';
}

/* ───────── 저장 ───────── */
const blank = () => ({ failed: [], pending: '', tries: {}, rb: {}, lastCheck: 0, lastResult: '' });
export const ROLLBACK_RETRIES = 2; // 되돌아온 묶음은 다음 실행에 한 번 더 시도하고, 두 번 되돌아오면 그 묶음은 포기
function load() { try { const r = JSON.parse(localStorage.getItem(KEY) || 'null'); if (r) return { ...blank(), ...r }; } catch { /* 처음 */ } return blank(); }
function save(st) { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch { /* 못 적어도 계속 */ } }

export const otaEnabled = () => !!(OTA_BASE && OTA_PUBKEY && isNativeApp() && plug('CapacitorUpdater') && !(typeof window !== 'undefined' && window.LIPLAB_EXHIBIT));

/** 나 화면에 보일 정보: {native:'1.0.0', build, bundle:식별자, date, last} */
export async function otaInfo() {
  let native = ''; let build = 0;
  try { const i = await plug('App').getInfo(); native = i.version || ''; build = Number(i.build) || 0; } catch { /* 웹 */ }
  const st = load();
  return { native, build, bundle: BUILD_ID, date: bundleDate(BUILD_ID), last: st.lastResult, enabled: otaEnabled() };
}

/** 첫 화면이 그려진 뒤 한 번: 준비됨을 알리고(안 알리면 플러그인이 이전 묶음으로 되돌림), 지난번에 받은 묶음이 실제로 켜졌는지 정리한다 */
export async function otaReady() {
  if (!otaEnabled()) return { ok: false };
  const up = plug('CapacitorUpdater');
  const st = load();
  try { await up.notifyAppReady(); } catch { /* 플러그인이 없으면 건너뜀 */ }
  try {
    if (st.pending) {
      if (st.pending === BUILD_ID) st.lastResult = 'applied';
      else { Object.assign(st, afterRollback(st, st.pending)); st.lastResult = 'rolled-back'; } // 켜 보니 안 돼 되돌아왔다 → 다음 실행에 한 번 더, 또 되돌아오면 포기
      st.pending = '';
      save(st);
    }
    // 오래된 묶음 정리: 지금 것·다음 것만 남긴다(플러그인이 이전 것은 자동 삭제)
    const { bundles } = await up.list();
    const cur = (await up.current()).bundle?.id;
    const next = (await up.getNextBundle?.())?.id;
    for (const b of bundles || []) if (b.id !== 'builtin' && b.id !== cur && b.id !== next && b.status === 'error') await up.delete({ id: b.id }).catch(() => {});
  } catch { /* 정리 실패는 연습에 영향 없음 */ }
  return { ok: true, result: st.lastResult };
}

/** 서버에 새 묶음이 있는지 보고 있으면 받아 '다음 실행'에 적용되게 해 둔다. 오프라인이면 조용히 넘어간다.
 *  돌려주는 state: off | offline | latest | downloaded | later | need-apk | bad | failed */
export async function otaCheck({ manual = false, fetchImpl = window.fetch.bind(window) } = {}) {
  if (!otaEnabled()) return { state: 'off' };
  const up = plug('CapacitorUpdater'); const st = load();
  const done = (state, extra = {}) => { st.lastCheck = Date.now(); st.lastResult = state; save(st); return { state, ...extra }; };
  let net = { connected: true, connectionType: 'wifi' };
  try { net = await plug('Network').getStatus(); } catch { /* 모르면 와이파이로 본다 */ }
  if (net.connected === false) return done('offline');
  const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 8000);
  let latest;
  try {
    const r = await fetchImpl(`${OTA_BASE}/latest.json?t=${Date.now()}`, { cache: 'no-store', credentials: 'omit', signal: ctl.signal });
    if (!r.ok) return done('offline');
    latest = await r.json();
  } catch { return done('offline'); } finally { clearTimeout(t); }
  const p = await verifyLatest(latest, OTA_PUBKEY);
  if (!p) return done('bad');
  let nativeBuild = 0; try { nativeBuild = Number((await plug('App').getInfo()).build) || 0; } catch { /* 모름 */ }
  const wifi = net.connectionType === 'wifi' || net.connectionType === 'ethernet';
  const d = decide(p, { current: BUILD_ID, nativeBuild, failed: st.failed, base: OTA_BASE, allowHttp: ALLOW_HTTP, wifi, manual });
  if (d.action === 'skip') return done('latest', { info: p });
  if (d.action === 'need-apk') return done('need-apk', { info: p });
  if (d.action === 'defer') return done('later', { info: p });
  if (d.action === 'reject') return done('bad', { info: p, reason: d.reason });
  if (st.pending === p.version) return done('downloaded', { info: p }); // 이미 받아 다음 실행을 기다리는 중
  try {
    const b = await up.download({ url: p.url, version: p.version, checksum: p.sha256 });
    await up.next({ id: b.id });
    st.pending = p.version; // 다음 실행에서 켜졌는지 otaReady 가 확인한다
    return done('downloaded', { info: p });
  } catch {
    // 받기·sha256 확인 실패: 세 번까지만 다시 해 보고 그 묶음은 포기한다(깨진 묶음을 켤 때마다 받지 않게)
    st.tries = { ...st.tries, [p.version]: (st.tries?.[p.version] || 0) + 1 };
    if (st.tries[p.version] >= 3) st.failed = [...new Set([...st.failed, p.version])].slice(-10);
    return done('failed', { info: p });
  }
}

/** 앱 시작 때: 준비됨 알림 → 잠깐 뒤 조용히 확인(첫 화면 그리기를 방해하지 않게) */
export function otaStart() {
  if (!otaEnabled()) return;
  otaReady().finally(() => setTimeout(() => { otaCheck().catch(() => {}); }, 4000));
  if (typeof window !== 'undefined') window.LiplabOta = { otaInfo, otaCheck, otaReady };
}
