// S4 · 숙제 (피그마 '설정' 임시 화면 '나. 숙제를 나란히'): 받은 숙제 · 선생님·보호자와 연결
// 서버와 실제로 연결한다(작업 WIRE): 내가 8자리 코드를 만들어 알려 주면 → 상대가 코드를 넣고 → 여기서 승인/거절 → 낸 숙제가 모인다.
// 로그인하지 않았으면 로그인부터 안내한다(가짜 연결 없음). ?state=on 은 서버 없이 보는 본보기(디자인 확인용).
import { nButton, nIcon, esc } from '../nd.js';
import { toast } from '../components.js';
import { TODAY, LIP_LESSONS } from '../data.js';
import { isExhibit } from '../exhibit.js';
import { haptic } from '../motion.js';
import { nsHead, nsRow, nsAsk } from './nd-settings.js';
import authClient from '../auth-client.js';
import { api, ensureLearner } from '../api-client.js';

export const nd = true;

const ROLE = { therapist: '선생님', guardian: '보호자' };
const SCOPES = { therapist: ['summary', 'sounds', 'sessions', 'effort'], guardian: ['summary', 'effort'] };
const LISTEN = { L0: '생활 소리', L1: '말소리의 모양', L2: '모음', L3: '자음', L4: '낱말', L5: '구와 문장', L6: '실생활', L7: '숫자' };
const LIPS = { closed: '입술이 닫히는 소리', round: '둥근 입술', spread: '펴진 입술', open: '크게 벌림', teeth: '이가 보이는 소리', hidden: '안 보이는 소리' };
const PACK = { hospital: '병원', pharmacy: '약국', bank: '은행', office: '직장', meeting: '회의', phone: '전화', restaurant: '식당', taxi: '택시', interview: '면접', school: '학교' };

/** 서버 숙제의 target → 보이는 글과 갈 곳 */
function view(t = '') {
  if (LISTEN[t]) return { kind: '듣기', sound: LISTEN[t], href: '#/practice/stages?c=1&p=mix' }; // CURR7: 듣기 계단 화면, 섞어서 고른 채
  if (/^S\d$/.test(t)) return { kind: '말하기', sound: `${t.slice(1)}단계`, href: '#/practice/speak' };
  if (t.startsWith('lips:')) return { kind: '독화', sound: LIPS[t.slice(5)] || t.slice(5), href: '#/practice/lipread' };
  if (t.startsWith('pack:')) return { kind: '상황 대화', sound: PACK[t.slice(5)] || t.slice(5), href: '#/practice/situation' };
  return { kind: '연습', sound: t, href: '#/practice' };
}
const dayKo = (iso) => { const d = new Date(`${iso}T00:00:00`); return Number.isNaN(d.getTime()) ? '' : `${d.getMonth() + 1}월 ${d.getDate()}일`; };

// 본보기(?state=on): 오늘 추천(듣기 ㅅ·ㅈ)과 입 모양 2단계(ㅗ·ㅜ·ㅠ)
const SAMPLE = [
  { id: 'a', target: '', v: { kind: '듣기', sound: 'ㅅ · ㅈ', href: '#/practice/listen' }, perWeek: 3, progress: { thisWeek: 2 }, focus: TODAY.title },
  { id: 'b', target: '', v: { kind: '독화', sound: LIP_LESSONS[1].jamo.join(' · '), href: '#/practice/lipread' }, perWeek: 2, progress: { thisWeek: 0 } },
];

function card(h, first) {
  const v = h.v || view(h.target);
  const declined = h.declined || h.state === 'declined';
  const per = h.perWeek || 1; const done = Math.min(per, h.progress?.thisWeek ?? 0);
  const until = h.dueOn ? `${dayKo(h.dueOn)}까지` : '일요일까지';
  const line = declined ? '이번엔 안 하기로 했어요' : done ? `${until} ${per}번 중 ${done}번 했어요` : `${until} ${per}번 해요`;
  return `<article class="ns-hw__card" data-id="${esc(h.id)}" aria-label="${esc(v.kind)} 숙제">
    <div class="ns-hw__top"><span class="n-t-sub n-c-sub">${esc(v.kind)}${h.fromName ? ` · ${esc(h.fromName)}` : ''}</span><button type="button" class="ns-hw__more" data-more aria-haspopup="dialog" aria-label="${esc(v.kind)} 숙제 더 보기">${nIcon('todo')}</button></div>
    <p class="n-t-practice">${esc(v.sound)}</p>
    <div class="ns-hw__bars" aria-hidden="true">${Array.from({ length: per }, (_, i) => `<i${i < done ? ' class="is-on"' : ''}></i>`).join('')}</div>
    <p class="ns-hw__line n-t-body">${line}</p>
    ${declined ? nButton({ label: '다시 할게요', block: true, attrs: { 'data-again': true } }) : nButton({ label: '지금 하기', kind: first ? 'main' : 'plain', block: true, href: v.href })}
  </article>`;
}

