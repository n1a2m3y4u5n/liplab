// 스토어 스크린샷용 시연 계정·기록 심기 (실제 서비스 모드 앱 + 로컬 API, 개발 DB 에만).
//   node apps/app/store/seed-demo.mjs [api|device|all] [--api=http://127.0.0.1:8841] [--now=<밀리초>]
//   api    : 로컬 API 에 가짜 계정(하늘, demo@example.com)을 만들고(있으면 로그인) 연습 기록(문항 기록)을 올린다.
//   device : 에뮬레이터의 앱 웹뷰(디버그 빌드, CDP)에 로그인하고 기기 저장소(연습 기록·카드)에 같은 기록을 넣은 뒤 화면을 새로 연다.
//   all    : 둘 다(기본).
// 기기 시계(`adb shell date`)를 '금요일 저녁'으로 맞춰 두면 '이번 주 4일 연습' 모양이 나온다(shoot-play.mjs 가 맞춘다).
// 비밀값은 없다: 비밀번호는 이 로컬 개발 DB 안에서만 쓰는 시연용 값이다. 운영 서버에는 쓰지 않는다.
import { connect, adb, sleep } from './lib/cdp.mjs';
import { buildDemo, buildReviewStore, demoCards, demoHardWords, demoProfile } from './lib/demo-data.mjs';

const arg = (k, d) => (process.argv.find((a) => a.startsWith(`--${k}=`)) || '').slice(k.length + 3) || d;
const mode = process.argv.slice(2).find((a) => !a.startsWith('--')) || 'all';
const API = arg('api', 'http://127.0.0.1:8841');
export const DEMO = { email: 'demo@example.com', password: 'liplab-demo-2026!', name: '하늘' };

/** 기기의 지금(밀리초): 촬영 때 시계를 맞춰 둔 값. --now 로 덮어쓸 수 있다 */
export function deviceNow() {
  const n = Number(arg('now', ''));
  if (n) return n;
  return Number(adb('shell', 'date', '+%s').trim()) * 1000;
}

async function call(path, { method = 'GET', body, token } = {}) {
  const r = await fetch(`${API}/api/v1${path}`, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  let data = null; try { data = await r.json(); } catch { /* 본문 없음 */ }
  return { ok: r.ok, status: r.status, data };
}

async function seedApi(nowMs) {
  let r = await call('/auth/token/signup', { method: 'POST', body: { email: DEMO.email, password: DEMO.password, client: 'android', accept_terms: true, display_name: DEMO.name } });
  if (!r.ok) r = await call('/auth/token/login', { method: 'POST', body: { email: DEMO.email, password: DEMO.password, client: 'android' } });
  if (!r.ok) throw new Error(`계정 만들기·로그인 실패(${r.status}) — 로컬 API 가 ${API} 에서 도는지 확인해 주세요`);
  const token = r.data.accessToken;
  const learners = await call('/learners', { token });
  let me = (learners.data || []).find((l) => l.kind === 'self');
  if (!me) { const made = await call('/learners', { method: 'POST', token, body: { kind: 'self', displayName: DEMO.name } }); me = made.data; }
  const { attempts } = buildDemo(nowMs);
  let created = 0; let dup = 0;
  for (let i = 0; i < attempts.length; i += 100) {
    const res = await call(`/learners/${me.id}/attempts`, { method: 'POST', token, body: { attempts: attempts.slice(i, i + 100) } });
    if (!res.ok) throw new Error(`문항 기록 올리기 실패(${res.status}) ${JSON.stringify(res.data).slice(0, 200)}`);
    created += res.data.created; dup += res.data.duplicate;
  }
  console.log(`[api] ${DEMO.name} 계정 준비됨. 문항 기록 ${attempts.length}개 중 새로 ${created}개, 이미 있음 ${dup}개`);
}

async function seedDevice(nowMs) {
  const c = await connect();
  const d = buildDemo(nowMs);
  const learn = { v: 1, events: d.events, sessions: d.sessions, efforts: d.efforts, attempts: d.attempts.map((a) => ({ ...a, onServer: true })) };
  const js = `(async () => {
    const L = ${JSON.stringify({ learn, review: buildReviewStore(d.attempts), cards: demoCards(), hard: demoHardWords(), profile: demoProfile(), email: DEMO.email, password: DEMO.password })};
    // 1) 로그인(앱이 fetch 를 토큰 방식으로 감싸 둠: 보안 저장소에 토큰이 들어간다)
    const r = await fetch('/api/v1/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: L.email, password: L.password }) });
    if (!r.ok) return 'login ' + r.status;
    // 2) 기기 저장소: 예전 값을 지우고 시연 기록·복습 목록을 넣는다
    for (const k of ['liplab.rv.v1', 'liplab.attempts.sync.v1', 'liplab.outbox', 'liplab.best.rank', 'liplab.lastTicket']) localStorage.removeItem(k);
    localStorage.setItem('liplab.r5.learn.v1', JSON.stringify(L.learn));
    localStorage.setItem('liplab.review.v1', JSON.stringify(L.review)); // 복습 목록(앱이 서버와도 맞춘다)
    localStorage.setItem('liplab.r5.shared.v1', JSON.stringify({ cards: L.cards, hardWords: L.hard }));
    localStorage.setItem('liplab.dc1.v1', JSON.stringify(L.profile));
    localStorage.setItem('liplab.learner.pin', JSON.stringify({ id: 'L4-0', at: Date.now() })); // 오늘 연습: 손·산·선 듣기(하루 동안 유지되는 '이 짝으로' 선택)
    sessionStorage.setItem('liplab.loaded', '1'); // 시작 로딩 화면 건너뛰기
    location.hash = '#/today';
    setTimeout(() => location.reload(), 150);
    return 'ok';
  })()`;
  const res = await c.eval(js);
  c.close();
  if (res !== 'ok') throw new Error(`기기 심기 실패: ${res}`);
  await sleep(6000);
  console.log(`[device] 로그인·연습 기록 ${d.events.length}문항/${d.sessions.length}회차·카드 ${demoCards().length}장을 심었어요`);
}

if (import.meta.url === `file:///${process.argv[1].replace(/\\/g, '/')}` || process.argv[1].endsWith('seed-demo.mjs')) {
  const now = deviceNow();
  console.log(`기준 시각(기기): ${new Date(now).toString()}`);
  if (mode === 'api' || mode === 'all') await seedApi(now);
  if (mode === 'device' || mode === 'all') await seedDevice(now);
}
