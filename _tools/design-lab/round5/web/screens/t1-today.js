// T1 · 오늘 — 주인공 1장(오늘의 연습 · 복습 자동 혼합) + 열린 지표 + 통합 1탭 바로가기(이번 주 테마 · 스토리 · 놀이)
// PC와 모바일 동일 구조. 중복 4유형 칩과 5색 백화점화 제거, 다 끝낸 사람(?grad=1) 화면 포함.
import {
  appHeader, button, wavePair, weekStrip, visIllust, doka, esc, icon,
} from '../components.js';
import { USER, TODAY, OPEN_METRICS, WEEKLY_THEME } from '../data.js';
import { getSeason, loadProgress, isEpisodeDone } from './story-data.js';
import { staggerIn, haptic } from '../motion.js';
import { say, stop as stopTts, preload } from '../tts-play.js';
import { applyLearning } from '../learn-store.js';

function ringSvg(pct) {
  const r = 30;
  const c = 2 * Math.PI * r;
  const off = c * (1 - pct / 100);
  return `<div class="v4-ring-wrap" aria-hidden="true">
    <svg viewBox="0 0 72 72">
      <circle cx="36" cy="36" r="${r}" fill="none" stroke="#E6ECF5" stroke-width="7"/>
      <circle cx="36" cy="36" r="${r}" fill="none" stroke="var(--c-brand)" stroke-width="7" stroke-linecap="round" stroke-dasharray="${c.toFixed(1)}" stroke-dashoffset="${off.toFixed(1)}"/>
    </svg>
    <span class="v4-ring-val num">${pct}%</span>
  </div>`;
}

