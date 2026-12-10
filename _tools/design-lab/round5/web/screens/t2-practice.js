// T2 · 연습 허브 (ia.md 6절 3 + round3/wire/03-practice & 03-practice-pc)
import {
  appHeader, card, button, chipButton, progress, waveform, heroStage,
  notice, icon, enhance, esc,
} from '../components.js';
import { LISTEN_STEPS, LIP_LESSONS, SPEAK_UNITS, NOTICE } from '../data.js';
import { staggerIn, haptic } from '../motion.js';
import { ensurePracticeCSS, startWithWaterLoading, SITUATION_SCENES } from './practice-extra.js';

const LISTEN_PROG = { 1: [3, 3], 2: [3, 3], 3: [4, 6], 4: [0, 6], 5: [0, 4], 6: [0, 3] };
const LIP_PROG = { 1: [6, 6], 2: [1, 6], 3: [0, 6], 4: [0, 6], 5: [0, 6], 6: [0, 6] };
const SPEAK_PROG = { 1: [4, 4], 2: [4, 4], 3: [0, 4], 4: [0, 6], 5: [3, 5] };
const TALK_PROG = { hospital: [1, 3], bank: [2, 2], meeting: [0, 2], restaurant: [0, 1] };

const TYPE_META = {
  listen: {
    label: '듣기',
    recTitle: '내 수준 추천 · 3단계 자음',
    recMeta: '4 / 6 완료',
    prog: [4, 6],
    lessonLine: 'ㅅ·ㅈ 첫소리 (12문항)',
    condLine: '보통 · 0.75배속 전환',
    ctaLabel: 'ㅅ·ㅈ 첫소리 이어하기',
    ctaHref: '#/practice/listen',
    listTitle: '듣기 전체 단계',
    listMeta: '잠금 없이 자유 선택',
    showWave: true,
    steps: LISTEN_STEPS.map((s) => ({
      title: `${s.n}단계 ${s.title}`,
      state: s.state,
      prog: LISTEN_PROG[s.n] || [0, 4],
      act: s.state === 'done' ? '다시 하기' : s.state === 'now' ? '추천' : '열기',
      href: `#/practice/listen/units?unit=L${s.n === 1 ? 0 : s.n === 2 ? 2 : s.n === 3 ? 3 : s.n === 4 ? 4 : s.n === 5 ? 5 : 6}`,
    })),
  },
  lips: {
    label: '독화',
    recTitle: '내 수준 추천 · 2단계 둥근 입술',
    recMeta: '1 / 6 완료',
    prog: [1, 6],
    lessonLine: 'ㅗ·ㅜ·ㅠ 입모양 (8문항)',
    condLine: '실시간 3D 얼굴 · 0.75배속',
    ctaLabel: '둥근 입술 독화 시작',
    ctaHref: '#/practice/lipread',
    listTitle: '독화 전체 단계',
    listMeta: '잠금 없이 자유 선택',
    showWave: false,
    steps: LIP_LESSONS.map((l) => {
      const state = l.n === 1 ? 'done' : l.n === 2 ? 'now' : 'next';
      return {
        title: `${l.n}단계 ${l.title} (${l.jamo.join('·')})`,
        state,
        prog: LIP_PROG[l.n] || [0, 6],
        act: state === 'done' ? '다시 하기' : state === 'now' ? '추천' : '열기',
        href: `#/practice/lipread?lesson=${encodeURIComponent(l.id)}`,
      };
    }),
  },
  speak: {
    label: '말하기',
    recTitle: '내 수준 추천 · 5단계 문장 읽기',
    recMeta: '3 / 5 완료',
    prog: [3, 5],
    lessonLine: '인사와 부탁 6문장',
    condLine: '기기 안 참고 점수 · 진동 없음',
    ctaLabel: '문장 말하기 시작',
    ctaHref: '#/practice/speak',
    listTitle: '말하기 전체 단계',
    listMeta: '원하는 단계부터 선택',
    showWave: false,
    steps: SPEAK_UNITS.map((u) => {
      const state = u.n <= 2 ? 'done' : u.n === 5 ? 'now' : 'next';
      return {
        title: `${u.n}단계 ${u.title}`,
        state,
        prog: SPEAK_PROG[u.n] || [0, 4],
        act: state === 'done' ? '다시 하기' : state === 'now' ? '추천' : '열기',
        href: `#/practice/speak?unit=${encodeURIComponent(u.id)}`,
      };
    }),
  },
  talk: {
    label: '상황 대화',
    recTitle: '내 수준 추천 · 병원 상황 대화',
    recMeta: '열린 상황 4곳',
    prog: [1, 4],
    lessonLine: '접수부터 수납까지',
    condLine: '들을 말 · 되묻기 · 카드',
    ctaLabel: '병원 대화 연습 시작',
    ctaHref: '#/practice/situation?place=hospital',
    listTitle: '장소별 상황 대화',
    listMeta: '외출 전 미리 연습',
    showWave: false,
    steps: SITUATION_SCENES.map((sc, i) => {
      const state = i === 0 ? 'now' : i === 1 ? 'done' : 'next';
      return {
        title: `${sc.title} · ${sc.span}`,
        state,
        prog: TALK_PROG[sc.id] || [0, 2],
        act: state === 'done' ? '다시 하기' : state === 'now' ? '추천' : '열기',
        href: `#/practice/situation?place=${encodeURIComponent(sc.id)}`,
      };
    }),
  },
};

