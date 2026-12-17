// 판 끝 분석(RESULT2 12-17): 듣기·독화 한 판의 문항 기록(trials)에서 헷갈린 짝(방향 포함)·소리 자리별 맞힌 비율·지난번 개수·코치 한 줄을 셈한다.
// 순수 함수만 둔다(화면은 screens/p8-complete.js). 근거가 되는 기록이 모자라면 null·빈 목록을 돌려주고, 화면은 그 카드를 숨긴다(빈 카드 금지).
// 코치 한 줄은 지금은 규칙으로 만든다. 나중에 COACH 탭이 '물어보기'를 붙인다.
import { split, reul } from './speak-feedback.js';

export const SLOT_NAME = ['첫소리', '모음', '끝소리'];
const VOWELS = 'ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ';

/** '으로'·'로': 자모 이름이 받침으로 끝나면(ㄹ 빼고) 으로. 낱말은 마지막 글자 받침으로 */
export function eulo(x) {
  const s = String(x || '');
  const last = s[s.length - 1];
  if (!last) return '로';
  if (/[ㄱ-ㅎ]/.test(last)) return last === 'ㄹ' ? '로' : '으로';
  if (VOWELS.includes(last)) return '로';
  const j = split(last);
  if (!j) return '로';
  return j[2] && j[2] !== 'ㄹ' ? '으로' : '로';
}
/** 낱말 뒤 '을·를' */
export const eulOf = (x) => {
  const s = String(x || ''); const last = s[s.length - 1];
  if (/[ㄱ-ㅎㅏ-ㅣ]/.test(last || '')) return reul(last);
  const j = split(last); return j && j[2] ? '을' : '를';
};

/** 낱말 뒤 '이·가'(받침 있으면 이): 모음이, 첫소리가, 끝소리가 */
export const iga = (x) => { const s = String(x || ''); const j = split(s[s.length - 1]); return j && j[2] ? '이' : '가'; };
/** 판 끝 숫자·헷갈린 짝·자리별 비율·지난번은 첫 시도만 센다. 듣기 ③ 소리만 다시(LISTENHINT logRetest)는
    cur.trials 에 retest:true 로 한 줄 더 쌓이지만(서버 연습 기록용) 여기서는 뺀다 */
export const firstTries = (trials) => (trials || []).filter((t) => t && !t.retest);

/** 두 낱말(글자 수 같음)이 꼭 한 글자의 한 자리에서만 다를 때 그 자리. {slot 0첫소리|1모음|2끝소리, a, b, syl}.
    여러 곳이 다르면(초인종·조용함) 소리 하나로 말할 수 없으니 null */
export function diffSpot(a, b) {
  const A = [...String(a || '')]; const B = [...String(b || '')];
  if (!A.length || A.length !== B.length) return null;
  const at = A.map((c, i) => i).filter((i) => A[i] !== B[i]);
  if (at.length !== 1) return null;
  const i = at[0]; const x = split(A[i]); const y = split(B[i]);
  if (!x || !y) return null;
  const ks = [0, 1, 2].filter((k) => x[k] !== y[k]);
  return ks.length === 1 ? { slot: ks[0], a: x[ks[0]], b: y[ks[0]], syl: i } : null;
}

/** 한 문항이 어느 소리 자리를 가리는 문제인지: 정답과 다른 보기들이 모두 같은 자리에서 달라질 때만 그 자리(0~2), 아니면 null */
export function slotOf(trial) {
  const others = (trial?.options || []).filter((o) => o !== trial.answer);
  if (!others.length) return null;
  const slots = new Set(others.map((o) => diffSpot(trial.answer, o)?.slot ?? -1));
  if (slots.size !== 1 || slots.has(-1)) return null;
  return [...slots][0];
}

/**
 * 헷갈린 짝(방향 있음): 정답 X 를 Y 로 들은 횟수. 자모로 가릴 수 있으면 자모(ㅅ → ㅈ), 아니면 낱말(우유 → 오이).
 * 돌려줌: [{ a, b, n, slot|null, wa, wb }] 많은 순(같으면 먼저 나온 순), 최대 max 줄. wa·wb 는 입 모양 견주기에 쓸 실제 낱말 한 쌍
 */
export function confusions(trials, max = 3) {
  const m = new Map();
  (trials || []).forEach((t, i) => {
    if (!t || t.correct || !t.picked || t.picked === t.answer) return;
    const sp = diffSpot(t.answer, t.picked);
    const useJamo = sp && sp.a && sp.b;
    const key = useJamo ? `${sp.slot}:${sp.a}>${sp.b}` : `w:${t.answer}>${t.picked}`;
    const cur = m.get(key) || { a: useJamo ? sp.a : t.answer, b: useJamo ? sp.b : t.picked, n: 0, slot: useJamo ? sp.slot : null, wa: t.answer, wb: t.picked, first: i };
    cur.n += 1; m.set(key, cur);
  });
  return [...m.values()].sort((x, y) => y.n - x.n || x.first - y.first).slice(0, max).map(({ first, ...r }) => r);
}

