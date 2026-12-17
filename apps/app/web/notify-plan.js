// 똑똑한 연습 알림 — 언제·무엇을 보낼지 계산하는 순수 함수 (작업 NOTI). 저장소·화면·플러그인을 가져오지 않는다(단위 시험: notify-plan.test.mjs).
// 기기 안에서만 계산한다: 서버가 필요 없다. 입력은 연습 기록(learn-store 의 events·sessions)과 알림 기록(history).
//
// 언제:
//   · 최근 14일 동안 '연습을 시작한 시각'(그날 첫 풀이)을 모아 요일이 같으면 2배·최근일수록 가중해 원형 평균을 낸다 → 습관 시각.
//   · 보내는 시각 = 습관 시각 15분 전(습관 시각 ±30분 안). 연습한 날이 3일 미만이면 첫 연습 시각, 기록이 없으면 저녁 7시.
//   · 오늘 이미 연습했으면 오늘은 안 보낸다. 조용한 시간 22:00~08:00 에는 보내지 않는다(08:00 또는 21:30 으로 옮김).
//   · 하루 최대 1번. 알림을 연달아 못 본 만큼 줄인다: 3번 연속 무시 → 이틀에 한 번, 7번 연속 무시 → 사흘에 한 번(주 2번쯤).
//   · 앱을 열면(또는 연습하면) 다음 알림을 다시 계산한다. 예약은 다음 1건 + 오랜만 복귀 알림(3·7·14일째)만 한다.
// 무엇을: 상황별 문구 풀(아래 POOL, docs/app/notifications.md 와 같은 목록). 같은 문구는 7일 안에 다시 쓰지 않는다.

export const DAY = 86_400_000;
export const QUIET_FROM = 22; // 22:00 부터
export const QUIET_TO = 8; // 08:00 까지 조용
export const LEAD_MIN = 15; // 습관 시각보다 이만큼 먼저
export const DEFAULT_MIN = 19 * 60; // 기록이 없을 때 저녁 7시
export const HISTORY_DAYS = 14;
export const NO_REPEAT_DAYS = 7;
export const ID_BASE = 2001; // 예약 번호: 2001(다음 1건), 2002~2004(복귀)

const dayStart = (t) => { const d = new Date(t); return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(); };
export const dayKey = (t) => { const d = new Date(t); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; };
const minuteOf = (t) => { const d = new Date(t); return d.getHours() * 60 + d.getMinutes(); };
const at = (dayMs, minute) => { const d = new Date(dayMs); return new Date(d.getFullYear(), d.getMonth(), d.getDate(), Math.floor(minute / 60), minute % 60).getTime(); };
const hash = (s) => { let h = 0; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h; };

/* ───────── 연습한 날 · 시작 시각 ───────── */
/** 연습한 날마다 그날 첫 풀이 시각 [{day(ms), first(ms)}] (오래된 날부터) */
export function practiceDays(events = [], sessions = []) {
  const first = new Map();
  for (const e of events) {
    if (!e || typeof e.t !== 'number') continue;
    const d = dayStart(e.t); const cur = first.get(d);
    if (cur === undefined || e.t < cur) first.set(d, e.t);
  }
  for (const s of sessions) {
    if (!s || typeof s.t !== 'number') continue;
    const d = dayStart(s.t); if (!first.has(d)) first.set(d, s.t);
  }
  return [...first.entries()].sort((a, b) => a[0] - b[0]).map(([day, f]) => ({ day, first: f }));
}
/** 오늘 연습했는지 */
export const practicedOn = (days, t) => days.some((d) => d.day === dayStart(t));
/** 어제까지 이어서 연습한 날 수(오늘 했으면 오늘부터 센다) */
export function streakOf(days, now) {
  const set = new Set(days.map((d) => d.day));
  let n = 0; let d = dayStart(now);
  if (!set.has(d)) d -= DAY; // 오늘 아직이면 어제부터
  while (set.has(d)) { n += 1; d -= DAY; }
  return n;
}
/** when 이 든 날 '전날까지' 이어서 연습한 날 수(전날에 안 했으면 0) */
export function streakBefore(days, when) {
  const set = new Set(days.map((d) => d.day));
  let n = 0; const dd = new Date(when); let d = new Date(dd.getFullYear(), dd.getMonth(), dd.getDate() - 1).getTime();
  while (set.has(d)) { n += 1; const x = new Date(d); d = new Date(x.getFullYear(), x.getMonth(), x.getDate() - 1).getTime(); }
  return n;
}
/** 마지막 연습 이후 지난 날 수(연습한 적 없으면 null) */
export function daysAway(days, now) { return days.length ? Math.max(0, Math.round((dayStart(now) - days[days.length - 1].day) / DAY)) : null; }

