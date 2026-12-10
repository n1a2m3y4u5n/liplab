// S4 · 선생님·보호자 숙제 — 서버와 실제로 연결 (작업 WIRE)
// 내가 8자리 코드를 만들어 선생님·보호자에게 알려 주면 → 상대가 코드를 입력 → 여기서 승인/거절 → 낸 숙제가 모인다.
// 로그인하지 않았으면 로그인부터 안내한다(가짜 연결 없음).
import { appHeader, button, progress, openModal, toast, banner, esc } from '../components.js';
import { haptic, staggerIn } from '../motion.js';
import { useCss, illust } from './dc1-extra.js';
import authClient from '../auth-client.js';
import { api, ensureLearner } from '../api-client.js';

const ROLE = { therapist: '언어재활사', guardian: '보호자' };
const SCOPES = { therapist: ['summary', 'sounds', 'sessions', 'effort'], guardian: ['summary', 'effort'] };
const TARGET_NAME = {
  L0: '듣기 · 생활 소리', L1: '듣기 · 말소리의 모양', L2: '듣기 · 모음', L3: '듣기 · 자음', L4: '듣기 · 낱말', L5: '듣기 · 구와 문장', L6: '듣기 · 실생활', L7: '듣기 · 숫자',
  S1: '말하기 · 1단계', S2: '말하기 · 2단계', S3: '말하기 · 3단계', S4: '말하기 · 4단계', S5: '말하기 · 5단계',
  'lips:closed': '독화 · 입술이 닫히는 소리', 'lips:round': '독화 · 둥근 입술', 'lips:spread': '독화 · 펴진 입술', 'lips:open': '독화 · 크게 벌림', 'lips:teeth': '독화 · 이가 보이는 소리', 'lips:hidden': '독화 · 안 보이는 소리',
  'pack:hospital': '상황 · 병원', 'pack:pharmacy': '상황 · 약국', 'pack:bank': '상황 · 은행', 'pack:office': '상황 · 직장', 'pack:meeting': '상황 · 회의', 'pack:phone': '상황 · 전화', 'pack:restaurant': '상황 · 식당', 'pack:taxi': '상황 · 택시', 'pack:interview': '상황 · 면접', 'pack:school': '상황 · 학교',
};
const targetName = (t) => TARGET_NAME[t] || t;
const dayKo = (iso) => { const d = new Date(`${iso}T00:00:00`); return Number.isNaN(d.getTime()) ? '' : `${d.getMonth() + 1}월 ${d.getDate()}일`; };

function homeworkPanel(items) {
  const shown = items.filter((x) => !x.hidden);
  return `<section class="dc1-panel" aria-label="받은 숙제">
    <div class="dc1-panel__head"><h2>선생님이 낸 숙제</h2><span class="dc1-panel__meta num">${shown.length}개</span></div>
    ${shown.length ? `<div>${shown.map((h) => {
    const declined = h.declined || h.state === 'declined';
    const done = h.progress?.thisWeek ?? 0;
    return `<div class="dc1-hw${declined ? ' is-declined' : ''}" data-id="${esc(h.id)}">
      <div class="dc1-hw__head"><span class="dc1-hw__title">${esc(targetName(h.target))}</span>${declined ? '<span class="dc1-state">하지 않기로 함</span>' : ''}</div>
      <p class="dc1-hw__meta">${esc(h.fromName || '')}${h.focus ? ` · ${esc(h.focus)}` : ''}, 주 <b class="num">${h.perWeek}</b>번, ${esc(dayKo(h.dueOn))}까지</p>
      ${h.note ? `<p class="dc1-hw__meta">${esc(h.note)}</p>` : ''}
      ${declined ? '' : `<div class="dc1-hw__prog">${progress({ value: Math.min(done, h.perWeek), max: h.perWeek, size: 'md', label: `이번 주 ${h.perWeek}번 중 ${done}번` })}</div>`}
      <div class="dc1-hw__act">
        ${declined ? button({ label: '다시 할게요', variant: 'secondary', attrs: { 'data-act': 'again' } }) : button({ label: '지금 하기', variant: 'primary', href: '#/practice' })}
        ${declined ? '' : button({ label: '이번엔 하지 않을게요', variant: 'tertiary', attrs: { 'data-act': 'no' } })}
        ${button({ label: '내 화면에서 숨기기', variant: 'tertiary', attrs: { 'data-act': 'hide' } })}
      </div></div>`;
  }).join('')}</div><p class="t-meta">하지 않기로 하면 선생님에게 보여요. 숨기기는 알리지 않아요.</p>`
    : `<div class="dc1-empty-wrap">${illust('app-empty-history')}<p class="dc1-lead" style="font-weight:var(--w-bold);color:var(--c-ink)">아직 받은 숙제가 없어요</p><p class="dc1-plain">선생님이나 보호자와 연결하면 낸 숙제가 이곳에 모여요. 숙제 없이도 연습은 그대로 할 수 있어요.</p></div>`}
  </section>`;
}

