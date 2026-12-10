// ST1 · 스토리 모드 시즌 목록 — 시즌 표지 그림 · 이어 보기 · 한 줄 화 목록(회색 설명 줄 제거)
import { appHeader, button, visIllust, icon, esc } from '../components.js';
import { SERIES_LIST } from '../data.js';
import { staggerIn } from '../motion.js';

export function render() {
  const s1 = SERIES_LIST[0];
  const s2 = SERIES_LIST[1];
  const curEp = s1.episodes.find((e) => e.state === 'now') || s1.episodes[0];

  const epRows = s1.episodes.map((ep) => {
    const isUp = ep.state === 'upcoming';
    const cls = ep.state === 'done' ? 'is-done' : ep.state === 'now' ? 'is-current' : 'is-next is-upcoming';
    const dotInner = ep.state === 'done' ? icon('check', { size: 'xs' }) : `<span class="num">${ep.n}</span>`;
    const tag = ep.state === 'done' ? '다시 보기' : ep.state === 'now' ? '이어 보기' : ep.unlock;
    const inner = `
      <span class="v4-stepper-rail" aria-hidden="true">
        <span class="v4-stepper-dot">${dotInner}</span>
      </span>
      <span class="v4-stepper-main">
        <strong class="v4-stepper-title">${esc(ep.title)}</strong>
        <span class="v4-ep-chip">${esc(ep.place)}</span>
      </span>
      <span class="v4-stepper-right">
        <span class="v4-stepper-tag">${esc(tag)}</span>
        ${isUp ? '<span class="v4-stepper-chev-spacer" aria-hidden="true"></span>' : icon('caret-right', { size: 'sm', cls: 'v4-stepper-chev' })}
      </span>
    `;
    return isUp
      ? `<div class="v4-stepper-row ${cls}">${inner}</div>`
      : `<a class="v4-stepper-row ${cls}" href="#/story/intro?ep=${ep.n}" data-ripple>${inner}</a>`;
  }).join('');

  return `<div class="page">
    ${appHeader({ title: '스토리 모드', back: '#/practice', settings: false })}

    <section class="v4-season-hero" aria-label="현재 시즌" data-stagger>
      <div>
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
          <span class="v4-kicker" data-type="story">${esc(s1.season)} · ${curEp.n}화 이어 보기</span>
          <span class="v4-inline-chip num">총 ${s1.epTotal}화</span>
        </div>
        <h2 class="v4-h1" style="margin:12px 0 20px">${esc(s1.title)}</h2>
        ${button({ label: `${curEp.n}화 ‘${curEp.title}’ 이어 보기`, variant: 'primary', icon: 'play-fill', href: `#/story/intro?ep=${curEp.n}` })}
      </div>
      <div class="v4-season-hero__art">${visIllust(s1.illust, { decorative: true })}</div>
    </section>

    <section aria-label="에피소드 목록" style="display:flex;flex-direction:column;gap:10px" data-stagger>
      <div style="display:flex;align-items:center;justify-content:space-between;gap:12px">
        <h2 class="t-section">에피소드</h2>
        <span class="v4-inline-chip num">${s1.episodes.filter((e) => e.state === 'done').length}화 완료 · ${curEp.n}화 진행 중</span>
      </div>
      <div class="v4-surface v4-stepper-card"><div class="v4-stepper" data-type="story">${epRows}</div></div>
    </section>

    ${s2 ? `<a class="v4-theme-card" style="background:var(--grad-hero-talk)" href="#/story/intro?ep=1" data-stagger data-ripple>
      <div>
        <span class="v4-kicker" data-type="talk">${esc(s2.season)} · 새 이야기</span>
        <h3 class="v4-theme-card__title">${esc(s2.title)}</h3>
      </div>
      <div class="v4-theme-card__art">${visIllust(s2.illust, { decorative: true })}</div>
    </a>` : ''}
  </div>`;
}

export function mount(root) { staggerIn(root); }
