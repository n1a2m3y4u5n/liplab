// S6 · 계정·내 데이터 — 가입/로그인(첫 연습 뒤), 백업, 내보내기, 건강정보 동의 철회, 계정 삭제
import { appHeader, button, field, segmented, toggleRow, listRow, icon, openModal, toast, notice } from '../components.js';
import { NOTICE } from '../data.js';
import { haptic, staggerIn } from '../motion.js';
import { useCss, get, set } from './dc1-extra.js';

const DISC = [['연습 기록', '들은 소리, 고른 답, 걸린 시간, 잡음 크기'], ['보관', '서버에서 암호화해요'], ['보내지 않음', '소리 체크, 듣기 프로필, 녹음, 카드']];

function nodes(linked) {
  return `<div class="dc1-nodes" role="img" aria-label="${linked ? '이 기기의 기록이 백업돼요' : '기록은 이 기기에만 있어요'}">
    <span class="dc1-node is-on"><i>${icon('phone')}</i>이 기기</span>
    <span class="dc1-node__line${linked ? ' is-on' : ''}"></span>
    <span class="dc1-node${linked ? ' is-on' : ' is-far'}"><i>${icon('download')}</i>${linked ? '백업' : '백업 없음'}</span>
  </div>`;
}

function form(mode, show) {
  return `<section class="dc1-panel" aria-label="${mode === 'signup' ? '계정 만들기' : '로그인'}">
    <h2>${mode === 'signup' ? '계정 만들기' : '로그인'}</h2>
    ${segmented({ label: '계정 방식', value: mode, id: 's6-mode', block: true, options: [{ value: 'signup', label: '새로 만들기' }, { value: 'login', label: '로그인' }] })}
    ${field({ label: '이메일', placeholder: 'name@example.com', id: 's6-mail', name: 'email' })}
    <div class="dc1-pw">${field({ label: '비밀번호', placeholder: '8자 이상', id: 's6-pw', name: 'pw', help: '8자 이상, 다른 곳과 다르게 지어요.' }).replace('<input class="field__input"', `<input type="${show ? 'text' : 'password'}" autocomplete="${mode === 'signup' ? 'new-password' : 'current-password'}" class="field__input"`)}
      <button type="button" class="dc1-pw__eye" id="s6-eye" aria-pressed="${show}" aria-label="${show ? '비밀번호 가리기' : '비밀번호 보기'}">${icon(show ? 'eye' : 'eye', { size: 'sm' })}</button></div>
    ${mode === 'signup' ? `<h3 class="dc1-h2" style="font-size:var(--t-base)">백업하면 서버로 가는 것</h3>
      <div class="dc1-disc">${DISC.map(([k, v]) => `<div><b>${k}</b><span>${v}</span></div>`).join('')}</div>
      <label class="dc1-agree"><span class="dc1-check"><input type="checkbox" id="s6-agree"><span class="dc1-check__box" aria-hidden="true">${icon('check', { size: 'xs' })}</span></span><span>위 내용과 이용 안내를 확인했어요. 계정과 기록은 ‘내 데이터’에서 언제든 지울 수 있어요.</span></label>` : ''}
    ${button({ label: mode === 'signup' ? '계정 만들고 백업 시작' : '로그인', variant: 'primary', id: 's6-go', disabled: mode === 'signup' })}
  </section>`;
}

function backedUp(email) {
  return `<section class="dc1-panel" aria-label="로그인 상태">
    <h2>${email}</h2>
    ${nodes(true)}
    <div class="dc1-rows dc1-done-rows">
      ${listRow({ title: '백업 상태', value: '모든 기록이 백업됐어요' })}
      ${listRow({ title: '다음 백업', value: '연습을 마치고 잠시 뒤에' })}
    </div>
    ${button({ label: '로그아웃', variant: 'secondary', id: 's6-out', icon: 'sign-out' })}
  </section>`;
}

export function render() {
  useCss();
  return `<div class="page dc1-page">
    ${appHeader({ title: '계정·내 데이터', back: '#/settings', settings: false })}
    <div class="dc1-split dc1-split--66">
      <div class="dc1-col" data-stagger id="s6-left"></div>
      <div class="dc1-col" data-stagger>
        <section class="dc1-panel" aria-label="내 데이터">
          <h2>내 데이터</h2>
          <div class="dc1-data-actions">
            ${button({ label: '표 파일 내려받기', variant: 'secondary', icon: 'download', id: 's6-csv' })}
            ${button({ label: '전체 기록 파일 내려받기', variant: 'secondary', icon: 'download', id: 's6-json' })}
          </div>
          <p class="t-meta">표 파일은 엑셀에서 열어 볼 수 있고, 전체 기록 파일은 백업 보관용이에요.</p>
          ${toggleRow({ label: '건강정보 저장에 동의해요', checked: !!get('hcConsent', false), name: 'hc' })}
          <p class="t-meta">끄면 청력 검사표 숫자와 소리 체크 결과를 이 기기에서 지워요.</p>
          <div class="dc1-rows dc1-done-rows">
            ${listRow({ title: '이용 약관 · 개인정보 안내', icon: 'file', href: '#/settings/help' })}
          </div>
        </section>
        <section class="dc1-panel" aria-label="계정 지우기">
          <h2>계정 지우기</h2>
          <p class="dc1-plain">지우면 바로 사라지고 되돌릴 수 없어요. 이 기기의 기록은 따로 지울 수 있어요.</p>
          ${button({ label: '계정과 기록 지우기', variant: 'secondary', id: 's6-del', icon: 'trash' })}
        </section>
      </div>
    </div>
  </div>`;
}

