// G3 · 상황 챌린지 (8개 상황 선택 + games.json 실콘텐츠) & 추가 놀이 4종(길 찾기·스무고개·소리 숨은그림·수수께끼·속담)
import { icon, esc } from '../components.js';
import { haptic, staggerIn } from '../motion.js';
import { SITUATION_CHALLENGES, EXTRA_GAMES } from './play-games-data.js';

const SIT_COLORS = {
  cafe: ['#0F766E', '#CCFBF1'],
  convenience: ['#155DFC', '#DBEAFE'],
  pharmacy: ['#0E7490', '#CFFAFE'],
  bank: ['#1D4ED8', '#DBEAFE'],
  delivery: ['#3B7A0B', '#DCFCE7'],
  restaurant: ['#C93B0B', '#FFEDD5'],
  gov_office: ['#334155', '#E2E8F0'],
  hair_salon: ['#B45309', '#FEF3C7'],
};

function counterSvg(sitId, level) {
  const [accent, tint] = SIT_COLORS[sitId] || ['#155DFC', '#DBEAFE'];
  const extraPlant = level >= 2 ? `<rect x="358" y="176" width="26" height="44" rx="8" fill="#15803D"/><rect x="354" y="216" width="34" height="22" rx="6" fill="${accent}"/>` : '';
  const secondFloor = level >= 3 ? `<rect x="96" y="42" width="248" height="58" rx="14" fill="${tint}"/><rect x="128" y="56" width="52" height="30" rx="8" fill="#FFFFFF"/><rect x="260" y="56" width="52" height="30" rx="8" fill="#FFFFFF"/>` : '';
  return `<svg viewBox="0 0 440 260" style="width:100%;max-width:420px;height:auto" role="img" aria-label="상황 챌린지 ${level}단계 일러스트">
    <ellipse cx="220" cy="240" rx="178" ry="12" fill="#101828" fill-opacity="0.08"/>
    ${secondFloor}
    <rect x="76" y="96" width="288" height="142" rx="22" fill="#FFFFFF"/>
    <rect x="66" y="88" width="308" height="34" rx="16" fill="${accent}"/>
    <rect x="108" y="142" width="128" height="70" rx="14" fill="${tint}"/>
    <rect x="260" y="148" width="68" height="90" rx="14" fill="#101828"/>
    <circle cx="172" cy="182" r="24" fill="#155DFC"/>
    <circle cx="164" cy="179" r="3.5" fill="#FFFFFF"/><circle cx="180" cy="179" r="3.5" fill="#FFFFFF"/>
    <path d="M164 189 Q 172 195 180 189" stroke="#FFFFFF" stroke-width="4" stroke-linecap="round" fill="none"/>
    ${extraPlant}
  </svg>`;
}

function renderMini(kind) {
  const meta = {
    wayfinding: { title: '길 찾기 미션', kicker: '안내 듣고 목적지 고르기', type: 'listen', items: EXTRA_GAMES.wayfinding },
    twenty: { title: '스무고개', kicker: '힌트 듣고 정답 맞히기', type: 'speak', items: EXTRA_GAMES.twentyQuestions },
    hidden: { title: '소리 숨은그림', kicker: '들리는 소리 찾기', type: 'talk', items: EXTRA_GAMES.soundHiddenPicture },
    riddle: { title: '수수께끼 · 속담', kicker: '재미있는 말 맞히기', type: 'lips', items: EXTRA_GAMES.riddlesProverbs },
  }[kind];

  const first = meta.items[0];
  let promptHtml = '';
  let opts = [];
  if (kind === 'wayfinding') {
    promptHtml = `<strong style="display:block;font-size:20px;margin-bottom:8px">${esc(first.title)}</strong>${first.steps.map((s) => `<p style="font-size:17px;font-weight:700;margin-top:4px">“${esc(s)}”</p>`).join('')}`;
    opts = first.opts;
  } else if (kind === 'twenty') {
    promptHtml = `<span class="v4-kicker" data-type="speak">${esc(first.category)}</span>${first.hints.map((h) => `<p style="font-size:17px;font-weight:700;margin-top:8px">• ${esc(h)}</p>`).join('')}`;
    opts = first.opts;
  } else if (kind === 'hidden') {
    promptHtml = `<strong style="display:block;font-size:20px;margin-bottom:6px">${esc(first.title)}</strong><p style="font-size:17px;font-weight:700">“${esc(first.targets[0].cue)}”</p>`;
    opts = first.targets.map((t) => t.label);
  } else {
    promptHtml = `<span class="v4-kicker" data-type="lips">${esc(first.subType)}</span><p style="font-size:20px;font-weight:800;margin-top:10px">${esc(first.prompt)}</p>`;
    opts = first.options;
  }

  return `<div class="page v4-ob-page">
    <div class="v4-ob-shell" data-mini-kind="${kind}">
      <section class="v4-ob-visual v4-wash" data-type="${meta.type}" data-stagger aria-label="${esc(meta.title)}">
        <span class="v4-kicker" data-type="${meta.type}">${esc(meta.kicker)}</span>
        <h1 class="v4-ob-visual__title">${esc(meta.title)}</h1>
        <div class="p9-caption-box" id="gm-prompt" style="width:100%;text-align:left">${promptHtml}</div>
        <span class="v4-inline-chip num" id="gm-score">맞힌 문제 0개</span>
      </section>

      <section class="v4-ob-panel" data-stagger aria-label="정답 고르기">
        <div class="v4-ob-panel__head">
          <span class="v4-kicker" data-type="${meta.type}" id="gm-step">1 / ${meta.items.length}</span>
          <h2 class="v4-h1">알맞은 답을 골라 보세요</h2>
        </div>
        <div class="v4-ob-tiles" id="gm-opts" role="group" aria-label="보기">
          ${opts.map((o) => `<button type="button" class="v4-ob-tile" data-ans="${esc(o)}" data-ripple><span class="v4-ob-tile__title">${esc(o)}</span></button>`).join('')}
        </div>
      </section>
    </div>
  </div>`;
}

