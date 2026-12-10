// RK1 · 독화 랭킹전 입구 — 주간 시즌 정보 · 5단계 리그 단계 · 지난 기록 · 본인 선택 참여(Opt-in)
import { appHeader, button, toggleRow, visIllust, icon, toast, esc } from '../components.js';
import { RANK_SEASON } from '../data.js';
import { RANK_META } from './play-games-data.js';
import { haptic, staggerIn } from '../motion.js';

export function render() {
  const joined = localStorage.getItem('liplab.rank.join') === '1';
  const curTier = RANK_SEASON.leagueTier || 3;

  const ladder = RANK_META.leagues.map((lg) => {
    const state = lg.tier < curTier ? 'is-done' : lg.tier === curTier ? 'is-now' : '';
    return `<div class="v4-league-step ${state}">
      <span class="v4-league-step__num num">${lg.tier}</span>
      <span class="v4-league-step__name">${esc(lg.name.replace(' 리그', ''))}</span>
    </div>`;
  }).join('');

  const historyRows = (RANK_SEASON.history || []).map((h) => `
    <div class="v4-rank-hist-row">
      <div style="display:flex;align-items:center;gap:10px">
        <strong style="font-size:15px;color:var(--c-ink)">${esc(h.week)}</strong>
        <span class="v4-inline-chip">${esc(h.league)}</span>
      </div>
      <div style="display:flex;align-items:center;gap:10px">
        <span class="v4-zone-tag ${h.outcome === '승급' ? 'is-up' : 'is-keep'}">${esc(h.outcome)}</span>
        <span class="num" style="font-size:16px;font-weight:800;color:var(--c-ink)">${h.score}문제</span>
      </div>
    </div>
  `).join('');

  return `<div class="page">
    ${appHeader({ title: '독화 랭킹전', back: '#/play', settings: false })}

    <div class="v4-rank-layout">
      <section class="v4-rank-hero" data-stagger aria-label="이번 주 시즌과 리그 단계">
        <div class="v4-rank-hero__top">
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
            <span class="v4-kicker" data-type="lips">${esc(RANK_SEASON.name)} · ${RANK_SEASON.daysLeft}일 남음</span>
            <span class="v4-mute-badge">${icon('speaker-off', { size: 'xs' })}<span>소리 꺼짐 공정 경기</span></span>
          </div>
          <h1 class="v4-ob-visual__title" style="margin-top:12px">${esc(RANK_SEASON.league)}</h1>
          <span class="v4-inline-chip" style="margin-top:8px">이번 주 주제 · ${esc(RANK_SEASON.theme || '생활 낱말과 인사')}</span>
        </div>

        <div class="v4-ob-visual__art">${visIllust('intro-feat-lipread', { decorative: true })}</div>

        <div class="v4-league-ladder" aria-label="리그 5단계">${ladder}</div>
      </section>

      <div class="v4-rank-side" data-stagger>
        <section class="v4-surface v4-rank-card" aria-label="참여 설정과 경기 시작">
          <div class="v4-rank-stats">
            <div class="v4-open-pill"><span class="v4-open-pill__k">이번 주 기록</span><span class="v4-open-pill__v num" id="rk-week-val">${joined ? `${RANK_SEASON.myScore}문제` : '참여 전'}</span></div>
            <div class="v4-open-pill"><span class="v4-open-pill__k">내 최고 기록</span><span class="v4-open-pill__v num">${RANK_SEASON.myBest}문제</span></div>
            <div class="v4-open-pill"><span class="v4-open-pill__k">경기 규칙</span><span class="v4-open-pill__v">60초 · 같은 세트</span></div>
          </div>

          <div style="padding:2px 0">
            ${toggleRow({ label: '이번 주 독화 랭킹전 참여 켜기', checked: joined, name: 'rankJoin' })}
          </div>

          <div style="display:flex;flex-direction:column;gap:10px">
            ${button({ label: joined ? '60초 경기 시작' : '참여를 켜고 경기 시작', variant: 'primary', icon: 'play-fill', href: '#/rank/play', id: 'rk-start', block: true })}
            ${button({ label: '이번 주 내 주변 기록 보기', variant: 'secondary', href: '#/rank/result', block: true })}
          </div>
        </section>

        <section class="v4-surface v4-rank-card" aria-label="지난 시즌 기록">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:10px">
            <h2 class="t-section">지난 시즌 기록</h2>
            <span class="v4-inline-chip">매주 월요일 초기화</span>
          </div>
          <div class="v4-rank-hist-list">${historyRows}</div>
        </section>
      </div>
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
    const wv = root.querySelector('#rk-week-val');
    if (wv) wv.textContent = on ? `${RANK_SEASON.myScore}문제` : '참여 전';
    toast(on ? '독화 랭킹전 참여가 켜졌어요' : '참여가 꺼졌어요 (언제든 다시 켤 수 있어요)', { icon: on ? 'check-circle' : 'info' });
  });
}
