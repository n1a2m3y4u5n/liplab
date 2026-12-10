// G6 · 스무고개 — 2D 도카가 "네"/"아니요"를 소리와 입모양으로 답하고 단서 수첩에 모으는 추리 놀이 · 150정답 (games.json)
import { icon, esc } from '../components.js';
import { haptic, staggerIn } from '../motion.js';
import { TWENTY_ITEMS } from './play-gm2-data.js';
import {
  ensureGm2Css, clearStaleToasts, getBest, saveBest, speakKo,
  renderDokaFull, renderLipGuideHtml, updateLipGuide,
  celebrateHit, gentleRetry, renderResultScreen, bindResultScreen,
  unlockNextDokaItem, pickSessionItems,
} from './play-gm2-common.js';

const SESSION_LEN = 4;

const CATEGORY_QUESTIONS = {
  음식: '먹을 수 있는 음식인가요?',
  생활용품: '집에서 자주 쓰는 물건인가요?',
  교통: '이동할 때 타거나 쓰는 것인가요?',
  장소: '사람이 찾아가는 장소인가요?',
  자연: '자연 속에서 볼 수 있나요?',
  동물: '살아 움직이는 동물인가요?',
  옷: '몸에 입거나 걸치는 것인가요?',
  취미: '여가나 취미에 쓰나요?',
  도구: '무언가 만들거나 고치는 도구인가요?',
};

function hintToQuestion(hint) {
  const clean = String(hint || '').replace(/[.?!]$/, '').trim();
  if (clean.endsWith('이에요') || clean.endsWith('예요')) {
    return `${clean.slice(0, -3)}인가요?`;
  }
  if (clean.endsWith('어요') || clean.endsWith('아요') || clean.endsWith('해요')) {
    return `${clean.slice(0, -1)}나요?`;
  }
  return `${clean} 맞나요?`;
}

function buildQuestions(item, seed) {
  const allCats = Object.keys(CATEGORY_QUESTIONS);
  const wrongCat = allCats[(allCats.indexOf(item.category) + 2 + (seed % 4)) % allCats.length];
  const qs = [
    { id: 'q1', text: CATEGORY_QUESTIONS[item.category] || '우리 주변에 있는 것인가요?', yes: true, shortClue: `${item.category} 쪽`, reply: `네! ${item.category} 쪽이에요.` },
    { id: 'q2', text: CATEGORY_QUESTIONS[wrongCat] || '바다에서만 볼 수 있나요?', yes: false, shortClue: `${wrongCat} 아님`, reply: `아니요, ${wrongCat}은 아니에요.` },
    { id: 'q3', text: hintToQuestion(item.hints[0]), yes: true, shortClue: item.hints[0].slice(0, 14), reply: `네! ${item.hints[0]}` },
    { id: 'q4', text: hintToQuestion(item.hints[1]), yes: true, shortClue: item.hints[1].slice(0, 14), reply: `네! ${item.hints[1]}` },
  ];
  return seed % 2 === 1 ? [qs[1], qs[0], qs[2], qs[3]] : qs;
}

function buildAnswerOptions(item, seed) {
  const sameCat = TWENTY_ITEMS.filter((x) => x.category === item.category && x.answer !== item.answer);
  const other = TWENTY_ITEMS.filter((x) => x.category !== item.category && x.answer !== item.answer);
  const pool = [...sameCat, ...other];
  const distractors = [];
  for (let i = 0; distractors.length < 3 && i < pool.length; i++) {
    const pick = pool[(seed * 7 + i * 5) % pool.length];
    if (!distractors.includes(pick.answer)) distractors.push(pick.answer);
  }
  const all = [item.answer, ...distractors];
  const rot = (seed + item.answer.length) % 4;
  return all.map((_, i) => all[(i + rot) % 4]);
}

function dokaMouthFromViseme(frame) {
  const jaw = Math.max(0, Math.min(1, frame?.jaw ?? 0.08));
  const round = Math.max(0, Math.min(1, frame?.round ?? 0));
  const w = 18 - round * 6;
  const open = 6 + jaw * 18;
  return `M${(140 - w).toFixed(1)} 148 Q140 ${(148 + open).toFixed(1)} ${(140 + w).toFixed(1)} 148`;
}

