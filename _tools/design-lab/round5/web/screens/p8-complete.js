// P8 · 연습 완료 (새로 익숙해진 소리, 구체 칭찬, 5단계 힘듦 평정, 내일 복습 예약 + 첫 완료 알림 시트)
// - 도카 축하 일러스트(app-complete.svg) 사용 (사장님 결정 0025 + MANIFEST.md)
// - 첫 연습 완료 뒤 '매일 같은 시간에 알려 드릴까요?' 한 번 묻는 시트(거절 쉬움, 기본 꺼짐)

import {
  card, button, metric, progress, notice, listRow, list, openSheet, toast, doka, icon, esc,
} from '../components.js';
import { NOTICE, USER, TODAY } from '../data.js';
import { finishSession, setEffort } from '../learn-store.js';
import { haptic, staggerIn } from '../motion.js';
import { illust } from './dc2-illust.js';
import { ensurePracticeCSS, EFFORT_LEVELS } from './practice-extra.js';
import { NOTIFY_TIMES, getNotifyTime, setNotifyTime } from './dc1-extra.js';
import authClient from '../auth-client.js';

const FROM_COPY = {
  listen: {
    praise: 'ㅅ과 ㅈ 첫소리 차이를 12문제 중 10문제 맞혔어요.',
    score: '10/12',
    familiar: 'ㅅ · ㅈ',
    minutes: 5,
  },
  lipread: {
    praise: '둥근 입술(ㅗ·ㅜ·ㅠ) 입모양을 8문제 중 7문제 맞혔어요.',
    score: '7/8',
    familiar: 'ㅗ · ㅜ · ㅠ',
    minutes: 4,
  },
  speak: {
    praise: '인사와 부탁 6문장을 끝까지 또박또박 따라 말했어요.',
    score: '6/6',
    familiar: '높낮이 · 크기',
    minutes: 6,
  },
  situation: {
    praise: '병원에서 자주 듣는 말과 구체적 되묻기를 모두 마쳤어요.',
    score: '3/3',
    familiar: '병원 되묻기',
    minutes: 5,
  },
  review: {
    praise: '헷갈렸던 3짝(공·콩, ㅍ·ㅂ, ㅅ·ㅆ)을 다시 듣고 구별했어요.',
    score: '6/6',
    familiar: '공·콩 · ㅍ·ㅂ',
    minutes: 3,
  },
};