export function mount(root) {
  const left = root.querySelector('#s6-left');
  let mode = 'signup';
  let show = false;
  let email = get('acct', '');
  const paint = () => {
    left.innerHTML = email
      ? backedUp(email)
      : `<section class="dc1-panel" aria-label="지금 상태"><h2>지금은 이 기기에만 있어요</h2>${nodes(false)}<p class="dc1-plain">계정을 만들면 기록이 백업되고, 기기를 바꿔도 이어서 해요. 계정 없이도 연습은 그대로 돼요.</p>
         <div class="dc1-rows dc1-done-rows">${listRow({ title: '백업', value: '연습을 마치고 잠시 뒤에' })}${listRow({ title: '기기 옮기기', value: '새 기기에서 로그인하면 이어서' })}${listRow({ title: '지우기', value: '‘내 데이터’에서 언제든' })}</div></section>${form(mode, show)}`;
    staggerIn(left);
    bind();
  };
  const bind = () => {
    left.querySelector('#s6-mode')?.addEventListener('seg:change', (e) => { mode = e.detail.value; haptic('select'); paint(); });
    left.querySelector('#s6-eye')?.addEventListener('click', () => { const v = left.querySelector('#s6-pw').value; show = !show; paint(); left.querySelector('#s6-pw').value = v; });
    const go = left.querySelector('#s6-go');
    const agree = left.querySelector('#s6-agree');
    agree?.addEventListener('change', () => { go.disabled = !agree.checked; if (agree.checked) go.removeAttribute('aria-disabled'); else go.setAttribute('aria-disabled', 'true'); });
    go?.addEventListener('click', () => {
      const m = left.querySelector('#s6-mail').value.trim();
      email = m || 'name@example.com';
      set('acct', email); haptic('ok');
      toast(mode === 'signup' ? '계정을 만들었어요' : '로그인했어요', { icon: 'check-circle' });
      paint();
    });
    left.querySelector('#s6-out')?.addEventListener('click', () => openModal({
      title: '이 기기에서 로그아웃할까요?', body: '<p class="t-body">연습 기록은 이 기기에 그대로 남아요. 다시 로그인하면 이어서 백업해요.</p>',
      actions: [{ label: '그대로 두기', variant: 'secondary' }, { label: '로그아웃', variant: 'primary', onClick: () => { email = ''; set('acct', ''); paint(); toast('로그아웃했어요', { icon: 'info' }); } }],
    }));
  };
  paint();
  root.querySelector('#s6-csv').addEventListener('click', () => toast('표 파일로 내려받았어요', { icon: 'download' }));
  root.querySelector('#s6-json').addEventListener('click', () => toast('전체 기록 파일로 내려받았어요', { icon: 'download' }));
  root.querySelector('input[name="hc"]').addEventListener('change', (e) => {
    if (e.target.checked) {
      set('hcConsent', true);
      haptic('select');
      toast('건강정보 저장에 동의했어요', { icon: 'check-circle' });
      return;
    }
    e.target.checked = true;
    openModal({
      title: '건강정보 동의를 거둘까요?',
      body: '<p class="t-body">청력 검사표 숫자와 소리 체크 결과를 이 기기에서 지워요. 연습은 그대로 할 수 있어요.</p>',
      actions: [
        { label: '그대로 두기', variant: 'secondary' },
        {
          label: '동의 거두기',
          variant: 'primary',
          onClick: () => {
            e.target.checked = false;
            set('hcConsent', false);
            set('audiogram', null);
            set('check', null);
            haptic('select');
            toast('동의를 거두고 건강정보를 지웠어요', { icon: 'info' });
          },
        },
      ],
    });
  });
  root.querySelector('#s6-del').addEventListener('click', () => openModal({
    title: '계정과 기록을 지울까요?', body: '<p class="t-body">지우면 바로 사라지고 되돌릴 수 없어요.</p>',
    actions: [{ label: '그대로 두기', variant: 'secondary' }, { label: '지우기', variant: 'primary', onClick: () => { email = ''; set('acct', ''); paint(); toast('지웠어요', { icon: 'info' }); } }],
  }));
}
