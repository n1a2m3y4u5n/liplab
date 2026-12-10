// RK1 · 독화 랭킹전 입구 — 이번 주 시즌·남은 날 · 내 리그 배지 · 본인 선택 참여 켜기(Opt-in)
import { appHeader, button, toggleRow, visIllust, icon, toast, esc } from '../components.js';
import { RANK_SEASON } from '../data.js';
import { haptic, staggerIn } from '../motion.js';

export function render() {
  const joined = localStorage.getItem('liplab.rank.join') === '1';
  return `<div class="page">
    ${appHeader({ title: '독화 랭킹전', back: '#/play', settings: false })}

    <div class="v4-ob-shell" style="max-width:1120px">
      <section class="v4-ob-visual" style="background:var(--grad-hero-lips)" data-stagger aria-label="이번 주 리그">
        <span class="v4-kicker" data-type="lips">${esc(RANK_SEASON.name)} · ${RANK_SEASON.daysLeft}일 남음</span>
        <div class="v4-ob-visual__art">${visIllust('intro-feat-lipread', { decorative: true })}</div>
        <h1 class="v4-h1">${esc(RANK_SEASON.league)}</h1>
        <span class="v4-mute-badge">${icon('speaker-off', { size: 'xs' })}<span>소리 꺼짐 · 입모양만 공정 경기</span></span>
      </section>

      <section class="v4-surface" style="padding:28px;display:flex;flex-direction:column;gap:18px" data-stagger aria-label="참여 설정과 경기 시작">
        <div class="v4-open-pills">
          <div class="v4-open-pill"><span class="v4-open-pill__k">내 최고 기록</span><span class="v4-open-pill__v num">${RANK_SEASON.myBest}문제</span></div>
          <div class="v4-open-pill"><span class="v4-open-pill__k">경기 방식</span><span class="v4-open-pill__v">60초 · 같은 세트</span></div>
        </div>

        <div style="padding:4px 0">
          ${toggleRow({ label: '이번 주 독화 랭킹전 참여 켜기', checked: joined, name: 'rankJoin' })}
        </div>

        <div style="display:flex;flex-direction:column;gap:10px">
          ${button({ label: joined ? '60초 경기 시작' : '참여를 켜고 경기 시작', variant: 'primary', icon: 'play-fill', href: '#/rank/play', id: 'rk-start', block: true })}
          ${button({ label: '이번 주 내 주변 기록 보기', variant: 'secondary', href: '#/rank/result', block: true })}
        </div>
      </section>
    </div>
  </div>`;
}

export function mount(root) {
  staggerIn(root);
  const chk = root.querySelector('input[name="rankJoin"]');
  const startBtn = root.querySelector('#rk-start');
  chk?.addEventListener('change', () => {
    const on = chk.checked;
    localStorage.setItem('liplab.rank.join', on ? '1' : '0');
    haptic('select');
    if (startBtn) startBtn.querySelector('span').textContent = on ? '60초 경기 시작' : '참여를 켜고 경기 시작';
    toast(on ? '독화 랭킹전 참여가 켜졌어요' : '참여가 꺼졌어요 (언제든 다시 켤 수 있어요)', { icon: on ? 'check-circle' : 'info' });
  });
}
