// G8 · 말 수수께끼·속담 잇기 — 자연스러운 어절 입모양·음절 강조 + 재치 있는 1줄 풀이 · 120문항 (games.json)
import { icon, esc } from '../components.js';
import { haptic, staggerIn } from '../motion.js';
import { RIDDLE_ITEMS } from './play-gm2-data.js';
import {
  ensureGm2Css, clearStaleToasts, getBest, saveBest, speakKo, stopSpeak,
  renderLipGuideHtml, updateLipGuide, celebrateHit, gentleRetry,
  renderResultScreen, bindResultScreen, unlockNextDokaItem, pickSessionItems,
} from './play-gm2-common.js';

const SESSION_LEN = 6;

const RIDDLE_WHY = {
  우편함: '편지를 넣을수록(먹을수록) 더 채워 달라고 입을 벌리고 있어요!',
  시계: '발은 없지만 바늘이 하루 종일 째깍째깍 쉬지 않고 가요.',
  우산: '비가 오는 날 활짝 펼쳐지는 꽃 모양이에요.',
  거울: '마주 서면 내 표정과 움직임을 그대로 따라 해요.',
  비누: '물과 만나 씻을수록 몸이 작아지는 생활용품이에요.',
  기린: '목이 길어서 높은 나무의 잎도 쉽게 먹을 수 있어요.',
  눈사람: '겨울에 만들어지고 따뜻한 봄 햇살이 오면 녹아요.',
  그림자: '빛이 있으면 어디든 나를 꼭 따라다녀요.',
  양파: '껍질을 벗길수록 매운 향이 올라와 눈물이 나요.',
  다리미: '뜨겁게 데워서 구겨진 옷의 주름을 반듯하게 펴요.',
};

function explanationFor(item) {
  const ans = item.options[item.answerIndex];
  if (item.subType === '속담 잇기') {
    const front = item.prompt.replace(/\s*다음\s*말은\??\s*$/, '').trim();
    return `완성 속담 · “${front} ${ans}”`;
  }
  const why = RIDDLE_WHY[ans];
  return why ? `풀이 · ${ans} — ${why}` : `정답 · ‘${ans}’예요! 앞말의 특징을 떠올리면 딱 맞아요.`;
}

function formatPromptDisplay(item) {
  if (item.subType === '속담 잇기') {
    const front = item.prompt.replace(/\s*다음\s*말은\??\s*$/, '').trim();
    return `“${front} ____”`;
  }
  return item.prompt;
}

function promptSpeechText(item) {
  if (item.subType === '속담 잇기') {
    const front = item.prompt.replace(/\s*다음\s*말은\??\s*$/, '').trim();
    return `${front}. 뒤에 이어질 말은 무엇일까요?`;
  }
  return item.prompt;
}

export function render() {
  ensureGm2Css();
  return `<div class="page gm2-page" id="gm2-riddle-root"></div>`;
}

