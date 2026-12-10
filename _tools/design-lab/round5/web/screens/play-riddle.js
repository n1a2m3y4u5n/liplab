// G8 · 말 수수께끼·속담 잇기 — 연습(전체/수수께끼/속담 · 소리+자막 / 3D 입모양 무음) / 랭킹전(소리 끔·입모양+글·20문항·90초·맞힌 수) · 120문항 (games.json)
import { button, doka, icon, esc } from '../components.js';
import { haptic, staggerIn } from '../motion.js';
import { RANK_SEASON } from '../data.js';
import { RIDDLE_ITEMS } from './play-gm2-data.js';
import { mountHead3D } from './practice-3d.js';
import {
  ensureGm1CSS, getSavedCardSet, bindSaveCardButtons, renderRankNeighborsBlock,
} from './play-gm1-shared.js';
import { RANK_GAMES, getGameRankRecord, saveGameRankResult } from './play-rank-data.js';
import {
  ensureGm2Css, clearStaleToasts, getBest, saveBest, speakKo, stopSpeak,
  renderLipGuideHtml, updateLipGuide, celebrateHit, gentleRetry,
  renderResultScreen, bindResultScreen, pickSessionItems,
} from './play-gm2-common.js';

const PRACTICE_LEN = 6;
const RANK_LEN = 20;
const RANK_SEC = 90;

// 이번 주 같은 20문항 고정 세트 (수수께끼 10 + 속담 10 교차)
const WEEKLY_RIDDLE_SET = (() => {
  const riddles = RIDDLE_ITEMS.filter((x) => x.subType === '수수께끼');
  const proverbs = RIDDLE_ITEMS.filter((x) => x.subType === '속담 잇기');
  const out = [];
  for (let i = 0; i < 10; i += 1) {
    out.push(riddles[(i * 5 + 1) % riddles.length]);
    out.push(proverbs[(i * 5 + 2) % proverbs.length]);
  }
  return out;
})();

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

function promptSpeechShort(item) {
  return item.subType === '속담 잇기'
    ? item.prompt.replace(/\s*다음\s*말은\??\s*$/, '').trim()
    : item.prompt;
}

function promptSpeechText(item) {
  if (item.subType === '속담 잇기') {
    const front = item.prompt.replace(/\s*다음\s*말은\??\s*$/, '').trim();
    return `${front}. 뒤에 이어질 말은 무엇일까요?`;
  }
  return item.prompt;
}

export function render() {
  ensureGm1CSS();
  ensureGm2Css();
  return `<div class="page gm2-page" id="gm2-riddle-root"></div>`;
}

