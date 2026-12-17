// S8 · 개인정보 동의(설정 > 개인정보 동의): AI 코치 국외 이전 동의를 켜고 끈다(서버 consents 'coach_transfer').
// 건강정보 동의는 '내 듣기 정보'에 있어 그리로 가는 줄 하나. 끄면 서버 /coach/chat 이 403 이 되고 코치 화면은 동의 카드부터 보여 준다.
import { esc, nButton } from '../nd.js';
import { toast } from '../components.js';
import { haptic } from '../motion.js';
import authClient from '../auth-client.js';
import { isExhibit } from '../exhibit.js';
import { privacyUrl } from '../legal-links.js';
import { readLocal, setConsent, syncConsent } from '../coach-consent.js';
import { nsHead, nsRow, nsSwitchRow, nsAsk } from './nd-settings.js';

export const nd = true;

const uid = () => authClient.getCachedSession().user?.id || '';
const NOTE = '켜면 코치에게 쓴 말과 연습 요약을 Anthropic(미국)에 보내요. 30일 안에 지우고 AI 학습에 쓰지 않아요. 끄면 보내지 않아요.';

function coachBox() {
  if (!authClient.getCachedSession().authenticated || isExhibit()) {
    return `<p class="ns-bellnote n-t-body">로그인하면 동의를 바꿀 수 있어요.</p>${nButton({ label: '로그인', kind: 'main', href: '#/auth?next=%23%2Fsettings%2Fprivacy', cls: 'ns-bellnote__btn' })}`;
  }
  return `${nsSwitchRow({ label: 'AI 코치 국외 이전', on: readLocal(uid()) === true, id: 's8-coach' })}<p class="ns-bellnote n-t-body">${esc(NOTE)}</p>`;
}

export function render() {
  return `<div class="n-page ns-page">
    ${nsHead({ title: '개인정보 동의' })}
    <div class="ns-two">
      <section class="ns-group" aria-labelledby="s8-coach-h"><h2 class="n-t-card" id="s8-coach-h">AI 코치</h2><div class="ns-rows" id="s8-box">${coachBox()}</div></section>
      <section class="ns-group" aria-labelledby="s8-etc-h"><h2 class="n-t-card" id="s8-etc-h">다른 동의</h2><nav class="ns-rows" aria-label="다른 동의">${nsRow({ icon: 'health', label: '건강정보 동의', href: '#/settings/profile' })}${nsRow({ icon: 'report', label: '개인정보 처리방침', href: privacyUrl(), attrs: { target: '_blank', rel: 'noopener', 'data-external': true } })}</nav></section>
    </div>
  </div>`;
}

export function mount(root) {
  let alive = true;
  const box = root.querySelector('#s8-box');
  const paint = (focus) => { if (!alive) return; box.innerHTML = coachBox(); if (focus) box.querySelector(focus)?.focus({ preventScroll: true }); };
  if (authClient.getCachedSession().authenticated && !isExhibit()) syncConsent().then((g) => { if (g !== null) paint(); });
  const save = async (on) => {
    const ok = await setConsent(on);
    if (!ok) { toast('바꾸지 못했어요. 다시 해 주세요.', { icon: 'alert' }); paint('#s8-coach'); return; }
    haptic('select'); toast(on ? 'AI 코치 동의를 켰어요' : 'AI 코치 동의를 껐어요', { icon: 'check-circle' }); paint('#s8-coach');
  };
  const onSwitch = (e) => {
    if (e.target.id !== 's8-coach') return;
    if (e.detail.on) { save(true); return; }
    e.target.setAttribute('aria-checked', 'true'); // 확인하기 전에는 켜 둔다
    nsAsk({
      title: 'AI 코치 동의를 끌까요?', text: '코치와 이야기할 수 없어요.\n이미 보낸 내용은 Anthropic이 30일 안에 지워요.',
      actions: [{ label: '그대로 두기' }, { label: '끄기', onClick: () => save(false) }],
    });
  };
  root.addEventListener('n-switch', onSwitch);
  return () => { alive = false; root.removeEventListener('n-switch', onSwitch); };
}
