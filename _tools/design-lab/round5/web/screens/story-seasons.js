// ST1 · 스토리 모드 시즌 목록 — 시즌 표지 그림 · 이어 보기 · 다음 화 공개 예정
import { appHeader, button, visIllust, icon, esc } from '../components.js';
import { SERIES_LIST } from '../data.js';
import { staggerIn } from '../motion.js';

export function render() {
  const s1 = SERIES_LIST[0];
  const curEp = s1.episodes.find((e) => e.state === 'now') || s1.episodes[0];

  const epRows = s1.episodes.map((ep) => {
    const isUp = ep.state === 'upcoming';
    const tag = ep.state === 'done' ? '다시 보기' : ep.state === 'now' ? '이어 보기' : ep.unlock;
    const inner = `
      <div style="display:flex;align-items:center;gap:14px">
        <span class="v4-ep-num num">${ep.n}</span>
        <div>
          <strong style="display:block;font-size:16px;color:var(--c-ink)">${esc(ep.title)}</strong>
          <span class="t-meta">${esc(ep.place)} · ${esc(ep.cond)}</span>
        </div>
      </div>
      <span style="display:inline-flex;align-items:center;gap:6px;font-size:13px;font-weight:700;color:${ep.state === 'now' ? '#C2410C' : 'var(--c-ink-2)'}">
        <span>${esc(tag)}</span>
        ${isUp ? '' : icon('caret-right', { size: 'xs' })}
      </span>
    `;
    return isUp
      ? `<div class="v4-ep-row is-upcoming">${inner}</div>`
      : `<a class="v4-ep-row is-${ep.state}" href="#/story/intro?ep=${ep.n}" data-ripple>${inner}</a>`;
  }).join('');

  return `<div class="page">
    ${appHeader({ title: '스토리 모드', back: '#/practice', settings: false })}

    <section class="v4-season-hero" aria-label="현재 시즌" data-stagger>
      <div>
        <span class="v4-kicker" data-type="story">${esc(s1.season)} · ${curEp.n}화 이어 보기</span>
        <h2 class="v4-h1" style="margin-top:10px">${esc(s1.title)}</h2>
        <p class="v4-t1-hero__sub" style="margin-bottom:18px">${esc(s1.summary)}</p>
        ${button({ label: `${curEp.n}화 ‘${curEp.title}’ 이어 보기`, variant: 'primary', icon: 'play-fill', href: `#/story/intro?ep=${curEp.n}` })}
      </div>
      <div class="v4-ob-visual__art">${visIllust(s1.illust, { decorative: true })}</div>
    </section>

    <section aria-label="에피소드 목록" style="display:flex;flex-direction:column;gap:10px" data-stagger>
      <h2 class="t-section">에피소드</h2>
      ${epRows}
    </section>
  </div>`;
}

export function mount(root) { staggerIn(root); }