export function mount(root, ctx) {
  clearStaleToasts();
  let filter = 'all';
  let viewMode = 'caption'; // caption | lips
  let sessionOffset = 0;
  let items = [];
  let idx = 0;
  let score = 0;
  let solved = false;
  let hadMiss = false;
  let missedWords = [];
  let stopAudio = () => {};
  let nextTimer = 0;

  const filteredPool = () => (filter === 'all' ? RIDDLE_ITEMS : RIDDLE_ITEMS.filter((x) => x.subType === filter));

  const clearTimers = () => {
    stopAudio();
    stopSpeak();
    clearTimeout(nextTimer);
    nextTimer = 0;
  };

  const playCurrent = () => {
    const item = items[idx];
    if (!item) return;
    stopAudio();
    const lipBox = root.querySelector('#gm2-riddle-lip');
    const speech = item.subType === '속담 잇기'
      ? item.prompt.replace(/\s*다음\s*말은\??\s*$/, '').trim()
      : item.prompt;
    stopAudio = speakKo(viewMode === 'lips' ? speech : promptSpeechText(item), {
      rate: 0.92,
      onFrame: (f) => updateLipGuide(lipBox, f),
      onSyllable: (s) => updateLipGuide(lipBox, null, s),
    });
  };

  const drawStart = () => {
    clearTimers();
    ctx.setFocusProgress(0, SESSION_LEN);
    const best = getBest('riddle', 0);
    const pool = filteredPool();

    root.querySelector('#gm2-riddle-root').innerHTML = `
      <div class="gm2-grid">
        <section class="gm2-start-hero v4-wash" data-type="lips" data-stagger aria-label="말 수수께끼·속담 잇기 소개">
          <span class="gm2-tag" data-type="lips">어휘 놀이 · ${RIDDLE_ITEMS.length}문항</span>
          <h1 class="gm2-h1">말 수수께끼 · 속담 잇기</h1>
          <div class="gm2-start-art" style="max-width:440px">
            ${renderLipGuideHtml('시작이 반이다', { id: 'gm2-riddle-preview', active: false })}
          </div>
          <div class="gm2-caption" style="width:100%;max-width:440px">“천 리 길도 ____” · 앞말을 듣고 뒷말을 이어 보세요</div>
        </section>

        <section class="gm2-start-panel" data-stagger aria-label="주제 고르기와 시작">
          <h2 class="gm2-h2">앞말을 듣거나 입모양으로 보고 이어 보세요</h2>
          <div class="gm2-start-meta">
            <div class="gm2-stat-box">
              <span class="gm2-stat-box__label">내 최고 기록</span>
              <span class="gm2-stat-box__val num">${best} / ${SESSION_LEN}문제</span>
            </div>
            <div class="gm2-stat-box">
              <span class="gm2-stat-box__label">선택한 문항</span>
              <span class="gm2-stat-box__val num">${pool.length}개</span>
            </div>
          </div>
          <div class="gm2-seg-3" role="group" aria-label="문제 종류 고르기">
            <button type="button" class="gm2-seg-btn" data-filter="all" aria-pressed="${filter === 'all'}" data-ripple>전체 120</button>
            <button type="button" class="gm2-seg-btn" data-filter="수수께끼" aria-pressed="${filter === '수수께끼'}" data-ripple>수수께끼</button>
            <button type="button" class="gm2-seg-btn" data-filter="속담 잇기" aria-pressed="${filter === '속담 잇기'}" data-ripple>속담 잇기</button>
          </div>
          <button type="button" class="btn btn-primary" id="gm2-riddle-start" data-ripple>
            ${icon('play', { size: 'sm', fill: true })}
            <span>6문제 시작</span>
          </button>
        </section>
      </div>
    `;

    root.querySelectorAll('[data-filter]').forEach((b) => {
      b.addEventListener('click', () => {
        filter = b.dataset.filter;
        haptic('select');
        drawStart();
      });
    });
    root.querySelector('#gm2-riddle-start')?.addEventListener('click', () => {
      haptic('select');
      startSession();
    });
    staggerIn(root);
  };

  const startSession = () => {
    const pool = filteredPool();
    items = pickSessionItems(pool, SESSION_LEN, sessionOffset);
    idx = 0;
    score = 0;
    missedWords = [];
    drawPlay();
  };

  const drawPlay = () => {
    clearTimers();
    const item = items[idx];
    solved = false;
    hadMiss = false;
    ctx.setFocusProgress(idx + 1, SESSION_LEN);

    const speechShort = item.subType === '속담 잇기'
      ? item.prompt.replace(/\s*다음\s*말은\??\s*$/, '').trim()
      : item.prompt;

    const mainVisual = viewMode === 'lips'
      ? renderLipGuideHtml(speechShort, { id: 'gm2-riddle-lip', active: true })
      : `<div class="gm2-prompt-card" id="gm2-riddle-prompt">${esc(formatPromptDisplay(item))}</div>`;

    root.querySelector('#gm2-riddle-root').innerHTML = `
      <div class="gm2-grid">
        <section class="gm2-stage-card v4-wash" data-type="lips" aria-label="문제 앞부분 무대">
          <div class="gm2-stage-top">
            <span class="gm2-tag" data-type="lips">${esc(item.subType)} · ${idx + 1}/${SESSION_LEN}</span>
            <span class="gm2-best-pill num">맞힘 ${score}문제</span>
          </div>
          ${mainVisual}
          <div class="gm2-ctrl-bar">
            <button type="button" class="gm2-ctrl-btn" id="gm2-riddle-replay" data-ripple>
              ${icon('speaker', { size: 'sm', fill: true })}
              <span>다시 듣기</span>
            </button>
            <button type="button" class="gm2-ctrl-btn" id="gm2-riddle-mode" aria-pressed="${viewMode === 'lips'}" data-ripple>
              ${icon(viewMode === 'lips' ? 'chat-text' : 'lips', { size: 'sm' })}
              <span>${viewMode === 'lips' ? '글 자막 보기' : '입모양 보기'}</span>
            </button>
          </div>
        </section>

        <section class="gm2-card" aria-label="뒷말 보기 고르기">
          <h2 class="gm2-h2">${item.subType === '속담 잇기' ? '뒤에 이어질 말은?' : '정답은 무엇일까요?'}</h2>
          <div class="gm2-tiles is-col-1" role="group" aria-label="보기 3개">
            ${item.options.map((opt, i) => `
              <button type="button" class="gm2-tile" data-opt-idx="${i}" data-ripple>
                <span class="gm2-tile__num num">${i + 1}</span>
                <span class="gm2-tile__txt">${esc(opt)}</span>
              </button>
            `).join('')}
          </div>
          <div class="gm2-feedback" id="gm2-riddle-fb" role="status" aria-live="polite" hidden></div>
        </section>
      </div>
    `;

    root.querySelectorAll('[data-opt-idx]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (solved) return;
        const chosen = Number(btn.dataset.optIdx);
        const correctOpt = item.options[item.answerIndex];
        const fb = root.querySelector('#gm2-riddle-fb');

        if (chosen === item.answerIndex) {
          solved = true;
          if (!hadMiss) score += 1;
          celebrateHit(btn);
          if (fb) {
            fb.hidden = false;
            fb.className = 'gm2-feedback is-ok';
            fb.textContent = explanationFor(item);
          }
          nextTimer = window.setTimeout(() => {
            if (idx + 1 < SESSION_LEN) {
              idx += 1;
              drawPlay();
            } else {
              drawResult();
            }
          }, 1100);
        } else {
          hadMiss = true;
          const saveLabel = item.subType === '속담 잇기' ? `${speechShort} ${correctOpt}` : correctOpt;
          if (!missedWords.includes(saveLabel)) missedWords.push(saveLabel);
          gentleRetry(btn);
          if (fb) {
            fb.hidden = false;
            fb.className = 'gm2-feedback is-retry';
            fb.innerHTML = `<span>한 번 더 들어 보고 골라 보세요</span><button type="button" class="btn btn-head-link" id="gm2-rd-again">다시 듣기</button>`;
            fb.querySelector('#gm2-rd-again')?.addEventListener('click', playCurrent);
          }
        }
      });
    });

    root.querySelector('#gm2-riddle-replay')?.addEventListener('click', () => {
      haptic('select');
      playCurrent();
    });
    root.querySelector('#gm2-riddle-mode')?.addEventListener('click', () => {
      viewMode = viewMode === 'lips' ? 'caption' : 'lips';
      haptic('select');
      drawPlay();
    });

    playCurrent();
  };

  const drawResult = () => {
    clearTimers();
    ctx.setFocusProgress(SESSION_LEN, SESSION_LEN);
    const { best, isNew } = saveBest('riddle', score);
    const unlocked = unlockNextDokaItem();
    const hardWords = missedWords.length
      ? missedWords.slice(0, 3)
      : items.slice(0, 3).map((x) => x.options[x.answerIndex]);

    root.querySelector('#gm2-riddle-root').innerHTML = renderResultScreen({
      title: '수수께끼 · 속담',
      score,
      unit: ` / ${SESSION_LEN}문제`,
      best,
      isNewBest: isNew,
      type: 'lips',
      hardWords,
      unlockedItem: unlocked,
    });

    bindResultScreen(root, {
      score,
      note: '수수께끼·속담',
      onReplay() {
        sessionOffset = (sessionOffset + SESSION_LEN) % Math.max(1, filteredPool().length);
        startSession();
      },
    });
    staggerIn(root);
  };

  drawStart();
  return () => clearTimers();
}