/* ───────── 습관 시각 ───────── */
/**
 * 목표 날(요일)의 습관 시각(하루 중 분).
 * 기본: {minute, basis: 'pattern'|'first'|'none', n: 쓴 날 수}
 */
export function habit(days, now, targetDay = now) {
  const recent = days.filter((d) => now - d.first <= HISTORY_DAYS * DAY && d.first <= now);
  const tdow = new Date(targetDay).getDay();
  if (recent.length >= 3) {
    let sx = 0; let sy = 0;
    for (const d of recent) {
      const age = (now - d.first) / DAY;
      const w = (1 - age / (HISTORY_DAYS + 7)) * (new Date(d.first).getDay() === tdow ? 2 : 1);
      const th = (2 * Math.PI * minuteOf(d.first)) / 1440;
      sx += w * Math.cos(th); sy += w * Math.sin(th);
    }
    let a = Math.atan2(sy, sx); if (a < 0) a += 2 * Math.PI;
    return { minute: Math.round((a / (2 * Math.PI)) * 1440) % 1440, basis: 'pattern', n: recent.length };
  }
  if (days.length) return { minute: minuteOf(days[0].first), basis: 'first', n: days.length };
  return { minute: DEFAULT_MIN, basis: 'none', n: 0 };
}
export const inQuiet = (minute) => minute >= QUIET_FROM * 60 || minute < QUIET_TO * 60;
/** 습관 시각 → 보내는 분. 습관보다 LEAD_MIN 먼저, 조용한 시간이면 08:00 또는 21:30 으로 */
export function slotMinute(habitMin) {
  let m = ((habitMin - LEAD_MIN) % 1440 + 1440) % 1440;
  if (inQuiet(m)) m = m >= QUIET_FROM * 60 ? QUIET_FROM * 60 - 30 : QUIET_TO * 60;
  return m;
}

/* ───────── 알림 피로 ───────── */
/** 기록 [{at, opened}] 에서 끝에서부터 연달아 못 본 수 */
export function ignoreStreak(history = []) {
  let n = 0;
  for (let i = history.length - 1; i >= 0 && history[i].opened === false; i--) n += 1;
  return n;
}
/** 이만큼 쉬고 보낸다(날): 무시 3번 연속 → 2, 7번 연속 → 3, 그 밖엔 1 */
export const gapDays = (streak) => (streak >= 7 ? 3 : streak >= 3 ? 2 : 1);