export function render(ctx) {
  ensurePracticeCSS();
  const from = ctx.query.get('from');
  const KIND = { listen: 'listen', lipread: 'lips', speak: 'speak', situation: 'talk', review: 'review' };
  const sum = finishSession(KIND[from] || 'listen');
  const base = FROM_COPY[from] ?? FROM_COPY.listen;
  let copy = base;
  if (sum) {
    const met = sum.met.length ? ` 오늘 만난 소리는 ${sum.met.join(' · ')}예요.` : '';
    let praise;
    if (sum.kind === 'speak') praise = `${sum.count}문장을 끝까지 따라 말했어요.${met}`;
    else if (sum.ok === sum.count) praise = `${sum.count}문제를 모두 맞혔어요.${met}`;
    else praise = `${sum.count}문제 중 ${sum.ok}문제를 맞혔어요. 틀린 말은 ‘어려웠던 말’에 담아 뒀어요.${met}`;
    copy = {
      praise,
      score: sum.kind === 'speak' ? `${sum.count}문장` : `${sum.ok}/${sum.count}`,
      familiar: sum.newlyFamiliar.length ? sum.newlyFamiliar.join(' · ') : (sum.met.length ? `${sum.met.slice(0, 3).join(' · ')} 연습 중` : '다음에 만나요'),
      minutes: sum.minutes,
    };
  }
  const wd = Math.min(USER.weekDays, USER.goalDays);
  const goalMet = USER.weekDays >= USER.goalDays;
  const goalLine = goalMet ? `이번 주 ${USER.goalDays}일 목표 달성` : `이번 주 ${USER.weekDays}일째 · 목표까지 ${USER.goalDays - USER.weekDays}일`;
  const reviewPairs = TODAY.review.pairs;
  const reviewValue = reviewPairs.length ? `${reviewPairs[0][0]}${reviewPairs.length > 1 ? ` 외 ${reviewPairs.length - 1}짝` : ''}` : '없음';

  const heroBody = `
    <div class="p8-hero">
      <div class="p8-hero-stage">
        <p class="p8-goal-line">${esc(goalLine)}</p>
        ${illust('app-complete')}
      </div>
      <h1 class="p8-title">오늘 연습을 마쳤어요</h1>
      <p class="p8-praise">${esc(copy.praise)}${goalMet ? ` 이번 주 ${USER.goalDays}일 목표를 채웠어요.` : ''}</p>
      <div class="p8-metrics" aria-label="오늘 연습 결과">
        <div class="p8-metric-cell">
          <span class="p8-metric-label">오늘 결과</span>
          <strong class="metric__num num">${esc(copy.score)}</strong>
        </div>
        <div class="p8-metric-cell">
          <span class="p8-metric-label">연습 시간</span>
          ${metric({ num: copy.minutes, unit: '분', count: true })}
        </div>
        <div class="p8-metric-cell">
          <span class="p8-metric-label">이번 주 목표</span>
          ${metric({ num: wd, unit: `/ ${USER.goalDays}일`, count: true })}
        </div>
      </div>
    </div>
  `;

  const effortBtns = EFFORT_LEVELS.map((lv) => `
    <button type="button" class="p8-effort-btn" data-effort="${lv.value}" aria-pressed="${lv.value === 2}">
      <span class="p8-effort-num num">${lv.value}</span>
      <span class="p8-effort-lbl">${esc(lv.label)}</span>
    </button>
  `).join('');

  const effortCard = card({
    title: '오늘 연습은 어땠나요?',
    titleSize: 'md',
    meta: '다음 난이도에 반영',
    body: `
      <div class="p8-effort-grid" role="group" aria-label="힘듦 정도 5단계">${effortBtns}</div>
    `,
    label: '힘듦 평정',
  });

  const snap = authClient.getCachedSession();
  const summaryRows = [
    listRow({ title: '새로 익숙해진 소리', icon: 'check-circle', value: copy.familiar }),
    listRow({ title: '내일 복습 예약', icon: 'calendar', value: reviewValue, href: '#/practice/review' }),
  ];
  if (!snap.authenticated) {
    summaryRows.push(listRow({ title: '연습 기록 백업하기', icon: 'lock', value: '로그인', href: '#/auth?next=/today' }));
  }
  const summaryList = list(summaryRows, { label: '연습 요약과 다음 예약' });

  const goalCard = card({
    title: goalMet ? '이번 주 연습 목표를 다 채웠어요' : `이번 주 ${wd}일 연습했어요`,
    titleSize: 'md',
    meta: `<span class="num">${wd} / ${USER.goalDays}일</span>`,
    body: `<div style="margin-top:10px;display:flex;flex-direction:column;gap:10px">
      ${progress({ value: wd, max: USER.goalDays, size: 'md', label: '이번 주 목표 진행' })}
      <div style="display:flex;align-items:center;gap:12px">
        ${doka({ pose: 'cheer', size: 52, label: '' })}
        <p class="t-body"><strong>내일도 5분만 이어가면</strong> 헷갈린 소리가 훨씬 또렷해져요.</p>
      </div>
    </div>`,
    label: '이번 주 목표 달성 안내',
  });

  return `<div class="page p8-page">
    <div class="p8-grid">
      <div data-stagger>
        ${card({ body: heroBody, cls: 'vis-stacked', label: '연습 완료 축하' })}
      </div>

      <div class="prac-stack">
        <div data-stagger>${effortCard}</div>
        <div data-stagger>${goalCard}</div>
        <div data-stagger>${summaryList}</div>
        <div class="p8-actions" data-stagger>
          ${button({ label: '오늘 화면으로 돌아가기', variant: 'primary', id: 'btn-p8-home', attrs: { 'data-nav-back': '1' } })}
          ${button({ label: '헷갈린 짝 바로 복습', variant: 'secondary', block: true, href: '#/practice/review' })}
        </div>
      </div>
    </div>
  </div>`;
}