export function render(ctx) {
  const mini = ctx?.query?.get('mini');
  if (mini && ['wayfinding', 'twenty', 'hidden', 'riddle'].includes(mini)) {
    return renderMini(mini);
  }

  const sitId = ctx?.query?.get('sit') || SITUATION_CHALLENGES[0].id;
  const sit = SITUATION_CHALLENGES.find((s) => s.id === sitId) || SITUATION_CHALLENGES[0];
  const o = sit.orders[0];

  const sitPills = SITUATION_CHALLENGES.map((s) => `
    <button type="button" class="v4-sit-pill" data-sit="${s.id}" aria-pressed="${s.id === sit.id}" data-ripple>
      ${icon(s.icon, { size: 'xs', fill: true })}
      <span>${esc(s.shortName)}</span>
    </button>
  `).join('');

  return `<div class="page v4-ob-page">
    <div class="v4-sit-bar" role="group" aria-label="상황 8개 고르기" data-stagger>
      ${sitPills}
    </div>

    <div class="v4-ob-shell v4-sit-shell">
      <section class="v4-surface v4-sit-visual" data-stagger aria-label="상황 챌린지 무대">
        <div class="v4-wash v4-sit-visual__top" data-type="${sit.type}" id="gc-wash">
          <div style="display:flex;align-items:center;justify-content:space-between;width:100%;gap:8px;flex-wrap:wrap">
            <span class="v4-kicker" data-type="${sit.type}" id="gc-noise">${esc(o.noise)} · ${esc(o.customer)}</span>
            <span class="v4-kicker" id="gc-level">2단계 · 손님 1명</span>
          </div>
          <div id="gc-shop" style="width:100%;display:grid;place-items:center">${counterSvg(sit.id, 2)}</div>
          <h1 class="v4-h1" id="gc-sit-title" style="text-align:center">${esc(sit.title)}</h1>
        </div>
        <div class="v4-sit-visual__foot">
          <span class="v4-inline-chip num" id="gc-best">내 최고 12손님</span>
          <span class="v4-inline-chip num" id="gc-total">총 ${sit.totalCount}문항</span>
        </div>
      </section>

      <section class="v4-ob-panel" data-stagger aria-label="손님 말과 답 고르기">
        <div class="p9-caption-box" id="gc-bubble">“${esc(o.bubble)}”</div>
        <div class="v4-ob-tiles" id="gc-opts" role="group" aria-label="답 고르기">
          ${o.opts.map((opt) => `<button type="button" class="v4-ob-tile" data-menu="${esc(opt)}" data-ripple><span class="v4-ob-tile__title">${esc(opt)}</span></button>`).join('')}
        </div>
      </section>
    </div>
  </div>`;
}