/* ───────── 문구 풀 ───────── */
// kind: generic · streak({n}) · review({pair}) · step({step}) · away3 · away7 · away14 · weekly({days}) · eyes · severe
// 도카(마스코트) 말투, 해요체, 짧게. 죄책감·재촉·치료·청력 개선·이모지 없음(시험이 검사한다).
export const POOL = [
  { id: 'g1', kind: 'generic', title: '오늘 5분', body: '오늘 소리 하나만 들어 볼까요? 5분이면 충분해요.' },
  { id: 'g2', kind: 'generic', title: '도카가 불러요', body: '도카가 파도를 타고 기다려요. 오늘 연습 시작해 볼까요?' },
  { id: 'g3', kind: 'generic', title: '한 문제만', body: '한 문제만 풀어도 오늘 칸이 채워져요.' },
  { id: 'g4', kind: 'generic', title: '소리 지도', body: '소리 지도에 오늘 칸을 하나 칠해 볼까요?' },
  { id: 'g5', kind: 'generic', title: '딱 5분', body: '지금 딱 5분, 들어 보고 골라 봐요.' },
  { id: 'g6', kind: 'generic', title: '새 소리', body: '도카가 오늘 들려줄 소리를 준비해 뒀어요.' },
  { id: 'g7', kind: 'generic', title: '잠깐 쉬는 김에', body: '물 한 잔 마시고, 소리 한 문제 어때요?' },
  { id: 'g8', kind: 'generic', title: '천천히 해도 돼요', body: '오늘의 학습이 기다려요. 천천히 해도 괜찮아요.' },

  { id: 's1', kind: 'streak', title: '{n}일째예요', body: '{n}일째 이어 가고 있어요. 오늘도 한 번 해 볼까요?' },
  { id: 's2', kind: 'streak', title: '{n}일 이어졌어요', body: '오늘 칸만 채우면 {next}일째예요.' },
  { id: 's3', kind: 'streak', title: '꾸준히 와 줬어요', body: '{n}일 동안 매일 왔어요. 도카가 반가워해요.' },
  { id: 's4', kind: 'streak', title: '이어 가 볼까요', body: '{n}일 쌓인 연습, 오늘도 5분만 더해요.' },
  { id: 's5', kind: 'streak', title: '오늘도 한 칸', body: '{n}일째 칸이 채워졌어요. 오늘 칸도 기다려요.' },
  { id: 's6', kind: 'streak', title: '{next}일째가 눈앞이에요', body: '어제까지 {n}일. 오늘 한 번이면 {next}일째가 돼요.' },

  { id: 'r1', kind: 'review', title: '다시 들어 볼 소리', body: "어제 헷갈린 '{pair}', 1분이면 다시 잡아요." },
  { id: 'r2', kind: 'review', title: '복습 1분', body: "'{pair}' 다시 들으면 더 또렷해져요. 1분만요." },
  { id: 'r3', kind: 'review', title: '헷갈린 짝', body: "'{pair}'를 한 번 더 들어 봐요. 어제보다 가까워질 거예요." },
  { id: 'r4', kind: 'review', title: '도카의 복습 카드', body: "도카가 '{pair}'를 챙겨 뒀어요. 1분이면 끝나요." },
  { id: 'r5', kind: 'review', title: '다시 한 번', body: "'{pair}', 두 번째는 더 쉬워요. 복습 1분 어때요?" },
  { id: 'r6', kind: 'review', title: '복습 시간', body: "어제 놓친 '{pair}'가 기다려요. 천천히 들어 봐요." },

  { id: 'n1', kind: 'step', title: '새 단계가 열렸어요', body: "'{step}' 단계가 열렸어요. 살짝 들여다볼까요?" },
  { id: 'n2', kind: 'step', title: '한 칸 나아갔어요', body: "지금 단계는 '{step}'예요. 첫 문제만 풀어 봐요." },
  { id: 'n3', kind: 'step', title: '도카가 알려요', body: "'{step}'에 도착했어요. 새 소리가 기다려요." },
  { id: 'n4', kind: 'step', title: '새 소리 짝', body: "'{step}' 단계의 소리 짝을 만나 볼까요?" },

  { id: 'a3a', kind: 'away3', title: '도카가 기다려요', body: '오랜만이에요. 1분만 같이 들어 볼까요?' },
  { id: 'a3b', kind: 'away3', title: '다시 시작해요', body: '쉬어도 괜찮아요. 소리 하나로 다시 시작해요.' },
  { id: 'a3c', kind: 'away3', title: '오늘 1분', body: '도카는 그대로 있어요. 오늘은 한 문제만 해요.' },
  { id: 'a7a', kind: 'away7', title: '보고 싶었어요', body: '일주일이 지났어요. 가벼운 문제부터 같이 풀어요.' },
  { id: 'a7b', kind: 'away7', title: '천천히 돌아와요', body: '기록은 그대로 남아 있어요. 쉬운 소리부터 시작해요.' },
  { id: 'a7c', kind: 'away7', title: '도카가 안부를 물어요', body: '잘 지냈어요? 소리 지도가 기다리고 있어요.' },
  { id: 'a14a', kind: 'away14', title: '언제든 돌아와도 돼요', body: '립랩은 그 자리에 있어요. 5분만 다시 시작해 볼까요?' },
  { id: 'a14b', kind: 'away14', title: '오랜만이에요', body: '처음처럼 쉬운 소리 한 쌍부터 같이 해요.' },
  { id: 'a14c', kind: 'away14', title: '도카가 손을 흔들어요', body: '다시 만나서 반가울 거예요. 오늘은 한 문제만요.' },

  { id: 'w1', kind: 'weekly', title: '이번 주 돌아보기', body: '이번 주에 {days}일 연습했어요. 다음 주도 천천히 가요.' },
  { id: 'w2', kind: 'weekly', title: '한 주 마무리', body: '{days}일 동안 소리를 들었어요. 도카가 박수를 보내요.' },
  { id: 'w3', kind: 'weekly', title: '주간 정리', body: '이번 주 연습한 날은 {days}일. 일요일 저녁에 소리 지도를 볼까요?' },
  { id: 'w4', kind: 'weekly', title: '수고했어요', body: '이번 주 {days}일 해냈어요. 내일부터 새 한 주예요.' },

  { id: 'e1', kind: 'eyes', title: '독화부터', body: '오늘은 입 모양을 눈으로 먼저 볼까요? 3분이면 돼요.' },
  { id: 'e2', kind: 'eyes', title: '눈으로 먼저', body: '도카의 입 모양을 따라 봐요. 소리는 그다음이에요.' },
  { id: 'e3', kind: 'eyes', title: '대화 카드도 있어요', body: '독화 연습 3분, 대화 카드도 한 번 꺼내 봐요.' },
  { id: 'v1', kind: 'severe', title: '큰 차이부터', body: '소리가 있는지 없는지부터, 큰 차이를 느껴 봐요.' },
  { id: 'v2', kind: 'severe', title: '진동으로 느껴 봐요', body: '소리 모양을 보면서 진동도 함께 느껴 봐요.' },
  { id: 'v3', kind: 'severe', title: '짧고 쉽게', body: '오늘은 짧은 소리 짝 하나만 해요. 천천히요.' },
];
export const KINDS = [...new Set(POOL.map((m) => m.kind))];

