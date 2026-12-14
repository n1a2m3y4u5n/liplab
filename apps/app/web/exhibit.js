// 전시 모드 (작업 EXH) — 전시장 태블릿·PC에 띄워 두는 버전.
// 켜는 조건: (a) exhibit-config.js 가 window.LIPLAB_EXHIBIT = true 를 넣음(배포 때), (b) 주소에 ?exhibit=1 (시험용, 이 탭에서만 기억).
// 평소(둘 다 아님)에는 이 파일의 어떤 함수도 앱 동작을 바꾸지 않는다.
// 이 파일은 data.js·dc3-extra.js 를 가져오지 않는다(꺼진 상태에서 아무것도 안 읽도록). 시안 데이터는 applyMemorySeed 에서 늦게 가져온다.

const FLAG = 'liplab.exhibit';
const SEEN = 'liplab.exh.seen';
const RESUME = 'liplab.exh.resume';
export function takeResume() {
  try { const v = sessionStorage.getItem(RESUME) === '1'; sessionStorage.removeItem(RESUME); return v; } catch { return false; }
}
export const DEMO_NAME = '남윤수';

/* 로그인 화면 미리보기(?preview=login): 외부 사람에게 로그인 화면만 보여 줌. 전시 자동 로그인 끔, 실제 로그인은 막음 */
let _lp = null;
export function isLoginPreview() {
  if (_lp !== null) return _lp;
  // 주소에 ?preview=login이 있을 때만(탭에 남기지 않음 — 같은 탭에서 원래 주소로 가면 전시판이 떠야 함)
  let on = false;
  try { on = new URLSearchParams(location.search).get('preview') === 'login'; } catch { on = false; }
  try { sessionStorage.removeItem('liplab.preview.login'); } catch { /* ignore */ }
  _lp = on;
  return on;
}

let _on = null;
export function isExhibit() {
  if (_on !== null) return _on;
  if (isLoginPreview()) { _on = false; return false; }
  let on = typeof window !== 'undefined' && window.LIPLAB_EXHIBIT === true;
  try {
    const q = new URLSearchParams(location.search).get('exhibit');
    if (q === '1') sessionStorage.setItem(FLAG, '1');
    else if (q === '0') sessionStorage.removeItem(FLAG);
    if (!on && sessionStorage.getItem(FLAG) === '1') on = true;
  } catch { /* 저장소 차단: 설정 파일만 본다 */ }
  _on = on;
  return on;
}

/* ───────── 이번 방문에 본 사용법 ───────── */
const memSeen = new Set();
export function hasSeenGuide(id) {
  if (memSeen.has(id)) return true;
  try { return (JSON.parse(sessionStorage.getItem(SEEN) || '[]')).includes(id); } catch { return false; }
}
export function markGuideSeen(id) {
  if (!id) return;
  memSeen.add(id);
  try {
    const a = JSON.parse(sessionStorage.getItem(SEEN) || '[]');
    if (!a.includes(id)) { a.push(id); sessionStorage.setItem(SEEN, JSON.stringify(a)); }
  } catch { /* ignore */ }
}

/* ───────── 화면 꾸밈: 개발용 표시·시안 단추·"이제 보지 않기" 숨김 ───────── */
export function installExhibitStyle() {
  if (document.getElementById('exh-style')) return;
  const st = document.createElement('style');
  st.id = 'exh-style';
  st.textContent = '.theme-fab,#btn-theme-switcher,.au-dev-tag,.howto-hide,#s6-del-panel,#s6-json,#s6-csv{display:none !important}'
    + '.v4-hub-lanes.is-two{grid-template-columns:minmax(0,1fr) !important}';
  document.head.appendChild(st);
}

/* ───────── 기본 기록 묶음 (localStorage) ───────── */
function baseLs() {
  const rec = (best, last, t = 60) => JSON.stringify({ bestScore: best, bestTime: t, lastScore: last, lastTime: t, hasPlayed: true });
  const best = { quiz: 23, ball: 210, situation: 18, hidden: 15, twenty: 6, riddle: 8, route: 11 };
  const out = {
    'liplab.rank.nick': DEMO_NAME,
    'liplab.rank.join': '1',
    'liplab.best.rank': '21',
    'liplab.rank.last': '19',
    'liplab.rank.rec.lipread': rec(21, 19),
    'liplab.rank.rec.twenty': rec(6, 8),
    'liplab.rank.rec.riddle': rec(8, 7),
    'liplab.rank.rec.route': rec(11, 10),
    'liplab.rank.join.twenty': '1',
    'liplab.rank.join.riddle': '1',
    'liplab.rank.join.route': '1',
    'liplab.rank.hard': JSON.stringify(['소/조', '공/콩', '오이/우유']),
    'liplab.gm1.savedCards': JSON.stringify(['천천히 말씀해 주세요', '삼천오백 원', '처방전은 어디서 받나요?', '2번 진료실로 들어오세요']),
    'liplab.p9.saved.v1': JSON.stringify([
      { id: 'exh-1', title: '다음 주 치과 스케일링 예약', place: 'hospital', role: 'guest', length: 'short', mode: 'practice', date: '어제' },
      { id: 'exh-2', title: '은행에서 체크카드 재발급', place: 'bank', role: 'guest', length: 'short', mode: 'practice', date: '3일 전' },
      { id: 'exh-3', title: '카페에서 주문하고 기다리기', place: 'cafe', role: 'guest', length: 'short', mode: 'practice', date: '지난주' },
    ]),
  };
  for (const [k, v] of Object.entries(best)) { out[`liplab.best.${k}`] = String(v); out[`liplab.best.gm2.${k}`] = String(v); }
  return out;
}

