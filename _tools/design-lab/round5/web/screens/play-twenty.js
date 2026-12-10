// G6 · 스무고개 — 연습(4문제·소리/무음 입모양 선택) / 랭킹전(소리 끔·도카 입모양+글·주간 5문제·적게 물은 질문 수 합계) · 150정답 (games.json)
import { button, doka, icon, esc } from '../components.js';
import { haptic, staggerIn } from '../motion.js';
import { RANK_SEASON } from '../data.js';
import { TWENTY_ITEMS } from './play-gm2-data.js';
import {
  ensureGm1CSS, getSavedCardSet, bindSaveCardButtons, renderRankNeighborsBlock,
} from './play-gm1-shared.js';
import { RANK_GAMES, getGameRankRecord, saveGameRankResult } from './play-rank-data.js';
import {
  ensureGm2Css, clearStaleToasts, getBest, saveBest, speakKo,
  renderDokaFull, renderLipGuideHtml, updateLipGuide,
  celebrateHit, gentleRetry, renderResultScreen, bindResultScreen,
  pickSessionItems,
} from './play-gm2-common.js';

const PRACTICE_LEN = 4;
const RANK_LEN = 5;
const WEEKLY_TWENTY_SET = Array.from({ length: RANK_LEN }, (_, i) => TWENTY_ITEMS[(i * 29 + 7) % TWENTY_ITEMS.length]);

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

const FEATURE_QUESTIONS = {
  음식: ['차갑게 먹거나 시원한 편인가요?', '따뜻하게 조리해서 먹는 편인가요?'],
  생활용품: ['욕실이나 세면대 근처에서 쓰나요?', '손에 들고 매일 사용하는 물건인가요?'],
  교통: ['여러 사람이 함께 타는 대중교통인가요?', '바퀴가 달려 길이나 선로를 달리나요?'],
  장소: ['건물 안에서 볼일을 보는 곳인가요?', '야외에서 바람을 쐬는 공간인가요?'],
  자연: ['하늘이나 날씨와 관련된 것인가요?', '계절에 따라 모습이 뚜렷이 변하나요?'],
  동물: ['네 발로 걷거나 뛰어다니나요?', '물이나 하늘 가까이에서 자주 보나요?'],
  옷: ['추운 날씨에 몸을 따뜻하게 해 주나요?', '외출할 때 챙겨 입거나 신나요?'],
  취미: ['소리를 내거나 손으로 직접 만드나요?', '실내에서 차분히 즐길 수 있나요?'],
  도구: ['집안일이나 수리에 자주 쓰나요?', '측정하거나 살펴보는 데 쓰나요?'],
};

function hintToQuestion(hint) {
  const clean = String(hint || '').replace(/[.?!]$/, '').trim();
  if (/이에요$|예요$/.test(clean)) return `${clean.replace(/(이에요|예요)$/, '')}인가요?`;
  if (/있어요$/.test(clean)) return `${clean.replace(/있어요$/, '있나요')}?`;
  if (/없어요$/.test(clean)) return `${clean.replace(/없어요$/, '없나요')}?`;
  if (/해요$/.test(clean)) return `${clean.replace(/해요$/, '하나요')}?`;
  if (/돼요$/.test(clean)) return `${clean.replace(/돼요$/, '되나요')}?`;
  if (/담아요$/.test(clean)) return `${clean.replace(/담아요$/, '담나요')}?`;
  if (/비벼요$/.test(clean)) return `${clean.replace(/비벼요$/, '비비나요')}?`;
  if (/올려요$/.test(clean)) return `${clean.replace(/올려요$/, '올리나요')}?`;
  if (/써요$/.test(clean)) return `${clean.replace(/써요$/, '쓰나요')}?`;
  if (/가요$/.test(clean)) return `${clean.replace(/가요$/, '가나요')}?`;
  if (/와요$/.test(clean)) return `${clean.replace(/와요$/, '오나요')}?`;
  if (/나요$/.test(clean)) return `${clean}?`;
  if (/어요$|아요$/.test(clean)) return `${clean.replace(/(어요|아요)$/, '나요')}?`;
  if (/요$/.test(clean)) return `${clean.slice(0, -1)}나요?`;
  return `${clean}인가요?`;
}