const hwList = (items) => {
  const list = items.filter((x) => !x.hidden);
  const first = list.find((x) => !(x.declined || x.state === 'declined'))?.id;
  return list.length ? `<section class="ns-hw" aria-label="받은 숙제">${list.map((h) => card(h, h.id === first)).join('')}</section>` : '';
};

function linkPart(sharing, code) {
  const links = sharing?.links || [];
  const pending = links.filter((l) => l.status === 'pending');
  const active = links.filter((l) => l.status === 'active');
  const who = (l) => `${esc(l.viewerName || '')} ${ROLE[l.role] || '보호자'}`;
  return `${active.map((l) => `<section class="ns-hw__link" data-link="${esc(l.id)}"><div><h2 class="n-t-card">${who(l)}${l.role === 'therapist' ? '과' : '와'} 연결돼 있어요</h2><p class="n-t-body n-c-sub">연습한 날과 어려워한 소리만 보여 드려요.</p></div>${nButton({ label: '연결 끊기', attrs: { 'data-lk': 'cut' } })}</section>`).join('')}
    ${pending.map((l) => `<section class="ns-hw__link" data-link="${esc(l.id)}" data-role="${esc(l.role)}"><div><h2 class="n-t-card">${who(l)}${l.role === 'therapist' ? '이' : '가'} 연결을 기다려요</h2><p class="n-t-body n-c-sub">${esc(l.viewerEmailHint || '')}</p></div><div class="ns-hw__menu" style="gap:var(--n-s-2)">${nButton({ label: '승인하기', kind: 'main', attrs: { 'data-lk': 'approve' } })}${nButton({ label: '거절하기', attrs: { 'data-lk': 'cut' } })}</div></section>`).join('')}
    <section class="ns-join ns-group" style="gap:var(--n-s-3)" aria-label="선생님·보호자와 연결하기">
      <p class="n-t-body n-c-sub">${active.length ? '다른 분과도 연결할 수 있어요.' : '아직 연결한 분이 없어요.'}<br/>코드를 만들어 선생님이나 보호자에게 알려 주세요.</p>
      ${code ? `<p class="n-t-title n-num" id="s4-code-val" style="letter-spacing:.2em" aria-label="연결 코드 ${esc(code.code.split('').join(' '))}">${esc(code.code)}</p><p class="n-t-body n-c-sub">24시간 동안, 한 번만 쓸 수 있어요.</p>` : ''}
      ${nButton({ label: code ? '코드 다시 만들기' : '연결 코드 만들기', kind: code ? 'plain' : 'main', id: 's4-make', block: true })}
    </section>`;
}

const loginPart = (down) => `<section class="ns-join ns-group" style="gap:var(--n-s-3)" aria-label="로그인">
    <p class="n-t-body n-c-sub">${down ? '지금은 서버에 연결할 수 없어요.<br/>잠시 뒤에 다시 열어 주세요.' : '로그인하면 선생님·보호자와 연결할 수 있어요.<br/>연습은 로그인하지 않아도 그대로 돼요.'}</p>
    ${down ? '' : nButton({ label: '로그인하기', kind: 'main', block: true, href: '#/auth?next=/settings/homework' })}
  </section>`;

const isSample = (ctx) => ctx?.query?.get('state') === 'on' && isExhibit(); // 본보기는 전시 모드에서만

export function render(ctx) {
  const body = isSample(ctx)
    ? `<div class="ns-col">${hwList(SAMPLE)}<section class="ns-hw__link"><div><h2 class="n-t-card">선생님과 연결돼 있어요</h2><p class="n-t-body n-c-sub">연습한 날과 어려워한 소리만 보여 드려요.</p></div>${nButton({ label: '연결 끊기' })}</section></div>`
    : '<div class="ns-col"><p class="n-t-body n-c-sub" role="status">불러오고 있어요</p></div>';
  return `<div class="n-page ns-page">${nsHead({ title: '숙제' })}<div id="s4-root">${body}</div></div>`;
}