/** 전시 모드가 시안 기록을 넣어 둔 표시. 실제 서비스 모드로 열렸을 때 이 표시가 있으면 시안 기록을 지운다 */
export const SEEDED_MARK = 'liplab.exh.seeded';
export function purgeSeededRecords() {
  try {
    if (localStorage.getItem(SEEDED_MARK) !== '1') return false;
    for (const k of Object.keys(localStorage)) if (k.startsWith('liplab.')) localStorage.removeItem(k);
    return true;
  } catch { return false; }
}

export function applyBaseRecords({ overwrite = false } = {}) {
  try {
    localStorage.setItem(SEEDED_MARK, '1');
    for (const [k, v] of Object.entries(baseLs())) {
      if (overwrite || localStorage.getItem(k) === null) localStorage.setItem(k, v);
    }
  } catch { /* 저장소 차단 */ }
}

/* ───────── 기본 기록 묶음 (메모리 안 시안 데이터) ───────── */
export async function applyMemorySeed() {
  const { USER, OPEN_METRICS, PHONEMES, TODAY, QUICK_CARDS, RANK_SEASON } = await import('./data.js');
  const { store, TYPE_PROGRESS, PAST_SESSIONS, CAL_MONTH, SPEAK_DONE_SET } = await import('./screens/dc3-extra.js');
  QUICK_CARDS.forEach((t, i) => { if (typeof t === 'string' && t.includes('김영숙')) QUICK_CARDS[i] = t.replace('김영숙', DEMO_NAME); });
  try { (RANK_SEASON.neighbors || []).forEach((r) => { if (r.isMe) r.nick = `${DEMO_NAME}(나)`; }); } catch { /* ignore */ }
  const now = new Date();
  USER.name = DEMO_NAME;
  USER.greeting = `${DEMO_NAME}님, 오늘의 연습`;
  const dow = (now.getDay() + 6) % 7; // 월=0
  USER.week.forEach((d, i) => { d.state = i < dow ? 'done' : (i === dow ? 'today' : 'none'); });
  USER.weekDays = Math.max(1, dow);
  USER.weekMinutes = 96;
  USER.familiar = 15;
  USER.goalDays = 5;
  OPEN_METRICS.clarity = 62;
  OPEN_METRICS.clarityNext = 70;
  OPEN_METRICS.realTier = '실전 1단계';
  OPEN_METRICS.monthDays = Math.min(now.getDate(), 28);
  OPEN_METRICS.monthGoal = 20;
  PHONEMES.forEach((p, i) => { p.state = i % 5 === 3 ? 'practicing' : (i % 7 === 6 ? 'todo' : 'familiar'); });
  PHONEMES.forEach((p) => { if (p.state !== 'todo') SPEAK_DONE_SET.add(p.label); });
  TYPE_PROGRESS[0].done = 5; TYPE_PROGRESS[1].done = 4; TYPE_PROGRESS[2].done = 4; TYPE_PROGRESS[3].done = 3;
  const y = now.getFullYear(); const m = now.getMonth();
  CAL_MONTH.title = `${y}년 ${m + 1}월`;
  CAL_MONTH.startOffset = (new Date(y, m, 1).getDay() + 6) % 7;
  CAL_MONTH.daysInMonth = new Date(y, m + 1, 0).getDate();
  CAL_MONTH.today = now.getDate();
  CAL_MONTH.practiced.clear();
  for (let d = 1; d <= now.getDate(); d++) CAL_MONTH.practiced.add(d);
  const types = [['듣기', 'listen', 12, 2, '#/practice/review?from=listen'], ['독화', 'lips', 10, 2, '#/practice/review?from=lipread'],
    ['말하기', 'speak', 6, 0, '#/practice/speak'], ['상황 대화', 'talk', 10, 3, '#/practice/review?from=situation']];
  PAST_SESSIONS.length = 0;
  for (let i = 1; i <= 9; i++) {
    const d = new Date(now.getTime() - i * 86400000);
    const t = types[(i + 1) % 4];
    PAST_SESSIONS.push({ date: `${d.getMonth() + 1}월 ${d.getDate()}일`, type: t[0], typeKey: t[1], count: t[2] + (i % 3), wrong: Math.max(0, t[3] - (i > 5 ? 0 : 1)), href: t[4] });
  }
  ['소리가 작아서 그래요, 조금만 가까이 와 주세요', '말씀하실 때 제 쪽을 봐 주세요'].forEach((text, i) => {
    if (!store.cards.some((c) => c.text === text)) store.cards.push({ id: 1000 + i, situation: 'general', text });
  });
  [['공 / 콩', '듣기', '거센소리 ㄱ·ㅋ'], ['불 / 풀', '듣기', 'ㅂ·ㅍ 구별'], ['밤 / 맘', '독화', '입술 닫힘'],
    ['감기 증상이 있어요', '말하기', '병원 접수'], ['사천이백 원', '듣기', '숫자 구별']].forEach(([text, kind, note], i) => {
    if (!store.hardWords.some((w) => w.text === text)) store.hardWords.push({ id: 100 + i, text, kind, note });
  });
  const pairs = [['공과 콩', '거센소리'], ['ㅍ과 ㅂ', '입술소리'], ['ㅅ과 ㅆ', '된소리'], ['ㅗ와 ㅜ', '둥근 입술'], ['ㅁ과 ㅂ', '입술 닫힘'],
    ['ㄴ과 ㄹ', '혀끝소리'], ['ㅈ과 ㅊ', '거센소리'], ['ㄱ과 ㅋ', '거센소리'], ['ㅏ와 ㅓ', '모음'], ['ㅔ와 ㅐ', '모음'], ['ㄷ과 ㅌ', '거센소리'], ['ㅅ과 ㅈ', '이 소리']];
  TODAY.review.pairs.length = 0;
  pairs.forEach((p) => TODAY.review.pairs.push(p));
  TODAY.review.line = `복습 예약 · ${pairs[0][0]} 외 ${pairs.length - 1}짝`;
}

