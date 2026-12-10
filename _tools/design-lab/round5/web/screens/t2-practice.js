// T2 · 연습 허브 — 끝이 없는 구조(유한 4/6 완료 막대 제거, 마지막 단원 뒤 '실전 무한 단계' 이어짐)
// + 이어지는 이야기 시리즈 · 스토리 · 놀이 · 콘텐츠 둘러보기 통합
import {
  appHeader, card, button, wavePair, visIllust, icon, enhance, esc,
} from '../components.js';
import { LISTEN_STEPS, LIP_LESSONS, SPEAK_UNITS, OPEN_METRICS } from '../data.js';
import { getSeason, loadProgress, isEpisodeDone } from './story-data.js';
import { staggerIn, haptic } from '../motion.js';
import { ensurePracticeCSS, startWithWaterLoading, SITUATION_SCENES } from './practice-extra.js';
import { say, stop as stopTts, preload } from '../tts-play.js';
import { applyLearning, passedCount } from '../learn-store.js';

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
    waves: [
      { syll: '소', kind: 'so', onset: 0.43, tone: 'a' },
      { syll: '조', kind: 'jo', onset: 0.30, tone: 'b' },
    ],
    pills: [
      { k: '이번 구성', v: '12문항 · 약 5분' },
      { k: '복습 포함', v: '헷갈린 짝 자동 혼합' },
    ],
    get steps() { return LISTEN_STEPS.map((s) => ({
      title: `${s.n}단계 ${s.title}`,
      state: s.state,
      tag: s.state === 'done' ? '익숙함' : s.state === 'now' ? '지금 추천' : '언제든 열기',
      href: `#/practice/listen/units?unit=L${s.n === 1 ? 0 : s.n === 2 ? 2 : s.n === 3 ? 3 : s.n === 4 ? 4 : s.n === 5 ? 5 : 6}`,
    })); },
    endless: { title: '실전 단계 · 소음 × 빠르기 × 여러 목소리', tag: '무한 조합', href: '#/practice/listen/units' },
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
    pills: [
      { k: '이번 구성', v: '10문항 · 약 4분' },
      { k: '연습 방식', v: '3D 입모양 · 0.75배속' },
    ],
    previewLines: [
      '‘오이’ · 둥근 입술 → 펴진 입술',
      '‘우유’ · 둥근 입술 두 번 이어 말하기',
      '‘여우’ · 입이 열렸다 오므라들기',
    ],
    get steps() { const lipDone = 1 + passedCount('lips'); return LIP_LESSONS.map((l) => ({
      title: `${l.n}단계 ${l.title} (${l.jamo.join('·')})`,
      state: l.n <= lipDone ? 'done' : l.n === lipDone + 1 ? 'now' : 'next',
      tag: l.n <= lipDone ? '익숙함' : l.n === lipDone + 1 ? '지금 추천' : '열기',
      href: `#/practice/lipread?lesson=${encodeURIComponent(l.id)}`,
    })); },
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
    pills: [
      { k: '이번 구성', v: '6문장 · 약 5분' },
      { k: '피드백', v: '실시간 높낮이·크기' },
    ],
    previewLines: [
      '“잠시만요, 천천히 말씀해 주세요.”',
      '“내일 오전 10시에 다시 올게요.”',
      '“영수증은 같이 주실 수 있나요?”',
    ],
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
    openGoal: '생활 상황 연습 + 내 상황 직접 만들기',
    ctaLabel: '병원 대화 바로 시작',
    ctaHref: '#/practice/situation?place=hospital',
    listTitle: '생활 상황 · 끝없이 확장돼요',
    illust: 'intro-life-hospital',
    pills: [
      { k: '이번 구성', v: '4장면 · 약 6분' },
      { k: '연습 흐름', v: '접수 → 진료 → 수납' },
    ],
    previewLines: [
      '“성함이 어떻게 되세요?”',
      '“2번 진료실로 들어오세요.”',
      '“수납은 1층에서 하세요.”',
    ],
    steps: SITUATION_SCENES.map((sc, i) => ({
      title: sc.title,
      span: sc.span,
      icon: sc.icon,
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
  const stProg = loadProgress();
  const curSeason = getSeason(stProg.lastSeason || 1);
  const curEp = curSeason.episodes.find((e) => !isEpisodeDone(stProg, curSeason.n, e.n)) || curSeason.episodes[0];

  const heroTitle = isGrad ? '실전 단계 · 소음 × 빠르기' : m.recTitle;
  const heroGoal = isGrad ? '기초 단계 완료 · 매주 새 조합과 이야기가 열려요' : (typeKey === 'listen' ? `선명도 ${OPEN_METRICS.clarity}% → 다음 목표 ${OPEN_METRICS.clarityNext}%` : m.openGoal);
  const heroCta = isGrad ? '실전 조합 시작' : m.ctaLabel;
  const heroHref = isGrad ? '#/practice/listen/units' : m.ctaHref;

  const heroPills = isGrad
    ? [
        { k: '실전 조합', v: '소음 × 1.25배속' },
        { k: '유지 복습', v: '헷갈린 3짝 자동 혼합' },
      ]
    : (m.pills || []);

  const previewList = !isGrad && m.previewLines?.length
    ? `<div class="v4-rec-preview t2-rec-extra" aria-label="나올 말 미리 보기">
        <span class="v4-rec-preview__label">나올 말 미리 보기</span>
        <ul class="v4-rec-preview__list">
          ${m.previewLines.map((ln) => `<li>${esc(ln)}</li>`).join('')}
        </ul>
      </div>`
    : '';

  const recCard = `<section class="v4-surface" aria-label="맞춤 추천" data-stagger>
    <div class="v4-wash v4-t1-hero__top" data-type="${typeKey}">
      <div>
        <span class="v4-kicker" data-type="${typeKey}">${esc(isGrad ? '실전 단계 열림' : m.kicker)}</span>
        <h2 class="v4-h1" style="margin-top:10px">${esc(heroTitle)}</h2>
        <span class="v4-inline-chip" style="margin-top:10px">${esc(heroGoal)}</span>
      </div>
      <div class="v4-t1-hero__art">${visIllust(m.illust, { decorative: true })}</div>
    </div>
    <div class="v4-t1-hero__body">
      ${!isGrad && m.waves ? `<div class="v4-t1-waves t2-rec-extra" aria-label="소와 조의 첫소리 파형 비교">
        ${wavePair({ syll: m.waves[0].syll, kind: m.waves[0].kind, onset: m.waves[0].onset, tone: m.waves[0].tone, delay: 0 })}
        ${wavePair({ syll: m.waves[1].syll, kind: m.waves[1].kind, onset: m.waves[1].onset, tone: m.waves[1].tone, delay: 80 })}
      </div>` : ''}
      ${heroPills.length ? `<div class="v4-open-pills t2-rec-extra">
        ${heroPills.map((p) => `<div class="v4-open-pill"><span class="v4-open-pill__k">${esc(p.k)}</span><span class="v4-open-pill__v">${esc(p.v)}</span></div>`).join('')}
      </div>` : ''}
      ${previewList}
      ${button({ label: heroCta, variant: 'primary', icon: 'play-fill', id: 'btn-t2-start', attrs: { 'data-start-href': heroHref } })}
    </div>
  </section>`;

  const listBody = typeKey === 'talk'
    ? `<div class="v4-talk-grid" data-type="talk">
        ${m.steps.map((st) => {
          const cls = isGrad ? 'is-done' : (st.state === 'now' ? 'is-current' : st.state === 'done' ? 'is-done' : '');
          return `<a class="v4-talk-tile ${cls}" href="${esc(st.href)}" data-ripple>
            <span class="v4-talk-tile__top">
              <span class="v4-talk-tile__ico" aria-hidden="true">${icon(st.icon || 'chat', { size: 'sm', fill: true })}</span>
              <span class="v4-talk-tile__tag">${esc(isGrad ? '유지 복습' : st.tag)}</span>
            </span>
            <strong class="v4-talk-tile__title">${esc(st.title)}</strong>
            <span class="v4-talk-tile__sub">${esc(st.span || '')}</span>
          </a>`;
        }).join('')}
      </div>
      <a class="v4-stepper-row is-endless is-standalone" href="${esc(m.endless.href)}" data-ripple data-type="${typeKey}">
        <span class="v4-stepper-rail" aria-hidden="true"><span class="v4-stepper-dot">∞</span></span>
        <span class="v4-stepper-title">${esc(m.endless.title)}</span>
        <span class="v4-stepper-right">
          <span class="v4-stepper-tag">${esc(m.endless.tag)}</span>
          ${icon('caret-right', { size: 'sm', cls: 'v4-stepper-chev' })}
        </span>
      </a>`
    : `<div class="v4-stepper" data-type="${typeKey}">
        ${m.steps.map((st, idx) => {
          const cls = isGrad ? 'is-done' : (st.state === 'now' ? 'is-current' : st.state === 'done' ? 'is-done' : 'is-next');
          const dotInner = (isGrad || st.state === 'done') ? icon('check', { size: 'xs' }) : `<span class="num">${idx + 1}</span>`;
          return `<a class="v4-stepper-row ${cls}" href="${esc(st.href)}" data-ripple>
            <span class="v4-stepper-rail" aria-hidden="true">
              <span class="v4-stepper-dot">${dotInner}</span>
            </span>
            <span class="v4-stepper-title">${esc(st.title)}</span>
            <span class="v4-stepper-right">
              <span class="v4-stepper-tag">${esc(isGrad ? '유지 복습' : st.tag)}</span>
              ${icon('caret-right', { size: 'sm', cls: 'v4-stepper-chev' })}
            </span>
          </a>`;
        }).join('')}
        <a class="v4-stepper-row is-endless" href="${esc(m.endless.href)}" data-ripple>
          <span class="v4-stepper-rail" aria-hidden="true">
            <span class="v4-stepper-dot">∞</span>
          </span>
          <span class="v4-stepper-title">${esc(m.endless.title)}</span>
          <span class="v4-stepper-right">
            <span class="v4-stepper-tag">${esc(m.endless.tag)}</span>
            ${icon('caret-right', { size: 'sm', cls: 'v4-stepper-chev' })}
          </span>
        </a>
      </div>`;

  const lanes = `<div class="v4-hub-lanes is-two" data-stagger>
    <a class="v4-lane-card v4-wash" data-type="story" href="#/story?s=${curSeason.n}" data-ripple>
      <span class="v4-lane-card__ico" aria-hidden="true">${icon('chat', { size: 'sm', fill: true })}</span>
      <span class="v4-lane-card__title">${esc(curSeason.title)} · ${curEp.n}화</span>
      ${icon('caret-right', { size: 'sm' })}
    </a>
    <a class="v4-lane-card v4-wash" data-type="talk" href="#/practice/situation" data-ripple>
      <span class="v4-lane-card__ico" aria-hidden="true">${icon('hospital', { size: 'sm', fill: true })}</span>
      <span class="v4-lane-card__title">상황별 대화 전체 보기</span>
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
          body: listBody,
          label: m.listTitle,
        })}
      </div>
    </div>
  `;
}

export function render(ctx) {
  applyLearning();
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
  preload(['소', '조']);
  bindStart();
  staggerIn(root);
  return () => {
    stopTts();
    typesWrap?.removeEventListener('click', onTypeClick);
    if (cleanSlot) cleanSlot();
  };
}
