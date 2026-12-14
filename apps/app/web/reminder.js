// 매일 연습 알림 (작업 WIRE) — 브라우저 알림 권한을 실제로 묻고, 앱이 열려 있는 동안 정한 시간이 지나면 하루 한 번 알려 준다.
// 닫혀 있을 때의 알림은 서버 푸시가 있어야 해서 아직 없다(보고서에 적음). 이 파일은 다른 모듈을 가져오지 않는다.
const TIME_KEY = 'liplab.notify.time';
const SHOWN_KEY = 'liplab.notify.shown';
const LEARN_KEY = 'liplab.r5.learn.v1';
const HOURS = { '오전 9시': 9, '오후 2시': 14, '저녁 8시': 20 };
let timer = 0;

export function notifySupported() { return typeof Notification !== 'undefined'; }
export function notifyPermission() { return notifySupported() ? Notification.permission : 'unsupported'; }

const dayKey = (t) => { const d = new Date(t); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; };

function practicedToday() {
  try {
    const s = JSON.parse(localStorage.getItem(LEARN_KEY) || 'null');
    const k = dayKey(Date.now());
    return !!s && (s.events || []).some((e) => dayKey(e.t) === k);
  } catch { return false; }
}

function check() {
  try {
    const time = localStorage.getItem(TIME_KEY);
    if (!time || notifyPermission() !== 'granted') return;
    const hour = HOURS[time];
    const now = new Date();
    if (hour == null || now.getHours() < hour) return;
    const today = dayKey(now.getTime());
    if (localStorage.getItem(SHOWN_KEY) === today || practicedToday()) return;
    localStorage.setItem(SHOWN_KEY, today);
    const n = new Notification('립랩', { body: '오늘 연습 5분 해 볼까요? 천천히, 한 문제씩 해요.', tag: 'liplab-daily' });
    n.onclick = () => { try { window.focus(); location.hash = '#/today'; n.close(); } catch { /* ignore */ } };
  } catch { /* 알림이 안 떠도 앱은 그대로 */ }
}

export function startReminder() {
  if (timer || typeof window === 'undefined') return;
  timer = window.setInterval(check, 60000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') check(); });
  window.setTimeout(check, 3000);
}

/** 알림 시간을 켰을 때(사용자가 누른 직후) 부른다. 'granted' | 'denied' | 'default' | 'unsupported' 를 돌려준다. */
export async function enableReminder() {
  if (!notifySupported()) return 'unsupported';
  let p = Notification.permission;
  if (p === 'default') { try { p = await Notification.requestPermission(); } catch { p = 'default'; } }
  if (p === 'granted') window.setTimeout(check, 500);
  return p;
}

/** 지금 바로 한 번 보여 주기(설정 화면의 ‘알림 시험’용) */
export function testReminder() {
  if (notifyPermission() !== 'granted') return false;
  try { new Notification('립랩', { body: '이렇게 알려 드려요. 오늘 연습 5분 해 볼까요?', tag: 'liplab-test' }); return true; } catch { return false; }
}
