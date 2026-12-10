// T1 · 오늘 (완성 본보기 — 4바퀴 BC1·BC2·BC3 today / today-pc 그대로)
import {
  appHeader, card, button, chipButton, listRow, typeTile, progress, heroStage,
  weekStrip, wavePair, metric, notice, doka, esc, icon,
} from '../components.js';
import { USER, TODAY, QUICK_CARDS, LIP_LESSONS, NOTICE } from '../data.js';
import { staggerIn } from '../motion.js';
import { get } from './dc1-extra.js';

const DEFAULT_HW = [
  { id: 'a', title: '듣기 · ㅅ과 ㅈ', focus: TODAY.title, per: 3, done: 2, until: '이번 주 일요일' },
  { id: 'b', title: `독화 · ${LIP_LESSONS[1].title}`, focus: LIP_LESSONS[1].jamo.join(' · '), per: 2, done: 0, until: '이번 주 일요일' },
];

export function render(ctx) {
  const hwOn = get('hwOn', false) || ctx?.query?.get('hw') === '1';
  const hwItems = (get('hwItems', DEFAULT_HW) || DEFAULT_HW).filter((h) => !h.hidden && !h.declined);
  const showHw = hwOn && hwItems.length > 0;
  let goalDone = ctx?.query?.get('goal') === '1';
  try { if (localStorage.getItem('liplab.week.done') === '1') goalDone = true; } catch { /* ignore */ }
  const weekDays = goalDone ? USER.goalDays : USER.weekDays;
  const weekData = goalDone
    ? USER.week.map((d) => (d.state === 'today' ? { ...d, state: 'done' } : d))
    : USER.week;
  const goalCheer = goalDone
    ? `<p class="today-goal-note only-pc" role="status">이번 주 ${USER.goalDays}일 목표를 달성했어요!</p>`
    : '';
  const heroBody = `
    ${heroStage({
      type: 'brand',
      illust: 'intro-feat-listen',
      kicker: '오늘의 맞춤 추천',
      title: TODAY.title,
      meta: TODAY.meta,
      compact: true,
    })}
    <div class="today-waves" aria-label="소와 조의 첫소리 차이를 강조한 연속 파형 (누르면 재생 표시)">
      ${wavePair({ syll: TODAY.pair[0], kind: 'so', onset: 0.43, tone: 'a', delay: 0 })}
      ${wavePair({ syll: TODAY.pair[1], kind: 'jo', onset: 0.30, tone: 'b', delay: 90 })}
    </div>
    ${button({ label: TODAY.go, variant: 'primary', icon: 'play-fill', href: '#/practice/listen' })}
  `;

  const typesGrid = `<div class="type-grid">${TODAY.types.map((t) => typeTile({
    name: t.name, icon: t.icon, step: t.step, href: t.to,
  })).join('')}</div>`;

  const pcReviewRows = TODAY.review.pairs.slice(0, 2).map(([pair, kind]) => `
    <div class="today-pc-row">
      <span class="today-pc-row__text">${esc(pair)} (${esc(kind)})</span>
      ${chipButton({ label: '복습', href: '#/practice/review', tone: 'warm' })}
    </div>`).join('');

  const pcCardRows = QUICK_CARDS.slice(0, 3).map((text) => `
    <div class="today-pc-row">
      <span class="today-pc-row__text">${esc(text)}</span>
      ${chipButton({ label: '크게 보기', href: `#/cards/show?text=${encodeURIComponent(text)}` })}
    </div>`).join('');

  const pcHwRows = showHw ? hwItems.map((h) => `
    <div class="today-pc-row">
      <span class="today-pc-row__text">${esc(h.title)} <span class="t-meta num">(${h.done}/${h.per}번)</span></span>
      ${chipButton({ label: '하기', href: h.id === 'a' ? '#/practice/listen' : '#/practice/lipread', tone: 'warm' })}
    </div>`).join('') : '';

  return `<div class="page">
    ${appHeader({
      title: USER.greeting,
      mascot: doka({ pose: goalDone ? 'cheer' : 'happy', size: 36, label: goalDone ? '이번 주 목표 달성을 축하하는 도카' : '' }),
      settings: true,
    })}

    <div class="today-grid">
      <div class="today-col-main">
        <div data-stagger>
          ${card({
            body: heroBody,
            cls: 'today-hero vis-stacked',
            label: '오늘의 맞춤 추천',
          })}
        </div>

        <section class="today-types-wrap" data-stagger aria-label="다른 연습 고르기">
          <div class="today-types-head">
            <h2 class="t-section">다른 연습 고르기</h2>
            <a class="btn btn-head-link only-pc" href="#/practice"><span>전체 단계</span>${icon('caret-right', { size: 'xs' })}</a>
          </div>
          ${typesGrid}
        </section>
      </div>

      <div class="today-col-side">
        <div data-stagger>
          ${card({
            title: goalDone ? '이번 주 목표 달성' : '이번 주 연습',
            titleSize: 'md',
            meta: `<span class="num">${Math.round((weekDays / USER.goalDays) * 100)}%</span>`,
            body: `
              <div class="today-week-stat">
                ${metric({ num: weekDays, unit: goalDone ? `/ ${USER.goalDays}일 완료` : `/ ${USER.goalDays}일 목표` })}
                <span class="t-meta num">총 ${USER.weekMinutes}분</span>
              </div>
              <div class="today-week-bar">${progress({ value: weekDays, max: USER.goalDays, size: 'md', label: '이번 주 목표 진행률' })}</div>
              ${weekStrip(weekData)}${goalCheer}`,
            cls: 'today-week-card',
            label: '이번 주 연습 현황',
          })}
        </div>

        ${showHw ? `
        <div class="only-mobile" data-stagger>
          ${listRow({
            title: `숙제 · ${hwItems[0].title}`,
            icon: 'school',
            value: `${hwItems[0].done}/${hwItems[0].per}번`,
            solo: true,
            action: chipButton({ label: '하기', href: hwItems[0].id === 'a' ? '#/practice/listen' : '#/practice/lipread', tone: 'warm' }),
          })}
        </div>

        <div class="only-pc" data-stagger>
          ${card({
            title: '선생님 숙제',
            titleSize: 'md',
            meta: `<a class="btn btn-head-link" href="#/settings/homework"><span>전체 보기</span>${icon('caret-right', { size: 'xs' })}</a>`,
            body: `<div class="today-pc-list">${pcHwRows}</div>`,
            label: '선생님 숙제',
          })}
        </div>
        ` : ''}

        <div class="only-mobile" data-stagger>
          ${listRow({
            title: TODAY.review.line,
            solo: true,
            action: chipButton({ label: '복습', href: '#/practice/review', tone: 'warm' }),
          })}
        </div>

        <div data-stagger data-type="talk">
          ${listRow({
            title: '내 상황 맞춤 대화 만들기',
            icon: 'chat',
            value: '베타 무료',
            solo: true,
            cls: 'today-p9-shortcut',
            href: '#/practice/my-situation',
          })}
        </div>

        <div class="only-pc" data-stagger>
          ${card({
            title: '복습 예약',
            titleSize: 'md',
            meta: `<a class="btn btn-head-link" href="#/records"><span>기록 보기</span>${icon('caret-right', { size: 'xs' })}</a>`,
            body: `<div class="today-pc-list">${pcReviewRows}</div>`,
            label: '복습 예약',
          })}
        </div>

        <div class="only-pc" data-stagger>
          ${card({
            title: '대화 카드 바로 열기',
            titleSize: 'md',
            meta: `<a class="btn btn-head-link" href="#/cards"><span>카드 전체</span>${icon('caret-right', { size: 'xs' })}</a>`,
            body: `<div class="today-pc-list">${pcCardRows}</div>`,
            cls: 'vis-stacked',
            label: '대화 카드 바로 열기',
          })}
        </div>
      </div>
    </div>
  </div>`;
}

export function mount(root) {
  staggerIn(root);
}