export function mount(root, ctx) {
  const miniShell = root.querySelector('[data-mini-kind]');
  if (miniShell) {
    const kind = miniShell.dataset.miniKind;
    const pool = {
      wayfinding: EXTRA_GAMES.wayfinding,
      twenty: EXTRA_GAMES.twentyQuestions,
      hidden: EXTRA_GAMES.soundHiddenPicture,
      riddle: EXTRA_GAMES.riddlesProverbs,
    }[kind];
    let idx = 0;
    let score = 0;
    ctx.setFocusProgress(1, pool.length);

    const drawMini = () => {
      const it = pool[idx % pool.length];
      let html = '';
      let opts = [];
      let answer = '';
      if (kind === 'wayfinding') {
        html = `<strong style="display:block;font-size:20px;margin-bottom:8px">${esc(it.title)}</strong>${it.steps.map((s) => `<p style="font-size:17px;font-weight:700;margin-top:4px">“${esc(s)}”</p>`).join('')}`;
        opts = it.opts;
        answer = it.destination;
      } else if (kind === 'twenty') {
        html = `<span class="v4-kicker" data-type="speak">${esc(it.category)}</span>${it.hints.map((h) => `<p style="font-size:17px;font-weight:700;margin-top:8px">• ${esc(h)}</p>`).join('')}`;
        opts = it.opts;
        answer = it.answer;
      } else if (kind === 'hidden') {
        const target = it.targets[idx % it.targets.length];
        html = `<strong style="display:block;font-size:20px;margin-bottom:6px">${esc(it.title)}</strong><p style="font-size:17px;font-weight:700">“${esc(target.cue)}”</p>`;
        opts = it.targets.map((t) => t.label);
        answer = target.label;
      } else {
        html = `<span class="v4-kicker" data-type="lips">${esc(it.subType)}</span><p style="font-size:20px;font-weight:800;margin-top:10px">${esc(it.prompt)}</p>`;
        opts = it.options;
        answer = it.options[it.answerIndex];
      }
      root.querySelector('#gm-prompt').innerHTML = html;
      root.querySelector('#gm-step').textContent = `${(idx % pool.length) + 1} / ${pool.length}`;
      root.querySelector('#gm-opts').innerHTML = opts.map((o) => `<button type="button" class="v4-ob-tile" data-ans="${esc(o)}" data-ripple><span class="v4-ob-tile__title">${esc(o)}</span></button>`).join('');
      ctx.setFocusProgress((idx % pool.length) + 1, pool.length);
      root.querySelectorAll('[data-ans]').forEach((btn) => {
        btn.addEventListener('click', () => {
          if (btn.dataset.ans === answer) {
            score += 1;
            haptic('ok');
          } else {
            haptic('select');
          }
          root.querySelector('#gm-score').textContent = `맞힌 문제 ${score}개`;
          idx += 1;
          drawMini();
        });
      });
    };
    drawMini();
    staggerIn(root);
    return;
  }

  let sit = SITUATION_CHALLENGES.find((s) => s.id === (ctx?.query?.get('sit') || '')) || SITUATION_CHALLENGES[0];
  let idx = 0;
  let served = 1;
  let level = 2;
  ctx.setFocusProgress(1, sit.orders.length);

  const renderOrder = () => {
    const o = sit.orders[idx % sit.orders.length];
    root.querySelector('#gc-wash').dataset.type = sit.type;
    root.querySelector('#gc-noise').dataset.type = sit.type;
    root.querySelector('#gc-noise').textContent = `${o.noise} · ${o.customer}`;
    root.querySelector('#gc-level').textContent = `${level}단계 · 손님 ${served}명`;
    root.querySelector('#gc-shop').innerHTML = counterSvg(sit.id, level);
    root.querySelector('#gc-sit-title').textContent = sit.title;
    root.querySelector('#gc-total').textContent = `총 ${sit.totalCount}문항`;
    root.querySelector('#gc-bubble').textContent = `“${o.bubble}”`;
    root.querySelector('#gc-opts').innerHTML = o.opts.map((opt) => `<button type="button" class="v4-ob-tile" data-menu="${esc(opt)}" data-ripple><span class="v4-ob-tile__title">${esc(opt)}</span></button>`).join('');
    ctx.setFocusProgress((idx % sit.orders.length) + 1, sit.orders.length);

    root.querySelectorAll('[data-menu]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (btn.dataset.menu === o.ans) {
          served += 1;
          level = Math.min(3, 1 + Math.floor(served / 2));
          haptic('ok');
        } else {
          haptic('select');
        }
        idx += 1;
        renderOrder();
      });
    });
  };

  root.querySelectorAll('[data-sit]').forEach((pill) => {
    pill.addEventListener('click', () => {
      const next = SITUATION_CHALLENGES.find((s) => s.id === pill.dataset.sit);
      if (!next) return;
      sit = next;
      idx = 0;
      root.querySelectorAll('[data-sit]').forEach((p) => p.setAttribute('aria-pressed', String(p === pill)));
      haptic('select');
      renderOrder();
    });
  });

  renderOrder();
  staggerIn(root);
}