export function mount(root, ctx) {
  if (isSample(ctx)) return undefined;
  const host = root.querySelector('#s4-root');
  let gone = false; let learner = null; let items = []; let sharing = null; let code = null; let note = '';

  const paint = () => {
    if (gone) return;
    if (!learner?.id) { host.innerHTML = `<div class="ns-col">${loginPart(learner?.reason === 'down')}</div>`; return; }
    host.innerHTML = `<div class="ns-col">${note ? `<p class="n-t-body n-c-sub" role="status">${esc(note)}</p>` : ''}${hwList(items)}${linkPart(sharing, code)}</div>`;
  };
  const reloadSharing = async () => { const sh = await api(`/learners/${learner.id}/sharing`); if (sh.ok) sharing = sh.data; };
  async function load() {
    learner = await ensureLearner();
    if (gone) return;
    if (learner.id) {
      const [hw, sh] = await Promise.all([api(`/learners/${learner.id}/homework`), api(`/learners/${learner.id}/sharing`)]);
      items = hw.ok && Array.isArray(hw.data) ? hw.data : [];
      sharing = sh.ok ? sh.data : null;
      if (!hw.ok && !hw.down) note = '숙제를 불러오지 못했어요. 잠시 뒤에 다시 열어 주세요.';
    }
    paint();
  }
  const patch = async (id, body) => {
    const r = await api(`/learners/${learner.id}/homework/${id}`, { method: 'PATCH', body });
    if (r.ok) { items = items.map((x) => (x.id === id ? r.data : x)); haptic('select'); } else toast('바꾸지 못했어요. 잠시 뒤에 다시 해 주세요', { icon: 'info' });
    paint();
  };

  const onClick = async (e) => {
    const hwId = e.target.closest('[data-id]')?.dataset.id;
    const it = items.find((x) => x.id === hwId);
    if (e.target.closest('[data-more]') && it) {
      const declined = it.declined || it.state === 'declined';
      const o = nsAsk({
        title: `${view(it.target).kind} 숙제`,
        body: `<div class="ns-rows">${declined ? '' : nsRow({ label: '이번엔 안 하기', attrs: { 'data-do': 'no' } })}${nsRow({ label: '숨기기', attrs: { 'data-do': 'hide' } })}</div>`,
        actions: [{ label: '닫기', kind: 'plain' }],
      });
      o.win.addEventListener('click', (ev) => {
        const act = ev.target.closest('[data-do]')?.dataset.do; if (!act) return;
        o.close(); patch(it.id, act === 'no' ? { declined: true } : { hidden: true });
      });
      return;
    }
    if (e.target.closest('[data-again]') && it) { patch(it.id, { declined: false }); return; }
    const make = e.target.closest('#s4-make');
    if (make) {
      make.disabled = true;
      const r = await api(`/learners/${learner.id}/link-codes`, { method: 'POST' });
      if (r.ok) { code = r.data; haptic('ok'); await reloadSharing(); } else toast(r.down ? '지금은 서버에 연결할 수 없어요' : '코드를 만들지 못했어요. 잠시 뒤에 다시 해 주세요', { icon: 'info' });
      paint();
      return;
    }
    const lk = e.target.closest('[data-lk]');
    if (lk) {
      const row = lk.closest('[data-link]'); const id = row.dataset.link;
      if (lk.dataset.lk === 'approve') {
        const r = await api(`/learners/${learner.id}/links/${id}/approve`, { method: 'POST', body: { scopes: SCOPES[row.dataset.role] || SCOPES.guardian } });
        toast(r.ok ? '연결을 승인했어요' : '승인하지 못했어요. 잠시 뒤에 다시 해 주세요', { icon: r.ok ? 'check-circle' : 'info' });
        await reloadSharing(); paint();
        return;
      }
      nsAsk({
        title: '연결을 끊을까요?', text: '상대는 더 이상 내 연습 기록을 볼 수 없어요.\n연습 기록은 그대로예요.',
        actions: [{ label: '그대로 두기' }, {
          label: '연결 끊기',
          onClick: async () => { const r = await api(`/learners/${learner.id}/links/${id}`, { method: 'DELETE' }); toast(r.ok ? '연결을 끊었어요' : '끊지 못했어요', { icon: r.ok ? 'check-circle' : 'info' }); await reloadSharing(); paint(); },
        }],
      });
    }
  };
  host.addEventListener('click', onClick);
  if (!authClient.getCachedSession().loaded) authClient.getSession();
  load();
  return () => { gone = true; host.removeEventListener('click', onClick); };
}