export function render(ctx) {
  applyLearning();
  const isGrad = ctx?.query?.get('grad') === '1';
  const stProg = loadProgress();
  const curSeason = getSeason(stProg.lastSeason || 1);
  const curEp = curSeason.episodes.find((e) => !isEpisodeDone(stProg, curSeason.n, e.n)) || curSeason.episodes[0];

  const heroCard = isGrad
    ? `<section class="v4-surface v4-t1-hero" aria-label="실전 단계 열림" data-stagger>
        <div class="v4-wash v4-t1-hero__top" data-type="talk">
          <div>
            <div class="v4-t1-hero__meta">
              <span class="v4-kicker" data-type="talk">기초 단계 완료 · 실전 열림</span>
              <span class="t-meta">무한 조합</span>
            </div>
            <h2 class="v4-h1">실전 단계가 열렸어요</h2>
          </div>
          <div class="v4-t1-hero__art">${doka({ pose: 'cheer', size: 96, label: '축하하는 도카' })}</div>
        </div>
        <div class="v4-t1-hero__body">
          <div class="v4-t1-waves" aria-label="실전 소음 조합 파형">
            ${wavePair({ syll: '소', kind: 'so', onset: 0.43, tone: 'a', delay: 0 })}
          </div>
          <div class="v4-open-pills">
            <div class="v4-open-pill"><span class="v4-open-pill__k">오늘의 실전 조합</span><span class="v4-open-pill__v">카페 소음 · 1.25배속</span></div>
            <div class="v4-open-pill"><span class="v4-open-pill__k">유지 복습</span><span class="v4-open-pill__v">헷갈린 3짝 자동 혼합</span></div>
          </div>
          <div class="v4-t1-hero__foot">
            ${button({ label: '실전 연습 5분 시작', variant: 'primary', icon: 'play-fill', href: '#/practice/listen?speed=1.25' })}
            <a class="btn btn-secondary" href="#/practice/review">유지 복습만 가볍게</a>
          </div>
        </div>
      </section>`
    : `<section class="v4-surface v4-t1-hero" aria-label="오늘의 연습" data-stagger>
        <div class="v4-wash v4-t1-hero__top" data-type="listen">
          <div>
            <div class="v4-t1-hero__meta">
              <span class="v4-kicker">오늘의 연습</span>
              <span class="t-meta num">${esc(TODAY.meta)}</span>
            </div>
            <h2 class="v4-h1">${esc(TODAY.title)}</h2>
          </div>
          <div class="v4-t1-hero__art">${visIllust('intro-feat-listen', { decorative: true })}</div>
        </div>
        <div class="v4-t1-hero__body">
          <div class="v4-t1-waves" aria-label="소와 조의 첫소리 파형 비교">
            ${wavePair({ syll: TODAY.pair[0], kind: 'so', onset: 0.43, tone: 'a', delay: 0 })}
            ${wavePair({ syll: TODAY.pair[1], kind: 'jo', onset: 0.30, tone: 'b', delay: 80 })}
          </div>
          <div class="v4-t1-hero__foot">
            <p class="v4-t1-note">${esc(OPEN_METRICS.adaptiveNote)}${TODAY.review.pairs.length ? ` · 복습 ${Math.min(2, TODAY.review.pairs.length)}짝 포함` : ''}</p>
            <div class="v4-t1-hero__btns">
              ${button({ label: TODAY.go, variant: 'primary', icon: 'play-fill', href: '#/practice/listen' })}
              ${button({ label: '비교 듣기', variant: 'secondary', icon: 'speaker', id: 'btn-t1-compare' })}
            </div>
          </div>
        </div>
      </section>`;

  const openMetricsCard = `<section class="v4-surface v4-open-card" aria-label="열린 목표" data-stagger>
    <div class="v4-open-head">
      <h2 class="t-section">소리 지도 선명도</h2>
      <a class="btn btn-head-link" href="#/records"><span>기록</span>${icon('caret-right', { size: 'xs' })}</a>
    </div>
    <div class="v4-open-hero">
      <div>
        <div class="num"><span class="v4-big-num">${isGrad ? 86 : OPEN_METRICS.clarity}</span><span class="v4-big-unit">%</span></div>
        <span class="v4-inline-chip num" style="margin-top:8px">다음 목표 ${isGrad ? 95 : OPEN_METRICS.clarityNext}%</span>
      </div>
      ${ringSvg(isGrad ? 86 : OPEN_METRICS.clarity)}
    </div>
    <div class="v4-open-pills">
      <div class="v4-open-pill"><span class="v4-open-pill__k">실전 등급</span><span class="v4-open-pill__v">${isGrad ? '실전 2단계' : esc(OPEN_METRICS.realTier)}</span></div>
      <div class="v4-open-pill"><span class="v4-open-pill__k">이번 달 목표</span><span class="v4-open-pill__v num">${OPEN_METRICS.monthDays} / ${OPEN_METRICS.monthGoal}일</span></div>
    </div>
    ${weekStrip(USER.week)}
  </section>`;

  // 통합 1탭 바로가기 색 면 타일 (작은 회색 설명 줄 제거 · 한 줄 이름 + 작은 칩 1개)
  const hubList = `<section class="v4-t1-hub-tiles" aria-label="오늘 이어할 콘텐츠" data-stagger>
    <a class="v4-t1-hub-tile" data-kind="theme" href="${esc(WEEKLY_THEME.href)}" data-ripple>
      <span class="v4-t1-hub-tile__left">
        <span class="v4-t1-hub-tile__ico" aria-hidden="true">${icon('hospital', { size: 'sm', fill: true })}</span>
        <span class="v4-t1-hub-tile__title">${esc(WEEKLY_THEME.title)}</span>
      </span>
      <span class="v4-t1-hub-tile__right">
        <span class="v4-t1-hub-tile__chip">이번 주 테마</span>
        ${icon('caret-right', { size: 'xs' })}
      </span>
    </a>
    <a class="v4-t1-hub-tile" data-kind="story" href="#/story/intro?s=${curSeason.n}&ep=${curEp.n}" data-ripple>
      <span class="v4-t1-hub-tile__left">
        <span class="v4-t1-hub-tile__ico" aria-hidden="true">${icon('chat', { size: 'sm', fill: true })}</span>
        <span class="v4-t1-hub-tile__title">${esc(curSeason.title)} · ${curEp.n}화</span>
      </span>
      <span class="v4-t1-hub-tile__right">
        <span class="v4-t1-hub-tile__chip">이어 보기</span>
        ${icon('caret-right', { size: 'xs' })}
      </span>
    </a>
  </section>`;

  return `<div class="page">
    ${appHeader({
      title: isGrad ? '실전 연습' : `${USER.name}님, 오늘`,
      mascot: doka({ pose: isGrad ? 'cheer' : 'happy', size: 36 }),
      settings: true,
    })}

    <div class="v4-t1-layout">
      <div class="v4-t1-main">
        ${heroCard}
      </div>
      <div class="v4-t1-side">
        ${openMetricsCard}
        ${hubList}
      </div>
    </div>
  </div>`;
}

export function mount(root) {
  staggerIn(root);
  preload(TODAY.pair);
  const onPair = (wp) => {
    const syll = wp.querySelector('.wave-pair__syll')?.textContent?.trim();
    if (!syll) return;
    haptic('select');
    say(syll);
  };
  root.querySelectorAll('.wave-pair').forEach((wp) => {
    wp.addEventListener('click', () => onPair(wp));
    wp.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onPair(wp); }
    });
  });
  let pairTimer = 0;
  root.querySelector('#btn-t1-compare')?.addEventListener('click', () => {
    clearTimeout(pairTimer);
    haptic('select');
    say(TODAY.pair[0]);
    pairTimer = window.setTimeout(() => say(TODAY.pair[1]), 850);
  });
  return () => { clearTimeout(pairTimer); stopTts(); };
}