function linkPanel(sharing, code) {
  const links = sharing?.links || [];
  const pending = links.filter((l) => l.status === 'pending');
  const active = links.filter((l) => l.status === 'active');
  return `<section class="dc1-panel" aria-label="연결 코드">
    <h2>선생님·보호자와 연결하기</h2>
    <p class="dc1-plain">아래 코드를 만들어 선생님이나 보호자에게 알려 주세요. 상대가 코드를 넣으면 여기서 승인할 수 있어요. 코드는 24시간 동안, 한 번만 쓸 수 있어요.</p>
    ${code ? `<div class="dc1-code"><p class="dc1-lead num" id="s4-code-val" style="font-size:var(--t-2xl);letter-spacing:.2em;font-weight:var(--w-bold);color:var(--c-ink)" aria-label="연결 코드 ${esc(code.code.split('').join(' '))}">${esc(code.code)}</p><p class="t-meta">지금 한 번만 보여요. 내일 ${esc(new Date(code.expiresAt).getHours())}시쯤까지 쓸 수 있어요.</p></div>` : ''}
    ${button({ label: code ? '코드 다시 만들기' : '연결 코드 만들기', variant: 'primary', id: 's4-make' })}
    ${pending.length ? `<h3 class="t-section" style="margin-top:16px">연결을 기다리는 사람</h3>${pending.map((l) => `<div class="dc1-hw" data-link="${esc(l.id)}" data-role="${esc(l.role)}">
      <div class="dc1-hw__head"><span class="dc1-hw__title">${esc(l.viewerName)} (${ROLE[l.role] || '보호자'})</span></div>
      <p class="dc1-hw__meta">${esc(l.viewerEmailHint)} · 승인하면 연습한 날과 힘듦 정도를 볼 수 있어요</p>
      <div class="dc1-hw__act">${button({ label: '승인하기', variant: 'primary', attrs: { 'data-lk': 'approve' } })}${button({ label: '거절하기', variant: 'tertiary', attrs: { 'data-lk': 'cut' } })}</div></div>`).join('')}` : ''}
    ${active.length ? `<h3 class="t-section" style="margin-top:16px">연결된 사람</h3>${active.map((l) => `<div class="dc1-hw" data-link="${esc(l.id)}">
      <div class="dc1-hw__head"><span class="dc1-hw__title">${esc(l.viewerName)} (${ROLE[l.role] || '보호자'})</span></div>
      <div class="dc1-hw__act">${button({ label: '연결 끊기', variant: 'secondary', attrs: { 'data-lk': 'cut' } })}</div></div>`).join('')}` : ''}
    <p class="t-meta">연결은 언제든 끊을 수 있어요. 보여 주는 것은 연습한 날과 어려워한 소리뿐이에요.</p>
  </section>`;
}

function loginPanel() {
  return `<section class="dc1-panel" aria-label="로그인 필요">
    <h2>로그인하면 연결할 수 있어요</h2>
    <p class="dc1-plain">선생님·보호자 연결과 숙제는 내 계정에 안전하게 저장돼요. 로그인하지 않아도 연습은 그대로 할 수 있어요.</p>
    ${button({ label: '로그인하기', variant: 'primary', href: '#/auth?next=/settings/homework' })}
  </section>`;
}

