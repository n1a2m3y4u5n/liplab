// T1 · 오늘 — 주인공 1장(오늘의 연습 · 복습 자동 혼합) + 열린 지표 + 통합 1탭 바로가기(이번 주 테마 · 스토리 · 놀이)
// PC와 모바일 동일 구조. 중복 4유형 칩과 5색 백화점화 제거, 다 끝낸 사람(?grad=1) 화면 포함.
import {
  appHeader, button, wavePair, weekStrip, visIllust, doka, esc, icon,
} from '../components.js';
import { USER, TODAY, OPEN_METRICS, WEEKLY_THEME, SERIES_LIST } from '../data.js';
import { staggerIn } from '../motion.js';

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
  const isGrad = ctx?.query?.get('grad') === '1';
  const curSeason = SERIES_LIST[0];
  const curEp = curSeason.episodes.find((e) => e.state === 'now') || curSeason.episodes[0];

  const heroCard = isGrad
    ? `<section class="v4-surface v4-t1-hero" aria-label="실전 단계 열림" data-stagger>
        <div class="v4-wash v4-t1-hero__top" data-type="talk">
          <div>
            <div class="v4-t1-hero__meta">
              <span class="v4-kicker" data-type="talk">기초 단원 완료 · 실전 열림</span>
              <span class="t-meta">무한 조합</span>
            </div>
            <h2 class="v4-h1">실전 단계가 열렸어요</h2>
            <p class="v4-t1-hero__sub">카페 소음 · 빠른 말 · 새 목소리를 조합해 계속 이어가요</p>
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
            <span class="v4-review-mix">${icon('check-circle', { size: 'xs', fill: true })}<span>복습(공·콩 외 2짝)이 자연스럽게 섞여 나와요</span></span>
            ${button({ label: TODAY.go, variant: 'primary', icon: 'play-fill', href: '#/practice/listen' })}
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
        <p class="t-meta" style="margin-top:4px">다음 목표 <strong class="num" style="color:var(--c-ink)">${isGrad ? 95 : OPEN_METRICS.clarityNext}%</strong></p>
      </div>
      ${ringSvg(isGrad ? 86 : OPEN_METRICS.clarity)}
    </div>
    <div class="v4-open-pills">
      <div class="v4-open-pill"><span class="v4-open-pill__k">실전 등급</span><span class="v4-open-pill__v">${isGrad ? '실전 2단계' : esc(OPEN_METRICS.realTier)}</span></div>
      <div class="v4-open-pill"><span class="v4-open-pill__k">이번 달 목표</span><span class="v4-open-pill__v num">${OPEN_METRICS.monthDays} / ${OPEN_METRICS.monthGoal}일</span></div>
    </div>
    ${weekStrip(USER.week)}
  </section>`;

  // 통합 1탭 바로가기 카드 (Toss식 깔끔한 순백 리스트: 이번 주 테마 · 스토리 이어 보기 · 놀이)
  const hubList = `<section class="v4-t1-hub-list" aria-label="오늘 이어할 콘텐츠" data-stagger>
    <a class="v4-t1-hub-row" href="${esc(WEEKLY_THEME.href)}" data-ripple>
      <span class="v4-t1-hub-row__left">
        <span class="v4-t1-hub-row__ico" data-kind="theme" aria-hidden="true">${icon('hospital', { size: 'sm', fill: true })}</span>
        <span>
          <span class="v4-t1-hub-row__title">${esc(WEEKLY_THEME.title)}</span>
          <span class="v4-t1-hub-row__sub">이번 주 테마 · ${esc(WEEKLY_THEME.meta)}</span>
        </span>
      </span>
      ${icon('caret-right', { size: 'sm' })}
    </a>
    <a class="v4-t1-hub-row" href="#/story/play?ep=${curEp.n}" data-ripple>
      <span class="v4-t1-hub-row__left">
        <span class="v4-t1-hub-row__ico" data-kind="story" aria-hidden="true">${icon('chat', { size: 'sm', fill: true })}</span>
        <span>
          <span class="v4-t1-hub-row__title">스토리 이어 보기 · ${curEp.n}화</span>
          <span class="v4-t1-hub-row__sub">${esc(curSeason.title)} · ${esc(curEp.title)}</span>
        </span>
      </span>
      <span class="v4-t1-hub-row__tag">이어 보기</span>
    </a>
    <a class="v4-t1-hub-row" href="#/play" data-ripple>
      <span class="v4-t1-hub-row__left">
        <span class="v4-t1-hub-row__ico" data-kind="play" aria-hidden="true">${icon('heart', { size: 'sm', fill: true })}</span>
        <span>
          <span class="v4-t1-hub-row__title">놀이 · 독화 랭킹전</span>
          <span class="v4-t1-hub-row__sub">60초 입모양 퀴즈 · 카페 알바 · 도카 꾸미기</span>
        </span>
      </span>
      ${icon('caret-right', { size: 'sm' })}
    </a>
  </section>`;

  return `<div class="page">
    ${appHeader({
      title: isGrad ? `${USER.name}님, 실전 연습` : USER.greeting,
      mascot: doka({ pose: isGrad ? 'cheer' : 'happy', size: 36 }),
      settings: true,
    })}

    <div class="v4-adaptive-pill" role="status" data-stagger>
      ${icon('check-circle', { size: 'xs', fill: true })}
      <span>${isGrad ? '기초 단원을 끝내 실전 단계와 새 화가 계속 열려요' : esc(OPEN_METRICS.adaptiveNote)}</span>
    </div>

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
}