/* ───────── 방문 기록 지우기 ───────── */
export function clearVisitState() {
  try {
    for (const k of Object.keys(localStorage)) if (k.startsWith('liplab.')) localStorage.removeItem(k);
    for (const k of Object.keys(sessionStorage)) if (k !== FLAG) sessionStorage.removeItem(k);
  } catch { /* ignore */ }
  memSeen.clear();
  applyBaseRecords({ overwrite: true });
}

/* ───────── 무조작 감시 ───────── */
export function idleSeconds() {
  const v = Number(new URLSearchParams(location.search).get('idle'));
  return Number.isFinite(v) && v >= 3 ? v : 120;
}

function isPlaying() {
  try {
    if (window.speechSynthesis?.speaking) return true;
    return [...document.querySelectorAll('audio,video')].some((m) => !m.paused && !m.ended);
  } catch { return false; }
}

let touched = false; // 홈에서 뭔가 건드렸는지(입력·스크롤·다른 화면 다녀옴)
function homeUntouched() {
  const h = location.hash;
  if (!(h === '' || h === '#' || h === '#/' || h.startsWith('#/today'))) return false;
  if (document.querySelector('#overlay-root > *, .howto-scrim, .hwc-root, dialog[open], [role="dialog"]')) return false;
  if (window.scrollY > 4) return false;
  return !touched;
}

export function installIdleReset({ stopMedia }) {
  const ms = idleSeconds() * 1000;
  let timer = 0;
  let busy = false;
  const arm = () => { clearTimeout(timer); timer = window.setTimeout(fire, ms); };
  const onAct = (e) => { if (e.type === 'input' || e.type === 'keydown') touched = true; arm(); };
  ['pointerdown', 'keydown', 'touchstart', 'wheel', 'input'].forEach((t) => window.addEventListener(t, onAct, { passive: true, capture: true }));
  window.addEventListener('hashchange', () => { if (!location.hash.startsWith('#/today') && location.hash !== '') touched = true; });
  async function fire() {
    if (busy) return;
    if (isPlaying()) { arm(); return; } // 재생이 끝난 뒤부터 다시 센다
    if (homeUntouched()) { arm(); return; }
    busy = true;
    try { stopMedia?.(); } catch { /* ignore */ }
    clearVisitState();
    // 메모리 안 상태(고친 카드·열린 화면·진행 중 놀이)까지 확실히 되돌리려고 새로 불러온다.
    // 새로 불러온 뒤 app.js 가 RESUME 표시를 보고 로딩 화면(물·기포)을 1.5~2초 띄운 다음 홈을 보여 준다.
    try { sessionStorage.setItem(RESUME, '1'); } catch { /* ignore */ }
    const u = new URL(location.href);
    u.hash = '#/today';
    location.replace(u.toString());
    location.reload();
  }
  arm();
}