export function render() {
  ensureGm2Css();
  return `<div class="page gm2-page" id="gm2-twenty-root"></div>`;
}

export function mount(root, ctx) {
  clearStaleToasts();
  let sessionOffset = 0;
  let items = pickSessionItems(TWENTY_ITEMS, SESSION_LEN, sessionOffset);
  let idx = 0;
  let score = 0;
  let tab = 'ask'; // ask | guess
  let showLipBox = true; // 기본으로 입모양·음절 단서 표시!
  let askedMap = {};
  let clues = [];
  let dokaPose = 'think';
  let dokaSpeech = '질문 단추를 눌러 물어봐 주세요!';
  let dokaTone = '';
  let lastSpoken = '무엇일까요';
  let solved = false;
  let missedWords = [];
  let stopAudio = () => {};
  let nextTimer = 0;

  const clearTimers = () => {
    stopAudio();
    clearTimeout(nextTimer);
    nextTimer = 0;
  };

  const speakDoka = (shortAns, fullText) => {
    stopAudio();
    lastSpoken = shortAns;
    const dokaSvg = root.querySelector('#gm2-tq-doka');
    const lipBox = root.querySelector('#gm2-tq-lip');
    stopAudio = speakKo(`${shortAns}. ${fullText}`, {
      rate: 0.94,
      onFrame: (f) => {
        if (dokaSvg) {
          const m = dokaSvg.querySelector('.gm2-doka-mouth');
          if (m) m.setAttribute('d', dokaMouthFromViseme(f));
        }
        updateLipGuide(lipBox, f);
      },
      onSyllable: (s) => updateLipGuide(lipBox, null, s),
    });
  };

  const resetQuestionState = () => {
    tab = 'ask';
    askedMap = {};
    clues = [];
    dokaPose = 'think';
    dokaSpeech = '무엇을 생각하고 있을까요? 질문해 보세요!';
    dokaTone = '';
    lastSpoken = '질문해 보세요';
    solved = false;
  };

  const drawStart = () => {
    clearTimers();
    ctx.setFocusProgress(0, SESSION_LEN);
    const best = getBest('twenty', 0);

    root.querySelector('#gm2-twenty-root').innerHTML = `
      <div class="gm2-grid">
        <section class="gm2-start-hero v4-wash" data-type="speak" data-stagger aria-label="스무고개 도카 소개">
          <span class="gm2-tag" data-type="speak">도카와 추리 · ${TWENTY_ITEMS.length}정답</span>
          <h1 class="gm2-h1">도카의 스무고개</h1>
          <div class="gm2-start-art">${renderDokaFull({ pose: 'think', size: 190, label: '문제 내는 도카' })}</div>
        </section>

        <section class="gm2-start-panel" data-stagger aria-label="스무고개 시작">
          <h2 class="gm2-h2">질문하면 도카가 네·아니요로 답해요</h2>
          <p class="gm2-lead">도카의 소리와 입모양을 보고 단서를 모아 정답을 맞혀 보세요. 한 판에 4문제예요.</p>
          <div class="gm2-start-meta">
            <div class="gm2-stat-box">
              <span class="gm2-stat-box__label">내 최고 기록</span>
              <span class="gm2-stat-box__val num">${best} / ${SESSION_LEN}문제</span>
            </div>
            <div class="gm2-stat-box">
              <span class="gm2-stat-box__label">준비된 정답</span>
              <span class="gm2-stat-box__val num">${TWENTY_ITEMS.length}개</span>
            </div>
          </div>
          <button type="button" class="btn btn-primary" id="gm2-tq-start" data-ripple>
            ${icon('play', { size: 'sm', fill: true })}
            <span>스무고개 시작</span>
          </button>
        </section>
      </div>
    `;

    root.querySelector('#gm2-tq-start')?.addEventListener('click', () => {
      haptic('select');
      idx = 0;
      score = 0;
      missedWords = [];
      items = pickSessionItems(TWENTY_ITEMS, SESSION_LEN, sessionOffset);
      resetQuestionState();
      drawPlay();
    });
    staggerIn(root);
  };

  const drawPlay = () => {
    const item = items[idx];
    const questions = buildQuestions(item, idx + sessionOffset);
    const options = buildAnswerOptions(item, idx + sessionOffset);
    const askedCount = Object.keys(askedMap).length;
    ctx.setFocusProgress(idx + 1, SESSION_LEN);

    const cluesHtml = clues.length
      ? `<div class="gm2-clue-log" aria-label="모은 단서">
          ${clues.map((c) => `<span class="gm2-clue-chip ${c.yes ? 'is-yes' : 'is-no'}">${c.yes ? '네' : '아니요'} · ${esc(c.text)}</span>`).join('')}
        </div>`
      : '';

    const rightPanelBody = tab === 'ask'
      ? `<div class="gm2-q-list" role="group" aria-label="질문 고르기">
          ${questions.map((q) => {
            const asked = askedMap[q.id];
            return `<button type="button" class="gm2-q-btn${asked ? ' is-asked' : ''}" data-qid="${q.id}" data-ripple>
              <span>${esc(q.text)}</span>
              ${asked ? `<span class="gm2-q-ans ${q.yes ? 'is-yes' : 'is-no'}">${q.yes ? '네' : '아니요'}</span>` : icon('chat', { size: 'xs' })}
            </button>`;
          }).join('')}
        </div>`
      : `<div class="gm2-tiles" role="group" aria-label="정답 고르기">
          ${options.map((o, i) => `
            <button type="button" class="gm2-tile" data-guess="${esc(o)}" data-ripple>
              <span class="gm2-tile__num num">${i + 1}</span>
              <span class="gm2-tile__txt">${esc(o)}</span>
            </button>
          `).join('')}
        </div>`;

    root.querySelector('#gm2-twenty-root').innerHTML = `
      <div class="gm2-grid">
        <section class="gm2-stage-card v4-wash" data-type="speak" aria-label="도카의 대답 무대">
          <div class="gm2-stage-top">
            <span class="gm2-tag" data-type="speak">질문 ${askedCount}회 · ${idx + 1}/${SESSION_LEN}</span>
            <span class="gm2-best-pill num">맞힘 ${score}문제</span>
          </div>
          <div class="gm2-twenty-stage">
            ${renderDokaFull({ pose: dokaPose, size: 170, id: 'gm2-tq-doka', label: '대답하는 2D 도카' })}
            ${showLipBox
              ? renderLipGuideHtml(dokaSpeech, { id: 'gm2-tq-lip', active: true })
              : `<div class="gm2-speech-bubble${dokaTone ? ` is-${dokaTone}` : ''}" id="gm2-tq-bubble" role="status" aria-live="polite">${esc(dokaSpeech)}</div>`}
          </div>
          <div class="gm2-ctrl-bar">
            <button type="button" class="gm2-ctrl-btn" id="gm2-tq-replay" data-ripple>
              ${icon('speaker', { size: 'sm', fill: true })}
              <span>다시 듣기</span>
            </button>
            <button type="button" class="gm2-ctrl-btn" id="gm2-tq-lip-toggle" aria-pressed="${showLipBox}" data-ripple>
              ${icon('lips', { size: 'sm' })}
              <span>${showLipBox ? '말풍선으로 보기' : '입모양 보기'}</span>
            </button>
          </div>
        </section>

        <section class="gm2-card" aria-label="질문과 정답 선택">
          <div class="gm2-mode-tabs" role="group" aria-label="질문 또는 정답 고르기">
            <button type="button" class="gm2-mode-tab" data-tab="ask" aria-pressed="${tab === 'ask'}" data-ripple>1. 질문하기</button>
            <button type="button" class="gm2-mode-tab" data-tab="guess" aria-pressed="${tab === 'guess'}" data-ripple>2. 정답 고르기</button>
          </div>
          ${cluesHtml}
          ${rightPanelBody}
          <div class="gm2-feedback" id="gm2-tq-fb" role="status" aria-live="polite" hidden></div>
        </section>
      </div>
    `;

    root.querySelectorAll('[data-tab]').forEach((b) => {
      b.addEventListener('click', () => {
        tab = b.dataset.tab;
        haptic('select');
        drawPlay();
      });
    });

    root.querySelectorAll('[data-qid]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (solved) return;
        const q = questions.find((x) => x.id === btn.dataset.qid);
        if (!q) return;
        if (!askedMap[q.id]) {
          askedMap[q.id] = true;
          clues.push({ yes: q.yes, text: q.shortClue });
        }
        dokaPose = q.yes ? 'happy' : 'base';
        dokaTone = q.yes ? 'yes' : 'no';
        dokaSpeech = q.reply;
        haptic('select');
        drawPlay();
        speakDoka(q.yes ? '네' : '아니요', q.reply);
      });
    });

    root.querySelectorAll('[data-guess]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (solved) return;
        const picked = btn.dataset.guess;
        const fb = root.querySelector('#gm2-tq-fb');
        if (picked === item.answer) {
          solved = true;
          score += 1;
          dokaPose = 'cheer';
          dokaTone = 'yes';
          dokaSpeech = `정답이에요! 바로 ‘${item.answer}’였어요!`;
          celebrateHit(btn);
          if (fb) {
            fb.hidden = false;
            fb.className = 'gm2-feedback is-ok';
            fb.textContent = `맞혔어요! ‘${item.answer}’`;
          }
          speakDoka('정답이에요', item.answer);
          nextTimer = window.setTimeout(() => {
            if (idx + 1 < SESSION_LEN) {
              idx += 1;
              resetQuestionState();
              drawPlay();
            } else {
              drawResult();
            }
          }, 950);
        } else {
          if (!missedWords.includes(item.answer)) missedWords.push(item.answer);
          gentleRetry(btn);
          dokaPose = 'base';
          dokaTone = 'no';
          dokaSpeech = `힌트 하나 더! ${item.hints[2]}`;
          if (fb) {
            fb.hidden = false;
            fb.className = 'gm2-feedback is-retry';
            fb.innerHTML = `<span>힌트 · ${esc(item.hints[2])}</span><button type="button" class="btn btn-head-link" id="gm2-tq-fb-listen">다시 듣기</button>`;
            fb.querySelector('#gm2-tq-fb-listen')?.addEventListener('click', () => speakDoka('아니요', item.hints[2]));
          }
          speakDoka('아니요', item.hints[2]);
        }
      });
    });

    root.querySelector('#gm2-tq-replay')?.addEventListener('click', () => {
      haptic('select');
      speakDoka(lastSpoken, dokaSpeech);
    });
    root.querySelector('#gm2-tq-lip-toggle')?.addEventListener('click', () => {
      showLipBox = !showLipBox;
      haptic('select');
      drawPlay();
      if (showLipBox) speakDoka(lastSpoken, dokaSpeech);
    });
  };

  const drawResult = () => {
    clearTimers();
    ctx.setFocusProgress(SESSION_LEN, SESSION_LEN);
    const { best, isNew } = saveBest('twenty', score);
    const unlocked = unlockNextDokaItem();
    const hardWords = missedWords.length
      ? missedWords.slice(0, 3)
      : items.slice(0, 3).map((x) => x.answer);

    root.querySelector('#gm2-twenty-root').innerHTML = renderResultScreen({
      title: '스무고개',
      score,
      unit: ` / ${SESSION_LEN}문제`,
      best,
      isNewBest: isNew,
      type: 'speak',
      hardWords,
      unlockedItem: unlocked,
    });

    bindResultScreen(root, {
      score,
      note: '스무고개',
      onReplay() {
        sessionOffset = (sessionOffset + SESSION_LEN) % TWENTY_ITEMS.length;
        idx = 0;
        score = 0;
        missedWords = [];
        items = pickSessionItems(TWENTY_ITEMS, SESSION_LEN, sessionOffset);
        resetQuestionState();
        drawPlay();
      },
    });
    staggerIn(root);
  };

  drawStart();
  return () => clearTimers();
}
