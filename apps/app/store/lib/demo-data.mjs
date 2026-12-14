// 스토어 스크린샷용 시연 기록 만들기. 가짜 계정 '하늘'이 3주쯤 연습한 모습. 실제 사람의 기록이 아니고, 모든 값은 이 파일에서 정해진 시드로 만든다.
// 화면이 읽는 모양은 apps/app/web/learn-store.js (events·sessions·efforts·attempts) 와 같다. nowMs 를 넘기면 그 시각을 '지금'(촬영 때 기기 시계)으로 본다.
// 숫자는 일부러 평범하게: 주 3~4번, 한 번에 8~12문제, 맞힌 비율은 60~90% 사이에서 천천히 오름. 과장 없음.

const DAY = 86400000;
const MAP_LABELS = new Set(['ㅁ', 'ㄴ', 'ㅇ', 'ㅏ', 'ㅜ', 'ㄹ', 'ㅣ', 'ㅅ', 'ㅈ', 'ㅊ', 'ㅍ', 'ㅂ', 'ㄱ', 'ㄷ', 'ㅎ', 'ㅋ', 'ㅌ', 'ㅗ', 'ㅓ', 'ㅡ']);
const CHO = ['ㄱ', 'ㄲ', 'ㄴ', 'ㄷ', 'ㄸ', 'ㄹ', 'ㅁ', 'ㅂ', 'ㅃ', 'ㅅ', 'ㅆ', 'ㅇ', 'ㅈ', 'ㅉ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ'];
const JUNG = ['ㅏ', 'ㅐ', 'ㅑ', 'ㅒ', 'ㅓ', 'ㅔ', 'ㅕ', 'ㅖ', 'ㅗ', 'ㅘ', 'ㅙ', 'ㅚ', 'ㅛ', 'ㅜ', 'ㅝ', 'ㅞ', 'ㅟ', 'ㅠ', 'ㅡ', 'ㅢ', 'ㅣ'];
const FOLD = { ㄲ: 'ㄱ', ㄸ: 'ㄷ', ㅃ: 'ㅂ', ㅆ: 'ㅅ', ㅉ: 'ㅈ', ㅐ: 'ㅏ', ㅑ: 'ㅏ', ㅒ: 'ㅏ', ㅔ: 'ㅓ', ㅕ: 'ㅓ', ㅖ: 'ㅓ', ㅘ: 'ㅏ', ㅙ: 'ㅏ', ㅚ: 'ㅗ', ㅛ: 'ㅗ', ㅝ: 'ㅓ', ㅞ: 'ㅓ', ㅟ: 'ㅜ', ㅠ: 'ㅜ', ㅢ: 'ㅡ' };
const fold = (c) => FOLD[c] || c;
function parts(ch) {
  const code = ch.charCodeAt(0) - 0xac00;
  if (code < 0 || code > 11171) return [null, null];
  const c = fold(CHO[Math.floor(code / 588)]);
  const v = fold(JUNG[Math.floor((code % 588) / 28)]);
  return [c === 'ㅇ' ? null : (MAP_LABELS.has(c) ? c : null), MAP_LABELS.has(v) ? v : null];
}
export function jamoOf(text) {
  const out = [];
  for (const ch of String(text || '')) { const [c, v] = parts(ch); if (c && !out.includes(c)) out.push(c); if (v && !out.includes(v)) out.push(v); }
  return out;
}
export function diffPair(answer, chosen) {
  const a = [...String(answer || '')]; const b = [...String(chosen || '')];
  for (let i = 0; i < Math.min(a.length, b.length); i++) {
    const pa = parts(a[i]); const pb = parts(b[i]);
    for (let k = 0; k < 2; k++) {
      if (pa[k] !== pb[k] && (pa[k] || pb[k])) { const x = pa[k] || '·'; const y = pb[k] || '·'; return x !== '·' && y !== '·' ? [x, y] : null; }
    }
  }
  return null;
}

