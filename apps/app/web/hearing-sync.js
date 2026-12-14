// 청력 정보 서버 저장 (작업 HEAR)
// - 건강정보 동의를 켠 사람만 서버(암호화)에 저장한다. 동의 안 하면 지금처럼 기기에만.
// - 전시 모드(isExhibit)에서는 어떤 경우에도 서버로 보내지 않는다(데모 계정을 여럿이 같이 쓰므로).
// - 서버 값이 기준: pullHearing()이 서버 값을 기기 저장소에 덮어쓴다. 기기 값은 오프라인 대비.
import { api, ensureLearner } from './api-client.js';
import { isExhibit } from './exhibit.js';
import { get, set } from './screens/dc1-extra.js';

const CONSENT_VERSION = '2026-12';
const DEV_TO_API = { '보청기': 'ha-both', '인공와우': 'ci-both', '둘 다': 'bimodal', '쓰지 않아요': 'none', '잘 모르겠어요': 'other' };
const API_TO_DEV = { 'ha-one': '보청기', 'ha-both': '보청기', 'ci-one': '인공와우', 'ci-both': '인공와우', bimodal: '둘 다', none: '쓰지 않아요', other: '잘 모르겠어요' };
const MAP_HZ = new Set([125, 250, 500, 750, 1000, 1500, 2000, 3000, 4000, 6000, 8000]);

export const serverAllowed = () => !isExhibit();

async function target() {
  if (!serverAllowed()) return null;
  const me = await ensureLearner();
  return me.id ? me.id : null;
}

function audiogramOut(a) {
  if (!a) return null;
  const pts = [...MAP_HZ].filter((hz) => a.right?.[hz] != null || a.left?.[hz] != null)
    .map((hz) => ({ hz, right: a.right?.[hz] ?? null, left: a.left?.[hz] ?? null }));
  return pts.length ? pts : null;
}
function audiogramIn(list) {
  const v = { right: {}, left: {} };
  (list || []).forEach((p) => { if (p.right != null) v.right[p.hz] = p.right; if (p.left != null) v.left[p.hz] = p.left; });
  return v;
}

/** 동의 기록. true면 서버에 저장 성공. */
export async function setServerConsent(granted) {
  const id = await target(); if (!id) return false;
  const r = await api('/consents', { method: 'POST', body: { kind: 'health_data', version: CONSENT_VERSION, granted, learnerId: id } });
  return r.ok;
}

/** 서버 프로필을 읽어 기준으로 삼는다. 동의가 서버에 있을 때만 기기 값을 덮어쓴다. */
export async function pullHearing() {
  const id = await target(); if (!id) return { used: false };
  const r = await api(`/learners/${id}/hearing-profile`);
  if (!r.ok || !r.data?.healthConsent) return { used: false };
  const d = r.data;
  set('hcConsent', true);
  if (d.audiogram?.length) set('audiogram', audiogramIn(d.audiogram));
  if (d.device && API_TO_DEV[d.device]) set('lv0', API_TO_DEV[d.device]);
  return { used: true };
}

/** 기기 값을 서버에 올린다(동의가 켜져 있을 때만). 서버의 다른 값은 그대로 두려고 먼저 읽는다. */
export async function pushHearing() {
  if (!get('hcConsent', false)) return false;
  const id = await target(); if (!id) return false;
  const cur = await api(`/learners/${id}/hearing-profile`);
  if (!cur.ok) return false;
  if (!cur.data.healthConsent && !(await setServerConsent(true))) return false;
  const d = cur.data;
  const body = {
    onboarded: d.onboarded, label: d.label, comm: d.comm, ciActivated: d.ciActivated, onset: d.onset, memory: d.memory,
    selfRating: d.selfRating, reading: d.reading, goals: d.goals, minutes: d.minutes, check: d.check,
    device: DEV_TO_API[get('lv0', '')] || d.device,
    audiogram: audiogramOut(get('audiogram', null)),
  };
  Object.keys(body).forEach((k) => { if (body[k] === undefined) delete body[k]; });
  return (await api(`/learners/${id}/hearing-profile`, { method: 'PUT', body })).ok;
}

let t = null;
/** 숫자를 연달아 바꿀 때 한 번만 보낸다. */
export function pushSoon() { clearTimeout(t); t = setTimeout(() => { pushHearing(); }, 700); }

/** 소리 체크 결과(정밀 체크 r)를 서버에 남긴다. */
export async function pushSoundCheck(r) {
  if (!get('hcConsent', false)) return false;
  const id = await target(); if (!id) return false;
  if (!(await pushHearing())) return false;
  const post = (body) => api(`/learners/${id}/sound-checks`, { method: 'POST', body });
  const res = [];
  if (!r.skipLing) res.push(await post({ kind: 'ling6', detected: Math.min(6, r.heard) }));
  if (!r.skipPair) res.push(await post({ kind: 'ax', correct: r.pairs, total: 3 }));
  if (!r.skipWord) res.push(await post({ kind: 'words', correct: r.words, total: 3 }));
  return res.every((x) => x.ok);
}

/** 서버에서 지우기: 동의 철회 = 서버가 청력 값을 지운다. */
export async function clearServerHearing() {
  const id = await target(); if (!id) return false;
  return setServerConsent(false);
}