export function render() {
  useCss();
  return `<div class="page dc1-page">
    ${appHeader({ title: '선생님·보호자 숙제', back: '#/settings', settings: false })}
    <div class="dc1-split dc1-split--57" id="s4-root"><div class="dc1-col"><section class="dc1-panel"><p class="dc1-plain" role="status">불러오는 중이에요…</p></section></div></div>
  </div>`;
}

export function mount(root) {
  const host = root.querySelector('#s4-root');
  let gone = false;
  let learner = null;
  let items = [];
  let sharing = null;
  let code = null;
  let note = '';

  const paint = () => {
    if (gone) return;
    if (!learner?.id) {
      const msg = learner?.reason === 'down' ? '지금은 서버에 연결할 수 없어요. 잠시 뒤에 다시 열어 주세요.' : '';
      host.innerHTML = `<div class="dc1-col" data-stagger>${msg ? `<section class="dc1-panel"><p class="dc1-plain" role="status">${esc(msg)}</p></section>` : loginPanel()}</div>
        <div class="dc1-col" data-stagger>${homeworkPanel([])}</div>`;
    } else {
      host.innerHTML = `<div class="dc1-col" data-stagger>${note ? banner({ icon: 'info', text: note }) : ''}${homeworkPanel(items)}</div>
        <div class="dc1-col" data-stagger>${linkPanel(sharing, code)}</div>`;
    }
    staggerIn(host);
    bind();
  };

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

  async function reloadSharing() {
    const sh = await api(`/learners/${learner.id}/sharing`);
    if (sh.ok) sharing = sh.data;
  }

  const bind = () => {
    host.querySelector('#s4-make')?.addEventListener('click', async (e) => {
      const btn = e.currentTarget;
      btn.disabled = true;
      const r = await api(`/learners/${learner.id}/link-codes`, { method: 'POST' });
      if (r.ok) { code = r.data; haptic('ok'); await reloadSharing(); } else { toast(r.down ? '지금은 서버에 연결할 수 없어요' : '코드를 만들지 못했어요. 잠시 뒤에 다시 해 주세요', { icon: 'info' }); }
      paint();
    });
    host.querySelectorAll('[data-lk]').forEach((b) => b.addEventListener('click', async () => {
      const row = b.closest('[data-link]');
      const id = row.dataset.link;
      const kind = b.dataset.lk;
      if (kind === 'approve') {
        const role = row.dataset.role;
        const r = await api(`/learners/${learner.id}/links/${id}/approve`, { method: 'POST', body: { scopes: SCOPES[role] || SCOPES.guardian } });
        toast(r.ok ? '연결을 승인했어요' : '승인하지 못했어요. 잠시 뒤에 다시 해 주세요', { icon: r.ok ? 'check-circle' : 'info' });
      } else {
        openModal({
          title: '연결을 끊을까요?', body: '<p class="t-body">상대는 더 이상 내 연습 기록을 볼 수 없어요. 연습 기록은 그대로예요.</p>',
          actions: [{ label: '그대로 두기', variant: 'secondary' }, {
            label: '연결 끊기', variant: 'primary',
            onClick: async () => { const r = await api(`/learners/${learner.id}/links/${id}`, { method: 'DELETE' }); toast(r.ok ? '연결을 끊었어요' : '끊지 못했어요', { icon: 'info' }); await reloadSharing(); paint(); },
          }],
        });
        return;
      }
      await reloadSharing();
      paint();
    }));
    host.querySelectorAll('[data-act]').forEach((b) => b.addEventListener('click', async () => {
      const id = b.closest('[data-id]').dataset.id;
      const patch = b.dataset.act === 'no' ? { declined: true } : b.dataset.act === 'again' ? { declined: false } : { hidden: true };
      const r = await api(`/learners/${learner.id}/homework/${id}`, { method: 'PATCH', body: patch });
      if (r.ok) { items = items.map((x) => (x.id === id ? r.data : x)); haptic('select'); } else toast('바꾸지 못했어요. 잠시 뒤에 다시 해 주세요', { icon: 'info' });
      paint();
    }));
  };

  if (!authClient.getCachedSession().loaded) authClient.getSession();
  load();
  return () => { gone = true; };
}
