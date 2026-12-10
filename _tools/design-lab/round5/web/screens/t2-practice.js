// T2 · 연습 허브 — 끝이 없는 구조(유한 4/6 완료 막대 제거, 마지막 단원 뒤 '실전 무한 단계' 이어짐)
// + 이어지는 이야기 시리즈 · 스토리 · 놀이 · 콘텐츠 둘러보기 통합
import {
  appHeader, card, button, waveform, visIllust, icon, enhance, esc,
} from '../components.js';
import { LISTEN_STEPS, LIP_LESSONS, SPEAK_UNITS, SERIES_LIST } from '../data.js';
import { staggerIn, haptic } from '../motion.js';
import { ensurePracticeCSS, startWithWaterLoading, SITUATION_SCENES } from './practice-extra.js';

const TYPE_META = {
  listen: {
    label: '듣기',
    kicker: '듣기 맞춤 추천',
    recTitle: '3단계 자음 · ㅅ과 ㅈ',
    openGoal: '선명도 35% → 다음 목표 45%',
    ctaLabel: 'ㅅ·ㅈ 첫소리 이어하기',
    ctaHref: '#/practice/listen',
    listTitle: '듣기 흐름 · 실전까지 이어져요',
    illust: 'intro-feat-listen',
    showWave: true,
    steps: LISTEN_STEPS.map((s) => ({
      title: `${s.n}단계 ${s.title}`,
      state: s.state,
      tag: s.state === 'done' ? '익숙함' : s.state === 'now' ? '지금 추천' : '언제든 열기',
      href: `#/practice/listen/units?unit=L${s.n === 1 ? 0 : s.n === 2 ? 2 : s.n === 3 ? 3 : s.n === 4 ? 4 : s.n === 5 ? 5 : 6}`,
    })),
    endless: { title: '실전 단계 · 소음 × 빠르기 × 여러 목소리', tag: '무한 조합', href: '#/explore?tab=real' },
  },
  lips: {
    label: '독화',
    kicker: '독화 맞춤 추천',
    recTitle: '2단계 둥근 입술 · ㅗ·ㅜ·ㅠ',
    openGoal: '실시간 3D 얼굴 · 다음 목표 펴진 입술',
    ctaLabel: '둥근 입술 독화 시작',
    ctaHref: '#/practice/lipread',
    listTitle: '독화 흐름 · 랭킹전까지 이어져요',
    illust: 'intro-feat-lipread',
    showWave: false,
    steps: LIP_LESSONS.map((l) => ({
      title: `${l.n}단계 ${l.title} (${l.jamo.join('·')})`,
      state: l.n === 1 ? 'done' : l.n === 2 ? 'now' : 'next',
      tag: l.n === 1 ? '익숙함' : l.n === 2 ? '지금 추천' : '열기',
      href: `#/practice/lipread?lesson=${encodeURIComponent(l.id)}`,
    })),
    endless: { title: '실전 독화 · 소리 꺼짐 60초 랭킹전', tag: '주간 시즌', href: '#/rank' },
  },
  speak: {
    label: '말하기',
    kicker: '말하기 맞춤 추천',
    recTitle: '인사와 부탁 6문장',
    openGoal: '높낮이 안정도 상승 중 · 다음 목표 병원 문장',
    ctaLabel: '문장 말하기 시작',
    ctaHref: '#/practice/speak',
    listTitle: '말하기 흐름 · 놀이까지 이어져요',
    illust: 'intro-feat-speak',
    showWave: false,
    steps: SPEAK_UNITS.map((u) => ({
      title: `${u.n}단계 ${u.title}`,
      state: u.n <= 2 ? 'done' : u.n === 5 ? 'now' : 'next',
      tag: u.n <= 2 ? '익숙함' : u.n === 5 ? '지금 추천' : '열기',
      href: `#/practice/speak?unit=${encodeURIComponent(u.id)}`,
    })),
    endless: { title: '실전 말하기 · 목소리 공 띄우기', tag: '높낮이 놀이', href: '#/play/ball' },
  },
  talk: {
    label: '상황 대화',
    kicker: '상황 대화 추천',
    recTitle: '병원 접수부터 수납까지',
    openGoal: '22개 생활 영역 + 내 상황 직접 만들기',
    ctaLabel: '병원 대화 바로 시작',
    ctaHref: '#/practice/situation?place=hospital',
    listTitle: '생활 상황 · 끝없이 확장돼요',
    illust: 'intro-life-hospital',
    showWave: false,
    steps: SITUATION_SCENES.map((sc, i) => ({
      title: `${sc.title} · ${sc.span}`,
      state: i === 0 ? 'now' : i === 1 ? 'done' : 'next',
      tag: i === 0 ? '지금 추천' : i === 1 ? '익숙함' : '열기',
      href: `#/practice/situation?place=${encodeURIComponent(sc.id)}`,
    })),
    endless: { title: '내 상황 맞춤 대화 만들기', tag: '무제한 생성', href: '#/practice/my-situation' },
  },
};

