// AI 코치 국외 이전 동의(서버 consents 의 kind 'coach_transfer', 처리방침 4판 제12조).
// - 코치 화면 첫 진입 때 한 번 동의 카드 → [동의하고 시작]이면 서버에 기록(consent.change 감사 기록은 서버가 남김).
// - 서버 /coach/chat 은 동의 전·철회 뒤에 403 CONSENT_REQUIRED → 앱은 카드를 다시 보여 준다.
// - 철회는 설정 > 개인정보 동의(#/settings/privacy).
// 기기에는 '이 계정이 동의했는지'만 빨리 그리려고 둔다(계정 id 와 함께). 기준은 늘 서버다.
export const CONSENT_KIND = 'coach_transfer';
export const CONSENT_VERSION = '2026-12-17'; // 개인정보 처리방침·약관 4판
export const LOCAL_KEY = 'liplab.coach.consent.v1';

/** 이 계정(uid)의 기기 기록: true(동의) · false(안 함·철회) · null(모름) */
export function readLocal(uid) {
  try {
    const v = JSON.parse(localStorage.getItem(LOCAL_KEY) || 'null');
    return v && uid && v.uid === uid && typeof v.granted === 'boolean' ? v.granted : null;
  } catch { return null; }
}
export function writeLocal(uid, granted) {
  try { if (uid) localStorage.setItem(LOCAL_KEY, JSON.stringify({ uid, granted: !!granted, v: CONSENT_VERSION, t: Date.now() })); } catch { /* 못 적으면 서버만 */ }
}

/** GET /consents 결과에서 코치 동의(가장 최근 줄) */
export function grantedIn(list) {
  const row = (Array.isArray(list) ? list : []).filter((c) => c && c.kind === CONSENT_KIND && !c.learnerId).pop();
  return row ? !!row.granted : false;
}

const uidNow = async () => { const { getCachedSession } = await import('./auth-client.js'); return getCachedSession().user?.id || ''; };

/** 서버에서 읽어 기기 기록을 맞춘다. 실패하면 null(기기 기록 그대로) */
export async function syncConsent() {
  try {
    const { api } = await import('./api-client.js');
    const r = await api('/consents');
    if (!r.ok) return null;
    const g = grantedIn(r.data); writeLocal(await uidNow(), g); return g;
  } catch { return null; }
}

/** 동의(true)·철회(false)를 서버에 기록. 성공하면 true */
export async function setConsent(granted) {
  try {
    const { api } = await import('./api-client.js');
    const r = await api('/consents', { method: 'POST', body: { kind: CONSENT_KIND, version: CONSENT_VERSION, granted: !!granted } });
    if (r.ok) writeLocal(await uidNow(), granted);
    return !!r.ok;
  } catch { return false; }
}

/** 동의 카드에 보일 줄(굵은 이름 + 작은 설명 없이 한 줄씩) */
export const CONSENT_LINES = [
  { icon: 'send', text: '코치에게 쓴 말과 연습 요약(단계별 정답률·헷갈린 소리·연습한 날 수)을 Anthropic(미국)에 보내요.' },
  { icon: 'lock', text: '이름·이메일·녹음·청각 정보는 보내지 않아요. 전화번호 같은 글자는 가린 뒤 보내요.' },
  { icon: 'trash', text: 'Anthropic은 30일 안에 지우고, AI 학습에 쓰지 않아요.' },
  { icon: 'off', text: '코치를 쓰지 않으면 아무것도 보내지 않아요. 설정 > 개인정보 동의에서 언제든 끌 수 있어요.' },
];