/** 소리 자리별 맞힌 비율. 자리마다 2문항 이상, 그런 자리가 2곳 이상일 때만(한 자리뿐이면 위 큰 숫자와 같은 말이라 숨김). [{slot, name, n, ok, pct}] */
export function slotStats(trials, { minEach = 2 } = {}) {
  const acc = [0, 1, 2].map((slot) => ({ slot, name: SLOT_NAME[slot], n: 0, ok: 0 }));
  (trials || []).forEach((t) => { const s = slotOf(t); if (s == null) return; acc[s].n += 1; if (t.correct) acc[s].ok += 1; });
  const rows = acc.filter((r) => r.n >= minEach).map((r) => ({ ...r, pct: Math.round((r.ok / r.n) * 100) }));
  return rows.length >= 2 ? rows : [];
}

/** 이 판을 가리는 열쇠: 한 짝만 했으면 그 짝 id, 여러 짝을 섞었으면 'mix:<단계>', 짝이 없으면 '' */
export function sessionKey(trials, stageOfPid = () => 0) {
  const pids = [...new Set((trials || []).map((t) => t?.pid).filter(Boolean))];
  if (pids.length === 1) return pids[0];
  if (pids.length > 1) { const st = stageOfPid(pids[0]); return st ? `mix:${st}` : 'mix'; }
  return '';
}

/** 지난번 같은 판(종류·열쇠가 같고 지금 판이 아닌 것) 맞힌 개수. 없으면 null. sessions: learn-store 의 {kind, key, count, wrong, id} */
export function lastOk(sessions, { kind, key = '', exceptId = '' } = {}) {
  const list = (sessions || []).filter((s) => s && s.kind === kind && (s.key || '') === key && s.id !== exceptId && Number.isFinite(s.count));
  const s = list[list.length - 1];
  return s ? { ok: Math.max(0, s.count - (s.wrong || 0)), n: s.count } : null;
}

const PASS = 0.85; // curriculum.js RULE 의 85%(통과 규칙은 그대로, 여기서는 말의 갈래만 나눈다)

/**
 * 코치 한 줄과 다음 추천 하나(규칙 기반). 근거: 맞힌 비율·헷갈린 짝·소리 자리별 비율·지난번.
 * again: 같은 연습 다시 주소, next: 다 맞혔을 때 갈 곳 {label, href}|null. 문항 기록이 없으면 null
 */
export function coachOf({ oks = [], conf = [], slots = [], prev = null, again = '', next = null } = {}) {
  const n = oks.length; if (!n) return null;
  const ok = oks.filter(Boolean).length; const rate = ok / n;
  const top = conf[0];
  const canLips = (w) => typeof w === 'string' && w.length > 0 && w.length <= 6 && /^[가-힣]+$/.test(w);
  if (top && top.n >= 2) {
    const where = top.slot != null ? `${SLOT_NAME[top.slot]} ` : '';
    const said = `${where}${top.a}${top.slot != null ? reul(top.a) : eulOf(top.a)} ${top.b}${eulo(top.b)} ${top.n}번 들었어요.`;
    if (canLips(top.wa) && canLips(top.wb)) {
      return { line: `${said} 다음엔 입 모양 힌트부터 봐요.`, act: { label: '입 모양 힌트', href: `#/practice/lipread/compare?a=${encodeURIComponent(top.wa)}&b=${encodeURIComponent(top.wb)}` } };
    }
    return { line: `${said} 두 소리를 번갈아 들으며 한 번 더 해요.`, act: { label: '한 번 더 하기', href: again } };
  }
  if (rate < PASS) {
    const low = slots.length ? [...slots].sort((x, y) => x.pct - y.pct)[0] : null;
    const line = low && low.pct < 100 ? `${low.name}${iga(low.name)} ${low.pct}%로 가장 낮아요. ${low.name}에 귀를 기울여 한 번 더 해요.`
      : rate < 0.5 ? '이번엔 어려웠어요. 천천히 같은 연습을 한 번 더 해 봐요.' : '틀린 문제가 조금 있어요. 같은 연습을 한 번 더 하면 익숙해져요.';
    return { line, act: { label: '한 번 더 하기', href: again } };
  }
  const up = prev && ok > prev.ok ? `지난번보다 ${ok - prev.ok}개 더 맞혔어요. ` : '';
  if (next?.href) return { line: `${up}${ok === n ? '모두 맞혔어요.' : '잘 가려 들었어요.'} 다음 연습으로 가요.`, act: next };
  return { line: `${up}${ok === n ? '모두 맞혔어요.' : '잘 가려 들었어요.'} 한 번 더 하면 더 단단해져요.`, act: { label: '한 번 더 하기', href: again } };
}