const TYPE_OPTIONS = [
  { value: 'listen', label: '듣기', icon: 'ear' },
  { value: 'lips', label: '독화', icon: 'lips' },
  { value: 'speak', label: '말하기', icon: 'mic' },
  { value: 'talk', label: '상황 대화', icon: 'chat' },
];

function renderContent(typeKey, isGrad) {
  const m = TYPE_META[typeKey] ?? TYPE_META.listen;
  const curSeason = SERIES_LIST[0];

  const heroTitle = isGrad ? '실전 단계 · 소음 × 빠르기' : m.recTitle;
  const heroGoal = isGrad ? '기초 단원 완료 · 매주 새 조합과 시리즈가 열려요' : m.openGoal;
  const heroCta = isGrad ? '실전 조합 시작' : m.ctaLabel;
  const heroHref = isGrad ? '#/explore?tab=real' : m.ctaHref;

  const recCard = `<section class="v4-surface" aria-label="맞춤 추천" data-stagger>
    <div class="v4-wash v4-t1-hero__top" data-type="${typeKey}">
      <div>
        <span class="v4-kicker" data-type="${typeKey}">${esc(isGrad ? '실전 단계 열림' : m.kicker)}</span>
        <h2 class="v4-h1" style="margin-top:10px">${esc(heroTitle)}</h2>
        <p class="v4-t1-hero__sub">${esc(heroGoal)}</p>
      </div>
      <div class="v4-t1-hero__art">${visIllust(m.illust, { decorative: true })}</div>
    </div>
    <div class="v4-t1-hero__body">
      ${m.showWave ? `<div class="only-pc">${waveform({ kind: 'so', onset: 0.43, mode: 'onset', height: 52, width: 320, label: 'ㅅ·ㅈ 첫소리 파형' })}</div>` : ''}
      ${button({ label: heroCta, variant: 'primary', icon: 'play-fill', id: 'btn-t2-start', attrs: { 'data-start-href': heroHref } })}
    </div>
  </section>`;

  const stepRows = m.steps.map((st) => {
    const cls = isGrad ? 'is-done' : (st.state === 'now' ? 'is-current' : st.state === 'done' ? 'is-done' : '');
    return `<a class="prac-step-row ${cls}" href="${esc(st.href)}" data-ripple>
      <span class="prac-step-row__title">${esc(st.title)}</span>
      <span class="prac-step-row__right">
        <span class="prac-step-row__act">${esc(isGrad ? '유지 복습' : st.tag)}</span>
        ${icon('caret-right', { size: 'sm', cls: 'prac-step-row__chev' })}
      </span>
    </a>`;
  }).join('');

  const endlessRow = `<a class="prac-step-row is-endless" href="${esc(m.endless.href)}" data-ripple>
    <span class="prac-step-row__title" style="color:var(--c-brand-ink);font-weight:800">∞ ${esc(m.endless.title)}</span>
    <span class="prac-step-row__right">
      <span class="prac-step-row__act" style="color:var(--c-brand-ink);font-weight:800">${esc(m.endless.tag)}</span>
      ${icon('caret-right', { size: 'sm', cls: 'prac-step-row__chev' })}
    </span>
  </a>`;

  const lanes = `<div class="v4-hub-lanes" data-stagger>
    <a class="v4-lane-card" href="#/story" data-ripple>
      <div><p class="v4-lane-card__title">스토리 모드</p><p class="v4-lane-card__meta">${esc(curSeason.title)} ${curSeason.epNow}화</p></div>
      ${icon('caret-right', { size: 'sm' })}
    </a>
    <a class="v4-lane-card" href="#/play" data-ripple>
      <div><p class="v4-lane-card__title">놀이 · 랭킹전</p><p class="v4-lane-card__meta">4종 놀이 + 독화 리그</p></div>
      ${icon('caret-right', { size: 'sm' })}
    </a>
    <a class="v4-lane-card" href="#/explore" data-ripple>
      <div><p class="v4-lane-card__title">콘텐츠 둘러보기</p><p class="v4-lane-card__meta">22개 영역 · 시리즈</p></div>
      ${icon('caret-right', { size: 'sm' })}
    </a>
  </div>`;

  return `
    <div class="t2-grid">
      <div class="t2-col-left">
        <div class="t2-rec-wrap">${recCard}</div>
        <div class="t2-lanes-wrap">${lanes}</div>
      </div>
      <div class="t2-col-right" data-stagger>
        ${card({
          title: m.listTitle,
          titleSize: 'md',
          meta: '<a class="btn btn-head-link" href="#/practice/lipread/compare"><span>입모양 비교</span>' + icon('caret-right', { size: 'xs' }) + '</a>',
          body: `<div class="prac-row-list">${stepRows}${endlessRow}</div>`,
          label: m.listTitle,
        })}
      </div>
    </div>
  `;
}