// step(단계 알림)은 듣기 계단 화면, 섞어서 고른 채(CURR7)
const LINKS = { review: '#/practice/review?go=1', step: '#/practice/stages?c=1&p=mix', eyes: '#/practice/lipread', away3: '#/today', away7: '#/today', away14: '#/today', weekly: '#/records', streak: '#/today', generic: '#/today', severe: '#/today' };
const fill = (s, v) => String(s).replace(/\{(\w+)\}/g, (_, k) => (v[k] === undefined ? '' : String(v[k])));

/**
 * 문구 하나 고르기. ctx: {streak, daysAway, dow, reviewPair, step, weeklyDays, eyes, severe, recent: {문구id: 보낸 시각}, now, dayKey}
 * 순서: 복귀(14·7·3일) → 일요일 주간 요약 → 새 단계 → 어제 틀린 짝 복습 → 눈 먼저·고도 경로(이틀에 한 번) → 연속 학습 → 일반
 * 같은 문구는 7일 안에 다시 쓰지 않는다. 쓸 수 있는 문구가 없는 종류는 건너뛴다.
 */
export function pickMessage(ctx) {
  const recent = ctx.recent || {};
  const free = (kind) => POOL.filter((m) => m.kind === kind && !(recent[m.id] >= ctx.now - NO_REPEAT_DAYS * DAY));
  const want = [];
  const away = ctx.daysAway;
  if (away !== null && away !== undefined) { if (away >= 14) want.push('away14'); else if (away >= 7) want.push('away7'); else if (away >= 3) want.push('away3'); }
  if (ctx.dow === 0 && ctx.weeklyDays > 0) want.push('weekly');
  if (ctx.step) want.push('step');
  if (ctx.reviewPair) want.push('review');
  const flavor = ctx.eyes ? 'eyes' : ctx.severe ? 'severe' : null;
  if (flavor && hash(ctx.dayKey) % 2 === 0) want.push(flavor);
  if (ctx.streak >= 2) want.push('streak');
  want.push('generic');
  if (flavor) want.push(flavor);
  for (const kind of want) {
    const list = free(kind);
    if (!list.length) continue;
    const m = list[hash(`${ctx.dayKey}:${kind}`) % list.length];
    const v = { n: ctx.streak, next: (ctx.streak || 0) + 1, pair: ctx.reviewPair, step: ctx.step, days: ctx.weeklyDays };
    const link = kind === 'review' && ctx.reviewLink ? ctx.reviewLink : kind === 'severe' && ctx.severeLink ? ctx.severeLink : LINKS[kind];
    return { id: m.id, kind, title: fill(m.title, v), body: fill(m.body, v), link };
  }
  return null;
}

