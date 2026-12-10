// ST4 · 스토리 화 끝 — 어려운 말 복습 등록 1줄 알림 + 다음 화 열기
import { button, doka, icon, esc } from '../components.js';
import { SERIES_LIST } from '../data.js';
import { staggerIn } from '../motion.js';

export function render(ctx) {
  const epNum = Number(ctx?.query?.get('ep')) || 3;
  const s1 = SERIES_LIST[0];
  const ep = s1.episodes.find((e) => e.n === epNum) || s1.episodes[2];
  const nextEp = s1.episodes.find((e) => e.n === epNum + 1);

  const wordChips = ep.hardWords.map((w) => `
    <span style="padding:8px 14px;border-radius:999px;background:var(--c-brand-tint);color:var(--c-brand-ink);font-size:15px;font-weight:800">${esc(w)}</span>
  `).join('');

  return `<div class="page">
    <div class="v4-ob-shell">
      <section class="v4-ob-visual" style="background:linear-gradient(145deg,#FFF7EE 0%,#FFE7CC 100%)" data-stagger aria-label="화 완료 축하">
        <span class="v4-kicker" data-type="story">${esc(s1.season)} · ${ep.n}화 마침</span>
        ${doka({ pose: 'cheer', size: 120, label: '축하하는 도카' })}
        <h1 class="v4-h1">‘${esc(ep.title)}’을 마쳤어요</h1>
      </section>

      <section class="v4-ob-panel" data-stagger aria-label="복습 등록과 다음 화">
        <div class="v4-surface" style="padding:22px 24px;display:flex;flex-direction:column;gap:14px">
          <p style="display:flex;align-items:center;gap:8px;font-size:16px;font-weight:800;color:var(--c-ink)">
            ${icon('check-circle', { size: 'sm', fill: true })}
            <span>이 화의 어려운 말 ${ep.hardWords.length}개가 복습에 들어갔어요</span>
          </p>
          <div style="display:flex;flex-wrap:wrap;gap:8px">${wordChips}</div>
        </div>

        <div class="v4-ob-actions">
          ${button({ label: nextEp ? `다음 화(${nextEp.n}화) 열기` : '시즌 목록으로', variant: 'primary', iconRight: 'arrow-right', href: nextEp ? `#/story/intro?ep=${nextEp.n}` : '#/story' })}
          ${button({ label: '오늘 화면으로', variant: 'secondary', href: '#/today' })}
        </div>
      </section>
    </div>
  </div>`;
}

export function mount(root) { staggerIn(root); }