function rng(seed) { // mulberry32
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// 듣기 짝(web/data/listen-stages.json 의 짝 id·낱말과 같다)
const PAIRS = {
  'L2-0': { items: ['아', '이'], acc: [0.92, 0.94, 0.96, 0.96] },
  'L2-3': { items: ['어', '오'], acc: [0.7, 0.76, 0.82, 0.86] },
  'L3-2': { items: ['마', '나'], acc: [0.76, 0.82, 0.86, 0.9] },
  'L3-4': { items: ['사', '자'], acc: [0.64, 0.7, 0.78, 0.82] },
  'L3-5': { items: ['자', '차'], acc: [0.6, 0.66, 0.74, 0.78] },
  'L4-0': { items: ['손', '산', '선'], acc: [0.58, 0.66, 0.74, 0.8] },
  'L4-1': { items: ['밥', '방', '반'], acc: [0.58, 0.66, 0.72, 0.78] },
  'L4-2': { items: ['엄마', '아빠', '이모'], acc: [0.8, 0.85, 0.9, 0.92] },
};
const LIPS = [
  { answer: '우유', options: ['우유', '오이', '여우', '아기'] }, { answer: '오이', options: ['우유', '오이', '아기', '나무'] },
  { answer: '바다', options: ['바다', '사자', '아기', '오이'] }, { answer: '사자', options: ['사자', '바다', '우유', '엄마'] },
  { answer: '아기', options: ['아기', '나무', '오이', '바다'] }, { answer: '나무', options: ['나무', '아기', '우유', '사자'] },
];
const SPEAK = ['천천히 말씀해 주세요', '제 얼굴을 보고 말씀해 주세요', '글로 적어 주시겠어요?', '처방전은 어디서 받나요?'];

/**
 * 연습 날 계획: [몇 주 전(3=가장 오래전, 0=이번 주), 며칠 전, 시, 분, 종류, 짝|null]
 * 오늘이 금요일이라고 보고(촬영 때 기기 시계를 그렇게 맞춤) 이번 주는 월~목 4일을 연습했고 오늘은 아직 안 한 상태.
 */
export function plan() {
  return [
    [3, 24, 19, 10, 'listen', 'L2-0'], [3, 22, 20, 5, 'listen', 'L3-2'], [3, 20, 19, 40, 'lips', null],
    [2, 17, 19, 20, 'listen', 'L3-4'], [2, 15, 20, 15, 'listen', 'L3-2'], [2, 14, 19, 30, 'speak', null], [2, 13, 19, 50, 'listen', 'L3-5'],
    [1, 10, 19, 30, 'listen', 'L3-4'], [1, 9, 20, 0, 'lips', null], [1, 7, 19, 15, 'listen', 'L4-0'], [1, 6, 20, 20, 'review', null],
    [0, 4, 19, 40, 'listen', 'L4-0'], [0, 3, 20, 10, 'lips', null], [0, 2, 19, 25, 'listen', 'L4-1'], [0, 1, 20, 0, 'speak', null], [0, 1, 20, 20, 'review', null],
  ];
}

/** 시연 기록 전체. nowMs: 기기의 지금(밀리초) */
export function buildDemo(nowMs) {
  const r = rng(20261211);
  const pick = (a) => a[Math.floor(r() * a.length)];
  const day0 = new Date(nowMs); day0.setHours(0, 0, 0, 0);
  const events = []; const sessions = []; const efforts = []; const attempts = [];
  let seq = 0;
  const effortByWeek = [4, 4, 3, 3]; // 가장 오래된 주부터
  const wrongOnce = []; // 복습에서 다시 맞힐 낱말
  const openSet = new Set(); // 아직 틀린 채 남은 낱말(복습 목록의 '남은 것')
  const reviews = plan().filter((p) => p[4] === 'review');
  const lastReviewAgo = reviews[reviews.length - 1][1];

  for (const [weeksAgo, ago, hh, mm, kind, pid] of plan()) {
    const wk = 3 - weeksAgo; // 0=가장 오래된 주 … 3=이번 주 (맞힌 비율·힘듦 값이 이 순서로 오른다)
    const start = day0.getTime() - ago * DAY + (hh * 60 + mm) * 60000;
    const lastReview = kind === 'review' && ago === lastReviewAgo;
    const n = kind === 'speak' ? 4 : kind === 'lips' ? 8 : kind === 'review' ? (lastReview ? Math.min(2, openSet.size || 2) : 5) : 10 + Math.floor(r() * 3);
    const sid = `r5-${start.toString(36)}-${(++seq).toString(36).padStart(4, '0')}`;
    let t = start; let wrong = 0;
    const reviewPool = kind !== 'review' ? [] : (lastReview && openSet.size ? [...openSet].slice(0, 2) : (wrongOnce.length ? wrongOnce : ['사', '손']));
    const where = kind === 'listen' ? '소리 구별' : kind === 'lips' ? '입 모양 보기' : kind === 'speak' ? '말하기' : '복습';
    for (let i = 0; i < n; i++) {
      t += 11000 + Math.floor(r() * 9000);
      let item; let options; let ok; let chosen = ''; let extra = {};
      if (kind === 'listen') {
        const p = PAIRS[pid]; item = p.items[i % p.items.length]; options = [...p.items];
        ok = r() < p.acc[wk]; if (ago === 2 && i >= n - 4) ok = false; // 이번 주 마지막 듣기는 끝에서 몇 개를 놓침 → 복습 목록에 '남은 것'이 몇 개 보이게
        if (!ok) chosen = pick(options.filter((o) => o !== item));
        extra = { speed: 1, pid, n: options.length, play: item };
      } else if (kind === 'lips') {
        const q = LIPS[i % LIPS.length]; item = q.answer; options = q.options;
        ok = r() < [0.68, 0.74, 0.8, 0.84][wk]; if (!ok) chosen = pick(options.filter((o) => o !== item));
        extra = { speed: 1 };
      } else if (kind === 'review') {
        // 마지막 복습 회차는 아직 남은 낱말을 다시 맞히는 것(그 낱말은 '맞힌 것'으로 옮겨진다). 앞 회차는 섞여 있다
        item = reviewPool[i % reviewPool.length];
        const home = Object.values(PAIRS).find((p) => p.items.includes(item)) || PAIRS['L4-0'];
        options = home.items.slice(0, 4);
        ok = lastReview ? true : r() < 0.8; if (!ok) chosen = pick(options.filter((o) => o !== item));
        extra = { speed: 1, pid: Object.keys(PAIRS).find((k) => PAIRS[k] === home), n: options.length, play: item };
      } else { // speak: 문장 하나를 말한 기록(점수 숫자는 남기지 않고 높낮이 띠 이름만)
        item = SPEAK[i % SPEAK.length]; options = null; ok = true; extra = { band: i % 2 ? 'mid' : 'high' };
      }
      if (!ok) { wrong += 1; if (kind === 'listen' && wrongOnce.length < 4 && !wrongOnce.includes(item)) wrongOnce.push(item); }
      if (kind === 'listen' || kind === 'review') { if (ok) openSet.delete(item); else openSet.add(item); }
      const k = kind === 'review' ? 'review' : kind;
      const ev = { t, kind: k, item, ok, ...extra };
      if (options && options.length >= 2) ev.opts = options.slice(0, 4);
      if (k === 'speak') ev.jamo = jamoOf(item);
      else {
        ev.jamo = jamoOf(item).slice(0, 2);
        if (!ok && chosen) { ev.pair = diffPair(item, chosen); ev.chosen = chosen; }
      }
      events.push(ev);
      const a = { v: 1, id: `a-${t.toString(36)}-${Math.floor(r() * 1679616).toString(36).padStart(4, '0')}`, t, kind: k, where, itemId: item.slice(0, 60), shown: item, answer: item, picked: ok ? item : chosen, ok, session: sid, ms: 4000 + Math.floor(r() * 5000) };
      if (options && options.length >= 2) a.options = options.slice(0, 8);
      if (extra.speed) a.speed = extra.speed;
      if (kind === 'speak') { a.picked = ''; a.heard = item; }
      attempts.push(a);
    }
    const minutes = Math.max(1, Math.round((t - start) / 60000));
    sessions.push({ t, kind, count: n, wrong, minutes, id: sid });
    if (kind !== 'speak' && r() < 0.8) efforts.push({ t: t + 1000, v: effortByWeek[wk], kind });
  }
  // 오래된 것부터
  events.sort((a, b) => a.t - b.t); attempts.sort((a, b) => a.t - b.t);
  for (const s of sessions) { const e = efforts.find((x) => x.t === s.t + 1000); if (e) s.effort = e.v; }
  return { events, sessions, efforts, attempts };
}

/** 저장해 둔 카드(카드 화면). 개인 정보 없는 부탁 문장만 */
export function demoCards() {
  const mk = (id, text, places) => ({ id, text, places, pinned: places.includes('often'), situation: places.find((p) => p !== 'often') ?? 'general' });
  return [
    mk(1, '천천히 말씀해 주세요', ['often']),
    mk(2, '제 얼굴을 보고 말씀해 주세요', ['often']),
    mk(3, '글로 적어 주시겠어요?', ['often']),
    mk(4, '마스크를 잠깐 내려 주실 수 있나요?', ['often', 'hospital']),
    mk(5, '처방전은 어디서 받나요?', ['hospital']),
    mk(6, '약 먹는 방법을 종이에 적어 주세요', ['hospital']),
    mk(7, '금액은 숫자로 적어 보여 주세요', ['bank']),
    mk(8, '번호를 부르시면 손짓도 해 주세요', ['bank']),
  ];
}

/** 어려웠던 말 모음(기록 화면 아래) — 틀린 짝에서 뽑은 것 */
export function demoHardWords() {
  return [
    { id: 11, text: '사 / 자', kind: '듣기', note: 'ㅅ·ㅈ' },
    { id: 12, text: '손 / 선', kind: '듣기', note: 'ㅗ·ㅓ' },
    { id: 13, text: '처방전은 어디서 받나요?', kind: '말하기', note: '다시 들어 보기' },
  ];
}

/** 내 듣기 정보(소리 체크를 마친 사람). 진단·점수 표현 없이 '시작점'만 */
export function demoProfile() {
  return { startPoint: 3, hcConsent: false };
}

/**
 * 복습 목록(web/review-store.js record() 와 같은 규칙으로 문항 기록을 차례로 되풀이): 틀리면 '남음', 남은 것을 다시 맞히면 '맞힘'.
 * 앱의 '예전 기록 가져오기'(migrate)는 맞힘 기록이 없어 전부 '남음'으로 두므로, 맞힌 것도 보이게 이 목록을 직접 넣는다.
 */
export function buildReviewStore(attempts) {
  const NAME = { listen: '듣기', lips: '독화', speak: '말하기', talk: '대화', play: '놀이' };
  const WHERE = { listen: '소리 구별', lips: '입 모양 보기', speak: '말하기', talk: '상황 대화', play: '놀이' };
  const items = {};
  for (const a of [...attempts].sort((x, y) => x.t - y.t)) {
    const type = a.kind === 'review' ? 'listen' : a.kind;
    const item = String(a.itemId ?? '').trim();
    if (!NAME[type] || !item) continue;
    const key = `${type}:${item}`.slice(0, 90);
    const cur = items[key];
    const opts = [...new Set([...(a.options || []), a.answer || item, a.picked || ''].filter(Boolean))].slice(0, 4);
    if (!a.ok) {
      if (!cur) items[key] = { key, type, item, where: a.kind === 'review' ? '복습' : (a.where || WHERE[type]), options: opts, first: a.t, last: a.t, wrong: 1, right: 0, status: 'open', statusAt: a.t };
      else { cur.wrong += 1; cur.last = Math.max(cur.last, a.t); if (cur.status !== 'open') { cur.status = 'open'; cur.statusAt = a.t; } }
    } else if (cur && cur.status === 'open') { cur.right += 1; cur.status = 'solved'; cur.statusAt = a.t; }
  }
  return { v: 1, items, auto: true, migrated: true, dirty: true };
}
