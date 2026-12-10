// ST2 · 스토리 화 시작 장면 — 큰 2D 장면 그림(round5/illust 문법) + 등장인물 + 시작 1버튼
import { appHeader, button, visIllust, esc } from '../components.js';
import { SERIES_LIST } from '../data.js';
import { staggerIn } from '../motion.js';

export function render(ctx) {
  const epNum = Number(ctx?.query?.get('ep')) || 3;
  const s1 = SERIES_LIST[0];
  const ep = s1.episodes.find((e) => e.n === epNum) || s1.episodes[2];

  const charPills = ep.chars.map((c) => `
    <span style="padding:8px 14px;border-radius:999px;background:#F4F6FA;font-size:14px;font-weight:700;color:var(--c-ink)">${esc(c)}</span>
  `).join('');

  return `<div class="page">
    ${appHeader({ title: `${s1.season} · ${ep.n}화`, back: '#/story', settings: false })}

    <div class="v4-ob-shell">
      <section class="v4-ob-visual" style="background:linear-gradient(145deg,#FFF7EE 0%,#FFE7CC 100%)" data-stagger aria-label="화 시작 장면 그림">
        <span class="v4-kicker" data-type="story">${esc(ep.place)} · ${esc(ep.cond)}</span>
        <div class="v4-ob-visual__art" style="width:clamp(210px,28vw,320px);height:clamp(160px,21vw,240px)">
          ${visIllust('place-restaurant', { decorative: false })}
        </div>
      </section>

      <section class="v4-ob-panel" data-stagger aria-label="화 소개">
        <div class="v4-ob-panel__head">
          <span class="v4-kicker" data-type="story">${esc(s1.season)} · ${ep.n}화</span>
          <h1 class="v4-h1">${esc(ep.title)}</h1>
        </div>
        <div>
          <span class="v4-inline-chip" style="margin-bottom:12px">등장인물</span>
          <div style="display:flex;flex-wrap:wrap;gap:10px">${charPills}</div>
        </div>
        <div class="v4-ob-actions" style="margin-top:8px">
          ${button({ label: '이야기 시작', variant: 'primary', icon: 'play-fill', href: `#/story/play?ep=${ep.n}` })}
          ${button({ label: '시즌 목록으로', variant: 'secondary', href: '#/story' })}
        </div>
      </section>
    </div>
  </div>`;
}

export function mount(root) { staggerIn(root); }