export function mount(root, ctx) {
  try { localStorage.setItem('liplab.week.done', '1'); } catch { /* ignore */ }
  let chosenEffort = 2;
  let pickedTime = getNotifyTime() || '오후 2시';
  let leftScreen = false;

  const effortBtns = [...root.querySelectorAll('.p8-effort-btn')];
  effortBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      chosenEffort = Number(btn.dataset.effort);
      setEffort(chosenEffort);
      haptic('select');
      effortBtns.forEach((b) => b.setAttribute('aria-pressed', String(b === btn)));
      const lv = EFFORT_LEVELS.find((x) => x.value === chosenEffort);
      if (lv) toast(`‘${lv.label}’으로 기록했어요`, { duration: 1600 });
    });
  });

  const openNotifySheet = (afterGoHome = false) => {
    const body = `
      <div class="p8-notify-head">
        ${doka({ pose: 'happy', size: 56, label: '' })}
        <p class="t-body">짧게 매일 이어 가실 수 있도록, 원하시는 시간에만 한 번 알려 드려요. 기본은 꺼져 있고 설정에서 언제든 끌 수 있어요.</p>
      </div>
      <div class="p8-notify-times" role="group" aria-label="알림 시간 고르기">
        ${NOTIFY_TIMES.map((t) => `<button type="button" class="p8-time-btn" data-ntime="${esc(t)}" aria-pressed="${t === pickedTime}">${esc(t)}</button>`).join('')}
      </div>
    `;
    let handled = false;
    openSheet({
      title: '매일 같은 시간에 알려 드릴까요?',
      body,
      onClose() {
        if (handled || leftScreen || !location.hash.startsWith('#/practice/complete')) return;
        handled = true;
        try { localStorage.setItem('liplab.notify.asked', '1'); } catch { /* ignore */ }
        if (afterGoHome) ctx.go('#/today');
      },
      actions: [
        {
          label: '괜찮아요, 나중에',
          variant: 'secondary',
          onClick() {
            handled = true;
            try { localStorage.setItem('liplab.notify.asked', '1'); } catch { /* ignore */ }
            if (afterGoHome) ctx.go('#/today');
          },
        },
        {
          label: '알림 켜기',
          variant: 'primary',
          onClick() {
            handled = true;
            try { localStorage.setItem('liplab.notify.asked', '1'); } catch { /* ignore */ }
            setNotifyTime(pickedTime);
            haptic('ok');
            toast(`매일 ${pickedTime} 알림을 켰어요`, { icon: 'bell' });
            if (afterGoHome) ctx.go('#/today');
          },
        },
      ],
    });

    document.querySelectorAll('.p8-time-btn').forEach((b) => {
      b.addEventListener('click', () => {
        pickedTime = b.dataset.ntime;
        haptic('select');
        document.querySelectorAll('.p8-time-btn').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      });
    });
  };

  root.querySelector('#btn-p8-home')?.addEventListener('click', () => {
    const qs = new URLSearchParams(location.search);
    const clean = qs.get('clean') === '1';
    let asked = false;
    try { asked = localStorage.getItem('liplab.notify.asked') === '1'; } catch { /* ignore */ }
    if (!clean && !asked && !getNotifyTime()) {
      openNotifySheet(true);
    } else {
      ctx.go('#/today');
    }
  });

  if (ctx.query.get('sheet') === 'notify') {
    openNotifySheet(false);
  }

  staggerIn(root);
  return () => { leftScreen = true; };
}
