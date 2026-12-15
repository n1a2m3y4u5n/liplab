// 오늘 탭 '이번 주' 줄: 시작하기 전 날을 '못 한 날(✕)'로 보이지 않게 한다.
// 가입 날은 계정 번호(UUIDv7 앞 48비트 = 만든 시각)에서 읽는다. 번호가 v7이 아니면(손님 등) 이 기기에서 오늘 탭을 처음 본 날을 쓴다.
// 그보다 앞서 연습한 날(✓)이 이번 주에 있으면 그날부터 시작한 것으로 본다(다른 기기에서 하던 사람).
const KEY = 'liplab.today.first';
const DAY = 86400000;
export const dayKey = (t) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

/** UUIDv7 계정 번호에서 만든 시각(ms). v7이 아니면 null */
export function joinedAt(id) {
  const hex = String(id || '').replace(/-/g, '');
  if (!/^[0-9a-f]{32}$/i.test(hex) || hex[12] !== '7') return null;
  const t = parseInt(hex.slice(0, 12), 16);
  return Number.isFinite(t) && t > 0 ? t : null;
}

/** 이 계정의 시작 날('YYYY-MM-DD'). 계정 번호에 가입 시각이 있으면 그날, 없으면 처음 본 날(처음이면 오늘로 적는다). 저장소를 못 쓰면 오늘 */
export function firstDay(owner, now = Date.now()) {
  const today = dayKey(now);
  const joined = joinedAt(owner);
  if (joined && joined <= now) return dayKey(joined);
  try {
    const all = JSON.parse(localStorage.getItem(KEY) || '{}') || {};
    const id = String(owner || 'guest');
    if (!all[id] || all[id] > today) { all[id] = today; localStorage.setItem(KEY, JSON.stringify(all)); }
    return all[id];
  } catch { return today; }
}

/**
 * 이번 주(월~일) 칸 중 '시작 전'인 칸 수. states: 칸 상태 7개('done'|'today'|'none'), first: 시작 날, now: 지금.
 * 0 이면 월요일부터 다 셈(지난주 이전에 시작), 이번 주 중간에 시작했으면 그 앞 요일 수.
 */
export function beforeCount(states, first, now = Date.now()) {
  const d = new Date(now); const todayIdx = (d.getDay() + 6) % 7;
  const monday = new Date(d.getFullYear(), d.getMonth(), d.getDate() - todayIdx);
  let idx = 0;
  for (let i = 0; i < 7; i += 1) { if (dayKey(monday.getTime() + i * DAY + 12 * 3600000) < first) idx = i + 1; }
  const firstDone = states.findIndex((s) => s === 'done');
  if (firstDone >= 0) idx = Math.min(idx, firstDone);
  return Math.max(0, Math.min(idx, todayIdx));
}
