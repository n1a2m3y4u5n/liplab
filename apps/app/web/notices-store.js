// 공지사항 (작업 REVIEW): GET /api/v1/notices (로그인 없이 읽기, 서버가 5분 캐시). 읽음 여부는 이 기기에만 저장한다.
// 인터넷이 없으면 마지막으로 받은 공지를 보여 준다. 공지가 없으면 오늘 화면에 상자를 그리지 않는다.

import { API_ORIGIN } from './native/config.js';

const CACHE_KEY = 'liplab.notices.v1';
const READ_KEY = 'liplab.notices.read.v1';
const MAX_READ = 200;
export const FRESH_SHOWN = 3; // 상자에 먼저 보이는 최신 공지 수. 나머지는 '지난 공지'

const ok = (n) => n && typeof n.id === 'string' && typeof n.title === 'string' && typeof n.body === 'string';
// 사진은 같은 출처의 공지 사진 경로만(서버 운영자 도구가 무작위 이름으로 넣은 것). 다른 주소·모양은 버린다
const IMG_SRC = /^\/notice-img\/[0-9a-f]{32}\.(jpg|png|webp)$/;
const MAX_IMAGES = 6;
const size = (v) => (Number.isInteger(v) && v > 0 && v <= 20000 ? v : null);
const cleanImages = (list) => (Array.isArray(list) ? list : [])
  .filter((i) => i && typeof i.src === 'string' && IMG_SRC.test(i.src) && typeof i.alt === 'string' && i.alt.trim())
  .slice(0, MAX_IMAGES)
  .map((i) => ({ src: i.src, alt: i.alt.trim().slice(0, 200), w: size(i.w), h: size(i.h) }));
const clean = (n) => ({
  id: n.id.slice(0, 64), number: Number.isInteger(n.number) && n.number > 0 ? n.number : null,
  title: n.title.slice(0, 120), body: n.body.slice(0, 4000), important: !!n.important,
  publishedAt: typeof n.publishedAt === 'string' ? n.publishedAt : '', images: cleanImages(n.images),
});

function readJson(key, fallback, disk = typeof localStorage !== 'undefined' ? localStorage : null) {
  try { const v = JSON.parse(disk?.getItem(key) || 'null'); return v ?? fallback; } catch { return fallback; }
}
function writeJson(key, value, disk = typeof localStorage !== 'undefined' ? localStorage : null) {
  try { disk?.setItem(key, JSON.stringify(value)); } catch { /* 저장 못 해도 계속 */ }
}

/** 마지막으로 받아 둔 공지(최신 순) */
export function cachedNotices(disk) {
  const v = readJson(CACHE_KEY, null, disk);
  return Array.isArray(v?.items) ? v.items.filter(ok).map(clean) : [];
}

/** 서버에서 새로 받는다. 돌려주는 값: { items, fresh } — 못 받으면 기기에 있던 것을 fresh:false 로 */
export async function fetchNotices({ fetchFn = (typeof fetch !== 'undefined' ? fetch : null), base = '/api/v1', disk } = {}) {
  const old = cachedNotices(disk);
  try {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return { items: old, fresh: false };
    const res = await fetchFn(`${base}/notices?limit=20`, { headers: { Accept: 'application/json' }, credentials: 'omit' });
    if (!res.ok) return { items: old, fresh: false };
    const data = await res.json();
    const items = (Array.isArray(data?.items) ? data.items : []).filter(ok).map(clean);
    writeJson(CACHE_KEY, { items, at: Date.now() }, disk);
    return { items, fresh: true };
  } catch { return { items: old, fresh: false }; }
}

export const readIds = (disk) => new Set(readJson(READ_KEY, [], disk));
export function markRead(id, disk) {
  const ids = readJson(READ_KEY, [], disk);
  if (ids.includes(id)) return;
  ids.push(id);
  writeJson(READ_KEY, ids.slice(-MAX_READ), disk);
}
export const unreadCount = (items, disk) => { const r = readIds(disk); return items.filter((n) => !r.has(n.id)).length; };

/* ───────── 공지 창에 쓰는 도구 ───────── */
/** 사진 주소. 앱(Capacitor)은 화면이 기기 안 주소에서 열리므로 서버 주소를 앞에 붙인다(api 요청과 같은 주소). 웹은 같은 출처 그대로 */
export function noticeImageUrl(src, g = typeof window !== 'undefined' ? window : {}) {
  if (!IMG_SRC.test(src || '')) return '';
  if (!g.LiplabNative?.isNativeApp?.()) return src;
  const origin = String(g.LIPLAB_API_ORIGIN || API_ORIGIN || '').replace(/\/+$/, '');
  return /^https?:\/\/[A-Za-z0-9.-]+(:\d+)?$/.test(origin) ? `${origin}${src}` : src;
}
const LONG_DAY = (() => { try { return new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', year: 'numeric', month: 'long', day: 'numeric' }); } catch { return null; } })();
/** 게시일 '2026년 12월 15일'(서울 기준). 모르면 빈 글자 */
export function noticeDate(iso) {
  const t = Date.parse(iso || '');
  if (!Number.isFinite(t)) return '';
  if (LONG_DAY) return LONG_DAY.format(t);
  const d = new Date(t + 9 * 3600e3);
  return `${d.getUTCFullYear()}년 ${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일`;
}
const escHtml = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// 본문 속 주소: http(s) 만 링크로. 끝에 붙은 문장 부호(. , ! ? ) ])는 링크에서 뺀다
const URL_RE = /https?:\/\/[^\s<>"'가-힣]+/g;
function linkify(text) {
  let out = ''; let last = 0;
  for (const m of text.matchAll(URL_RE)) {
    let url = m[0]; const trail = /[.,!?)\]]+$/.exec(url)?.[0] ?? '';
    if (trail) url = url.slice(0, -trail.length);
    let ok = false; try { ok = ['http:', 'https:'].includes(new URL(url).protocol); } catch { ok = false; }
    out += escHtml(text.slice(last, m.index));
    out += ok ? `<a class="nt-read__link" href="${escHtml(url)}" target="_blank" rel="noopener noreferrer">${escHtml(url)}</a>${escHtml(trail)}` : escHtml(m[0]);
    last = m.index + m[0].length;
  }
  return out + escHtml(text.slice(last));
}
/** 본문 글 → 문단 HTML. 빈 줄로 문단을 나누고, 한 줄 바꿈은 줄바꿈으로. 글자는 모두 escape 한다(서버 글을 HTML 로 믿지 않는다) */
export function noticeBodyHtml(body) {
  return String(body ?? '').replace(/\r\n?/g, '\n').trim().split(/\n{2,}/)
    .map((p) => p.trim()).filter(Boolean)
    .map((p) => `<p>${p.split('\n').map(linkify).join('<br>')}</p>`).join('');
}