function summarizeClue(hint) {
  const s = String(hint || '').replace(/[.?!]$/, '').trim();
  return s.length > 16 ? `${s.slice(0, 15)}…` : s;
}

function buildQuestions(item, seed) {
  const allCats = Object.keys(CATEGORY_QUESTIONS);
  const wrongCat = allCats[(allCats.indexOf(item.category) + 2 + (seed % 4)) % allCats.length];
  const featPair = FEATURE_QUESTIONS[item.category] || ['일상에서 자주 접하는 것인가요?', '손으로 직접 들고 쓰나요?'];
  const h0 = item.hints[0] || '';
  const h1 = item.hints[1] || '';
  const isWarmOrIndoor = /따뜻|뜨거|끓|굽|집|실내|부엌|욕실|겨울|가을|손/.test(`${h0} ${h1}`);
  const qs = [
    { id: 'q1', text: CATEGORY_QUESTIONS[item.category] || '우리 주변에 있는 것인가요?', yes: true, shortClue: `${item.category} 쪽`, reply: `네! ${item.category} 쪽이에요.` },
    { id: 'q2', text: CATEGORY_QUESTIONS[wrongCat] || '바다에서만 볼 수 있나요?', yes: false, shortClue: `${wrongCat} 아님`, reply: `아니요, ${wrongCat}은 아니에요.` },
    { id: 'q3', text: featPair[0], yes: !isWarmOrIndoor, shortClue: summarizeClue(h0), reply: `${!isWarmOrIndoor ? '네!' : '아니요, 오히려'} ${h0}` },
    { id: 'q4', text: featPair[1], yes: isWarmOrIndoor, shortClue: summarizeClue(h1), reply: `${isWarmOrIndoor ? '네!' : '아니요, 참고로'} ${h1}` },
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
  ensureGm1CSS();
  ensureGm2Css();
  return `<div class="page gm2-page" id="gm2-twenty-root"></div>`;
}

export function mount(root, ctx) {
  clearStaleToasts();
  let mode = ctx?.query?.get('mode') === 'rank' ? 'rank' : 'practice';
  let mutePractice = false; // 연습에서 '입모양+글(소리 끔)' 선택 시 실제 음소거
  let sessionOffset = 0;
  let items = pickSessionItems(TWENTY_ITEMS, PRACTICE_LEN, sessionOffset);
  let idx = 0;
  let score = 0;
  let totalQuestions = 0; // 랭킹전: 적게 물은 질문 수 합계
  let startedAt = 0;
  let tab = 'ask'; // ask | guess
  let showLipBox = true;
  let askedMap = {};
  let clues = [];
  let dokaPose = 'think';
  let dokaSpeech = '질문 단추를 눌러 물어봐 주세요!';
  let dokaTone = '';
  let solved = false;
  let missedWords = [];
  let stopAudio = () => {};
  let nextTimer = 0;

  const isSilentMode = () => mode === 'rank' || mutePractice;
  const sessionLen = () => (mode === 'rank' ? RANK_LEN : PRACTICE_LEN);

  const clearTimers = () => {
    stopAudio();
    clearTimeout(nextTimer);
    nextTimer = 0;
  };

  const speakDoka = (fullText) => {
    stopAudio();
    const dokaSvg = root.querySelector('#gm2-tq-doka');
    const lipBox = root.querySelector('#gm2-tq-lip');
    stopAudio = speakKo(fullText, {
      rate: 0.94,
      silentAudio: isSilentMode(),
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
    solved = false;
  };

  const drawStart = () => {
    clearTimers();
    const len = sessionLen();
    ctx.setFocusProgress(0, len);
    const best = getBest('twenty', 0);
    const isRank = mode === 'rank';
    const rankCfg = RANK_GAMES.twenty;
    const rankRec = getGameRankRecord('twenty');
    const rankBestTxt = rankRec.hasPlayed && rankRec.bestScore !== null ? rankCfg.formatScore(rankRec.bestScore) : '참여 전';

    root.querySelector('#gm2-twenty-root').innerHTML = `
      <div class="gm2-grid">
        <section class="gm2-start-hero v4-wash" data-type="speak" data-stagger aria-label="스무고개 도카 소개">
          <span class="gm2-tag" data-type="speak">${isRank ? rankCfg.ruleLine : `도카와 추리 · ${TWENTY_ITEMS.length}정답`}</span>
          <h1 class="gm2-h1">도카의 스무고개</h1>
          <div class="gm2-start-art">${renderDokaFull({ pose: 'think', size: 176, label: '문제 내는 도카' })}</div>
        </section>

        <section class="gm2-start-panel" data-stagger aria-label="스무고개 모드와 시작">
          <h2 class="gm2-h2">모드 고르기</h2>
          <div class="gm3-mode-pair" role="group" aria-label="연습 또는 랭킹전">
            <button type="button" class="gm3-mode-tile" data-tq-mode="practice" aria-pressed="${!isRank}" data-ripple>
              <div class="gm3-mode-tile__top">
                <span class="gm3-mode-tile__title">연습</span>
                ${icon('question', { size: 'xs' })}
              </div>
              <span class="gm3-mode-tile__rule">150정답 중 4문제 · 자유롭게 질문</span>
            </button>
            <button type="button" class="gm3-mode-tile" data-tq-mode="rank" aria-pressed="${isRank}" data-ripple>
              <div class="gm3-mode-tile__top">
                <span class="gm3-mode-tile__title">랭킹전</span>
                ${icon('chart', { size: 'xs' })}
              </div>
              <span class="gm3-mode-tile__rule">${esc(rankCfg.ruleLine)}</span>
            </button>
          </div>

          ${!isRank ? `
            <div class="gm2-mode-tabs" role="group" aria-label="도카 대답 방식">
              <button type="button" class="gm2-mode-tab" data-tq-sound="0" aria-pressed="${!mutePractice}" data-ripple>소리 + 입모양</button>
              <button type="button" class="gm2-mode-tab" data-tq-sound="1" aria-pressed="${mutePractice}" data-ripple>입모양 + 글 (소리 끔)</button>
            </div>
          ` : `
            <div class="gm3-rank-rule-bar">
              ${icon('speaker-off', { size: 'xs' })}
              <span>적게 물을수록 상위 · 오답 시 질문 +2회</span>
            </div>
          `}

          <div class="gm2-start-meta">
            <div class="gm2-stat-box">
              <span class="gm2-stat-box__label">${isRank ? '이번 주 최소 질문' : '내 최고 기록'}</span>
              <span class="gm2-stat-box__val num" style="font-size:20px">${isRank ? esc(rankBestTxt) : `${best} / ${PRACTICE_LEN}문제`}</span>
            </div>
            <div class="gm2-stat-box">
              <span class="gm2-stat-box__label">${isRank ? '주간 고정 문제' : '준비된 정답'}</span>
              <span class="gm2-stat-box__val num" style="font-size:20px">${isRank ? `${RANK_LEN}문제` : `${TWENTY_ITEMS.length}개`}</span>
            </div>
          </div>

          <button type="button" class="btn btn-primary" id="gm2-tq-start" data-ripple>
            ${icon('play', { size: 'sm', fill: true })}
            <span>${isRank ? '랭킹전 5문제 시작' : '스무고개 시작'}</span>
          </button>
          ${isRank ? `<a class="btn btn-secondary" href="#/rank/board?game=twenty" data-ripple><span>리더보드 보기</span></a>` : ''}
        </section>
      </div>
    `;

    root.querySelectorAll('[data-tq-mode]').forEach((b) => {
      b.addEventListener('click', () => {
        mode = b.dataset.tqMode === 'rank' ? 'rank' : 'practice';
        haptic('select');
        drawStart();
      });
    });
    root.querySelectorAll('[data-tq-sound]').forEach((b) => {
      b.addEventListener('click', () => {
        mutePractice = b.dataset.tqSound === '1';
        haptic('select');
        drawStart();
      });
    });
    root.querySelector('#gm2-tq-start')?.addEventListener('click', () => {
      haptic('select');
      startSession();
    });
    staggerIn(root);
  };

  const startSession = () => {
    idx = 0;
    score = 0;
    totalQuestions = 0;
    startedAt = performance.now();
    missedWords = [];
    showLipBox = true;
    items = mode === 'rank'
      ? WEEKLY_TWENTY_SET.slice()
      : pickSessionItems(TWENTY_ITEMS, PRACTICE_LEN, sessionOffset);
    resetQuestionState();
    drawPlay();
  };

  const drawPlay = () => {
    const item = items[idx];
    const len = sessionLen();
    const isRank = mode === 'rank';
    const seed = isRank ? idx + 11 : idx + sessionOffset;
    const questions = buildQuestions(item, seed);
    const options = buildAnswerOptions(item, seed);
    const askedCount = Object.keys(askedMap).length;
    ctx.setFocusProgress(idx + 1, len);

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
            <span class="gm2-tag" data-type="speak">${isRank ? `소리 꺼짐 · ${idx + 1}/${len}문제` : `질문 ${askedCount}회 · ${idx + 1}/${len}`}</span>
            <span class="gm2-best-pill num">${isRank ? `누적 질문 ${totalQuestions}회` : `맞힘 ${score}문제`}</span>
          </div>
          <div class="gm2-twenty-stage">
            ${renderDokaFull({ pose: dokaPose, size: 170, id: 'gm2-tq-doka', label: '대답하는 2D 도카' })}
            ${(isRank || showLipBox)
              ? renderLipGuideHtml(dokaSpeech, { id: 'gm2-tq-lip', active: true })
              : `<div class="gm2-speech-bubble${dokaTone ? ` is-${dokaTone}` : ''}" id="gm2-tq-bubble" role="status" aria-live="polite">${esc(dokaSpeech)}</div>`}
          </div>
          <div class="gm2-ctrl-bar${isRank ? ' is-single' : ''}">
            <button type="button" class="gm2-ctrl-btn" id="gm2-tq-replay" data-ripple>
              ${icon(isSilentMode() ? 'replay' : 'speaker', { size: 'sm', fill: true })}
              <span>${isSilentMode() ? '입모양 다시 보기' : '다시 듣기'}</span>
            </button>
            ${!isRank ? `<button type="button" class="gm2-ctrl-btn" id="gm2-tq-lip-toggle" aria-pressed="${showLipBox}" data-ripple>
              ${icon('lips', { size: 'sm' })}
              <span>${showLipBox ? '말풍선으로 보기' : '입모양 보기'}</span>
            </button>` : ''}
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

    root.querySelector('#gm2-tq-to-guess')?.addEventListener('click', () => {
      tab = tab === 'ask' ? 'guess' : 'ask';
      haptic('select');
      drawPlay();
    });

    root.querySelectorAll('[data-qid]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (solved) return;
        const q = questions.find((x) => x.id === btn.dataset.qid);
        if (!q) return;
        if (!askedMap[q.id]) {
          askedMap[q.id] = true;
          totalQuestions += 1;
          clues.push({ yes: q.yes, text: q.shortClue });
        }
        dokaPose = q.yes ? 'happy' : 'base';
        dokaTone = q.yes ? 'yes' : 'no';
        dokaSpeech = q.reply;
        haptic('select');
        drawPlay();
        speakDoka(q.reply);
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
          speakDoka(`정답이에요! ${item.answer}`);
          nextTimer = window.setTimeout(() => {
            if (idx + 1 < len) {
              idx += 1;
              resetQuestionState();
              drawPlay();
            } else {
              drawResult();
            }
          }, 900);
        } else {
          if (isRank) totalQuestions += 2;
          if (!missedWords.includes(item.answer)) missedWords.push(item.answer);
          gentleRetry(btn);
          dokaPose = 'base';
          dokaTone = 'no';
          dokaSpeech = `힌트 하나 더! ${item.hints[2]}`;
          const pill = root.querySelector('.gm2-best-pill');
          if (isRank && pill) pill.textContent = `누적 질문 ${totalQuestions}회`;
          if (fb) {
            fb.hidden = false;
            fb.className = 'gm2-feedback is-retry';
            fb.innerHTML = `<span>${isRank ? '오답(+2회) · ' : '힌트 · '}${esc(item.hints[2])}</span><button type="button" class="btn btn-head-link" id="gm2-tq-fb-listen">${isSilentMode() ? '다시 보기' : '다시 듣기'}</button>`;
            fb.querySelector('#gm2-tq-fb-listen')?.addEventListener('click', () => speakDoka(item.hints[2]));
          }
          speakDoka(item.hints[2]);
        }
      });
    });

    root.querySelector('#gm2-tq-replay')?.addEventListener('click', () => {
      haptic('select');
      speakDoka(dokaSpeech);
    });
    root.querySelector('#gm2-tq-lip-toggle')?.addEventListener('click', () => {
      showLipBox = !showLipBox;
      haptic('select');
      drawPlay();
      if (showLipBox) speakDoka(dokaSpeech);
    });
  };

  const drawResult = () => {
    clearTimers();
    const len = sessionLen();
    ctx.setFocusProgress(len, len);
    const elapsedSec = Math.max(1, (performance.now() - startedAt) / 1000);
    const hardWords = missedWords.length
      ? missedWords.slice(0, 3)
      : items.slice(0, 3).map((x) => x.answer);

    if (mode === 'rank') {
      const finalCount = Math.max(1, totalQuestions);
      const saved = saveGameRankResult('twenty', finalCount, elapsedSec);
      const nb = renderRankNeighborsBlock('twenty');
      const savedSet = getSavedCardSet();
      const hardRows = hardWords.slice(0, 3).map((w, i) => {
        const isSaved = savedSet.has(w);
        return `<div class="gm1-hard-row">
          <span class="gm1-hard-row__txt">${esc(w)}</span>
          <button type="button" class="gm1-hard-btn${isSaved ? ' is-saved' : ''}" data-save-card="${esc(w)}" data-save-kind="스무고개" id="tq-save-${i}">
            ${icon(isSaved ? 'check' : 'cards', { size: 'xs' })}
            <span>${isSaved ? '담았어요' : '카드에 담기'}</span>
          </button>
        </div>`;
      }).join('');

      root.querySelector('#gm2-twenty-root').innerHTML = `<div class="gm1-shell" data-gm1-result>
        <section class="gm1-hero-box" data-type="speak" data-stagger aria-label="스무고개 랭킹전 결과">
          <span class="gm1-meta-line">스무고개 랭킹전 · ${RANK_SEASON.daysLeft}일 남음</span>
          ${doka({ pose: finalCount <= 12 ? 'cheer' : 'happy', size: 104, label: '도카' })}
          <h1 class="gm1-title">주간 5문제를 모두 맞혔어요!</h1>
          <div class="gm1-result-score">
            <span class="gm1-result-num num">${finalCount}</span>
            <span class="gm1-result-unit">회 질문</span>
          </div>
          ${saved.isNewBest ? `<span class="gm1-new-badge">${icon('check-circle', { size: 'xs', fill: true })}<span>새 최소 질문 기록!</span></span>` : ''}
          <div class="gm1-stat-pair">
            <div class="gm1-stat-box">
              <span class="gm1-stat-box__k">내 주간 최고</span>
              <span class="gm1-stat-box__v num" style="font-size:19px">${RANK_GAMES.twenty.formatScore(saved.bestScore)}</span>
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
              <a class="btn-head-link" style="font-size:15px;padding:8px 14px" href="#/rank/board?game=twenty">리더보드 ›</a>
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
              ${button({ label: '리더보드', variant: 'secondary', icon: 'chart', href: '#/rank/board?game=twenty', block: true })}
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

    const { best, isNew } = saveBest('twenty', score);
    root.querySelector('#gm2-twenty-root').innerHTML = renderResultScreen({
      title: '스무고개',
      score,
      unit: ` / ${PRACTICE_LEN}문제`,
      best,
      isNewBest: isNew,
      type: 'speak',
      hardWords,
    });

    bindResultScreen(root, {
      score,
      note: '스무고개',
      onReplay() {
        sessionOffset = (sessionOffset + PRACTICE_LEN) % TWENTY_ITEMS.length;
        startSession();
      },
    });
    staggerIn(root);
  };

  drawStart();
  return () => clearTimers();
}
