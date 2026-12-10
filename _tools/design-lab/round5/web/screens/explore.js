// E2 · 콘텐츠 둘러보기 — 생활 영역(22개 영역 묶음) · 이어지는 이야기 시리즈 · 이번 주 테마 · 실전 무한 조합
import { appHeader, card, button, visIllust, icon, esc } from '../components.js';
import { WEEKLY_THEME, SERIES_LIST, EXPLORE_AREAS } from '../data.js';
import { staggerIn, haptic } from '../motion.js';

export function render() {
  const areaTiles = EXPLORE_AREAS.map((a) => `
    <a class="v4-lane-card" href="${esc(a.href)}" data-ripple>
      <span class="v4-type-pill__left">
        <span class="v4-type-pill__ico" style="background:var(--c-type-${a.type}-tint);color:var(--c-type-${a.type})">${icon(a.icon, { size: 'sm', fill: true })}</span>
        <strong style="font-size:15px;color:var(--c-ink)">${esc(a.name)}</strong>
      </span>
      <span style="display:inline-flex;align-items:center;gap:6px">
        <span class="v4-inline-chip num">${esc(a.count)}</span>
        ${icon('caret-right', { size: 'xs' })}
      </span>
    </a>
  `).join('');

  const seriesCards = SERIES_LIST.map((s) => `
    <a class="v4-surface" href="#/story" style="display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;padding:18px 20px;gap:14px" data-ripple>
      <div>
        <span class="v4-kicker" data-type="story">${esc(s.season)} · ${s.epNow}화 진행 중</span>
        <h3 style="font-size:19px;font-weight:800;margin-top:8px;color:var(--c-ink)">${esc(s.title)}</h3>
      </div>
      <div class="v4-theme-card__art">${visIllust(s.illust, { decorative: true })}</div>
    </a>
  `).join('');

  return `<div class="page">
    ${appHeader({ title: '콘텐츠 둘러보기', back: '#/practice', settings: false })}

    <a class="v4-theme-card" href="${esc(WEEKLY_THEME.href)}" data-stagger data-ripple>
      <div>
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
          <span class="v4-kicker" data-type="talk">${esc(WEEKLY_THEME.kicker)}</span>
          <span class="v4-inline-chip num">10문항</span>
        </div>
        <h2 class="v4-h1" style="margin-top:10px">${esc(WEEKLY_THEME.title)}</h2>
      </div>
      <div class="v4-p6-hero__art">${visIllust(WEEKLY_THEME.illust, { decorative: true })}</div>
    </a>

    <div class="v4-grid-2" data-stagger>
      <section class="v4-surface" style="padding:22px 24px" aria-label="생활 영역별 둘러보기">
        <h2 class="t-section" style="margin-bottom:14px">생활 영역별 (22개 영역)</h2>
        <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:10px">${areaTiles}</div>
      </section>

      <div style="display:flex;flex-direction:column;gap:14px">
        <section aria-label="이어지는 이야기 시리즈">
          <h2 class="t-section" style="margin-bottom:10px">이어지는 이야기 시리즈</h2>
          <div style="display:flex;flex-direction:column;gap:12px">${seriesCards}</div>
        </section>

        ${card({
          title: '실전 단계 · 조건 무한 조합',
          titleSize: 'md',
          body: `<div style="display:flex;flex-direction:column;gap:12px">
            <div class="v4-open-pills">
              <button type="button" class="v4-open-pill" data-combo="noise" aria-pressed="true" style="text-align:left"><span class="v4-open-pill__k">소음</span><span class="v4-open-pill__v" id="ex-noise">카페 소음</span></button>
              <button type="button" class="v4-open-pill" data-combo="speed" aria-pressed="true" style="text-align:left"><span class="v4-open-pill__k">빠르기</span><span class="v4-open-pill__v" id="ex-speed">1.25배속</span></button>
            </div>
            ${button({ label: '이 조합으로 실전 시작', variant: 'primary', icon: 'play-fill', href: '#/practice/listen?speed=1.25', block: true })}
          </div>`,
          label: '실전 조합',
        })}
      </div>
    </div>
  </div>`;
}

export function mount(root) {
  staggerIn(root);
  const noises = ['카페 소음', '지하철 울림', '전화 음질', '마스크 음성'];
  const speeds = ['1.0배속', '1.25배속', '0.75배속'];
  let ni = 0; let si = 1;
  root.querySelector('[data-combo="noise"]')?.addEventListener('click', () => {
    ni = (ni + 1) % noises.length;
    root.querySelector('#ex-noise').textContent = noises[ni];
    haptic('select');
  });
  root.querySelector('[data-combo="speed"]')?.addEventListener('click', () => {
    si = (si + 1) % speeds.length;
    root.querySelector('#ex-speed').textContent = speeds[si];
    haptic('select');
  });
}