const TYPE_OPTIONS = [
  { value: 'listen', label: '듣기', icon: 'ear' },
  { value: 'lips', label: '독화', icon: 'lips' },
  { value: 'speak', label: '말하기', icon: 'mic' },
  { value: 'talk', label: '상황 대화', icon: 'chat' },
];

const TYPE_ILLUST = {
  listen: 'intro-feat-listen',
  lips: 'intro-feat-lipread',
  speak: 'intro-feat-speak',
  talk: 'intro-life-hospital',
};

function renderContent(typeKey) {
  const m = TYPE_META[typeKey] ?? TYPE_META.listen;
  const recBody = `
    <div class="prac-card-body" data-type="${typeKey}">
      <div class="t2-hero-wrap">
        ${heroStage({
          type: typeKey,
          illust: TYPE_ILLUST[typeKey] || 'intro-feat-listen',
          kicker: `${m.label} 맞춤 추천`,
          title: m.recTitle.replace(/^내 수준 추천 · /, ''),
          stat: `<span class="t2-big-frac num" data-count="${m.prog[0]}">${m.prog[0]}</span><span class="t2-big-unit num">/ ${m.prog[1]} 완료</span>`,
          compact: true,
        })}
      </div>
      ${progress({ value: m.prog[0], max: m.prog[1], size: 'md', label: `${m.label} 단계 진행률` })}
      ${m.showWave ? `<div class="only-pc">${waveform({ kind: 'so', onset: 0.43, mode: 'onset', height: 54, width: 320, label: '3단계 자음 첫소리 파형' })}</div>` : ''}
      <div class="t2-rec-meta only-pc">
        <div class="t2-rec-line"><span class="t2-rec-line__k">이번 수업</span><span class="t2-rec-line__v">${esc(m.lessonLine)}</span></div>
        <div class="t2-rec-line"><span class="t2-rec-line__k">연습 안내</span><span class="t2-rec-line__v">${esc(m.condLine)}</span></div>
      </div>
      ${button({ label: m.ctaLabel, variant: 'primary', icon: 'play-fill', id: 'btn-t2-start', attrs: { 'data-start-href': m.ctaHref } })}
    </div>
  `;

  const stepRows = m.steps.map((st) => `
    <a class="prac-step-row${st.state === 'now' ? ' is-current' : st.state === 'done' ? ' is-done' : ''}" href="${esc(st.href)}" data-ripple>
      <span class="prac-step-row__title">${esc(st.title)}</span>
      <span class="prac-step-row__right">
        <span class="prac-step-row__prog" aria-label="진행 ${st.prog[0]} / ${st.prog[1]}">
          ${progress({ value: st.prog[0], max: st.prog[1], size: 'thin' })}
          <span class="prac-step-row__frac num">${st.prog[0]}/${st.prog[1]}</span>
        </span>
        <span class="prac-step-row__act">${esc(st.act)}</span>
        ${icon('caret-right', { size: 'sm', cls: 'prac-step-row__chev' })}
      </span>
    </a>
  `).join('');

  const toolsBody = `
    <div class="prac-row-list">
      <a class="prac-step-row is-tool" href="#/practice/review" data-ripple>
        <span class="prac-step-row__title">헷갈린 짝 다시 보기</span>
        ${chipButton({ label: '3짝', tone: 'warm', asSpan: true })}
      </a>
      <a class="prac-step-row is-tool" href="#/practice/lipread/compare" data-ripple>
        <span class="prac-step-row__title">아무 말 입모양 보기</span>
        ${chipButton({ label: '열기', asSpan: true })}
      </a>
      <a class="prac-step-row is-tool" href="#/practice/speak?mirror=1" data-ripple>
        <span class="prac-step-row__title">입 거울로 따라 하기</span>
        ${chipButton({ label: '열기', asSpan: true })}
      </a>
    </div>
  `;

  const mySituationTile = typeKey === 'talk' ? `
    <div data-stagger>
      <a class="p9-entry-tile" href="#/practice/my-situation" data-ripple>
        <span class="p9-entry-tile__left">
          <span class="p9-entry-tile__ico" aria-hidden="true">${icon('chat', { size: 'md', fill: true })}</span>
          <span class="p9-entry-tile__title">내 상황 만들기</span>
        </span>
        <span class="p9-entry-tile__right">
          <span class="p9-entry-tile__tag">베타 무료</span>
          ${icon('caret-right', { size: 'sm' })}
        </span>
      </a>
    </div>
  ` : '';

  return `
    <div class="t2-grid">
      <div class="t2-col-left">
        ${mySituationTile}
        <div data-stagger>
          ${card({ body: recBody, cls: 'vis-stacked', label: '수준 맞춤 추천' })}
        </div>
        <div class="only-pc" data-stagger>
          ${card({ title: '연습 도구', titleSize: 'md', body: toolsBody, label: '연습 도구' })}
        </div>
      </div>

      <div class="t2-col-right">
        <div data-stagger>
          ${card({
            title: m.listTitle,
            titleSize: 'md',
            meta: m.listMeta,
            body: `<div class="prac-row-list">${stepRows}</div>`,
            label: m.listTitle,
          })}
        </div>
        <div class="only-mobile" data-stagger>
          ${card({ title: '연습 도구', titleSize: 'md', body: toolsBody, label: '연습 도구' })}
        </div>
      </div>
    </div>
  `;
}