export function render(ctx) {
  ensurePracticeCSS();
  const initial = TYPE_META[ctx.query.get('type')] ? ctx.query.get('type') : 'listen';
  const isGrad = ctx.query.get('grad') === '1';

  const typeTiles = TYPE_OPTIONS.map((opt) => {
    const on = opt.value === initial;
    return `
      <button type="button" class="hub-type-tile" data-type="${opt.value}" aria-pressed="${on}" data-ripple>
        <span class="hub-type-tile__inner">
          <span class="hub-type-tile__icon" aria-hidden="true">
            <span class="ico-line">${icon(opt.icon, { size: 'md' })}</span>
            <span class="ico-fill">${icon(opt.icon, { size: 'md', fill: true })}</span>
          </span>
          <span class="hub-type-tile__name">${esc(opt.label)}</span>
        </span>
      </button>
    `;
  }).join('');

  return `<div class="page">
    ${appHeader({ title: '연습', settings: true })}
    <div class="hub-types" role="group" aria-label="연습 유형 선택" id="t2-types" data-stagger>${typeTiles}</div>
    <div id="t2-slot">${renderContent(initial, isGrad)}</div>
  </div>`;
}

export function mount(root, ctx) {
  let cleanSlot = null;
  const isGrad = ctx.query.get('grad') === '1';
  const typesWrap = root.querySelector('#t2-types');
  const typeBtns = [...(typesWrap?.querySelectorAll('.hub-type-tile') || [])];
  const slot = root.querySelector('#t2-slot');

  const bindStart = () => {
    const startBtn = root.querySelector('#btn-t2-start');
    startBtn?.addEventListener('click', () => {
      const to = startBtn.dataset.startHref || '#/practice/listen';
      startWithWaterLoading(ctx, to);
    });
  };

  const selectType = (val) => {
    if (!TYPE_META[val]) return;
    haptic('select');
    typeBtns.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.type === val)));
    if (cleanSlot) { cleanSlot(); cleanSlot = null; }
    slot.innerHTML = renderContent(val, isGrad);
    cleanSlot = enhance(slot);
    bindStart();
    staggerIn(slot);
  };

  const onTypeClick = (e) => {
    const btn = e.target.closest('.hub-type-tile');
    if (btn) selectType(btn.dataset.type);
  };

  typesWrap?.addEventListener('click', onTypeClick);
  bindStart();
  staggerIn(root);
  return () => {
    typesWrap?.removeEventListener('click', onTypeClick);
    if (cleanSlot) cleanSlot();
  };
}
