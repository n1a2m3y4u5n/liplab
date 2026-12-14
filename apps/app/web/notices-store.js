// 공지사항 (작업 REVIEW): GET /api/v1/notices (로그인 없이 읽기, 서버가 5분 캐시). 읽음 여부는 이 기기에만 저장한다.
// 인터넷이 없으면 마지막으로 받은 공지를 보여 준다. 공지가 없으면 오늘 화면에 상자를 그리지 않는다.

const CACHE_KEY = 'liplab.notices.v1';
const READ_KEY = 'liplab.notices.read.v1';
const MAX_READ = 200;
export const FRESH_SHOWN = 3; // 상자에 먼저 보이는 최신 공지 수. 나머지는 '지난 공지'

const ok = (n) => n && typeof n.id === 'string' && typeof n.title === 'string' && typeof n.body === 'string';
const clean = (n) => ({ id: n.id.slice(0, 64), title: n.title.slice(0, 120), body: n.body.slice(0, 4000), important: !!n.important, publishedAt: typeof n.publishedAt === 'string' ? n.publishedAt : '' });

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