export function render(ctx) {
  ensurePracticeCSS();
  const initial = TYPE_META[ctx.query.get('type')] ? ctx.query.get('type') : 'listen';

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

    <div class="hub-types" role="group" aria-label="연습 유형 선택" id="t2-types" data-stagger>
      ${typeTiles}
    </div>

    <div id="t2-slot">${renderContent(initial)}</div>
  </div>`;
}

export function mount(root, ctx) {
  let cleanSlot = null;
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

  const syncTypes = (val) => {
    typeBtns.forEach((b) => {
      b.setAttribute('aria-pressed', String(b.dataset.type === val));
    });
  };

  const selectType = (val) => {
    if (!TYPE_META[val]) return;
    haptic('select');
    syncTypes(val);
    if (cleanSlot) { cleanSlot(); cleanSlot = null; }
    slot.innerHTML = renderContent(val);
    cleanSlot = enhance(slot);
    bindStart();
    staggerIn(slot);
  };

  const onTypeClick = (e) => {
    const btn = e.target.closest('.hub-type-tile');
    if (!btn) return;
    selectType(btn.dataset.type);
  };

  typesWrap?.addEventListener('click', onTypeClick);
  bindStart();
  staggerIn(root);

  return () => {
    typesWrap?.removeEventListener('click', onTypeClick);
    if (cleanSlot) cleanSlot();
  };
}