/* ───────── 다음 알림 ───────── */
/**
 * 예약할 알림 목록(맨 앞이 '다음 1건', 나머지는 오랜만 복귀 3·7·14일째). 끄면 빈 목록.
 * input: {now, events, sessions, history:[{at,opened,id}], context:{reviewPair,step,eyes,severe,reviewLink,severeLink,weeklyDays}}
 * 돌려주는 것: [{at(ms), id(예약 번호), key(문구 id), kind, title, body, link}]
 */
export function plan({ now, events = [], sessions = [], history = [], context = {} }) {
  const days = practiceDays(events, sessions);
  const streakIgnored = ignoreStreak(history);
  const gap = gapDays(streakIgnored);
  const lastSent = history.length ? history[history.length - 1].at : null;
  const recent = {};
  for (const h of history) if (h.key) recent[h.key] = Math.max(recent[h.key] || 0, h.at);

  const slotOn = (dayMs) => at(dayMs, slotMinute(habit(days, now, dayMs).minute));
  const out = [];
  const used = { ...recent };

  const compose = (when, extra = {}) => {
    const dMs = dayStart(when);
    const away = days.length ? Math.max(0, Math.round((dMs - days[days.length - 1].day) / DAY)) : null;
    const msg = pickMessage({
      now: when, dayKey: dayKey(when), dow: new Date(when).getDay(), recent: used,
      streak: days.length ? streakBefore(days, when) : 0, daysAway: away,
      weeklyDays: context.weeklyDays ?? days.filter((d) => d.day > dMs - 7 * DAY && d.day <= dMs).length,
      reviewPair: context.reviewPair, reviewLink: context.reviewLink, step: context.step, eyes: context.eyes, severe: context.severe, severeLink: context.severeLink,
      ...extra,
    });
    return msg ? { ...msg, at: when } : null;
  };

  // 1) 다음 1건: 오늘부터 하루씩 보며, 미래이고 오늘 연습 안 했고 쉬는 날 수(gap)를 채운 첫 날
  for (let off = 0; off < 14; off++) {
    const b = new Date(now); const day = new Date(b.getFullYear(), b.getMonth(), b.getDate() + off).getTime();
    const when = slotOn(day);
    if (when <= now + 60_000) continue;
    if (practicedOn(days, when)) continue;
    if (lastSent !== null && Math.round((dayStart(when) - dayStart(lastSent)) / DAY) < gap) continue;
    const m = compose(when);
    if (m) { out.push({ ...m, key: m.id, id: ID_BASE }); used[m.id] = when; }
    break;
  }
  // 2) 오랜만 복귀: 마지막 연습 뒤 3·7·14일째(첫 알림보다 뒤인 것만)
  if (days.length) {
    const lastDay = days[days.length - 1].day;
    [3, 7, 14].forEach((n, i) => {
      const l = new Date(lastDay); const day = new Date(l.getFullYear(), l.getMonth(), l.getDate() + n).getTime();
      const when = slotOn(day);
      if (when <= now + 60_000 || (out[0] && when <= out[0].at + 12 * 3600_000)) return;
      const m = compose(when, { daysAway: n, reviewPair: undefined, step: undefined });
      if (m && m.kind.startsWith('away')) { out.push({ ...m, key: m.id, id: ID_BASE + 1 + i }); used[m.id] = when; }
    });
  }
  return out;
}

/** 지난 예약(at < now)을 알림 기록으로 옮긴다. 예약 뒤 24시간 안에 앱을 열었으면 본 것(opened), 아니면 무시한 것 */
export function reconcile(state, now) {
  const history = [...(state.history || [])];
  const planned = [];
  for (const p of state.planned || []) {
    if (p.at <= now) history.push({ at: p.at, key: p.key, opened: p.opened === true || now - p.at <= DAY });
    else planned.push(p);
  }
  return { ...state, history: history.slice(-30), planned };
}