export function mount(root, ctx) {
  clearStaleToasts();
  let mode = ctx?.query?.get('mode') === 'rank' ? 'rank' : 'practice';
  let filter = 'all';
  let viewMode = 'caption'; // caption(소리+자막) | lips(3D 입모양·소리 끔)
  let sessionOffset = 0;
  let items = [];
  let idx = 0;
  let score = 0;
  let sec = RANK_SEC;
  let startedAt = 0;
  let solved = false;
  let hadMiss = false;
  let missedWords = [];
  let stopAudio = () => {};
  let headCtl = null;
  let isFallback3D = ctx?.query?.get('no3d') === '1';
  let tickTimer = 0;
  let nextTimer = 0;
  let disposed = false;

  const demoSec = Number(ctx?.query?.get('sec'));
  const startSec = Number.isFinite(demoSec) && demoSec >= 5 && demoSec <= 90 ? demoSec : RANK_SEC;

  const filteredPool = () => (filter === 'all' ? RIDDLE_ITEMS : RIDDLE_ITEMS.filter((x) => x.subType === filter));
  const sessionLen = () => (mode === 'rank' ? RANK_LEN : PRACTICE_LEN);
  const isSilentLips = () => mode === 'rank' || viewMode === 'lips';

  const disposeHead = () => {
    if (headCtl) {
      try { headCtl.dispose(); } catch { /* ignore */ }
      headCtl = null;
    }
  };

  const clearTimers = () => {
    stopAudio();
    stopSpeak();
    disposeHead();
    clearInterval(tickTimer);
    tickTimer = 0;
    clearTimeout(nextTimer);
    nextTimer = 0;
  };

  const playCurrent = () => {
    const item = items[idx];
    if (!item) return;
    stopAudio();
    const lipBox = root.querySelector('#gm2-riddle-lip');
    const shortSpeech = promptSpeechShort(item);
    if (isSilentLips()) {
      // 입모양 보기 / 랭킹전: 소리 완전 끔 + 3D 얼굴(또는 2D 입모양)만 실제 재생
      if (headCtl) {
        headCtl.setText(shortSpeech);
        headCtl.play(0.92);
      }
      stopAudio = speakKo(shortSpeech, {
        rate: 0.92,
        silentAudio: true,
        onFrame: (f) => updateLipGuide(lipBox, f),
        onSyllable: (s) => updateLipGuide(lipBox, null, s),
      });
    } else {
      stopAudio = speakKo(promptSpeechText(item), {
        rate: 0.92,
        silentAudio: false,
        onFrame: (f) => updateLipGuide(lipBox, f),
        onSyllable: (s) => updateLipGuide(lipBox, null, s),
      });
    }
  };

  const mount3DLipIfNeeded = (speechShort, onReadyPlay) => {
    disposeHead();
    if (!isSilentLips() || isFallback3D) {
      onReadyPlay?.();
      return;
    }
    const canvas = root.querySelector('#gm2-riddle-3d');
    const loading = root.querySelector('#gm2-riddle-3d-loading');
    if (!canvas) {
      onReadyPlay?.();
      return;
    }
    headCtl = mountHead3D(canvas, {
      text: speechShort,
      camera: 'mouth',
      onState(st) {
        if (disposed) return;
        if (st === 'ready') {
          if (loading) loading.hidden = true;
          onReadyPlay?.();
        } else if (st === 'fail') {
          isFallback3D = true;
          if (loading) loading.hidden = true;
          if (canvas.parentElement) canvas.parentElement.hidden = true;
          onReadyPlay?.();
        }
      },
    });
  };

  const drawStart = () => {
    clearTimers();
    ctx.setFocusProgress(0, sessionLen());
    ctx.setFocusExtra('');
    const best = getBest('riddle', 0);
    const pool = filteredPool();
    const isRank = mode === 'rank';
    const rankCfg = RANK_GAMES.riddle;
    const rankRec = getGameRankRecord('riddle');
    const rankBestTxt = rankRec.hasPlayed && rankRec.bestScore !== null ? rankCfg.formatScore(rankRec.bestScore) : '참여 전';

    root.querySelector('#gm2-riddle-root').innerHTML = `
      <div class="gm2-grid">
        <section class="gm2-start-hero v4-wash" data-type="lips" data-stagger aria-label="말 수수께끼·속담 잇기 소개">
          <span class="gm2-tag" data-type="lips">${isRank ? rankCfg.ruleLine : `어휘 놀이 · ${RIDDLE_ITEMS.length}문항`}</span>
          <h1 class="gm2-h1">말 수수께끼 · 속담 잇기</h1>
          <div class="gm2-start-art" style="max-width:440px">
            ${renderLipGuideHtml('시작이 반이다', { id: 'gm2-riddle-preview', active: false })}
          </div>
          <div class="gm2-caption" style="width:100%;max-width:440px">“천 리 길도 ____” · 앞말을 보고 뒷말을 이어 보세요</div>
        </section>

        <section class="gm2-start-panel" data-stagger aria-label="모드와 주제 고르기">
          <h2 class="gm2-h2">모드 고르기</h2>
          <div class="gm3-mode-pair" role="group" aria-label="연습 또는 랭킹전">
            <button type="button" class="gm3-mode-tile" data-rd-mode="practice" aria-pressed="${!isRank}" data-ripple>
              <div class="gm3-mode-tile__top">
                <span class="gm3-mode-tile__title">연습</span>
                ${icon('chat', { size: 'xs' })}
              </div>
              <span class="gm3-mode-tile__rule">120문항 · 주제 선택 · 소리/입모양</span>
            </button>
            <button type="button" class="gm3-mode-tile" data-rd-mode="rank" aria-pressed="${isRank}" data-ripple>
              <div class="gm3-mode-tile__top">
                <span class="gm3-mode-tile__title">랭킹전</span>
                ${icon('chart', { size: 'xs' })}
              </div>
              <span class="gm3-mode-tile__rule">${esc(rankCfg.ruleLine)}</span>
            </button>
          </div>

          ${!isRank ? `
            <div class="gm2-seg-3" role="group" aria-label="문제 종류 고르기">
              <button type="button" class="gm2-seg-btn" data-filter="all" aria-pressed="${filter === 'all'}" data-ripple>전체 120</button>
              <button type="button" class="gm2-seg-btn" data-filter="수수께끼" aria-pressed="${filter === '수수께끼'}" data-ripple>수수께끼</button>
              <button type="button" class="gm2-seg-btn" data-filter="속담 잇기" aria-pressed="${filter === '속담 잇기'}" data-ripple>속담 잇기</button>
            </div>
            <div class="gm2-mode-tabs" role="group" aria-label="문제 보기 방식">
              <button type="button" class="gm2-mode-tab" data-rd-view="caption" aria-pressed="${viewMode === 'caption'}" data-ripple>소리 + 자막</button>
              <button type="button" class="gm2-mode-tab" data-rd-view="lips" aria-pressed="${viewMode === 'lips'}" data-ripple>입모양 보기 (소리 끔)</button>
            </div>
          ` : `
            <div class="gm2-start-meta">
              <div class="gm2-stat-box">
                <span class="gm2-stat-box__label">이번 주 랭킹 최고</span>
                <span class="gm2-stat-box__val num" style="font-size:20px">${esc(rankBestTxt)}</span>
              </div>
              <div class="gm2-stat-box">
                <span class="gm2-stat-box__label">주간 같은 세트</span>
                <span class="gm2-stat-box__val num" style="font-size:20px">20문항 · 90초</span>
              </div>
            </div>
          `}

          ${!isRank ? `<div class="gm2-start-meta">
            <div class="gm2-stat-box">
              <span class="gm2-stat-box__label">내 최고 기록</span>
              <span class="gm2-stat-box__val num" style="font-size:20px">${best} / ${PRACTICE_LEN}문제</span>
            </div>
            <div class="gm2-stat-box">
              <span class="gm2-stat-box__label">선택한 문항</span>
              <span class="gm2-stat-box__val num" style="font-size:20px">${pool.length}개</span>
            </div>
          </div>` : ''}

          <button type="button" class="btn btn-primary" id="gm2-riddle-start" data-ripple>
            ${icon('play', { size: 'sm', fill: true })}
            <span>${isRank ? '랭킹전 90초 시작' : '6문제 시작'}</span>
          </button>
          ${isRank ? `<a class="btn btn-secondary" href="#/rank/board?game=riddle" data-ripple><span>리더보드 보기</span></a>` : ''}
        </section>
      </div>
    `;

    root.querySelectorAll('[data-rd-mode]').forEach((b) => {
      b.addEventListener('click', () => {
        mode = b.dataset.rdMode === 'rank' ? 'rank' : 'practice';
        haptic('select');
        drawStart();
      });
    });
    root.querySelectorAll('[data-filter]').forEach((b) => {
      b.addEventListener('click', () => {
        filter = b.dataset.filter;
        haptic('select');
        drawStart();
      });
    });
    root.querySelectorAll('[data-rd-view]').forEach((b) => {
      b.addEventListener('click', () => {
        viewMode = b.dataset.rdView;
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
    clearTimers();
    const isRank = mode === 'rank';
    items = isRank
      ? WEEKLY_RIDDLE_SET.slice()
      : pickSessionItems(filteredPool(), PRACTICE_LEN, sessionOffset);
    idx = 0;
    score = 0;
    sec = startSec;
    startedAt = performance.now();
    missedWords = [];

    if (isRank) {
      const extra = ctx.setFocusExtra(`<button type="button" class="btn btn-tertiary" id="rd-finish-early" style="min-height:44px;padding:0 14px;font-size:15px">결과 보기</button>`);
      extra?.querySelector('#rd-finish-early')?.addEventListener('click', drawResult);
      tickTimer = window.setInterval(() => {
        if (disposed) return;
        sec = Math.max(0, sec - 1);
        const tEl = root.querySelector('#gm2-riddle-timer');
        if (tEl) tEl.textContent = `${sec}초`;
        if (sec === 0) drawResult();
      }, 1000);
    } else {
      ctx.setFocusExtra('');
    }
    drawPlay(true);
  };

  const drawPlay = (resetItemState = true) => {
    stopAudio();
    stopSpeak();
    disposeHead();
    clearTimeout(nextTimer);
    nextTimer = 0;

    const item = items[idx];
    const len = sessionLen();
    const isRank = mode === 'rank';
    if (resetItemState) {
      solved = false;
      hadMiss = false;
    }
    ctx.setFocusProgress(idx + 1, len);

    const speechShort = promptSpeechShort(item);
    const silent = isSilentLips();

    let mainVisual = '';
    if (silent) {
      mainVisual = `${!isFallback3D ? `<div class="gm3-3d-box" aria-label="3D 입모양 무대">
          <canvas id="gm2-riddle-3d"></canvas>
          <div class="gm3-3d-loading" id="gm2-riddle-3d-loading">3D 입모양 준비 중…</div>
        </div>` : ''}
        ${renderLipGuideHtml(isRank ? formatPromptDisplay(item) : speechShort, { id: 'gm2-riddle-lip', active: true })}`;
    } else {
      mainVisual = `<div class="gm2-prompt-card" id="gm2-riddle-prompt">${esc(formatPromptDisplay(item))}</div>`;
    }

    root.querySelector('#gm2-riddle-root').innerHTML = `
      <div class="gm2-grid">
        <section class="gm2-stage-card v4-wash" data-type="lips" aria-label="문제 앞부분 무대">
          <div class="gm2-stage-top">
            <span class="gm2-tag" data-type="lips">${isRank ? `소리 꺼짐 · ${idx + 1}/${len}` : `${esc(item.subType)} · ${idx + 1}/${len}`}</span>
            <span class="gm2-best-pill num">${isRank ? `남은 시간 <strong id="gm2-riddle-timer">${sec}초</strong> · 맞힘 ${score}` : `맞힘 ${score}문제`}</span>
          </div>
          ${mainVisual}
          <div class="gm2-ctrl-bar">
            <button type="button" class="gm2-ctrl-btn" id="gm2-riddle-replay" data-ripple>
              ${icon(silent ? 'replay' : 'speaker', { size: 'sm', fill: true })}
              <span>${silent ? '입모양 다시 보기' : '다시 듣기'}</span>
            </button>
            ${!isRank ? `<button type="button" class="gm2-ctrl-btn" id="gm2-riddle-mode" aria-pressed="${viewMode === 'lips'}" data-ripple>
              ${icon(viewMode === 'lips' ? 'chat-text' : 'lips', { size: 'sm' })}
              <span>${viewMode === 'lips' ? '소리 + 자막' : '입모양 보기'}</span>
            </button>` : `<button type="button" class="gm2-ctrl-btn" id="gm2-riddle-skip" data-ripple>
              ${icon('arrow-right', { size: 'sm' })}
              <span>다음 문제</span>
            </button>`}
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

    const goNext = () => {
      if (idx + 1 < len) {
        idx += 1;
        drawPlay(true);
      } else {
        drawResult();
      }
    };

    root.querySelectorAll('[data-opt-idx]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (solved) return;
        const chosen = Number(btn.dataset.optIdx);
        const correctOpt = item.options[item.answerIndex];
        const fb = root.querySelector('#gm2-riddle-fb');

        if (chosen === item.answerIndex) {
          solved = true;
          if (isRank || !hadMiss) score += 1;
          celebrateHit(btn);
          if (fb) {
            fb.hidden = false;
            fb.className = 'gm2-feedback is-ok';
            fb.textContent = explanationFor(item);
          }
          nextTimer = window.setTimeout(goNext, isRank ? 650 : 1050);
        } else {
          hadMiss = true;
          const saveLabel = item.subType === '속담 잇기' ? `${speechShort} ${correctOpt}` : correctOpt;
          if (!missedWords.includes(saveLabel)) missedWords.push(saveLabel);
          gentleRetry(btn);
          if (isRank) {
            solved = true;
            if (fb) {
              fb.hidden = false;
              fb.className = 'gm2-feedback is-retry';
              fb.textContent = `정답은 ‘${correctOpt}’예요. 다음 문제로 넘어가요.`;
            }
            nextTimer = window.setTimeout(goNext, 850);
          } else if (fb) {
            fb.hidden = false;
            fb.className = 'gm2-feedback is-retry';
            fb.innerHTML = `<span>한 번 더 확인하고 골라 보세요</span><button type="button" class="btn btn-head-link" id="gm2-rd-again">${silent ? '다시 보기' : '다시 듣기'}</button>`;
            fb.querySelector('#gm2-rd-again')?.addEventListener('click', playCurrent);
          }
        }
      });
    });

    root.querySelector('#gm2-riddle-replay')?.addEventListener('click', () => {
      haptic('select');
      playCurrent();
    });
    root.querySelector('#gm2-riddle-skip')?.addEventListener('click', () => {
      if (solved) return;
      haptic('select');
      goNext();
    });
    root.querySelector('#gm2-riddle-mode')?.addEventListener('click', () => {
      viewMode = viewMode === 'lips' ? 'caption' : 'lips';
      haptic('select');
      drawPlay(false); // 현재 문항 상태(hadMiss/solved) 보존!
    });

    mount3DLipIfNeeded(speechShort, () => {
      if (!disposed) playCurrent();
    });
  };

  const drawResult = () => {
    clearTimers();
    const len = sessionLen();
    ctx.setFocusProgress(len, len);
    ctx.setFocusExtra('');
    const elapsedSec = Math.min(startSec, Math.max(1, (performance.now() - startedAt) / 1000));
    const hardWords = missedWords.length
      ? missedWords.slice(0, 3)
      : items.slice(0, 3).map((x) => x.options[x.answerIndex]);

    if (mode === 'rank') {
      const saved = saveGameRankResult('riddle', score, elapsedSec);
      const nb = renderRankNeighborsBlock('riddle');
      const savedSet = getSavedCardSet();
      const hardRows = hardWords.slice(0, 3).map((w, i) => {
        const isSaved = savedSet.has(w);
        return `<div class="gm1-hard-row">
          <span class="gm1-hard-row__txt">${esc(w)}</span>
          <button type="button" class="gm1-hard-btn${isSaved ? ' is-saved' : ''}" data-save-card="${esc(w)}" data-save-kind="수수께끼·속담" id="rd-save-${i}">
            ${icon(isSaved ? 'check' : 'cards', { size: 'xs' })}
            <span>${isSaved ? '담았어요' : '카드에 담기'}</span>
          </button>
        </div>`;
      }).join('');

      root.querySelector('#gm2-riddle-root').innerHTML = `<div class="gm1-shell" data-gm1-result>
        <section class="gm1-hero-box" data-type="lips" data-stagger aria-label="수수께끼·속담 랭킹전 결과">
          <span class="gm1-meta-line" data-tone="lips">수수께끼·속담 랭킹전 · ${RANK_SEASON.daysLeft}일 남음</span>
          ${doka({ pose: score >= 12 ? 'cheer' : 'happy', size: 104, label: '도카' })}
          <h1 class="gm1-title">${score >= 12 ? '재치 있게 잘 이어 냈어요!' : '90초 랭킹전을 마쳤어요'}</h1>
          <div class="gm1-result-score">
            <span class="gm1-result-num num">${score}</span>
            <span class="gm1-result-unit">/ ${RANK_LEN}문제</span>
          </div>
          ${saved.isNewBest ? `<span class="gm1-new-badge">${icon('check-circle', { size: 'xs', fill: true })}<span>새 주간 최고 기록!</span></span>` : ''}
          <div class="gm1-stat-pair">
            <div class="gm1-stat-box">
              <span class="gm1-stat-box__k">내 주간 최고</span>
              <span class="gm1-stat-box__v num" style="font-size:19px">${RANK_GAMES.riddle.formatScore(saved.bestScore)}</span>
            </div>
            <div class="gm1-stat-box">
              <span class="gm1-stat-box__k">이번 주 구역</span>
              <span class="gm1-stat-box__v num" style="font-size:19px">${esc(nb.zoneText)}</span>
            </div>
          </div>
        </section>

        <section class="gm1-card" data-stagger aria-label="내 리그 앞뒤 순위와 어려웠던 말">
          <div style="display:flex;flex-direction:column;gap:10px">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:8px">
              <h2 class="t-section">내 리그 앞뒤 순위</h2>
              <a class="btn-head-link" style="font-size:15px;padding:8px 14px" href="#/rank/board?game=riddle">리더보드 ›</a>
            </div>
            ${nb.html}
          </div>

          <div style="display:flex;flex-direction:column;gap:8px">
            <h2 class="t-section">어려웠던 말 ${hardWords.slice(0, 3).length}개</h2>
            <div class="gm1-hard-list">${hardRows}</div>
          </div>

          <div class="gm1-actions">
            ${button({ label: '랭킹전 한 판 더', variant: 'primary', icon: 'replay', id: 'gm2-btn-replay', block: true })}
            <div class="gm1-actions-sub">
              ${button({ label: '리더보드', variant: 'secondary', icon: 'chart', href: '#/rank/board?game=riddle', block: true })}
              ${button({ label: '놀이로 돌아가기', variant: 'secondary', href: '#/play', block: true })}
            </div>
          </div>
        </section>
      </div>`;

      bindSaveCardButtons(root);
      root.querySelector('#gm2-btn-replay')?.addEventListener('click', () => {
        haptic('select');
        drawStart();
      });
      staggerIn(root);
      return;
    }

    const { best, isNew } = saveBest('riddle', score);
    root.querySelector('#gm2-riddle-root').innerHTML = renderResultScreen({
      title: '수수께끼 · 속담',
      score,
      unit: ` / ${PRACTICE_LEN}문제`,
      best,
      isNewBest: isNew,
      type: 'lips',
      hardWords,
    });

    bindResultScreen(root, {
      score,
      note: '수수께끼·속담',
      onReplay() {
        sessionOffset = (sessionOffset + PRACTICE_LEN) % Math.max(1, filteredPool().length);
        startSession();
      },
    });
    staggerIn(root);
  };

  drawStart();
  return () => {
    disposed = true;
    clearTimers();
  };
}
